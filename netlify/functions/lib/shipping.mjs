// Shipping helpers: turn a priced cart into one EasyPost parcel (+ customs for
// orders leaving the US), and EasyPost rates into Stripe shipping_options.
// Everything here is pure so it can be tested without network calls.

/** One parcel for the whole order: summed weight, largest box. */
export function parcelFor(catalog, lines) {
  let weight = catalog.shipping?.packaging?.weightOz ?? 0;
  let box = { length: 0, width: 0, height: 0 };
  for (const { product, qty } of lines) {
    const s = product.ship;
    if (!s) throw new Error(`No shipping size for ${product.slug}`);
    weight += s.weightOz * qty;
    if (s.lengthIn * s.widthIn * s.heightIn > box.length * box.width * box.height) {
      box = { length: s.lengthIn, width: s.widthIn, height: s.heightIn };
    }
  }
  return { weight: Math.max(1, Math.ceil(weight)), ...box };
}

/**
 * Customs data for a rate quote. customs_certify stays false: a quote needs
 * no signature. Buying a real label later needs Skyler to certify and sign.
 * value is the line total in dollars, weight the line total in ounces.
 */
export function customsFor(catalog, lines) {
  return {
    customs_certify: false,
    contents_type: 'merchandise',
    eel_pfc: 'NOEEI 30.37(a)',
    restriction_type: 'none',
    non_delivery_option: 'return',
    customs_items: lines.map(({ product, qty, unitAmount }) => ({
      description: product.ship.customsDescription ?? product.name,
      quantity: qty,
      value: ((unitAmount * qty) / 100).toFixed(2),
      weight: product.ship.weightOz * qty,
      hs_tariff_number: product.ship.hsCode,
      origin_country: 'US',
    })),
  };
}

/** Stripe's address shape -> EasyPost's. Accepts {name, address:{...}} or a flat address. */
export function toEasyPostAddress(details) {
  const a = details?.address ?? details ?? {};
  return {
    name: details?.name || undefined,
    street1: a.line1 || undefined,
    street2: a.line2 || undefined,
    city: a.city || undefined,
    state: a.state || undefined,
    zip: a.postal_code || undefined,
    country: a.country || undefined,
  };
}

/** Ship-from address from env vars, so Skyler's address stays out of this public repo. */
export function fromAddress(env) {
  if (!env.SHIP_FROM_ZIP) return null;
  return {
    name: env.SHIP_FROM_NAME || 'Hyphi',
    street1: env.SHIP_FROM_STREET1 || undefined,
    city: env.SHIP_FROM_CITY || undefined,
    state: env.SHIP_FROM_STATE || undefined,
    zip: env.SHIP_FROM_ZIP,
    country: 'US',
  };
}

const label = (r) => `${r.carrier} ${String(r.service).replace(/([a-z])([A-Z])/g, '$1 $2')}`;

/**
 * Pick up to maxOptions rates: the cheapest first, then each next one only
 * if it arrives sooner than everything already picked.
 */
export function pickRates(rates, currency, max = 3) {
  const usable = rates
    .filter(r => String(r.currency).toLowerCase() === currency && Number.isFinite(Number(r.rate)))
    .map(r => ({ ...r, cents: Math.round(Number(r.rate) * 100), days: r.delivery_days ?? r.est_delivery_days ?? null }))
    .sort((a, b) => a.cents - b.cents);
  const picked = [];
  for (const r of usable) {
    if (picked.length >= max) break;
    if (!picked.length) { picked.push(r); continue; }
    const fastest = Math.min(...picked.map(p => p.days ?? Infinity));
    if (r.days != null && r.days < fastest) picked.push(r);
  }
  return picked;
}

export function toStripeOptions(picked, catalog) {
  const handling = catalog.shipping?.handling ?? 0;
  return picked.map(r => ({
    shipping_rate_data: {
      type: 'fixed_amount',
      display_name: label(r),
      fixed_amount: { amount: r.cents + handling, currency: catalog.currency },
      ...(r.days && {
        delivery_estimate: {
          minimum: { unit: 'business_day', value: r.days },
          maximum: { unit: 'business_day', value: r.days + 2 },
        },
      }),
      metadata: { source: 'easypost', carrier: String(r.carrier), service: String(r.service), easypost_rate: String(r.id ?? '') },
    },
  }));
}

/** The catalog's flat rates, used for US orders when EasyPost can't answer. */
export function fallbackOptions(catalog, country) {
  if (country !== 'US') return [];
  return catalog.shipping.rates.map(r => ({
    shipping_rate_data: {
      type: 'fixed_amount',
      display_name: r.label,
      fixed_amount: { amount: r.amount, currency: catalog.currency },
      delivery_estimate: {
        minimum: { unit: 'business_day', value: r.minDays },
        maximum: { unit: 'business_day', value: r.maxDays },
      },
      metadata: { source: 'catalog', rate: r.id },
    },
  }));
}
