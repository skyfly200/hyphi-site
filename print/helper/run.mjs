#!/usr/bin/env node
// Hyphi print helper. Runs on the PC that has Bambu Studio.
//
//   node print/helper/run.mjs           slice what waits, then stay open
//   node print/helper/run.mjs --once    slice what waits, then stop
//   node print/helper/run.mjs --setup   change the shop address, key or folders
//
// It asks the shop what to slice, makes one checked .gcode.3mf per job in the
// print folder, and tells the shop the time and weight. It never sends anything
// to a printer: you open a file in Bambu Studio and press Print there.
//
// It asks the shop again every 15 minutes, or when you press Enter. Not more
// often, because each question wakes the free database and counts as a function run.
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { profilesOf, sha256, sliceJob } from './slice.mjs';

const IDLE_MINUTES = 15;
const WIN = process.platform === 'win32';
export const configPath = () => process.env.HYPHI_PRINT_CONFIG
  ?? join(WIN ? process.env.APPDATA ?? homedir() : join(homedir(), '.config'), 'Hyphi', 'print-helper.json');
const STUDIO = WIN ? 'C:\\Program Files\\Bambu Studio\\bambu-studio.exe'
  : process.platform === 'darwin' ? '/Applications/BambuStudio.app/Contents/MacOS/BambuStudio' : 'bambu-studio';

/** What the shop knows about a job -> a file name that says which plate and roll it needs. */
export function fileName(job, labels) {
  const colors = [job.color, job.accent].map(c => labels.colors[c]?.name).filter(Boolean).join(' and ');
  const words = [`${job.title}${job.count > 1 ? ` x${job.count}` : ''}`, colors, labels.plates[job.plate]].filter(Boolean).join(', ');
  return `${String(Number(job.id)).padStart(4, '0')} ${words.replace(/[^\w ,.-]/g, '')}.gcode.3mf`;
}
const idOf = (name) => Number(name.match(/^(\d+) .*\.gcode\.3mf$/)?.[1] ?? NaN);

export function shopApi({ site, key }, doFetch = fetch) {
  return async (path, body = {}) => {
    let res;
    try {
      res = await doFetch(`${site.replace(/\/+$/, '')}/api/print-helper/${path}`, {
        method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` }, body: JSON.stringify(body), signal: AbortSignal.timeout(30_000) });
    } catch { throw new Error('The shop did not answer. Check the internet connection.'); }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw Object.assign(new Error(data.error ?? `The shop answered with error ${res.status}.`), { status: res.status });
    return data;
  };
}

/**
 * One pass: tidy the folder, then slice until nothing waits.
 * Returns the jobs whose files are ready, in queue order, each with its path.
 */
export async function pass(config, { api = shopApi(config), slice = sliceJob, say = console.log } = {}) {
  const out = config.out, finished = join(out, 'Finished');
  mkdirSync(finished, { recursive: true });
  const files = () => new Map(readdirSync(out).filter(f => idOf(f) >= 0).map(f => [idOf(f), f]));
  for (;;) {
    const { job, keep, labels } = await api('next');
    const here = files(), wanted = new Set(keep.map(k => k.id));
    if (job) wanted.add(job.id);
    for (const [id, name] of here) if (!wanted.has(id)) renameSync(join(out, name), join(finished, name));
    let lost = 0;
    for (const k of keep) {
      const name = here.get(k.id);
      if (name && sha256(readFileSync(join(out, name))) === k.sha256) k.path = join(out, name);
      else if (k.state === 'ready') { await api(`jobs/${k.id}/lost`); lost++; }
    }
    if (!job) {
      if (lost) continue;
      return keep.filter(k => k.state === 'ready' && k.path).map(k => ({ ...k, label: fileName(k, labels).replace('.gcode.3mf', '') }));
    }
    const name = fileName(job, labels);
    say(`Slicing ${name.replace('.gcode.3mf', '')} ...`);
    let r;
    try { r = await slice(job.spec, config); }
    catch (e) {
      say(`  Not sliced: ${e.message}`);
      await api(`jobs/${job.id}/failed`, { error: e.message });
      continue;
    }
    const { data, box, ...facts } = r;
    writeFileSync(join(out, name), data);
    await api(`jobs/${job.id}/sliced`, facts);
    say(`  Ready: ${Math.round(r.seconds / 60)} min, ${r.grams.toFixed(1)} g`);
  }
}

async function setup(ask, old = {}) {
  console.log('\nThe key comes from the shop admin page: Print, then PC helper, then Make a key.\n');
  const q = async (label, was) => (await ask(`${label}${was ? ` [${was}]` : ''}: `)).trim().replace(/^"|"$/g, '') || was || '';
  const c = {
    site: await q('Shop address', old.site ?? 'https://hyphi.art'),
    key: await q('Key', old.key ? 'keep' : ''),
    files: await q('Hyphi folder with the design files', old.files),
    out: await q('Folder for sliced files', old.out ?? join(homedir(), 'Hyphi print queue')),
    studio: await q('Bambu Studio program', old.studio ?? STUDIO),
  };
  if (c.key === 'keep') c.key = old.key;
  if (!/^https:\/\//.test(c.site) && !/^http:\/\/localhost(:|$)/.test(c.site)) throw new Error('The shop address must start with https://');
  if (!existsSync(c.files)) throw new Error(`There is no folder ${c.files}.`);
  profilesOf(c.studio);
  mkdirSync(dirname(configPath()), { recursive: true });
  writeFileSync(configPath(), JSON.stringify(c, null, 2), { mode: 0o600 });
  console.log(`\nSaved in ${configPath()}. Do not share that file: it holds the key.\n`);
  return c;
}

async function main() {
  const args = new Set(process.argv.slice(2)), once = args.has('--once');
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const ask = (q) => new Promise(r => rl.question(q, r));
  let config = null;
  try { config = JSON.parse(readFileSync(configPath(), 'utf8')); } catch { /* first run */ }
  if (!config || args.has('--setup')) config = await setup(ask, config ?? {});

  let timer, ready = [], busy = false;
  const look = async () => {
    if (busy) return;
    busy = true; clearTimeout(timer);
    try {
      ready = await pass(config);
      console.log(ready.length ? '\nReady to print, in order:' : '\nNothing to print now.');
      ready.forEach((r, i) => console.log(`  ${i + 1}. ${r.label} (${Math.round(r.seconds / 60)} min)`));
      if (!once) console.log(`\n${ready.length ? 'Type a number to open it in Bambu Studio. ' : ''}Enter looks again, q stops.`);
    } catch (e) {
      console.log(`\n${e.message}`);
      if (once || e.status === 401) { process.exitCode = 1; rl.close(); return; }
    } finally { busy = false; }
    if (once) rl.close(); else timer = setTimeout(look, IDLE_MINUTES * 60_000);
  };
  rl.on('close', () => clearTimeout(timer));
  rl.on('line', (line) => {
    const t = line.trim().toLowerCase(), pick = ready[Number(t) - 1];
    if (t === 'q') rl.close();
    else if (t === '') look();
    else if (pick) {
      console.log(`Opening ${pick.label}. Check the plate and the filament, press Print there, then press Started on the shop page.`);
      spawn(config.studio, [pick.path], { detached: true, stdio: 'ignore' }).on('error', (e) => console.log(e.message)).unref();
    } else console.log('Type a number from the list, Enter, or q.');
  });
  await look();
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main().catch(e => { console.error(e.message); process.exit(1); });
