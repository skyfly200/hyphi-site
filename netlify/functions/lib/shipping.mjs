// Shipping helpers: turn a priced cart into one EasyPost parcel (+ customs for
// orders leaving the US), and EasyPost rates into Stripe shipping_options.
// Everything here is pure so it can be tested without network calls.

import { TAX_BEHAVIOR, taxCode } from './tax.mjs';

/** The smallest box (by surface) that holds `n` of `box` side by side. */
function boxFor(n, box) {
  let best = null;
  for (let a = 1; a <= n; a++) for (let b = 1; b <= Math.ceil(n / a); b++) {
    const c = Math.ceil(n / (a * b));
    const [l, w, h] = [box.length * a, box.width * b, box.height * c];
    const size = l * w + w * h + l * h;
    if (!best || size < best.size) best = { size, dims: [l, w, h].sort((x, y) => y - x) };
  }
  const [length, width, height] = best.dims;
  return { length, width, height };
}

/**
 * One parcel for the whole order: summed weight, and a box with room for every
 * piece. A piece's catalog size is its own packed size, so several take
 * several times the room. That is an estimate until a real multi-pack is tried.
 */
export function parcelFor(catalog, lines) {
  let weight = catalog.shipping?.packaging?.weightOz ?? 0;
  let volume = 0;
  let box = { length: 0, width: 0, height: 0 };
  for (const { product, qty } of lines) {
    const s = product.ship;
    if (!s) throw new Error(`No shipping size for ${product.slug}`);
    weight += s.weightOz * qty;
    volume += s.lengthIn * s.widthIn * s.heightIn * qty;
    if (s.lengthIn * s.widthIn * s.heightIn > box.length * box.width * box.height) {
      box = { length: s.lengthIn, width: s.widthIn, height: s.heightIn };
    }
  }
  const n = Math.ceil(volume / (box.length * box.width * box.height));
  return { weight: Math.max(1, Math.ceil(weight)), ...(n > 1 ? boxFor(n, box) : box) };
}

/**
 * Packing cost (cents) added to every shipping rate, so the buyer pays for the
 * box and insert as part of shipping, with no separate handling line (Skyler,
 * Dec 15). The amounts are Hyphi's own costs, so they live in Netlify, not in
 * this public repo: SHIP_PACKAGING_CENTS is either one number for every
 * product, or JSON by product slug, e.g. {"glow-flora-clip": 90}. One order
 * ships in one box (see parcelFor), so it pays its highest packing cost once,
 * plus any flat catalog handling. Unset or unreadable means 0.
 */
export function packagingCents(catalog, lines, env = {}) {
  const raw = String(env.SHIP_PACKAGING_CENTS ?? '').trim();
  let bySlug = {};
  let flat = 0;
  if (/^\d+$/.test(raw)) flat = Number(raw);
  else if (raw) {
    try { bySlug = JSON.parse(raw) ?? {}; } catch { console.warn('[shipping] SHIP_PACKAGING_CENTS is not a number or JSON; using 0'); }
  }
  const cents = (slug) => {
    const v = Number(bySlug[slug] ?? flat);
    return Number.isInteger(v) && v >= 0 ? v : 0;
  };
  const box = Math.max(0, ...lines.map(({ product }) => cents(product.slug)));
  return box + (Number(catalog.shipping?.handling) || 0);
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

// Readable carrier and service names: "FedExDefault" + "FEDEX_GROUND" reads
// "FedEx Ground", "USPS" + "GroundAdvantage" reads "USPS Ground Advantage".
export const label = (r) => {
  const carrier = String(r.carrier).replace(/Default$/, '');
  let words = String(r.service).replace(/([a-z])([A-Z])/g, '$1 $2').split(/[_\s]+/).filter(Boolean);
  if (words.length > 1 && words[0].toLowerCase() === carrier.toLowerCase()) words = words.slice(1);
  const service = words.map(w => (w === w.toUpperCase() && w.length > 2 ? w[0] + w.slice(1).toLowerCase() : w)).join(' ');
  return `${carrier} ${service}`;
};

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

/**
 * quotedFor (from postalKey in settle.mjs) is stored on each rate, so the
 * capture step can check the rate was priced for the address the buyer kept.
 */
export function toStripeOptions(picked, catalog, quotedFor, extraCents) {
  const handling = extraCents ?? (catalog.shipping?.handling ?? 0);
  return picked.map(r => ({
    shipping_rate_data: {
      type: 'fixed_amount',
      display_name: label(r),
      fixed_amount: { amount: r.cents + handling, currency: catalog.currency },
      tax_behavior: TAX_BEHAVIOR,
      ...(taxCode(catalog.shipping?.taxCode) && { tax_code: taxCode(catalog.shipping.taxCode) }),
      ...(r.days && {
        delivery_estimate: {
          minimum: { unit: 'business_day', value: r.days },
          maximum: { unit: 'business_day', value: r.days + 2 },
        },
      }),
      metadata: { source: 'easypost', carrier: String(r.carrier), service: String(r.service), easypost_rate: String(r.id ?? ''),
        ...(quotedFor && { quoted_for: quotedFor }) },
    },
  }));
}
