// A small, safe order summary for the thank you page.
//
// The success page only has the Checkout Session id from its own URL, so this
// returns what the buyer bought and paid, and nothing personal: no name,
// email, address or card details. Amounts are in the smallest currency unit.

/** Short order reference the buyer can quote: the last 8 characters of the PaymentIntent id. */
export function orderRef(session) {
  const pi = session?.payment_intent;
  const id = typeof pi === 'object' && pi ? pi.id : pi;
  return typeof id === 'string' && id.length >= 8 ? id.slice(-8).toUpperCase() : null;
}

/** Only images on our own site (product pages) are passed to the page. */
function ownImage(url, origin) {
  try {
    const u = new URL(url);
    return origin && u.origin === origin ? u.pathname : null;
  } catch {
    return null;
  }
}

/**
 * The product slug and chosen option ids from the line item's product metadata
 * (set in checkout.mjs), kept only where they match the catalog, so the page
 * can draw the item as configured.
 */
export function configured(product, catalog) {
  const slug = product?.metadata?.slug;
  const entry = catalog?.products?.find(p => p.slug === slug);
  if (!entry) return { slug: null, options: {} };
  let raw = {};
  try { raw = JSON.parse(product.metadata.options ?? '{}') ?? {}; } catch { raw = {}; }
  const options = {};
  for (const o of entry.options ?? []) {
    if (o.choices.some(c => c.id === raw[o.id])) options[o.id] = raw[o.id];
  }
  return { slug, options };
}

/**
 * @param session    Checkout Session, shipping_cost.shipping_rate expanded
 * @param lineItems  list from /checkout/sessions/:id/line_items, data.price.product expanded
 * @param origin     the site's origin, to keep product images local
 * @param catalog    products/catalog.json
 */
export function orderSummary(session, lineItems, origin, catalog) {
  const items = (lineItems?.data ?? []).map((li) => {
    const product = typeof li.price?.product === 'object' ? li.price.product : null;
    return {
      name: product?.name ?? li.description ?? 'Item',
      details: product?.description ?? null,
      qty: li.quantity ?? 1,
      // Before tax, so the lines add up to the subtotal; tax has its own row.
      amount: li.amount_subtotal ?? li.amount_total ?? 0,
      image: product?.images?.[0] ? ownImage(product.images[0], origin) : null,
      ...configured(product, catalog),
    };
  });
  const cost = session.shipping_cost;
  const rate = cost && typeof cost.shipping_rate === 'object' ? cost.shipping_rate : null;
  return {
    ref: orderRef(session),
    currency: session.currency ?? 'usd',
    items,
    subtotal: session.amount_subtotal ?? 0,
    shipping: cost ? { name: rate?.display_name ?? 'Shipping', amount: cost.amount_subtotal ?? cost.amount_total ?? 0 } : null,
    tax: session.total_details?.amount_tax ?? 0,
    total: session.amount_total ?? 0,
  };
}
