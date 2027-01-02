// Server-side pricing. The browser sends only {slug, qty, options}; every
// amount below comes from products/catalog.json, never from the request.

import { isOffered } from '../../../products/offered.js';

export const BUYABLE = new Set(['available', 'preorder']);

export class CartError extends Error {
  constructor(message) { super(message); this.status = 400; }
}

export function defaultChoice(option) {
  return option.choices.find(c => c.default) ?? option.choices.find(c => !c.soon);
}

/** Resolve one cart line against the catalog. Throws CartError on anything off. */
export function priceLine(catalog, item) {
  if (!item || typeof item !== 'object') throw new CartError('Bad cart line');
  const product = catalog.products.find(p => p.slug === item.slug);
  if (!product) throw new CartError(`Unknown product: ${String(item.slug).slice(0, 40)}`);
  if (!BUYABLE.has(product.status)) throw new CartError(`${product.name} isn't for sale yet`);

  const qty = Number(item.qty);
  const max = product.maxQty ?? 10;
  if (!Number.isInteger(qty) || qty < 1 || qty > max) {
    throw new CartError(`Quantity for ${product.name} must be 1 to ${max}`);
  }

  const picked = item.options && typeof item.options === 'object' ? item.options : {};
  for (const key of Object.keys(picked)) {
    if (!(product.options ?? []).some(o => o.id === key)) throw new CartError(`Unknown option: ${String(key).slice(0, 40)}`);
  }

  let unit = product.price;
  const chosen = [];
  for (const option of product.options ?? []) {
    const want = picked[option.id];
    const choice = want == null ? defaultChoice(option) : option.choices.find(c => c.id === want);
    if (!choice) throw new CartError(`Unknown ${option.label}: ${String(want).slice(0, 40)}`);
    if (choice.out) throw new CartError(`${choice.label} is out of stock. Pick another ${option.label.toLowerCase()}.`);
    if (choice.soon) throw new CartError(`${choice.label} isn't ready yet. Pick another ${option.label.toLowerCase()}.`);
    unit += choice.delta ?? 0;
    chosen.push({ option, choice });
  }
  const picks = Object.fromEntries(chosen.map(({ option, choice }) => [option.id, choice.id]));
  for (const { option, choice } of chosen) {
    if (!isOffered(choice, picks)) throw new CartError(`${choice.label} doesn't fit this design. Pick another ${option.label.toLowerCase()}.`);
  }

  return {
    product,
    qty,
    unitAmount: unit,
    options: picks,
    description: chosen.map(({ option, choice }) => `${option.label}: ${choice.label}`).join(' · '),
  };
}

export function priceCart(catalog, items) {
  if (!Array.isArray(items) || items.length === 0) throw new CartError('Cart is empty');
  if (items.length > 20) throw new CartError('Too many cart lines');
  const lines = items.map(item => priceLine(catalog, item));
  // The limit is per product, however many designs of it are in the cart.
  for (const { product } of lines) {
    const total = lines.reduce((n, l) => n + (l.product === product ? l.qty : 0), 0);
    const max = product.maxQty ?? 10;
    if (total > max) throw new CartError(`One order can hold up to ${max} of ${product.name}`);
  }
  return lines;
}

/**
 * Test-mode guard. Live keys are refused unless BOTH the catalog says
 * testMode:false AND the SHOP_LIVE env var is "true". Skyler flips both.
 */
export function checkKey(catalog, key, env) {
  if (!key) return { ok: false, reason: 'Checkout is not configured yet (no STRIPE_SECRET_KEY).' };
  const live = /^(sk|rk)_live_/.test(key);
  const test = /^(sk|rk)_test_/.test(key);
  if (!live && !test) return { ok: false, reason: 'STRIPE_SECRET_KEY is not a Stripe secret key.' };
  if (live && (catalog.testMode !== false || env.SHOP_LIVE !== 'true')) {
    return { ok: false, reason: 'Live Stripe key refused: the shop is in test mode.' };
  }
  return { ok: true, live };
}
