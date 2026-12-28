#!/usr/bin/env node
// One command for every agent: slice, check, send. Run it on the PC.
//
//   hyphi-print setup                          printer address and code (typed here, kept on this PC)
//   hyphi-print slice <model.stl|.3mf> [...]   make a checked .gcode.3mf, show time and grams
//   hyphi-print check <file> --slot 1          dry run: ask the printer, say what would be sent. Sends nothing
//   hyphi-print send  <file> --slot 1 --plate-clear
//   hyphi-print status                         what the printer is doing and what is loaded
//   hyphi-print queue add <file> --slot 1 [--priority]
//   hyphi-print queue                          the plates, in the order they would print
//   hyphi-print queue next                     dry run of the next plate
//   hyphi-print queue send --plate-clear       start the next plate (its own yes, like send)
//   hyphi-print queue done|retry|remove <n>    put the record right by hand
//   hyphi-print watch                          notices when a print finishes, fails or pauses
//   hyphi-print test-notice                    try the notices without a printer
//   hyphi-print match <project.3mf> <window.gcode.3mf>   command line against the Bambu Studio window
//   hyphi-print compare <window.gcode.3mf> <other.gcode.3mf>
//
// Add --json for output a program can read. Exit code 0 = good, 2 = the check said no, 1 = error.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { COLORS, PLATES, PRINTER, PRINTERS } from '../recipes.mjs';
import { configPath, STUDIO } from './run.mjs';
import { notify as showNotice } from './notify.mjs';
import * as queue from './queue.mjs';
import { run, sha256, sliceJob } from './slice.mjs';
import { compareSliced, readSliced } from './sliced.mjs';
import { parseSlot, preflight, printerName, readPrinter, send, slotName, startCommand, trayAt } from './printer.mjs';

export const printerConfigPath = () => process.env.HYPHI_PRINTER_CONFIG ?? join(dirname(configPath()), 'printer.json');
const readJson = (path) => { try { return JSON.parse(readFileSync(path, 'utf8')); } catch { return null; } };
const loadPrinter = () => {
  const c = readJson(printerConfigPath());
  if (!c?.ip || !c.serial || !c.code) throw new Error('No printer is set up. Run "hyphi-print setup" at the PC.');
  c.pins ??= {};
  return c;
};
const savePrinter = (c) => { mkdirSync(dirname(printerConfigPath()), { recursive: true }); writeFileSync(printerConfigPath(), JSON.stringify(c, null, 2), { mode: 0o600 }); };
const studioPath = (flag) => flag ?? readJson(configPath())?.studio ?? STUDIO;

/** A yes is for one file on one set of slots. */
export const confirmCode = (data, slots) => createHash('sha256').update(data).update(slots.join(',')).digest('hex').slice(0, 8);

