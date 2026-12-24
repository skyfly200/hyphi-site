// The print queue in Neon. Rules: print/plan.mjs. Recipes: print/recipes.mjs.
//
// Nothing here talks to a printer. The queue is brought up to date (syncQueue)
// whenever someone opens it: the admin page or the helper on the PC. So orders,
// refunds and webhooks need no code of their own for printing.
import { randomBytes } from 'node:crypto';
import { hashToken } from './subscribers.mjs';
import { VIEWS } from './orders.mjs';
import { ACTIONS, allowed, canonical, jobsFor, labels, printFiles, settleHolds, testJob } from '../../../print/plan.mjs';
import { COLORS, MATERIALS } from '../../../print/recipes.mjs';

export const SLICE_TRIES = 2;
export const CLAIM_MINUTES = 20;    // a job the helper took and never answered goes back in line
const fail = (message, status = 400) => Object.assign(new Error(message), { status });

const COLS = `j.id, j.order_item_id, j.piece, j.part, j.product_slug, j.title, j.spec, j.printer, j.color, j.material, j.plate,
  j.state, j.hold, j.priority, j.slice_tries, j.print_tries, j.seconds, j.grams::float8 AS grams, j.sliced, j.error,
  j.started_at, j.finished_at, j.created_at, j.updated_at`;
const FILAMENTS = `SELECT id, color, name, material, grams_left::float8 AS grams_left, slot FROM print_filaments ORDER BY slot NULLS LAST, name, id`;

/** An order line as the recipes read it. What was charged for wins over the saved design. */
const choicesOf = (row) => ({ slug: row.slug, name: row.name, choices: { ...row.settings, ...row.config } });

async function addJobs(db, item) {
  const jobs = jobsFor(choicesOf(item));
  const rows = Array.from({ length: item.quantity }, (_, n) => jobs.map(j => ({ ...j, piece: n + 1 }))).flat();
  await db.query(
    `INSERT INTO print_jobs (order_item_id, piece, part, product_slug, title, spec, printer, color, material, plate, seconds, grams, state, hold)
     SELECT $1, x.piece, x.part, $2, x.title, x.spec, x.printer, x.color, x.material, x.plate, x.seconds, x.grams,
            CASE WHEN x.part = 'none' THEN 'held' ELSE 'queued' END, CASE WHEN x.part = 'none' THEN 'no-file' END
     FROM jsonb_to_recordset($3::jsonb) AS x(piece int, part text, title text, spec jsonb, printer text, color text, material text,
       plate text, seconds int, grams numeric)
     ON CONFLICT (order_item_id, piece, part) DO NOTHING`, [item.id, item.slug, JSON.stringify(rows)]);
}

/**
 * Bring the queue in line with the orders. Safe to run at any time and twice at once.
 * live: with a live Stripe key only real orders print; in test mode only test orders do.
 */
