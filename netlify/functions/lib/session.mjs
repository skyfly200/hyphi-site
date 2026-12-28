// The Checkout Session that /api/checkout creates, built from priced cart lines.
// Kept apart from the handler so tests can check exactly what goes to Stripe.
import { TAX_BEHAVIOR, taxEnabled, taxCode } from './tax.mjs';

/**
 * How long a checkout stays open. Stripe's shortest is 30 minutes; one more
 * covers the trip there. A short life keeps an abandoned checkout from holding
 * stock (lib/batches.mjs).
 */
export const SESSION_MINUTES = 31;

/** Every line's product, quantity, options and price, one key each: Stripe cuts a value at 500 characters. */
function cartMetadata(lines) {
  return Object.fromEntries(lines.map((l, i) => [`cart_${i}`, JSON.stringify([l.product.slug, l.qty, l.options, l.unitAmount])]));
}

function designMetadata(lines) {
  return Object.fromEntries(lines
    .map((l, i) => [`design_${i}`, l.design ? JSON.stringify(l.design.settings) : ''])
    .filter(([, v]) => v && v.length <= 500));
}

export function checkoutParams(catalog, lines, origin, env = {}, { newsletter = false, now = Date.now() } = {}) {
  const abs = (path) => (path ? new URL(path, origin).href : undefined);
  const hasPreorder = lines.some(l => l.product.status === 'preorder');
  return {
    mode: 'payment',
    ui_mode: 'form',
    expires_at: Math.floor(now / 1000) + SESSION_MINUTES * 60,
    line_items: lines.map(l => ({
      quantity: l.qty,
      price_data: {
        currency: catalog.currency,
        unit_amount: l.unitAmount,
        tax_behavior: TAX_BEHAVIOR,
        product_data: {
          name: l.product.status === 'preorder' ? `${l.product.name} (pre-order)` : l.product.name,
          ...(l.description && { description: l.description }),
          ...(l.product.image && { images: [abs(l.product.image)] }),
          ...(taxCode(l.product.taxCode) && { tax_code: taxCode(l.product.taxCode) }),
          metadata: { slug: l.product.slug, options: JSON.stringify(l.options), ...(l.design && { design: l.design.id }) },
        },
      },
    })),
    shipping_address_collection: { allowed_countries: catalog.shipping.countries },
    // Stripe's docs for dynamic shipping start the session with a $0 rate.
    // If it is still chosen at the end, settle() releases the card hold.
    shipping_options: [{
      shipping_rate_data: {
        type: 'fixed_amount',
        display_name: 'Shipping (enter your address)',
        fixed_amount: { amount: 0, currency: catalog.currency },
        tax_behavior: TAX_BEHAVIOR,
        metadata: { source: 'placeholder' },
      },
    }],
    // Hold the card, capture later in settle() once shipping is checked.
    payment_intent_data: { capture_method: 'manual' },
    automatic_tax: { enabled: taxEnabled(env) },
    phone_number_collection: { enabled: false },
    ...(hasPreorder && {
      custom_text: { submit: { message: 'Pre-order items ship as soon as they are built. We will email you with updates.' } },
    }),
    // Each line and its design settings, so the order can be rebuilt if the
    // database was down. At most 20 lines, so 41 of Stripe's 50 keys.
    metadata: {
      ...cartMetadata(lines),
      ...designMetadata(lines),
      // The buyer ticked "email me updates" (unticked by default). They still get
      // the double opt-in email before joining the list.
      ...(newsletter && { newsletter: 'yes' }),
    },
    return_url: `${origin}/checkout/success/?session_id={CHECKOUT_SESSION_ID}`,
  };
}