export function sliceSpec(model, o) {
  const printer = PRINTERS[PRINTER];
  const plate = PLATES[o.plate ?? 'textured'];
  if (!plate) throw new Error(`There is no plate "${o.plate}". Use ${Object.keys(PLATES).join(', ')}.`);
  const color = o.color ?? 'white';
  const hex = COLORS[color.toLowerCase()]?.hex ?? (/^#[0-9a-f]{6}$/i.test(color) ? color.toUpperCase() : null);
  if (!hex) throw new Error(`There is no color "${color}". Use ${Object.keys(COLORS).join(', ')} or #RRGGBB.`);
  const material = (o.material ?? 'PLA').toUpperCase();
  return {
    file: { name: basename(model), sha256: sha256(readFileSync(model)) },
    machine: printer.machine, modelId: printer.modelId, nozzle: printer.nozzle, bed: printer.bed,
    bedType: plate.bedType, process: o.quality ?? '0.20mm Standard @BBL A1M', settings: {},
    material, filament: o.filament ?? `Generic ${material} @BBL A1M`, hex,
    arrange: o.arrange ?? /\.stl$/i.test(model),
  };
}

/** Slices a Bambu project with the settings saved inside it, as the window would. */
async function sliceProject(project, studio) {
  const dir = mkdtempSync(join(tmpdir(), 'hyphi-match-'));
  try {
    const r = await run(studio, ['--slice', '0', '--outputdir', dir, '--export-3mf', 'job.gcode.3mf', resolve(project)], dir, { timeout: 600_000, settle: 5000 });
    if (r.return_code !== 0) throw new Error(`Bambu Studio: ${r.error_string || `error ${r.return_code}`}`);
    return readFileSync(join(dir, 'job.gcode.3mf'));
  } finally { rmSync(dir, { recursive: true, force: true, maxRetries: 5 }); }
}

const minutes = (s) => `${Math.floor(s / 3600) ? `${Math.floor(s / 3600)} h ` : ''}${Math.round((s % 3600) / 60)} min`;

function showCompare(r) {
  const lines = [r.match ? 'MATCH: time and weight within 2%, same layers, printer, nozzle and plate.' : 'NO MATCH.'];
  for (const [k, [a, b]] of Object.entries(r.facts)) lines.push(`  ${k}: ${a} | ${b}`);
  for (const n of r.notes) lines.push(`  Note: ${n}`);
  lines.push(r.settings.length ? `  ${r.settings.length} settings differ (window | command line):` : '  All settings are the same.');
  for (const s of r.settings.slice(0, 40)) lines.push(`    ${s.key}: ${s.reference} | ${s.ours}`);
  return lines.join('\n');
}

const ask = (question, { hide = false } = {}) => new Promise((done) => {
  const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
  rl.question(question, (a) => { rl.close(); if (hide) process.stdout.write('\n'); done(a.trim()); });
  if (hide) rl._writeToOutput = () => {};
});

async function setup() {
  if (!process.stdin.isTTY) throw new Error('Setup needs a person at the keyboard.');
  const old = readJson(printerConfigPath()) ?? {};
  console.log('\nOn the printer screen: Settings. Turn on LAN Only Mode, then Developer Mode. The screen shows the IP address and access code.\n');
  const q = async (label, was, o) => (await ask(`${label}${was ? ` [${o?.hide ? 'keep' : was}]` : ''}: `, o)) || was || '';
  const c = {
    ip: await q('Printer IP address', old.ip),
    serial: (await q('Serial number (Settings, Device)', old.serial)).toUpperCase(),
    code: await q('Access code', old.code, { hide: true }),
    agentSend: /^y/i.test(await q('Let an agent start a print after you say yes in chat? y or n', old.agentSend ? 'y' : 'n')),
    notifyUrl: await q('Phone notices: an https address to post to, or off', old.notifyUrl ?? 'off'),
    pins: {},
  };
  if (c.notifyUrl === 'off') delete c.notifyUrl;
  else if (!/^https:\/\/\S+$/.test(c.notifyUrl)) throw new Error('The notice address must start with https://.');
  if (!net4.test(c.ip)) throw new Error('That is not an IP address.');
  if (!/^[\w-]+$/.test(c.serial) || !c.code) throw new Error('The serial number and access code are needed.');
  savePrinter(c);
  console.log(`\nSaved in ${printerConfigPath()}. Do not share that file.`);
}
const net4 = /^(\d{1,3}\.){3}\d{1,3}$/;

/** Returns only after a yes: a person who types PRINT, or the code, where setup lets an agent use it. */
async function approve(printer, { code, head, o, deps, from }) {
  if (printer.agentSend && o.confirm === code) return;
  if (!(deps.tty ?? process.stdin.isTTY)) throw new Error(printer.agentSend
    ? `Not sent. Add --confirm with the code from "${from}", after Skyler says yes to this file.`
    : 'Not sent. A person must start this print at the PC.');
  if (await (deps.ask ?? ask)(`${head}\nType PRINT to start: `) !== 'PRINT') throw new Error('Not sent.');
}

const describe = (file, slots) => `${minutes(file.seconds)}, ${file.grams} g, ${file.bedType ?? file.bed}, ${slots.map(slotName).join(' and ')}`;
const queueDir = () => join(dirname(printerConfigPath()), 'queue');
const clearPlate = (bed) => `Not sent. Look at the printer: is the ${bed} on it, and is it clear? Then add --plate-clear.`;

async function queueCommand([action = 'list', ...ids], o, { emit, say, deps }) {
  const dir = queueDir();
  const line = (i) => `  q${i.id}  ${i.state}${i.priority ? ' (priority)' : ''}  ${i.name.replace('.gcode.3mf', '')}: ${describe(i, i.slots)}${i.reason ? `. ${i.reason}` : ''}`;

  if (action === 'add') {
    if (ids.length !== 1) throw new Error('Use: hyphi-print queue add <file.gcode.3mf> --slot 1');
    const data = readFileSync(ids[0]), file = readSliced(data);
    if (!o.slot?.length) throw new Error(`Say which slot holds the filament: --slot 1 (to 4), or --slot external. One per filament; this file has ${file.filaments.length}.`);
    const item = queue.add(dir, data, file, printerName(ids[0]), { slots: o.slot.map(parseSlot), anyColor: o['any-color'], priority: o.priority });
    emit({ ok: true, item }, `Added as q${item.id}. ${queue.waiting(queue.load(dir)).length} plate(s) wait.`);
    return 0;
  }

  if (action === 'list') {
    const q = queue.load(dir), next = queue.waiting(q);
    const items = [...q.items.filter(i => i.state !== 'waiting'), ...next];
    emit({ items }, items.length ? items.map(line).join('\n') : 'The queue is empty.');
    return 0;
  }

  if (action === 'done' || action === 'retry' || action === 'remove') {
    if (!ids.length) throw new Error(`Use: hyphi-print queue ${action} <number>`);
    if (action === 'remove') { const n = queue.remove(dir, ids); emit({ ok: true, removed: n }, `Removed ${n} plate(s).`); return 0; }
    const items = ids.map(id => (action === 'retry' ? queue.retry(dir, id) : queue.set(dir, id, 'done', { reason: undefined })));
    emit({ ok: true, items }, items.map(line).join('\n'));
    return 0;
  }

  if (action !== 'next' && action !== 'send') throw new Error('Use: hyphi-print queue [add|list|next|send|done|retry|remove]');
  const item = queue.waiting(queue.load(dir))[0];
  if (!item) { emit({ ok: false, error: 'No plate waits.' }, 'No plate waits.'); return 2; }
  const data = queue.plateData(dir, item), file = readSliced(data), name = queue.jobName(item), { slots, anyColor } = item;
  // A yes is for this plate in this turn: a second copy of the same file needs its own.
  const code = confirmCode(data, [...slots, `q${item.id}.${item.attempt}`]);
  const head = `q${item.id} ${item.name.replace('.gcode.3mf', '')}: ${describe(file, slots)}`;

  if (action === 'next') {
    const printer = o.offline ? null : loadPrinter();
    let found = { problems: [], warnings: ['The printer was not asked (--offline).'] };
    if (printer) { found = preflight((await (deps.readPrinter ?? readPrinter)(printer)).state, file, { slots, anyColor }); savePrinter(printer); }
    const ok = !found.problems.length;
    emit({ ok, sent: false, item, ...found, confirm: code },
      [head, ...found.problems.map(p => `  NO: ${p}`), ...found.warnings.map(w => `  Note: ${w}`),
        ok ? `  Nothing was sent. Is the ${file.bedType} on the printer, and is it clear? Then:\n  hyphi-print queue send --plate-clear` : '  Nothing was sent.'].join('\n'));
    return ok ? 0 : 2;
  }

  if (!o['plate-clear']) throw new Error(clearPlate(file.bedType));
  const printer = loadPrinter();
  // The last plate may have ended while nobody watched.
  const last = queue.load(dir).items.find(i => i.state === 'printing');
  if (last) {
    const now = queue.judge(last, (await (deps.readPrinter ?? readPrinter)(printer)).state);
    if (now === 'printing') throw new Error(`Not sent. q${last.id} is still printing.`);
    if (now === 'other') throw new Error('Not sent. The printer is busy with another print.');
    queue.set(dir, last.id, now, now === 'unknown' ? { reason: 'The printer does not say how it ended.' } : {});
  }
  await approve(printer, { code, head, o, deps, from: 'hyphi-print queue next' });
  let state;
  try {
    state = await (deps.send ?? send)(printer, data, file, name, { slots, anyColor, say: o.json ? () => {} : say });
  } catch (e) {
    // It may have started. Do not offer it again until a person has looked.
    if (e.unsure) queue.set(dir, item.id, 'unknown', { reason: 'The start was not confirmed.' });
    throw e;
  }
  savePrinter(printer);
  queue.set(dir, item.id, 'printing', { started: new Date().toISOString() });
  emit({ ok: true, sent: true, id: item.id, name, state }, `The printer took q${item.id} (${state}). For a notice when it ends: hyphi-print watch`);
  return 0;
}

/** What to say about one event, after the queue's record is put right. */
function report(event) {
  const dir = queueDir(), { kind, first, state } = event;
  const item = queue.load(dir).items.find(i => i.state === 'printing');
  const verdict = item ? queue.judge(item, state) : null;
  if (kind === 'paused') return 'The print paused. Look at the printer screen.';
  if (kind === 'running' || (first && !item)) return null; // still printing, or an old result
  const error = Number(state.print_error) ? ` Error ${Number(state.print_error).toString(16).toUpperCase()}.` : '';
  const said = kind === 'finished' ? 'finished' : kind === 'failed' ? 'failed or was stopped' : 'stopped';
  let head = `The print ${said}.${error}`;
  if (verdict === 'done' || verdict === 'failed') {
    queue.set(dir, item.id, verdict, { ended: new Date().toISOString(), ...(verdict === 'failed' ? { reason: `Failed.${error}` } : {}) });
    head = `q${item.id} ${item.name.replace('.gcode.3mf', '')} ${said}.${error}`;
  } else if (verdict === 'unknown') {
    queue.set(dir, item.id, 'unknown', { reason: 'The printer does not say how it ended.' });
    head = `Look at the printer: it does not say how q${item.id} ended.`;
  }
  const left = queue.waiting(queue.load(dir)).length;
  return `${head} Clear the plate.${left ? ` ${left} plate(s) wait: hyphi-print queue next` : ''}`;
}

async function watchCommand(o, { say, deps }) {
  const printer = loadPrinter();
  const tell = async (text) => {
    say(o.json ? JSON.stringify({ time: new Date().toISOString(), notice: text }) : `${new Date().toLocaleTimeString()}  ${text}`);
    const failed = await (deps.notify ?? showNotice)(text, { url: printer.notifyUrl });
    if (failed.length) say(`  Could not send the ${failed.join(' or the ')}.`);
  };
  const notices = [];
  let ended = false, pinned = false;
  const follow = queue.follower((event) => {
    const text = report(event);
    if (text) notices.push(tell(text));
    // --once stops when a print has ended, or at once if none is running.
    if (['finished', 'failed', 'stopped'].includes(event.kind)) ended = true;
  });
  say('Watching the printer. Press Ctrl+C to stop. No print starts from here.');
  await (deps.watch ?? queue.watch)(printer, (state) => {
    if (!pinned) { pinned = true; savePrinter(printer); } // Ctrl+C ends a watch, so keep the certificate now
    follow(state);
    return o.once && ended;
  },
    { lost: () => say(`${new Date().toLocaleTimeString()}  Lost contact with the printer. Trying again.`) });
  await Promise.all(notices);
  return 0;
}

export async function main(argv, { say = console.log, deps = {} } = {}) {
  const { values: o, positionals: [command, ...args] } = parseArgs({ args: argv, allowPositionals: true, options: {
    json: { type: 'boolean' }, offline: { type: 'boolean' }, 'plate-clear': { type: 'boolean' }, 'any-color': { type: 'boolean' },
    priority: { type: 'boolean' }, once: { type: 'boolean' },
    slot: { type: 'string', multiple: true }, confirm: { type: 'string' }, out: { type: 'string' }, studio: { type: 'string' },
    plate: { type: 'string' }, color: { type: 'string' }, material: { type: 'string' }, filament: { type: 'string' }, quality: { type: 'string' }, arrange: { type: 'boolean' },
  } });
  const emit = (data, text) => say(o.json ? JSON.stringify(data) : text);
  const need = (n, how) => { if (args.length < n) throw new Error(`Use: hyphi-print ${how}`); };

  if (command === 'setup') { await setup(); return 0; }

  if (command === 'slice') {
    need(1, 'slice <model.stl|.3mf> [--color white] [--plate textured] [--material PLA] [--out folder]');
    const model = resolve(args[0]), studio = studioPath(o.studio);
    const r = await (deps.slice ?? sliceJob)(sliceSpec(model, o), { studio, files: dirname(model) });
    const dir = o.out ?? readJson(configPath())?.out ?? dirname(model);
    mkdirSync(dir, { recursive: true });
    const out = join(dir, printerName(model));
    writeFileSync(out, r.data);
    // Loading the A1 Mini presets replaces what a project saved, so say it.
    if (/\.3mf$/i.test(model)) r.warnings = [...r.warnings, 'Print settings saved in the 3MF were not used. This slice has the stock presets.'];
    const { data, box, ...facts } = r;
    emit({ file: out, ...facts }, `${out}\n  ${minutes(r.seconds)}, ${r.grams.toFixed(1)} g, ${r.layers} layers${r.warnings.map(w => `\n  Note: ${w}`).join('')}`);
    return 0;
  }

  if (command === 'compare' || command === 'match') {
    need(2, command === 'match' ? 'match <project.3mf> <window.gcode.3mf>' : 'compare <window.gcode.3mf> <other.gcode.3mf>');
    const window = readSliced(readFileSync(command === 'match' ? args[1] : args[0]));
    const other = command === 'match' ? await (deps.sliceProject ?? sliceProject)(args[0], studioPath(o.studio)) : readFileSync(args[1]);
    const r = compareSliced(window, readSliced(other));
    emit(r, showCompare(r));
    return r.match ? 0 : 2;
  }

  if (command === 'queue') return queueCommand(args, o, { emit, say, deps });
  if (command === 'watch') return watchCommand(o, { say, deps });
  if (command === 'test-notice') {
    const url = readJson(printerConfigPath())?.notifyUrl;
    const failed = await (deps.notify ?? showNotice)('Test notice. No print ran.', { url });
    emit({ ok: !failed.length, phone: Boolean(url), failed }, failed.length ? `Could not send the ${failed.join(' or the ')}.` : `Sent a test notice${url ? ' here and to the phone address' : ''}.`);
    return failed.length ? 1 : 0;
  }

  if (command === 'status') {
    const printer = loadPrinter();
    const { state } = await (deps.readPrinter ?? readPrinter)(printer);
    savePrinter(printer);
    const slots = [0, 1, 2, 3, 'external'].map((s) => { const t = trayAt(state, s); return t && { slot: s === 'external' ? s : s + 1, material: t.tray_type, color: `#${String(t.tray_color).slice(0, 6)}`, left: Number(t.remain) >= 0 ? Number(t.remain) : null }; }).filter(Boolean);
    const facts = { state: state.gcode_state, percent: state.mc_percent, minutesLeft: state.mc_remaining_time, nozzle: state.nozzle_diameter, slots };
    emit(facts, `${facts.state}${BUSY_TEXT(state)}, ${facts.nozzle} mm nozzle\n${slots.map(s => `  ${s.slot}: ${s.material} ${s.color}${s.left === null ? '' : `, ${s.left}% left`}`).join('\n') || '  No filament reported.'}`);
    return 0;
  }

  if (command === 'check' || command === 'send') {
    need(1, `${command} <file.gcode.3mf> --slot 1`);
    const data = readFileSync(args[0]), file = readSliced(data), name = printerName(args[0]);
    if (!o.slot?.length) throw new Error(`Say which slot holds the filament: --slot 1 (to 4), or --slot external. One per filament; this file has ${file.filaments.length}.`);
    const slots = o.slot.map(parseSlot), anyColor = o['any-color'], code = confirmCode(data, slots);
    const head = `${name}: ${describe(file, slots)}`;

    if (command === 'check') {
      const printer = o.offline ? null : loadPrinter();
      let found = { problems: [], warnings: ['The printer was not asked (--offline).'] };
      if (printer) { found = preflight((await (deps.readPrinter ?? readPrinter)(printer)).state, file, { slots, anyColor }); savePrinter(printer); }
      const ok = !found.problems.length;
      emit({ ok, sent: false, name, seconds: file.seconds, grams: file.grams, plate: file.bedType, slots: o.slot, ...found, confirm: code, command: startCommand(name, file, slots) },
        [head, ...found.problems.map(p => `  NO: ${p}`), ...found.warnings.map(w => `  Note: ${w}`),
          ok ? `  ${o.offline ? 'The file is good.' : 'Dry run good.'} Nothing was sent.\n  Look at the printer: is the ${file.bedType} on it, and is it clear? Then:\n  hyphi-print send "${args[0]}" ${o.slot.map(s => `--slot ${s}`).join(' ')} --plate-clear` : '  Nothing was sent.'].join('\n'));
      return ok ? 0 : 2;
    }

    if (!o['plate-clear']) throw new Error(clearPlate(file.bedType));
    const printer = loadPrinter();
    await approve(printer, { code, head, o, deps, from: 'hyphi-print check' });
    const state = await (deps.send ?? send)(printer, data, file, name, { slots, anyColor, say: o.json ? () => {} : say });
    savePrinter(printer);
    emit({ ok: true, sent: true, name, state }, `The printer took the job (${state}).`);
    return 0;
  }

  say('Commands: setup, slice, check, send, status, queue, watch, test-notice, match, compare. See print/README.md.');
  return command ? 1 : 0;
}
const BUSY_TEXT = (s) => (['RUNNING', 'PAUSE', 'PREPARE'].includes(s.gcode_state) ? ` ${s.mc_percent ?? 0}%, ${s.mc_remaining_time ?? '?'} min left` : '');

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).then((code) => { process.exitCode = code; }, (e) => {
    console.log(process.argv.includes('--json') ? JSON.stringify({ ok: false, error: e.message }) : e.message);
    process.exitCode = 1;
  });
}
