import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { postalKey, shippingProblem, settle } from '../netlify/functions/lib/settle.mjs';
import { easypostErrorCode } from '../netlify/functions/lib/easypost.mjs';
import { toStripeOptions } from '../netlify/functions/lib/shipping.mjs';

const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; });

const easypostRate = (extra = {}) => ({
  amount_subtotal: 650,
  amount_total: 650,
  shipping_rate: { id: 'shr_1', metadata: { source: 'easypost', quoted_for: 'US:80202', ...extra } },
});
const session = (over = {}) => ({
  id: 'cs_test_abc',
  object: 'checkout.session',
  status: 'complete',
  collected_information: { shipping_details: { address: { country: 'US', postal_code: '80202-1234' } } },
  shipping_cost: easypostRate(),
  payment_intent: { id: 'pi_1', status: 'requires_capture' },
  ...over,
});

/** Fake Stripe: answers from a route table and records each call. */
function fakeStripe(routes) {
  const calls = [];
  globalThis.fetch = async (url, init = {}) => {
    const path = new URL(url).pathname.replace('/v1', '');
    const method = init.method ?? 'GET';
    calls.push(`${method} ${path}`);
    const hit = routes[`${method} ${path}`];
    const out = typeof hit === 'function' ? hit() : hit;
    if (!out) return new Response(JSON.stringify({ error: { message: 'no route' } }), { status: 404 });
    const [status, body] = Array.isArray(out) ? out : [200, out];
    return new Response(JSON.stringify(body), { status });
  };
  return calls;
}

test('postalKey ignores spaces, dashes, case and ZIP+4', () => {
  assert.equal(postalKey('US', '80202-1234'), 'US:80202');
  assert.equal(postalKey('CA', 'k1a 0b1'), 'CA:K1A0B1');
});

test('shippingProblem accepts a live EasyPost rate for the same address', () => {
  assert.equal(shippingProblem(session()), null);
});

test('shippingProblem catches the $0 placeholder, a $0 rate and a rate for another address', () => {
  assert.match(shippingProblem(session({ shipping_cost: { amount_subtotal: 0, shipping_rate: { metadata: { source: 'placeholder' } } } })), /never priced/);
  assert.match(shippingProblem(session({ shipping_cost: { ...easypostRate(), amount_subtotal: 0 } })), /\$0/);
  assert.match(shippingProblem(session({ shipping_cost: easypostRate({ quoted_for: 'CA:K1A0B1' }) })), /different address/);
  assert.match(shippingProblem(session({ shipping_cost: null })), /no shipping/);
  // An unexpanded rate (just an id) can't be checked, so it counts as unpriced.
  assert.match(shippingProblem(session({ shipping_cost: { amount_subtotal: 650, shipping_rate: 'shr_1' } })), /never priced/);
});

test('settle captures when shipping was priced', async () => {
  const calls = fakeStripe({
    'GET /checkout/sessions/cs_test_abc': session(),
    'POST /payment_intents/pi_1/capture': { id: 'pi_1', status: 'succeeded' },
  });
  const r = await settle('sk_test_x', 'cs_test_abc');
  assert.equal(r.state, 'paid');
  assert.deepEqual(calls, ['GET /checkout/sessions/cs_test_abc', 'POST /payment_intents/pi_1/capture']);
});

test('settle releases the hold when the $0 placeholder was paid', async () => {
  const calls = fakeStripe({
    'GET /checkout/sessions/cs_test_abc': session({ shipping_cost: { amount_subtotal: 0, shipping_rate: { metadata: { source: 'placeholder' } } } }),
    'POST /payment_intents/pi_1/cancel': { id: 'pi_1', status: 'canceled' },
  });
  const r = await settle('sk_test_x', 'cs_test_abc');
  assert.equal(r.state, 'not_charged');
  assert.match(r.reason, /never priced/);
  assert.ok(calls.includes('POST /payment_intents/pi_1/cancel'));
  assert.ok(!calls.some(c => c.endsWith('/capture')), 'never captures');
});

test('settle runs twice safely and reads state when a capture races', async () => {
  fakeStripe({ 'GET /checkout/sessions/cs_test_abc': session({ payment_intent: { id: 'pi_1', status: 'succeeded' } }) });
  assert.equal((await settle('sk_test_x', 'cs_test_abc')).state, 'paid');

  fakeStripe({
    'GET /checkout/sessions/cs_test_abc': session(),
    'POST /payment_intents/pi_1/capture': [400, { error: { message: 'already captured' } }],
    'GET /payment_intents/pi_1': { id: 'pi_1', status: 'succeeded' },
  });
  assert.equal((await settle('sk_test_x', 'cs_test_abc')).state, 'paid');
});

test('settle reports open and expired sessions without touching payments', async () => {
  const calls = fakeStripe({ 'GET /checkout/sessions/cs_test_abc': session({ status: 'open', payment_intent: null }) });
  assert.equal((await settle('sk_test_x', 'cs_test_abc')).state, 'open');
  assert.equal(calls.length, 1);
  fakeStripe({ 'GET /checkout/sessions/cs_test_abc': session({ status: 'expired', payment_intent: null }) });
  assert.equal((await settle('sk_test_x', 'cs_test_abc')).state, 'expired');
});

test('rates carry the address they were quoted for', () => {
  const [opt] = toStripeOptions([{ carrier: 'USPS', service: 'GroundAdvantage', cents: 650, days: 3, id: 'rate_1' }],
    { currency: 'usd', shipping: { handling: 0 } }, 'US:80202');
  assert.equal(opt.shipping_rate_data.metadata.quoted_for, 'US:80202');
});

test('EasyPost failures sort into the buyer\'s problem or ours', () => {
  assert.equal(easypostErrorCode({ status: 422, code: 'SHIPMENT.INVALID_PARAMS' }), 'address');
  assert.equal(easypostErrorCode({ status: 400, code: 'ADDRESS.VERIFY.FAILURE' }), 'address');
  assert.equal(easypostErrorCode({ status: 401, code: 'APIKEY.INVALID' }), 'unavailable');
  assert.equal(easypostErrorCode({ name: 'TimeoutError' }), 'unavailable');
});
