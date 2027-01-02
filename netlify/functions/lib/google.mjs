// "Continue with Google" for /admin/: Google's OpenID Connect code flow.
//
// Off until all three are set in Netlify (never in this repo):
//   GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET   from the Google Cloud console
//   ADMIN_EMAILS                             who may come in, separated by commas
//
// 1. startGoogle() sends the browser to Google and keeps three one-time values
//    in a cookie: state (this answer belongs to this browser), nonce (this
//    identity was made for this sign-in) and the PKCE verifier.
// 2. Google sends the browser back with a code. finishGoogle() swaps the code
//    for an ID token, server to server, and checks who it is.
//
// The ID token's signature isn't checked: the token comes straight from Google
// over HTTPS in answer to our client secret, which Google's OpenID Connect
// guide accepts. Every claim below is still checked. If a token ever arrives
// another way (from the browser, say), its signature must be checked too.
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { normalizeEmail } from './subscribers.mjs';

const AUTH = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN = 'https://oauth2.googleapis.com/token';
const ISSUERS = new Set(['https://accounts.google.com', 'accounts.google.com']);
const MINUTES = 10;

export const CALLBACK = '/api/admin/google/callback';
/** Lax, not Strict: the browser comes back from accounts.google.com. __Host- means only this exact host can set it. */
export const FLOW_COOKIE = '__Host-hyphi-google';

/** The settings, or null when Google sign-in is off. */
export function googleConfig(env) {
  const id = env.GOOGLE_CLIENT_ID?.trim(), secret = env.GOOGLE_CLIENT_SECRET?.trim();
  const allowed = new Set(String(env.ADMIN_EMAILS ?? '').split(/[\s,;]+/).map(normalizeEmail).filter(Boolean));
  return id && secret && allowed.size ? { id, secret, allowed } : null;
}

/** Google only returns to addresses registered with it, and compares them exactly. */
export const redirectUri = (req) => `${new URL(req.url).origin}${CALLBACK}`;

const random = () => randomBytes(32).toString('base64url');
const flowCookie = (value, maxAge) => `${FLOW_COOKIE}=${value}; Path=/; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=Lax`;
export const endFlow = () => flowCookie('', 0);

export function startGoogle(req, google) {
  const state = random(), nonce = random(), verifier = random();
  const url = new URL(AUTH);
  url.search = new URLSearchParams({
    client_id: google.id, redirect_uri: redirectUri(req), response_type: 'code', scope: 'openid email',
    state, nonce, prompt: 'select_account',
    code_challenge: createHash('sha256').update(verifier).digest('base64url'), code_challenge_method: 'S256',
  });
  return { location: String(url), cookie: flowCookie([state, nonce, verifier].join('.'), MINUTES * 60) };
}

const same = (a, b) => {
  const [x, y] = [Buffer.from(String(a ?? '')), Buffer.from(String(b ?? ''))];
  return x.length > 0 && x.length === y.length && timingSafeEqual(x, y);
};

/** `why` is a word for the page (admin.js GOOGLE_SAYS); the message is for the log. */
const stop = (why, message = why) => Object.assign(new Error(message), { name: 'GoogleStop', why });

/** The verified, allowed email address, or throws a GoogleStop. */
export async function finishGoogle(req, google, { fetch = globalThis.fetch, now = Date.now() } = {}) {
  const params = new URL(req.url).searchParams;
  const kept = String(req.headers.get('cookie') ?? '').split(';').map(s => s.trim()).find(s => s.startsWith(`${FLOW_COOKIE}=`));
  const [state, nonce, verifier] = (kept?.slice(FLOW_COOKIE.length + 1) ?? '').split('.');
  if (!same(params.get('state'), state) || !nonce || !verifier) throw stop('expired', 'state does not match');
  if (params.get('error')) throw stop(params.get('error') === 'access_denied' ? 'cancelled' : 'failed', 'Google answered with an error');
  if (!params.get('code')) throw stop('failed', 'no code');

  let answer;
  try {
    const res = await fetch(TOKEN, {
      method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, signal: AbortSignal.timeout(8000),
      body: new URLSearchParams({
        grant_type: 'authorization_code', code: params.get('code'), code_verifier: verifier,
        client_id: google.id, client_secret: google.secret, redirect_uri: redirectUri(req),
      }),
    });
    answer = await res.json();
    // Google's short error word (invalid_client, redirect_uri_mismatch) says which setting is wrong.
    if (!res.ok) throw stop('failed', `token exchange: ${res.status} ${String(answer?.error ?? '').slice(0, 60)}`);
  } catch (err) {
    throw err?.name === 'GoogleStop' ? err : stop('failed', `token exchange: ${err?.name}`);
  }

  let who;
  try { who = JSON.parse(Buffer.from(answer.id_token.split('.')[1], 'base64url').toString('utf8')); } catch { throw stop('failed', 'unreadable ID token'); }
  if (!ISSUERS.has(who.iss) || who.aud !== google.id || !(who.exp * 1000 > now) || !same(who.nonce, nonce)) {
    throw stop('failed', 'the ID token is not for this sign-in');
  }
  const email = normalizeEmail(who.email);
  if (who.email_verified !== true || !email || !google.allowed.has(email)) throw stop('refused', 'not on the list');
  return email;
}
