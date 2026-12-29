// Unit tests: Brevo client, email templates, Neon HTTP client. No network.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { sendEmail, upsertContact, deleteContact, webhookAuthorized, brevoConfig, setupReport } from '../netlify/functions/lib/brevo.mjs';
import { confirmSubscription, orderConfirmation, orderShipped, trackingUrl, esc } from '../netlify/functions/lib/emails.mjs';
import confirmFn, { config as confirmConfig } from '../netlify/functions/confirm.mjs';
import subscribeFn from '../netlify/functions/subscribe.mjs';
import { createDb, sqlEndpoint, splitSql, prepareParam } from '../netlify/functions/lib/db.mjs';
import { normalizeEmail, toCsv, brevoEventKey } from '../netlify/functions/lib/subscribers.mjs';

const cfg = { key: 'xkeysib-test', sender: { email: 'hello@example.com', name: 'Hyphi' }, listId: 7 };
function fakeFetch(status, body) {
  const calls = [];
  const f = async (url, init) => { calls.push({ url, ...init, json: init.body ? JSON.parse(init.body) : null }); return new Response(body == null ? null : JSON.stringify(body), { status }); };
  f.calls = calls;
  return f;
}

test('sendEmail posts to Brevo with the api-key header and both bodies', async () => {
  const f = fakeFetch(201, { messageId: '<m1>' });
  const out = await sendEmail(cfg, { to: 'a@b.co', email: { subject: 'S', html: '<p>h</p>', text: 't' }, tags: ['x'], idempotencyKey: 'k1' }, f);
  assert.equal(out.messageId, '<m1>');
  const c = f.calls[0];
  assert.equal(c.url, 'https://api.brevo.com/v3/smtp/email');
  assert.equal(c.headers['api-key'], 'xkeysib-test');
  assert.deepEqual(c.json.to, [{ email: 'a@b.co' }]);
  assert.equal(c.json.textContent, 't');
  assert.equal(c.json.headers['X-Hyphi-Idempotency-Key'], 'k1');
});

test('Brevo errors throw with status; unset key skips without calling', async () => {
  await assert.rejects(sendEmail(cfg, { to: 'a@b.co', email: { subject: 'S', html: 'h', text: 't' } }, fakeFetch(400, { code: 'invalid_parameter', message: 'bad' })), { status: 400, message: 'bad' });
  const f = fakeFetch(201, {});
  assert.deepEqual(await sendEmail({ ...cfg, key: null }, { to: 'a@b.co', email: { subject: 'S' } }, f), { skipped: true });
  assert.equal(f.calls.length, 0);
});

test('upsertContact adds to the list with updateEnabled; 204 means updated', async () => {
  const f = fakeFetch(204, null);
  assert.deepEqual(await upsertContact(cfg, { email: 'a@b.co', attributes: { SOURCE: 'site' }, listIds: [7] }, f), {});
  assert.deepEqual(f.calls[0].json, { email: 'a@b.co', attributes: { SOURCE: 'site' }, listIds: [7], updateEnabled: true });
});

test('deleteContact treats 404 as already gone', async () => {
  assert.deepEqual(await deleteContact(cfg, 'a@b.co', fakeFetch(404, { code: 'document_not_found' })), {});
});

test('webhook bearer check', () => {
  assert.equal(webhookAuthorized('Bearer s3cret-token', 's3cret-token'), true);
  assert.equal(webhookAuthorized('Bearer wrong', 's3cret-token'), false);
  assert.equal(webhookAuthorized(null, 's3cret-token'), false);
  assert.equal(webhookAuthorized('Bearer x', ''), false);
  assert.equal(webhookAuthorized(`Basic ${Buffer.from('hyphi:s3cret-token').toString('base64')}`, 's3cret-token'), true);
  assert.equal(webhookAuthorized(`Basic ${Buffer.from('hyphi:nope').toString('base64')}`, 's3cret-token'), false);
});

test('brevoConfig reads env names only', () => {
  const c = brevoConfig({ BREVO_API_KEY: 'k', BREVO_SENDER_EMAIL: 's@x.co', BREVO_LIST_ID: '3' });
  assert.deepEqual(c, { key: 'k', sender: { email: 's@x.co', name: 'Hyphi' }, listId: 3, welcomeListId: null });
  assert.equal(brevoConfig({ BREVO_WELCOME_LIST_ID: '4' }).welcomeListId, 4);
});

const order = { id: 12, currency: 'usd', subtotal_cents: 6000, shipping_cents: 650, tax_cents: 0, total_cents: 6650,
  shipping_name: 'Ada <script>', shipping_address: { line1: '1 Main', city: 'Boulder', state: 'CO', postal_code: '80302', country: 'US' },
  shipping_service: 'USPS Ground Advantage', tracking_carrier: 'USPS', tracking_number: '9400 1234' };
const items = [{ product_name: 'Hyphi Stem', description: 'Flower color: Pink', quantity: 2, unit_price_cents: 3000 }];

