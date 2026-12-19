import { test } from 'node:test';
import assert from 'node:assert/strict';
import { orderSummary, orderRef, configured } from '../netlify/functions/lib/summary.mjs';

const session = {
  currency: 'usd',
  amount_subtotal: 3000,
  amount_total: 3661,
  total_details: { amount_tax: 0 },
  payment_intent: { id: 'pi_3AbCdEfGh12345xyz' },
  shipping_cost: { amount_total: 661, shipping_rate: { display_name: 'USPS Ground Advantage' } },
  customer_details: { email: 'buyer@example.com', name: 'Buyer', address: { line1: '1 Main St' } },
};
const catalog = { products: [{ slug: 'glow-flora-clip', options: [
  { id: 'color', choices: [{ id: 'white' }, { id: 'pink' }] },
  { id: 'finish', choices: [{ id: 'glossy' }, { id: 'textured' }] },
] }] };
const lineItems = {
  data: [{
    quantity: 1,
    amount_total: 3000,
    description: 'Glow Flora Clip',
    price: { product: {
      name: 'Glow Flora Clip',
      description: 'Pink, Glossy',
      images: ['https://hyphi.example/products/glow-flora-clip/images/01.jpg'],
      metadata: { slug: 'glow-flora-clip', options: '{"color":"pink","finish":"glossy"}' },
    } },
  }],
};

test('summary has items, shipping and totals', () => {
  const s = orderSummary(session, lineItems, 'https://hyphi.example', catalog);
  assert.equal(s.ref, '12345XYZ');
  assert.deepEqual(s.items, [{ name: 'Glow Flora Clip', details: 'Pink, Glossy', qty: 1, amount: 3000, image: '/products/glow-flora-clip/images/01.jpg', slug: 'glow-flora-clip', options: { color: 'pink', finish: 'glossy' } }]);
  assert.deepEqual(s.shipping, { name: 'USPS Ground Advantage', amount: 661 });
  assert.equal(s.subtotal, 3000);
  assert.equal(s.total, 3661);
});

test('summary carries no personal details', () => {
  const text = JSON.stringify(orderSummary(session, lineItems, 'https://hyphi.example'));
  for (const bit of ['buyer@example.com', 'Buyer', '1 Main St', 'pi_']) assert.ok(!text.includes(bit), bit);
});

test('images from other sites are dropped', () => {
  const s = orderSummary(session, { data: [{ ...lineItems.data[0], price: { product: { name: 'X', images: ['https://evil.example/a.jpg'] } } }] }, 'https://hyphi.example');
  assert.equal(s.items[0].image, null);
});

test('order ref copes with a missing PaymentIntent', () => {
  assert.equal(orderRef({}), null);
  assert.equal(orderRef({ payment_intent: 'pi_12345678' }), '12345678');
});

test('configured keeps only options that are in the catalog', () => {
  const product = { metadata: { slug: 'glow-flora-clip', options: '{"color":"<script>","finish":"textured","extra":"x"}' } };
  assert.deepEqual(configured(product, catalog), { slug: 'glow-flora-clip', options: { finish: 'textured' } });
  assert.deepEqual(configured({ metadata: { slug: 'nope' } }, catalog), { slug: null, options: {} });
  assert.deepEqual(configured({ metadata: { slug: 'glow-flora-clip', options: 'not json' } }, catalog), { slug: 'glow-flora-clip', options: {} });
});

test('item and shipping rows show amounts before tax, so they add up to the subtotal', () => {
  const taxed = { ...session, amount_total: 3905, total_details: { amount_tax: 160 },
    shipping_cost: { amount_subtotal: 745, amount_total: 745, shipping_rate: { display_name: 'USPS Ground Advantage' } } };
  const items = { data: [{ ...lineItems.data[0], amount_subtotal: 3000, amount_total: 3160 }] };
  const s = orderSummary(taxed, items, 'https://hyphi.example', catalog);
  assert.equal(s.items[0].amount, 3000);
  assert.equal(s.shipping.amount, 745);
  assert.equal(s.tax, 160);
  assert.equal(s.subtotal + s.shipping.amount + s.tax, s.total);
});
