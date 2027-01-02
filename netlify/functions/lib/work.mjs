// The Work tab: the facts that print/batch.mjs turns into batches across orders,
// and the two things a person writes down there: a finished step, and how long it takes.
import { VIEWS, listOrders } from './orders.mjs';
import { printQueue } from './print.mjs';
import { allSteps } from '../../../print/batch.mjs';

const fail = (message, status = 400) => Object.assign(new Error(message), { status });
const stepOf = (id) => allSteps().find(s => s.id === id) ?? null;

async function workFacts(db, { live }) {
  const { jobs, filaments, labels } = await printQueue(db, { live });
  const items = await db.query(
    `SELECT i.id, i.order_id, i.product_slug AS slug, i.product_name AS name, i.quantity, COALESCE(d.settings, '{}'::jsonb) || COALESCE(i.config, '{}'::jsonb) AS choices
     FROM order_items i JOIN orders o ON o.id = i.order_id LEFT JOIN designs d ON d.id = i.design_id
     WHERE ${VIEWS.pack} AND o.livemode = $1 ORDER BY o.paid_at, i.id`, [!!live]);
  const ids = items.map(i => i.id);
  const [printed, done, times] = [
    await db.query(`SELECT order_item_id AS item, piece, part FROM print_jobs WHERE state = 'done' AND order_item_id = ANY($1::bigint[])`, [ids]),
    await db.query('SELECT order_item_id AS item, piece, step FROM work_steps WHERE order_item_id = ANY($1::bigint[])', [ids]),
    await db.query('SELECT step, minutes::float8 AS minutes FROM work_times'),
  ];
  const orders = (await Promise.all(['pack', 'packed'].map(view => listOrders(db, { view })))).flat().filter(o => o.livemode === !!live);
  return { jobs, filaments, labels, items, printed, done, times: Object.fromEntries(times.map(t => [t.step, t.minutes])), orders };
}

/** pieces: [{ item, piece }]. done: false takes it back. */
async function markSteps(db, { step, pieces, done = true }) {
  if (!stepOf(step)) throw fail('No such step');
  const list = Array.isArray(pieces) ? pieces.slice(0, 500).map(p => ({ item: Number(p?.item), piece: Number(p?.piece) })) : [];
  if (!list.length || list.some(p => !Number.isSafeInteger(p.item) || !Number.isSafeInteger(p.piece))) throw fail('Pick the pieces');
  const from = `jsonb_to_recordset($2::jsonb) AS x(item bigint, piece int)`;
  const rows = done
    ? await db.query(`INSERT INTO work_steps (order_item_id, piece, step) SELECT i.id, x.piece, $1 FROM ${from} JOIN order_items i ON i.id = x.item AND x.piece BETWEEN 1 AND i.quantity
                      ON CONFLICT DO NOTHING RETURNING 1 AS ok`, [step, JSON.stringify(list)])
    : await db.query(`DELETE FROM work_steps w USING ${from} WHERE w.step = $1 AND w.order_item_id = x.item AND w.piece = x.piece RETURNING 1 AS ok`, [step, JSON.stringify(list)]);
  return { changed: rows.length };
}

/** Minutes for one piece. Empty means not known. */
async function setTime(db, { step, minutes }) {
  if (!stepOf(step)) throw fail('No such step');
  if (minutes == null || minutes === '') { await db.query('DELETE FROM work_times WHERE step = $1', [step]); return { ok: true }; }
  const n = Number(minutes);
  if (!(n >= 0.1 && n <= 600)) throw fail('Minutes must be from 0.1 to 600');
  await db.query('INSERT INTO work_times (step, minutes) VALUES ($1, $2) ON CONFLICT (step) DO UPDATE SET minutes = EXCLUDED.minutes, updated_at = now()', [step, n]);
  return { ok: true };
}

/** /api/admin/work... Returns a plain object, or null when the path is something else. */
export async function workRoute(method, path, body, { db, live }) {
  if (method === 'GET') return path === 'work' ? workFacts(db, { live }) : null;
  if (path === 'work/steps') return markSteps(db, body);
  if (path === 'work/times') return setTime(db, body);
  return null;
}