export async function syncQueue(db, { live = false } = {}) {
  // Orders that no longer wait for a print: refunded, cancelled, or packed from stock.
  await db.query(
    `UPDATE print_jobs j SET state = 'cancelled', hold = NULL, finished_at = now() FROM order_items i JOIN orders o ON o.id = i.order_id
     WHERE i.id = j.order_item_id AND o.status <> 'paid' AND j.state IN ('held', 'queued', 'slicing', 'ready', 'failed')`);
  await db.query(
    `UPDATE print_jobs SET state = 'queued', claimed_at = NULL WHERE state = 'slicing' AND claimed_at < now() - make_interval(mins => $1)`, [CLAIM_MINUTES]);

  // An order line that waited for a print file and has one now: its placeholder makes way.
  const waiting = await db.query(
    `SELECT j.id, i.product_slug AS slug, i.product_name AS name, i.config, d.settings FROM print_jobs j
     JOIN order_items i ON i.id = j.order_item_id LEFT JOIN designs d ON d.id = i.design_id
     WHERE j.part = 'none' AND j.state = 'held' AND j.hold = 'no-file'`);
  for (const w of waiting.filter(x => jobsFor(choicesOf(x))[0].part !== 'none')) await db.query('DELETE FROM print_jobs WHERE id = $1', [w.id]);
  const items = await db.query(
    `SELECT i.id, i.product_slug AS slug, i.product_name AS name, i.quantity, i.config, d.settings
     FROM order_items i JOIN orders o ON o.id = i.order_id LEFT JOIN designs d ON d.id = i.design_id
     WHERE ${VIEWS.pack} AND o.livemode = $1 AND NOT EXISTS (SELECT 1 FROM print_jobs j WHERE j.order_item_id = i.id)
     ORDER BY o.paid_at, i.id LIMIT 50`, [!!live]);
  for (const i of items) await addJobs(db, i);

  const open = await db.query(
    `SELECT ${COLS}, i.product_slug AS slug, i.product_name AS name, i.config, d.settings FROM print_jobs j
     LEFT JOIN order_items i ON i.id = j.order_item_id LEFT JOIN designs d ON d.id = i.design_id
     WHERE j.state IN ('held', 'queued', 'slicing', 'ready', 'printing')`);
  // A changed recipe reaches the jobs that nobody has started.
  for (const j of open) {
    if (j.order_item_id == null || j.part === 'none' || !['held', 'queued', 'ready'].includes(j.state)) continue;
    const now = jobsFor(choicesOf(j)).find(x => x.part === j.part);
    if (!now || canonical(now.spec) === canonical(j.spec)) continue;
    const [row] = await db.query(
      `UPDATE print_jobs SET spec = $2, color = $3, material = $4, plate = $5, seconds = $6, grams = $7, sliced = NULL, slice_tries = 0,
         state = CASE WHEN state = 'ready' THEN 'queued' ELSE state END
       WHERE id = $1 AND state = $8 RETURNING state`, [j.id, now.spec, now.color, now.material, now.plate, now.seconds, now.grams, j.state]);
    if (row) Object.assign(j, now, { sliced: null, state: row.state });
  }
  const approved = new Set((await db.query('SELECT sha256 FROM print_files')).map(r => r.sha256));
  for (const c of settleHolds(open, { approved, filaments: await db.query(FILAMENTS) })) {
    const was = open.find(j => j.id === c.id);
    await db.query(`UPDATE print_jobs SET state = $2, hold = $3 WHERE id = $1 AND state = $4 AND hold IS NOT DISTINCT FROM $5`,
      [c.id, c.state, c.hold, was.state, was.hold]);
  }
}

/** Everything the Print tab shows. */
export async function printQueue(db, opts) {
  await syncQueue(db, opts);
  const jobs = await db.query(
    `SELECT ${COLS}, o.id AS order_id, o.livemode, i.quantity, i.product_name AS product FROM print_jobs j
     LEFT JOIN order_items i ON i.id = j.order_item_id LEFT JOIN orders o ON o.id = i.order_id
     WHERE j.state NOT IN ('done', 'cancelled')
        OR j.id IN (SELECT id FROM print_jobs WHERE state IN ('done', 'cancelled') ORDER BY updated_at DESC LIMIT 40)
     ORDER BY j.priority DESC, j.id`);
  const files = await db.query('SELECT sha256, approved_at FROM print_files');
  const [helper] = await db.query('SELECT created_at, last_seen_at FROM print_helpers ORDER BY created_at DESC LIMIT 1');
  const ok = new Map(files.map(f => [f.sha256, f.approved_at]));
  return {
    jobs: jobs.map(({ spec, ...j }) => ({ ...j, file: spec.file?.name ?? null })),
    parts: printFiles().map(p => ({ ...p, files: p.files.map(f => ({ ...f, approved: ok.get(f.sha256) ?? null })) })),
    filaments: await db.query(FILAMENTS), helper: helper ?? null, labels: labels(),
  };
}

/** Jobs to do something about, for the number on the tab. */
export async function printCount(db) {
  try {
    return (await db.query(`SELECT count(*)::int AS n FROM print_jobs WHERE state IN ('ready', 'failed')`))[0].n;
  } catch (err) {
    if (err.code === '42P01') return 0;   // migration 010 has not run: the orders must still show
    throw err;
  }
}

