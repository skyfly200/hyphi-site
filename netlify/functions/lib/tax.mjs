// Sales tax with Stripe Tax (Skyler, Dec 15).
//
// Stripe works out the tax from the buyer's shipping address and adds it on
// top of the price ("exclusive"), the usual way in the US and Canada. The
// code side is always ready; tax is only charged when STRIPE_AUTOMATIC_TAX is
// "true" in Netlify, which must wait until Stripe Tax is turned on in the same
// Stripe mode (test or live). Otherwise Stripe refuses to open the checkout.
//
// Tax codes are not set here on purpose: Stripe uses the preset product and
// shipping tax codes chosen in Dashboard > Settings > Tax. A product can
// override its code with "taxCode" in products/catalog.json, and shipping with
// shipping.taxCode, once Skyler has picked an exact code from Stripe's list.

export const TAX_BEHAVIOR = 'exclusive';

/** True only when the Netlify switch is exactly "true". */
export function taxEnabled(env = {}) {
  return env.STRIPE_AUTOMATIC_TAX === 'true';
}

/** Valid Stripe tax code shape, so a typo in the catalog can't reach Stripe. */
export function taxCode(code) {
  return typeof code === 'string' && /^txcd_\d{8}$/.test(code) ? code : undefined;
}

/** Stripe error that means Stripe Tax isn't set up in this mode. */
export function isTaxSetupError(err) {
  const text = `${err?.param ?? ''} ${err?.message ?? ''}`.toLowerCase();
  return text.includes('automatic_tax') || text.includes('stripe tax') || text.includes('head office');
}
