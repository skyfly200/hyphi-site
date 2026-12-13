import { test } from 'node:test';
import assert from 'node:assert/strict';
import { orderSummary, orderRef } from '../netlify/functions/lib/summary.mjs';

const session = {
  currency: 'usd',
  amount_subtotal: 3000,
  amount_total: 3661,
  total_details: { amount_tax: 0 },
  payment_intent: { id: 'pi_3AbCdEfGh12345xyz' },
  shipping_cost: { amount_total: 661, shipping_rate: { display_name: 'USPS Ground Advantage' } },
  customer_details: { email: 'buyer@example.com', name: 'Buyer', address: { line1: '1 Main St' } },
};
const lineItems = {
  data: [{
    quantity: 1,
    amount_total: 3000,
    description: 'Glow Flora Clip',
    price: { product: {
      name: 'Glow Flora Clip',
      description: 'Pink, Glossy',
      images: ['https://hyphi.example/products/glow-flora-clip/images/01.jpg'],
    } },
  }],
};

test('summary has items, shipping and totals', () => {
  const s = orderSummary(session, lineItems, 'https://hyphi.example');
  assert.equal(s.ref, '12345XYZ');
  assert.deepEqual(s.items, [{ name: 'Glow Flora Clip', details: 'Pink, Glossy', qty: 1, amount: 3000, image: '/products/glow-flora-clip/images/01.jpg' }]);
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
