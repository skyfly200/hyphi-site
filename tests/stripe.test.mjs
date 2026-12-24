import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { formEncode, verifySignature } from '../netlify/functions/lib/stripe.mjs';

test('formEncode nests like Stripe expects', () => {
  const body = formEncode({ mode: 'payment', line_items: [{ quantity: 2, price_data: { unit_amount: 3500 } }], skip: undefined, ok: true });
  assert.equal(decodeURIComponent(body.toString()),
    'mode=payment&line_items[0][quantity]=2&line_items[0][price_data][unit_amount]=3500&ok=true');
});

test('verifySignature accepts a good signature and rejects others', () => {
  const secret = 'whsec_test';
  const payload = '{"id":"evt_1"}';
  const t = 1_800_000_000;
  const sig = createHmac('sha256', secret).update(`${t}.${payload}`).digest('hex');
  assert.equal(verifySignature(payload, `t=${t},v1=${sig}`, secret, 300, t + 10), true);
  assert.equal(verifySignature(payload, `t=${t},v1=deadbeef,v1=${sig}`, secret, 300, t), true);
  assert.equal(verifySignature(payload + ' ', `t=${t},v1=${sig}`, secret, 300, t), false, 'tampered body');
  assert.equal(verifySignature(payload, `t=${t},v1=${sig}`, 'whsec_other', 300, t), false, 'wrong secret');
  assert.equal(verifySignature(payload, `t=${t},v1=${sig}`, secret, 300, t + 301), false, 'too old');
  assert.equal(verifySignature(payload, null, secret), false);
});