/** A button on a job. Throws 409 when the job has moved on since the page was drawn. */
export async function act(db, id, action, { reason } = {}) {
  const [j] = await db.query(`SELECT ${COLS} FROM print_jobs j WHERE j.id = $1`, [id]);
  if (!j) throw fail('No such print', 404);
  if (!allowed(j, action)) throw fail('This print has moved on. The list is up to date now.', 409);
  const a = ACTIONS[action], to = a.to(j), text = reason ? String(reason).trim().slice(0, 300) || null : null;
  const [row] = await db.query(
    `UPDATE print_jobs SET state = $3, hold = CASE WHEN $3 <> 'held' THEN NULL WHEN $4 = 'hold' THEN 'manual' ELSE hold END,
       priority = CASE WHEN $4 = 'first' THEN (SELECT max(priority) + 1 FROM print_jobs) ELSE priority END,
       print_tries = print_tries + CASE WHEN $4 = 'fail' THEN 1 ELSE 0 END,
       slice_tries = CASE WHEN $4 IN ('again', 'reslice') THEN 0 ELSE slice_tries END,
       sliced = CASE WHEN $5 THEN NULL ELSE sliced END,
       error = CASE WHEN $4 = 'fail' THEN $6 WHEN $4 IN ('hold', 'first') THEN error END,
       started_at = CASE WHEN $4 = 'start' THEN now() WHEN $4 IN ('again', 'reslice') THEN NULL ELSE started_at END,
       finished_at = CASE WHEN $3 IN ('done', 'failed', 'cancelled') THEN now() END
     WHERE id = $1 AND state = $2 RETURNING id, state, hold`, [id, j.state, to, action, !!a.drop, text]);
  if (!row) throw fail('This print has moved on. The list is up to date now.', 409);
  // The roll in the printer first, then the fullest.
  if (a.uses && j.grams) {
    await db.query(
      `UPDATE print_filaments SET grams_left = greatest(0, grams_left - $3::numeric) WHERE id = (
         SELECT id FROM print_filaments WHERE color = $1 AND material = $2 ORDER BY slot NULLS LAST, grams_left DESC LIMIT 1)`, [j.color, j.material, j.grams]);
  }
  return row;
}

/** Put a try-out print in the queue. It needs no approval: it is how a file earns one. */
export async function addTest(db, { slug, part, whole = false }) {
  const j = testJob(String(slug), String(part), !!whole);
  if (!j) throw fail('No such part');
  const [row] = await db.query(
    `INSERT INTO print_jobs (part, product_slug, title, spec, printer, color, material, plate, seconds, grams, priority)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, (SELECT COALESCE(max(priority), 0) + 1 FROM print_jobs)) RETURNING id`,
    [j.part, slug, j.title, j.spec, j.printer, j.color, j.material, j.plate, j.seconds, j.grams]);
  return row;
}

/** Say a design file is good to sell, or take that back. */
export async function approveFile(db, { sha256, approved }) {
  const file = printFiles().flatMap(p => p.files).find(f => f.sha256 === sha256);
  if (!file) throw fail('That file is not in the print recipes');
  if (approved) await db.query('INSERT INTO print_files (sha256, name) VALUES ($1, $2) ON CONFLICT DO NOTHING', [sha256, file.name]);
  else {
    await db.query('DELETE FROM print_files WHERE sha256 = $1', [sha256]);
    await db.query(`UPDATE print_jobs SET state = 'held', hold = 'test' WHERE state IN ('queued', 'ready') AND order_item_id IS NOT NULL
                    AND spec->'file'->>'sha256' = $1`, [sha256]);
  }
}

/** Add, change or remove a roll. */
export async function saveFilament(db, { id, color, name, material, grams, slot, remove }) {
  const rollId = id == null ? null : Number(id);
  if (rollId !== null && !Number.isSafeInteger(rollId)) throw fail('No such roll', 404);
  if (remove) return db.query('DELETE FROM print_filaments WHERE id = $1', [rollId]);
  const left = Number(grams), at = slot == null || slot === '' ? null : Number(slot), label = String(name ?? '').trim().slice(0, 80);
  if (!Object.hasOwn(COLORS, String(color)) || !Object.hasOwn(MATERIALS, String(material))) throw fail('Pick a color and a material');
  if (grams === '' || grams == null || !(left >= 0 && left <= 10000)) throw fail('Grams left must be from 0 to 10000');
  if (at !== null && ![1, 2, 3, 4].includes(at)) throw fail('The slot must be 1 to 4');
  const save = rollId === null
    ? ['INSERT INTO print_filaments (color, name, material, grams_left, slot) VALUES ($1, $2, $3, $4, $5)', [color, label || COLORS[color].name, material, left, at]]
    : ['UPDATE print_filaments SET color = $1, name = $2, material = $3, grams_left = $4, slot = $5 WHERE id = $6', [color, label || COLORS[color].name, material, left, at, rollId]];
  // A slot holds one roll: the new one pushes the old one out.
  await db.transaction([['UPDATE print_filaments SET slot = NULL WHERE slot = $1::int AND id IS DISTINCT FROM $2::bigint', [at, rollId]], save]);
}