test('order confirmation has ref, totals, escaped address and a text part', () => {
  const e = orderConfirmation({ order, items, siteUrl: 'https://hyphi.art' }, { MAIL_FOOTER_ADDRESS: 'PO Box 1, Boulder CO' });
  assert.equal(e.subject, 'Order H-00012 confirmed');
  assert.match(e.html, /\$66\.50/);
  assert.match(e.html, /Ada &lt;script&gt;/);
  assert.doesNotMatch(e.html, /<script>/);
  assert.match(e.text, /2 x Hyphi Stem \(Flower color: Pink\)  \$60\.00/);
  assert.match(e.text, /PO Box 1, Boulder CO/);
});

test('shipped email links tracking for known carriers', () => {
  const e = orderShipped({ order, items }, {});
  assert.match(e.html, /tools\.usps\.com.*9400%201234/);
  assert.equal(trackingUrl('Pony Express', '1'), null);
});

test('confirm email carries the link in HTML and text', () => {
  const e = confirmSubscription({ confirmUrl: 'https://hyphi.art/subscribe/confirm/?token=abc' }, {});
  assert.match(e.html, /token=abc/);
  assert.match(e.text, /token=abc/);
  assert.equal(esc('"&'), '&quot;&amp;');
});

test('every email has the logo, readable sizes and one shared look', () => {
  const site = 'https://preview.example';
  const mine = [confirmSubscription({ confirmUrl: `${site}/subscribe/confirm/?token=abc` }, {}), orderConfirmation({ order, items, siteUrl: site }, {}), orderShipped({ order, items }, { SITE_URL: site })].map(e => e.html);
  for (const html of mine) assert.ok(html.includes(`<img src="${site}/email/img/hyphi-logo-2x.png"`));
  const brevo = ['welcome', 'launch'].map(n => readFileSync(new URL(`../email/brevo/${n}.html`, import.meta.url), 'utf8'));
  assert.ok(existsSync(new URL('../email/img/hyphi-logo-2x.png', import.meta.url)));
  for (const html of [...mine, ...brevo]) {
    assert.match(html, /hyphi-logo-2x\.png" width="176" alt="Hyphi"/);
    for (const [, px] of html.matchAll(/font-size:(\d+)px/g)) assert.ok(+px >= 14, `${px}px`);
    assert.doesNotMatch(html, /[ ;"]color:#ff6b35|letter-spacing|monospace/);
  }
  assert.equal(mine[0].replace(/href="[^"]*"/g, '').includes('token='), false); // the long link is never shown
});

test('confirm: only a POST confirms, and the page without JavaScript gets a page back', async () => {
  assert.deepEqual([confirmConfig.method, confirmConfig.path], ['POST', ['/api/confirm', '/subscribe/confirm/']]);
  const old = process.env.DATABASE_URL; delete process.env.DATABASE_URL;
  try {
    assert.equal((await confirmFn(new Request('https://x.test/subscribe/confirm/?token=abc'))).status, 405);
    const r = await confirmFn(new Request('https://x.test/subscribe/confirm/?token=abc', { method: 'POST' }));
    assert.equal(r.status, 503); assert.match(r.headers.get('content-type'), /html/); assert.match(await r.text(), /Something went wrong/);
    assert.deepEqual(await (await confirmFn(new Request('https://x.test/api/confirm', { method: 'POST' }))).json(), { state: 'error' });
  } finally { if (old !== undefined) process.env.DATABASE_URL = old; }
});

test('the confirm page finishes by itself in a browser; the button is only the fallback', async () => {
  const html = readFileSync(new URL('../subscribe/confirm/index.html', import.meta.url), 'utf8');
  assert.match(html, /<form class="actions" method="post">/);
  const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];
  const open = async ({ answer, webdriver = false, visible = true, token = 'abc' }) => {
    const el = () => ({ hidden: false, focus() {}, get textContent() { return this.t ?? this.innerHTML; }, set textContent(v) { this.t = v; } });
    const [title, copy, button] = [el(), el(), el()]; const on = {}; const calls = [];
    button.form = { addEventListener: (_, f) => { on.submit = f; } };
    const document = { visibilityState: visible ? 'visible' : 'hidden', querySelector: (q) => ({ '[data-title]': title, '[data-copy]': copy, '[data-confirm]': button })[q],
      addEventListener: (_, f) => { on.see = f; }, removeEventListener() {} };
    const fetch = async (url, init) => { calls.push([url, init.method]); if (!answer) throw new TypeError('down'); return { json: async () => ({ state: answer }) }; };
    new Function('document', 'location', 'navigator', 'fetch', script)(document, { search: `?token=${token}` }, { webdriver }, fetch);
    const settle = () => new Promise(r => setTimeout(r, 5)); await settle();
    return { title, button, calls, on, document, settle };
  };
  for (const answer of ['confirmed', 'already']) {
    const v = await open({ answer });
    assert.deepEqual(v.calls, [['/api/confirm', 'POST']]); assert.match(v.title.innerHTML, /You're <strong>in/); assert.equal(v.button.hidden, true);
  }
  const down = await open({}); assert.match(down.title.innerHTML, /went wrong/); assert.equal(down.button.hidden, false);
  const robot = await open({ answer: 'confirmed', webdriver: true }); assert.equal(robot.calls.length, 0); assert.equal(robot.button.hidden, false);
  const later = await open({ answer: 'confirmed', visible: false }); assert.equal(later.calls.length, 0);
  later.document.visibilityState = 'visible'; later.on.see(); await later.settle(); assert.equal(later.calls.length, 1);
  assert.equal((await open({ answer: 'confirmed', token: '' })).calls.length, 0);
});

test('email samples show on deploy previews only', async () => {
  const get = (context) => subscribeFn(new Request('https://x.test/api/subscribe?show=confirm'), { deploy: { context } });
  const live = await get('production'); assert.equal(live.status, 405); assert.doesNotMatch(await live.text(), /Confirm your email/);
  const r = await get('deploy-preview'); assert.equal(r.status, 200); assert.match(await r.text(), /Confirm your email/);
});

test('normalizeEmail', () => {
  assert.equal(normalizeEmail('  Ada@Example.COM '), 'ada@example.com');
  for (const bad of ['', 'nope', 'a@b', 'a b@c.co', 'a@-b.co', 'x'.repeat(250) + '@b.co']) assert.equal(normalizeEmail(bad), null, bad);
});

test('CSV quotes and defuses formulas', () => {
  const csv = toCsv([{ a: '=HYPERLINK("x")', b: ['p', 'q'], c: 'x,y' }], ['a', 'b', 'c']);
  assert.equal(csv, 'a,b,c\r\n"\'=HYPERLINK(""x"")",p q,"x,y"\r\n');
});

test('Brevo event key is stable', () => {
  assert.equal(brevoEventKey({ event: 'unsubscribe', email: 'A@b.co', ts_event: 1, camp_id: 9 }), 'unsubscribe:a@b.co:1:9');
});

test('Neon HTTP client: endpoint, headers, params, parsed rows', async () => {
  assert.equal(sqlEndpoint('postgresql://u:p@ep-cool-1.us-east-2.aws.neon.tech/db?sslmode=require'), 'https://api.us-east-2.aws.neon.tech/sql');
  let seen;
  const f = async (url, init) => { seen = { url, init }; return new Response(JSON.stringify({ fields: [{ name: 'id', dataTypeID: 20 }, { name: 'tags', dataTypeID: 1009 }, { name: 'a', dataTypeID: 3802 }, { name: 'ok', dataTypeID: 16 }], rows: [['5', '{a,"b c"}', '{"x":1}', 't']] }), { status: 200 }); };
  const d = createDb('postgresql://u:p@ep-cool-1.us-east-2.aws.neon.tech/db', { fetch: f });
  const rows = await d.query('SELECT $1, $2', [['x', 'y'], { k: 1 }]);
  assert.deepEqual(rows, [{ id: 5, tags: ['a', 'b c'], a: { x: 1 }, ok: true }]);
  assert.equal(seen.init.headers['Neon-Array-Mode'], 'true');
  assert.deepEqual(JSON.parse(seen.init.body).params, ['{"x","y"}', '{"k":1}']);
  assert.equal(prepareParam(null), null);
});

test('Neon HTTP client surfaces 400 errors with code', async () => {
  const d = createDb('postgresql://u:p@ep-x.aws.neon.tech/db', { fetch: async () => new Response(JSON.stringify({ message: 'dup', code: '23505' }), { status: 400 }) });
  await assert.rejects(d.query('x'), { message: 'dup', code: '23505' });
});

test('splitSql keeps $$ bodies and quoted semicolons whole', () => {
  const parts = splitSql("SELECT ';'; -- a;b\nCREATE FUNCTION f() RETURNS int AS $$ BEGIN RETURN 1; END $$ LANGUAGE plpgsql;\n");
  assert.equal(parts.length, 2);
  assert.match(parts[1], /RETURN 1; END/);
});

test('the setup report only reads, names what is missing, and never holds the key', async () => {
  const f = fakeFetch(200, { lists: [], count: 0 });
  const report = await setupReport({ key: 'xkeysib-test', sender: { email: null }, listId: null, welcomeListId: 4 }, f);
  assert.deepEqual(report, { missing: ['BREVO_SENDER_EMAIL', 'BREVO_LIST_ID'], contacts: 'ok', emails: 'ok' });
  assert.deepEqual(f.calls.map(c => c.method), ['GET', 'GET']);
  const no = await setupReport(cfg, fakeFetch(401, { code: 'unauthorized', message: 'Key not found' }));
  assert.equal(no.contacts, 'refused: 401 unauthorized Key not found'); assert.ok(!JSON.stringify(no).includes('xkeysib'));
  const from = async (email, active) => (await setupReport({ ...cfg, sender: { email: 'hello@hyphi.art' } }, fakeFetch(200, { senders: [{ email, active }] }))).sender;
  assert.equal(await from('Hello@hyphi.art', true), 'ok'); assert.equal(await from('hello@hyphi.art', false), 'not verified'); assert.equal(await from('a@b.co', true), 'not in Brevo');
  const none = fakeFetch(200, {});
  assert.deepEqual((await setupReport(brevoConfig({}), none)).missing[0], 'BREVO_API_KEY'); assert.equal(none.calls.length, 0);
});
