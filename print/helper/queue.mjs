// The plates that wait for the one printer, kept on this PC, and what the
// printer's reports mean for them. Nothing here starts a print: each start is
// its own yes, in hyphi-print.
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { mqtt as openMqtt } from './lan.mjs';

const BUSY = ['PREPARE', 'SLICING', 'RUNNING', 'PAUSE'];
const hash = (data) => createHash('sha256').update(data).digest('hex');

export function load(dir) {
  let text;
  try { text = readFileSync(join(dir, 'queue.json'), 'utf8'); } catch (e) {
    if (e.code === 'ENOENT') return { next: 1, bed: null, items: [] };
    throw e;
  }
  try { return JSON.parse(text); } catch { throw new Error(`The queue file is damaged: ${join(dir, 'queue.json')}`); }
}
/** Written whole and then renamed, so a stop in the middle leaves the old queue. */
export function save(dir, queue) {
  mkdirSync(dir, { recursive: true });
  const path = join(dir, 'queue.json'), temp = `${path}.${process.pid}`;
  writeFileSync(temp, JSON.stringify(queue, null, 2));
  renameSync(temp, path);
}
export const plateFile = (dir, item) => join(dir, `plate-${item.id}.gcode.3mf`);
/** The name on the printer carries the queue number, so a report can be matched to its plate. */
export const jobName = (item) => `q${item.id}_${item.name}`;
export const find = (queue, id) => {
  const item = queue.items.find(i => i.id === Number(String(id).replace(/^q/i, '')));
  if (!item) throw new Error(`There is no plate "${id}" in the queue.`);
  return item;
};

/** Keeps its own copy of the file: what waits is what was looked at, even if the model is sliced again. */
export function add(dir, data, file, name, { slots, anyColor = false, priority = false }) {
  if (file.modelId !== 'N1' || !/A1 mini/i.test(file.machine)) throw new Error(`The file is for "${file.machine || 'an unknown printer'}", not the A1 Mini.`);
  if (file.outside) throw new Error('A part sits outside the plate.');
  if (slots.length !== file.filaments.length) throw new Error(`The file uses ${file.filaments.length} filament(s). Give one --slot for each.`);
  const queue = load(dir);
  const item = { id: queue.next++, name, slots, anyColor, priority, seconds: file.seconds, grams: file.grams, bed: file.bedType, sha256: hash(data), state: 'waiting', attempt: 1, added: new Date().toISOString() };
  mkdirSync(dir, { recursive: true });
  writeFileSync(plateFile(dir, item), data);
  queue.items.push(item);
  save(dir, queue);
  return item;
}

/** Priority first. Then the plate surface that is on the printer, so it is changed less. Then the oldest. */
export function waiting(queue) {
  return queue.items.filter(i => i.state === 'waiting')
    .sort((a, b) => b.priority - a.priority || (b.bed === queue.bed) - (a.bed === queue.bed) || a.id - b.id);
}

export function plateData(dir, item) {
  const data = readFileSync(plateFile(dir, item));
  if (hash(data) !== item.sha256) throw new Error(`The file for q${item.id} changed after it was added. Remove it and add it again.`);
  return data;
}

export function set(dir, id, state, more = {}) {
  const queue = load(dir), item = find(queue, id);
  Object.assign(item, more, { state });
  if (state === 'printing') queue.bed = item.bed;
  save(dir, queue);
  return item;
}

export function retry(dir, id) {
  const item = find(load(dir), id);
  if (item.state === 'waiting') return item;
  return set(dir, item.id, 'waiting', { attempt: item.attempt + 1, reason: undefined });
}

export function remove(dir, ids) {
  const queue = load(dir), gone = ids.map(id => find(queue, id));
  for (const item of gone) {
    if (item.state === 'printing') throw new Error(`q${item.id} is printing. Stop it on the printer first.`);
    rmSync(plateFile(dir, item), { force: true });
  }
  queue.items = queue.items.filter(i => !gone.includes(i));
  save(dir, queue);
  return gone.length;
}

/** What a report says about the plate the queue has on the printer. "unknown": a person must look. */
export function judge(item, state) {
  if (state.subtask_name !== jobName(item).replace('.gcode.3mf', '')) return BUSY.includes(state.gcode_state) ? 'other' : 'unknown';
  if (BUSY.includes(state.gcode_state)) return 'printing';
  return state.gcode_state === 'FINISH' ? 'done' : state.gcode_state === 'FAILED' ? 'failed' : 'unknown';
}

/**
 * Turns merged printer states into events: finished, failed, stopped, paused.
 * An event needs a change from a running print, so an old result is not said again.
 * The first report is marked `first`, to catch up on a print that ended unwatched.
 */
export function follower(onEvent) {
  let last;
  return (state) => {
    const now = state.gcode_state;
    if (!now || now === last) return;
    const was = last;
    last = now;
    const kind = { PAUSE: 'paused', FINISH: 'finished', FAILED: 'failed', IDLE: 'stopped' }[now];
    if (was === undefined) onEvent({ kind: kind ?? 'running', first: true, state: { ...state } });
    else if (kind && BUSY.includes(was)) onEvent({ kind, first: false, state: { ...state } });
  };
}

/**
 * Stays on the printer's reports and reconnects when the line drops. A quiet
 * printer is asked again first, and counted as gone only if it says nothing. `onState` gets the merged state and returns true to stop watching.
 * The first connection throws, so that a wrong code or address is said at once.
 */
export async function watch(printer, onState, { mqtt = openMqtt, quiet = 300_000, answer = 30_000, pause = 30_000, lost = () => {} } = {}) {
  const state = {}, all = { pushing: { sequence_id: '0', command: 'pushall' } };
  let connected = false, away = false;
  for (;;) {
    let link, timer, end, fail;
    const over = new Promise((done, no) => { end = done; fail = no; });
    over.catch(() => {});
    const beat = () => {
      clearTimeout(timer);
      timer = setTimeout(() => { link?.publish(all); timer = setTimeout(() => end(false), answer); }, quiet);
    };
    try {
      link = await mqtt(printer, (m) => {
        const p = m.print;
        if (!p || (p.command !== undefined && p.command !== 'push_status')) return;
        Object.assign(state, p);
        beat();
        try { if (state.gcode_state && onState(state)) end(true); } catch (e) { fail(e); }
      }, { onClose: () => end(false) });
      connected = true; away = false;
      link.publish(all);
      beat();
      if (await over) return;
    } catch (e) {
      // These do not get better by trying again.
      if (!connected || link || /certificate changed|not your printer|access code/.test(e.message)) throw e;
    } finally { clearTimeout(timer); link?.close(); }
    if (!away) { away = true; lost(state); }
    await new Promise(done => setTimeout(done, pause));
  }
}