// ── The helper on the PC ────────────────────────────────────────────────────

/** A new key. The old one stops working. The key itself is shown once and never stored. */
export async function newHelperKey(db) {
  const key = `hph_${randomBytes(24).toString('base64url')}`;
  await db.transaction([['DELETE FROM print_helpers', []], [`INSERT INTO print_helpers (token_hash) VALUES (decode($1, 'hex'))`, [hashToken(key)]]]);
  return key;
}

export async function helperOk(db, key) {
  if (!key) return false;
  return (await db.query(`UPDATE print_helpers SET last_seen_at = now() WHERE token_hash = decode($1, 'hex') RETURNING 1 AS ok`, [hashToken(key)])).length === 1;
}

/** The next file to slice, and the sliced files the PC should have. */
export async function helperNext(db, opts) {
  await syncQueue(db, opts);
  const [claimed] = await db.query(
    `UPDATE print_jobs SET state = 'slicing', claimed_at = now(), slice_tries = slice_tries + 1, error = NULL
     WHERE id = (SELECT id FROM print_jobs WHERE state = 'queued' ORDER BY priority DESC, id LIMIT 1 FOR UPDATE SKIP LOCKED)
     RETURNING id, title, color, plate, spec`);
  const keep = await db.query(`SELECT id, title, color, plate, state, seconds, sliced->>'sha256' AS sha256 FROM print_jobs
                               WHERE sliced IS NOT NULL AND state IN ('ready', 'printing', 'failed', 'held') ORDER BY priority DESC, id`);
  return { job: claimed ?? null, keep, labels: labels() };
}

export async function helperSliced(db, id, r) {
  const n = (v) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : null);
  const seconds = n(r.seconds), grams = n(r.grams);
  if (!/^[0-9a-f]{64}$/.test(String(r.sha256)) || !seconds || !grams) throw fail('Incomplete result');
  const sliced = { sha256: r.sha256, layers: n(r.layers), slicer: String(r.slicer ?? '').slice(0, 60), warnings: (Array.isArray(r.warnings) ? r.warnings : []).slice(0, 10).map(w => String(w).slice(0, 120)) };
  const rows = await db.query(
    `UPDATE print_jobs SET state = 'ready', claimed_at = NULL, sliced = $2, seconds = $3::int, grams = $4::numeric WHERE id = $1 AND state = 'slicing' RETURNING id`,
    [id, sliced, Math.round(seconds), grams]);
  return rows.length === 1;
}

/** Slicing went wrong: once more, then it waits for a person. */
export async function helperFailed(db, id, error) {
  const [row] = await db.query(
    `UPDATE print_jobs SET state = CASE WHEN slice_tries >= $3::int THEN 'failed' ELSE 'queued' END, claimed_at = NULL, error = $2
     WHERE id = $1 AND state = 'slicing' RETURNING state`, [id, String(error ?? 'Slicing failed').slice(0, 500), SLICE_TRIES]);
  return row?.state ?? null;
}

/** The sliced file is no longer on the PC. */
export async function helperLost(db, id) {
  const rows = await db.query(`UPDATE print_jobs SET state = 'queued', sliced = NULL, slice_tries = 0 WHERE id = $1 AND state = 'ready' RETURNING id`, [id]);
  return rows.length === 1;
}

/** /api/admin/print... Returns a plain object, or null when the path is something else. */
export async function printRoute(method, path, body, { db, live }) {
  if (method === 'GET') return path === 'print' ? printQueue(db, { live }) : null;
  const m = path.match(/^print\/jobs\/(\d{1,15})\/([a-z]+)$/);
  if (m) return act(db, Number(m[1]), m[2], body);
  switch (path) {
    case 'print/test': return addTest(db, body);
    case 'print/files': await approveFile(db, body); return { ok: true };
    case 'print/filaments': await saveFilament(db, body); return { ok: true };
    case 'print/key': return { key: await newHelperKey(db) };
    default: return null;
  }
}
