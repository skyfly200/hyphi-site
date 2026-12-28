// Neon Postgres over Neon's HTTP SQL endpoint, with plain fetch.
//
// The site has no build step and no npm dependencies, so this speaks the same
// protocol as @neondatabase/serverless's `neon()` HTTP mode (v1.2): POST JSON
// to https://api.<region host>/sql with the connection string in a header.
// One query per call, or a batch that runs as one transaction.
//
//   const db = createDb(process.env.DATABASE_URL);
//   const rows = await db.query('SELECT * FROM orders WHERE id = $1', [id]);
//   const [a, b] = await db.transaction([[sqlA, paramsA], [sqlB, paramsB]]);
//
// Values come back as text and are parsed here by Postgres type id: integers
// and booleans become JS values, json/jsonb are parsed, bigint ids stay as
// Number when safe, timestamps stay ISO-ish strings.

export class DbError extends Error {
  constructor(message, fields = {}) { super(message); this.name = 'DbError'; Object.assign(this, fields); }
}

/** https://api.<host minus its first label>/sql, like the official driver. */
export function sqlEndpoint(url) {
  const u = new URL(url.replace(/^postgres(ql)?:/, 'http:'));
  return `https://${u.hostname.replace(/^[^.]+\./, 'api.')}/sql`;
}

const INT = new Set([20, 21, 23, 26]);           // int8 int2 int4 oid
const FLOAT = new Set([700, 701]);
const JSONT = new Set([114, 3802]);
const ARRAY_TEXT = new Set([1009, 1015]);         // text[] varchar[]

export function parseValue(v, typeId) {
  if (v === null) return null;
  if (INT.has(typeId)) { const n = Number(v); return Number.isSafeInteger(n) ? n : v; }
  if (FLOAT.has(typeId)) return Number(v);
  if (typeId === 16) return v === 't' || v === 'true';
  if (JSONT.has(typeId)) return JSON.parse(v);
  if (ARRAY_TEXT.has(typeId)) return parseTextArray(v);
  return v;
}

/** Postgres text[] literal -> string[] ({a,"b c",NULL}). */
export function parseTextArray(s) {
  if (s === '{}') return [];
  const out = []; let i = 1; let cur = ''; let quoted = false; let wasQuoted = false;
  for (; i < s.length - 1; i++) {
    const c = s[i];
    if (quoted) {
      if (c === '\\') { cur += s[++i]; continue; }
      if (c === '"') { quoted = false; continue; }
      cur += c; continue;
    }
    if (c === '"') { quoted = true; wasQuoted = true; continue; }
    if (c === ',') { out.push(!wasQuoted && cur === 'NULL' ? null : cur); cur = ''; wasQuoted = false; continue; }
    cur += c;
  }
  out.push(!wasQuoted && cur === 'NULL' ? null : cur);
  return out;
}

export function toRows(result) {
  const names = result.fields.map(f => f.name);
  const types = result.fields.map(f => f.dataTypeID);
  return result.rows.map(r => Object.fromEntries(r.map((v, i) => [names[i], parseValue(v, types[i])])));
}

/** JS value -> what Neon expects in params (strings, or null). */
export function prepareParam(v) {
  if (v === null || v === undefined) return null;
  if (v instanceof Date) return v.toISOString();
  if (Array.isArray(v)) return `{${v.map(x => x === null ? 'NULL' : `"${String(x).replace(/["\\]/g, m => '\\' + m)}"`).join(',')}}`;
  if (typeof v === 'object') return JSON.stringify(v);
  return String(v);
}

/**
 * @param {string} url   DATABASE_URL (Neon, pooled or direct)
 * @param {object} [opt] { fetch, execute } — `execute(body, headers)` lets tests
 *                       swap the transport for a local Postgres.
 */
export function createDb(url, opt = {}) {
  if (!url) throw new DbError('DATABASE_URL is not set');
  const doFetch = opt.fetch ?? globalThis.fetch;
  const execute = opt.execute ?? (async (body, extraHeaders = {}) => {
    const res = await doFetch(sqlEndpoint(url), {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'Neon-Connection-String': url,
        'Neon-Raw-Text-Output': 'true',
        'Neon-Array-Mode': 'true',
        ...extraHeaders,
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(10_000),
    });
    if (res.ok) return res.json();
    if (res.status === 400) {
      const e = await res.json().catch(() => ({}));
      throw new DbError(e.message ?? 'Query failed', { code: e.code, detail: e.detail, constraint: e.constraint });
    }
    throw new DbError(`Database HTTP ${res.status}: ${(await res.text().catch(() => '')).slice(0, 200)}`, { status: res.status });
  });

  const prep = (query, params = []) => ({ query, params: params.map(prepareParam) });

  return {
    async query(query, params) {
      return toRows(await execute(prep(query, params)));
    },
    /** Run several statements as one transaction. Returns an array of row arrays. */
    async transaction(statements) {
      const body = { queries: statements.map(([q, p]) => prep(q, p)) };
      const out = await execute(body, { 'Neon-Batch-Isolation-Level': 'ReadCommitted' });
      if (!Array.isArray(out?.results)) throw new DbError('Unexpected batch result');
      return out.results.map(toRows);
    },
  };
}

let shared;
/** One client per function instance, from DATABASE_URL. Throws if unset. */
export function db() {
  shared ??= createDb(process.env.DATABASE_URL);
  return shared;
}
/** For tests. */
export function setDb(d) { shared = d; }

/** Split a SQL file on semicolons outside quotes, comments and $$ bodies. */
export function splitSql(sql) {
  const out = []; let cur = ''; let i = 0; let mode = null;
  while (i < sql.length) {
    const c = sql[i], two = sql.slice(i, i + 2);
    if (!mode && two === '--') { const nl = sql.indexOf('\n', i); i = nl < 0 ? sql.length : nl; continue; }
    if (!mode && two === '$$') { mode = '$$'; cur += two; i += 2; continue; }
    if (mode === '$$' && two === '$$') { mode = null; cur += two; i += 2; continue; }
    if (!mode && c === "'") mode = "'"; else if (mode === "'" && c === "'") mode = null;
    if (!mode && c === ';') { if (cur.trim()) out.push(cur.trim()); cur = ''; i++; continue; }
    cur += c; i++;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}
