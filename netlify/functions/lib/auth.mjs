// Personal sign-in for /admin/: email and password, then a session cookie.
// Google sign-in (lib/google.mjs) ends in the same accounts and sessions.
//
// - Passwords: scrypt hashes. Nobody can read one back, us included.
// - Accounts are made from a setup link that works once and expires in 7 days
//   (db/admin-invite.mjs). The same kind of link resets a forgotten password.
// - Sessions: a random token in an HttpOnly, SameSite=Strict cookie; the
//   database keeps only its sha256. They last 30 days or until sign-out.
// - Five wrong passwords lock the account for 15 minutes.
import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { hashToken, normalizeEmail } from './subscribers.mjs';

const scryptAsync = promisify(scrypt);
export const COOKIE = '__Secure-hyphi-admin';
export const SESSION_DAYS = 30;
export const INVITE_DAYS = 7;
export const MAX_FAILS = 5;
export const LOCK_MINUTES = 15;
export const MIN_PASSWORD = 12;

const N = 2 ** 15, r = 8, p = 3, LEN = 32, MEM = 64 * 1024 * 1024;

export async function hashPassword(password) {
  const salt = randomBytes(16);
  const key = await scryptAsync(String(password).normalize('NFKC'), salt, LEN, { N, r, p, maxmem: MEM });
  return `scrypt$${N}$${r}$${p}$${salt.toString('base64')}$${key.toString('base64')}`;
}

export async function checkPassword(password, stored) {
  const [kind, n, rr, pp, salt, key] = String(stored).split('$');
  if (kind !== 'scrypt') return false;
  const want = Buffer.from(key, 'base64');
  const got = await scryptAsync(String(password).normalize('NFKC'), Buffer.from(salt, 'base64'), want.length,
    { N: Number(n), r: Number(rr), p: Number(pp), maxmem: MEM });
  return timingSafeEqual(got, want);
}

// Checked when the email is unknown, so a wrong email takes as long as a wrong password.
let dummy;
const dummyHash = () => (dummy ??= hashPassword(randomBytes(16).toString('hex')));

/** An account made by Google sign-in. No password opens it until a setup link sets one. */
const NO_PASSWORD = 'none';

const fail = (message, status) => Object.assign(new Error(message), { status });
const newToken = () => randomBytes(32).toString('base64url');

export function sessionCookie(token, maxAge = SESSION_DAYS * 86400) {
  return `${COOKIE}=${token}; Path=/api/admin; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=Strict`;
}

export function readCookie(header) {
  for (const part of String(header ?? '').split(';')) {
    const i = part.indexOf('=');
    if (part.slice(0, i).trim() === COOKIE) return part.slice(i + 1).trim();
  }
  return null;
}

/** Browsers send Origin with every POST; it must be this site. */
export function sameOrigin(req) {
  try { return new URL(req.headers.get('origin')).host === new URL(req.url).host; } catch { return false; }
}

async function startSession(db, userId) {
  const token = newToken();
  await db.transaction([
    ['DELETE FROM admin_sessions WHERE expires_at < now()', []],
    [`INSERT INTO admin_sessions (token_hash, user_id, expires_at)
      VALUES (decode($1, 'hex'), $2, now() + make_interval(days => $3))`, [hashToken(token), userId, SESSION_DAYS]],
    ['UPDATE admin_users SET failed_logins = 0, locked_until = NULL, last_login_at = now() WHERE id = $1', [userId]],
  ]);
  return token;
}

const REFUSED = `Wrong email or password. After ${MAX_FAILS} wrong tries, sign-in rests for ${LOCK_MINUTES} minutes.`;

/**
 * Returns { token, email } or throws an error with a status and a message for the page.
 * Every try is counted before the password is checked, so tries sent at the
 * same moment can't slip past the limit. A good password clears the count. The
 * answer is the same for an unknown email, a wrong password and a locked account.
 */
export async function signIn(db, { email, password }) {
  const addr = normalizeEmail(email);
  const [user] = addr ? await db.query(
    `UPDATE admin_users SET
       locked_until = CASE WHEN failed_logins + 1 >= $2 THEN now() + make_interval(mins => $3) END,
       failed_logins = CASE WHEN failed_logins + 1 >= $2 THEN 0 ELSE failed_logins + 1 END
     WHERE email = $1 AND (locked_until IS NULL OR locked_until <= now())
     RETURNING id, email, password_hash`, [addr, MAX_FAILS, LOCK_MINUTES]) : [];
  const stored = user && user.password_hash !== NO_PASSWORD ? user.password_hash : await dummyHash();
  const ok = await checkPassword(password ?? '', stored);
  if (!user || !ok) throw fail(REFUSED, 401);
  return { token: await startSession(db, user.id), email: user.email };
}

/**
 * Start a session for an address that Google has verified and ADMIN_EMAILS allows.
 * The same address is the same account, whichever way they sign in.
 */
export async function signInVerified(db, email) {
  const [user] = await db.query(
    `INSERT INTO admin_users (email, password_hash) VALUES ($1::citext, $2)
     ON CONFLICT (email) DO UPDATE SET email = admin_users.email RETURNING id, email`, [email, NO_PASSWORD]);
  return { token: await startSession(db, user.id), email: user.email };
}

/** The signed-in person, or null. */
export async function currentUser(db, token) {
  if (!token) return null;
  const [user] = await db.query(
    `SELECT u.id, u.email FROM admin_sessions s JOIN admin_users u ON u.id = s.user_id
     WHERE s.token_hash = decode($1, 'hex') AND s.expires_at > now()`, [hashToken(token)]);
  return user ?? null;
}

export async function signOut(db, token) {
  if (token) await db.query(`DELETE FROM admin_sessions WHERE token_hash = decode($1, 'hex')`, [hashToken(token)]);
}

/** Make a setup link token. Only its hash is stored. */
export async function createInvite(db) {
  const token = newToken();
  await db.query(`INSERT INTO admin_invites (token_hash, expires_at) VALUES (decode($1, 'hex'), now() + make_interval(days => $2))`,
    [hashToken(token), INVITE_DAYS]);
  return token;
}

/** Use a setup link: make the account, or set a new password for it and end its other sessions. */
export async function useInvite(db, { token, email, password }) {
  const addr = normalizeEmail(email);
  if (!addr) throw fail('Enter a valid email address.', 400);
  if (String(password ?? '').length < MIN_PASSWORD) throw fail(`Use at least ${MIN_PASSWORD} characters for the password.`, 400);
  if (String(password).length > 200) throw fail('That password is too long.', 400);
  const hash = await hashPassword(password);
  // One statement: the link is spent only if it is still good, and only one caller can win it.
  const [user] = await db.query(
    `WITH inv AS (
       UPDATE admin_invites SET used_at = now()
       WHERE token_hash = decode($1, 'hex') AND used_at IS NULL AND expires_at > now() RETURNING 1)
     INSERT INTO admin_users (email, password_hash) SELECT $2::citext, $3 FROM inv
     ON CONFLICT (email) DO UPDATE SET password_hash = EXCLUDED.password_hash, failed_logins = 0, locked_until = NULL
     RETURNING id, email`, [hashToken(token ?? ''), addr, hash]);
  if (!user) throw fail('This setup link was already used or has expired. Make a new one.', 410);
  await db.query('DELETE FROM admin_sessions WHERE user_id = $1', [user.id]);
  return { token: await startSession(db, user.id), email: user.email };
}
