// "Continue with Google" with a stand-in for Google's token endpoint.
// The tests that sign in need a real Postgres (see tests/helpers/pgdb.mjs).
import { test, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { localDb } from './helpers/pgdb.mjs';
import { handle } from '../netlify/functions/admin.mjs';
import { createInvite } from '../netlify/functions/lib/auth.mjs';
import { googleConfig, CALLBACK, FLOW_COOKIE } from '../netlify/functions/lib/google.mjs';

const db = await localDb();
const skip = db ? false : 'set PG_MODULE and TEST_DATABASE_URL to run DB tests';
after(() => db?.close());
beforeEach(async () => { if (db) await db.reset(); });

const SITE = 'https://deploy-preview-19--hyphi.test';
const env = { GOOGLE_CLIENT_ID: 'client-1', GOOGLE_CLIENT_SECRET: 'secret-1', ADMIN_EMAILS: 'Me@Example.com, second@example.com' };
const noDb = { query() { throw new Error('the database must not be asked'); }, transaction() { throw new Error('the database must not be asked'); } };
const get = (path, { cookie, over = {} } = {}) => handle(new Request(`${SITE}/api/admin/${path}`, { headers: cookie ? { cookie } : {} }),
  { db: db ?? noDb, brevo: { key: null, sender: {} }, env, ...over });
const cookies = (res) => Object.fromEntries(res.headers.getSetCookie().map(c => c.split(';')[0].split(/=(.*)/s)));

/** Press the button: what Google is asked, and the cookie the browser keeps. */
async function start(over) {
  const res = await get('google', { over: { db: noDb, ...over } });
  return { res, asked: Object.fromEntries(new URL(res.headers.get('location')).searchParams), cookie: res.headers.getSetCookie()[0].split(';')[0] };
}
/** A Google that knows one person. `claims` changes what it says; `calls` keeps what it was asked. */
function google(asked, claims = {}, { status = 200, body } = {}) {
  const calls = [];
  const fetch = async (url, init) => {
    calls.push({ url, sent: Object.fromEntries(init.body) });
    const who = { iss: 'https://accounts.google.com', aud: 'client-1', exp: Date.now() / 1000 + 3600, nonce: asked.nonce, sub: '1', email: 'me@example.com', email_verified: true, ...claims };
    const part = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
    return Response.json(body ?? { id_token: `${part({ alg: 'RS256' })}.${part(who)}.sig` }, { status });
  };
  return { fetch, calls };
}
const back = ({ asked, cookie }, g, { query = {}, over = {} } = {}) =>
  get(`google/callback?${new URLSearchParams({ code: 'code-1', state: asked.state, ...query })}`, { cookie, over: { fetch: g.fetch, ...over } });
const count = async (table) => (await db.query(`SELECT count(*)::int AS n FROM ${table}`, []))[0].n;

test('Google sign-in is off until all three settings are there', async () => {
  assert.equal(googleConfig({}), null);
  for (const k of Object.keys(env)) assert.equal(googleConfig({ ...env, [k]: ' ' }), null, k);
  assert.equal(googleConfig({ ...env, ADMIN_EMAILS: 'not an address' }), null);
  assert.deepEqual([...googleConfig(env).allowed], ['me@example.com', 'second@example.com']);
  const res = await get('google', { over: { env: {}, db: noDb } });
  assert.equal(res.headers.get('location'), '/admin/?google=off');
  assert.equal((await (await get('session', { over: { env: {}, db: noDb } })).json()).google, false);
  assert.equal((await (await get('session', { over: { db: noDb } })).json()).google, true);
});

test('the button goes to Google with this site as the way back', async () => {
  const { res, asked } = await start();
  assert.equal(res.status, 302);
  assert.match(res.headers.get('location'), /^https:\/\/accounts\.google\.com\/o\/oauth2\/v2\/auth\?/);
  assert.equal(asked.redirect_uri, `${SITE}${CALLBACK}`);
  assert.equal(asked.scope, 'openid email');
  assert.equal(asked.client_id, 'client-1');
  assert.ok(!res.headers.get('location').includes('secret-1'));
  assert.match(res.headers.getSetCookie()[0], new RegExp(`^${FLOW_COOKIE}=[^;]+; Path=/; Max-Age=600; HttpOnly; Secure; SameSite=Lax$`));
  assert.notEqual((await start()).asked.state, asked.state);
});

test('answers that are not for this sign-in are turned away before the database', async () => {
  const cases = [
    [{}, { query: { state: 'wrong' } }, 'expired', 0], [{}, { query: { error: 'access_denied' } }, 'cancelled', 0],
    [{}, { query: { code: '' } }, 'failed', 0], [{ nonce: 'other' }, {}, 'failed', 1], [{ aud: 'client-2' }, {}, 'failed', 1],
    [{ iss: 'https://evil.test' }, {}, 'failed', 1], [{ exp: Date.now() / 1000 - 1 }, {}, 'failed', 1],
    [{ email: 'stranger@example.com' }, {}, 'refused', 1], [{ email_verified: false }, {}, 'refused', 1], [{ email: undefined }, {}, 'refused', 1],
  ];
  for (const [claims, opts, why, asks] of cases) {
    const s = await start(), g = google(s.asked, claims);
    const res = await back(s, g, { ...opts, over: { db: noDb } });
    assert.equal(res.headers.get('location'), `/admin/?google=${why}`, JSON.stringify([claims, opts]));
    assert.equal(g.calls.length, asks);
    assert.deepEqual(Object.keys(cookies(res)), [FLOW_COOKIE]);
    assert.equal(cookies(res)[FLOW_COOKIE], '');
  }
  const s = await start();
  assert.equal((await back({ ...s, cookie: '' }, google(s.asked), { over: { db: noDb } })).headers.get('location'), '/admin/?google=expired');
  const wrongKey = google(s.asked, {}, { status: 401, body: { error: 'invalid_client' } });
  assert.equal((await back(s, wrongKey, { over: { db: noDb } })).headers.get('location'), '/admin/?google=failed');
  const down = { fetch: async () => { throw new TypeError('network'); } };
  assert.equal((await back(s, down, { over: { db: noDb } })).headers.get('location'), '/admin/?google=failed');
});

test('an allowed address signs in, and the code is swapped with the right proof', { skip }, async () => {
  const s = await start(), g = google(s.asked, { email: 'ME@example.com' });
  const res = await back(s, g);
  assert.equal(res.headers.get('location'), '/admin/');
  const [{ url, sent }] = g.calls;
  assert.equal(url, 'https://oauth2.googleapis.com/token');
  assert.equal(sent.redirect_uri, `${SITE}${CALLBACK}`);
  assert.equal(createHash('sha256').update(sent.code_verifier).digest('base64url'), s.asked.code_challenge);
  const cookie = `__Secure-hyphi-admin=${cookies(res)['__Secure-hyphi-admin']}`;
  assert.deepEqual(await (await get('session', { cookie })).json(), { email: 'me@example.com' });
  assert.equal((await get('summary', { cookie })).status, 200);
});

test('nobody else gets an account', { skip }, async () => {
  const s = await start();
  await back(s, google(s.asked, { email: 'stranger@example.com' }));
  assert.deepEqual([await count('admin_users'), await count('admin_sessions')], [0, 0]);
});

test('Google and email reach the same account, in either order', { skip }, async () => {
  const post = (path, body) => handle(new Request(`${SITE}/api/admin/${path}`, { method: 'POST', body: JSON.stringify(body),
    headers: { 'content-type': 'application/json', origin: SITE } }), { db, brevo: { key: null, sender: {} }, env });
  const password = 'correct horse battery';
  const viaGoogle = async (email) => { const s = await start(); return back(s, google(s.asked, { email })); };

  assert.equal((await post('setup', { token: await createInvite(db), email: 'me@example.com', password })).status, 200);
  await viaGoogle('me@example.com');
  assert.equal(await count('admin_users'), 1);
  assert.equal((await post('session', { email: 'me@example.com', password })).status, 200);

  await viaGoogle('second@example.com');
  assert.equal(await count('admin_users'), 2);
  for (const guess of ['none', '', password]) assert.equal((await post('session', { email: 'second@example.com', password: guess })).status, 401);
  assert.equal((await post('setup', { token: await createInvite(db), email: 'second@example.com', password })).status, 200);
  assert.equal((await post('session', { email: 'second@example.com', password })).status, 200);
  assert.equal(await count('admin_users'), 2);
});
