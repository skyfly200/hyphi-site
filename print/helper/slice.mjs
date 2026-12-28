// One job -> one checked .gcode.3mf, made by the Bambu Studio on this computer.
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, writeFileSync, rmSync, existsSync, readdirSync, statSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { tmpdir } from 'node:os';
import { fullPreset } from './profiles.mjs';
import { checkSliced, setPrinterModel } from './check.mjs';
import { writePlate } from './plate.mjs';

export const sha256 = (data) => createHash('sha256').update(data).digest('hex');

/** Settings files live next to the program on Windows, inside the app on a Mac. */
export function profilesOf(studio) {
  const near = dirname(studio);
  for (const p of ['resources', '../resources', '../Resources']) {
    const dir = join(near, p, 'profiles', 'BBL');
    if (existsSync(dir)) return dir;
  }
  throw new Error(`No Bambu Studio presets next to ${studio}.`);
}

const SKIP = new Set(['node_modules', '.git', 'print-queue', '90_archive']);
/**
 * Find a design file by its name and exact content anywhere under `root`, so a
 * folder move does not matter and an edited file never prints by surprise.
 */
export function findFile(root, { name, sha256: want }) {
  if (!name || basename(name) !== name) throw new Error(`"${name}" is not a file name.`);
  const others = [], dirs = [root];
  while (dirs.length) {
    const dir = dirs.pop();
    let list;
    try { list = readdirSync(dir, { withFileTypes: true }); } catch { continue; }
    for (const f of list) {
      if (f.isDirectory()) { if (!SKIP.has(f.name)) dirs.push(join(dir, f.name)); }
      else if (f.name === name) {
        const path = join(dir, name);
        if (sha256(readFileSync(path)) === want) return path;
        others.push(path);
      }
    }
  }
  throw new Error(others.length
    ? `"${name}" has changed since it was set up for printing. Check the new version, then update print/recipes.json.`
    : `"${name}" is not in ${root}.`);
}

/** Runs the slicer. Resolves with what result.json says. */
export function run(studio, args, cwd, { timeout, settle }) {
  return new Promise((done, fail) => {
    const child = spawn(studio, args, { cwd, stdio: 'ignore', windowsHide: true });
    const result = join(cwd, 'result.json');
    let timer, seen = 0;
    const finish = (fn, v) => { clearInterval(timer); child.removeAllListeners(); child.on('error', () => {}); child.unref(); fn(v); };
    const read = () => { try { return JSON.parse(readFileSync(result, 'utf8')); } catch { return null; } };
    const began = Date.now();
    timer = setInterval(() => {
      // On Windows the program sometimes writes everything and then never exits
      // (BambuStudio issue 12692), so a finished result counts as finished.
      if (read()) { if (++seen * 500 >= settle) { child.kill(); finish(done, read()); } }
      else if (Date.now() - began > timeout) { child.kill(); finish(fail, new Error('Bambu Studio took too long.')); }
    }, 500);
    child.on('error', (e) => finish(fail, new Error(e.code === 'ENOENT' ? `Bambu Studio is not at ${studio}.` : e.message)));
    child.on('exit', (code) => {
      const r = read();
      if (r) finish(done, r); else finish(fail, new Error(`Bambu Studio stopped without a result (code ${code}).`));
    });
  });
}

/**
 * spec (made by the shop, see lib/print.mjs): { file: {name, sha256}, machine, modelId, nozzle, bed,
 *   bedType, process, settings, material, filament, hex, arrange,
 *   parts?: [{ file, count }] for several pieces on one plate, accent?: { hex, parts } for a second color }
 * Returns { data, sha256, seconds, grams, accentGrams, layers, warnings, slicer }.
 */
export async function sliceJob(spec, { studio, profiles, files, timeout = 600_000, settle = 5000, keep = false }) {
  profiles ??= profilesOf(studio);
  const several = spec.parts ?? (spec.accent && [{ file: spec.file, count: 1 }]);
  const input = several ? several.map(p => ({ path: findFile(files, p.file), count: p.count })) : findFile(files, spec.file);
  const dir = mkdtempSync(join(tmpdir(), 'hyphi-print-'));
  try {
    const put = (name, preset) => { const p = join(dir, `${name}.json`); writeFileSync(p, JSON.stringify(preset)); return p; };
    const machine = put('machine', fullPreset(profiles, 'machine', spec.machine));
    const process = put('process', fullPreset(profiles, 'process', spec.process, spec.settings));
    const rolls = [spec.hex, spec.accent?.hex].filter(Boolean).map((hex, i) => put(`filament-${i + 1}`, fullPreset(profiles, 'filament', spec.filament, { filament_colour: [hex] })));
    const plate = several && writePlate(dir, input, spec.accent?.parts);
    // The output name must be relative to the working folder: a full path makes the export fail on Windows.
    const result = await run(studio, ['--load-settings', `${machine};${process}`, '--load-filaments', rolls.join(';'),
      '--curr-bed-type', spec.bedType, ...(plate ? ['--load-assemble-list', plate.list] : ['--arrange', spec.arrange ? '1' : '0']), '--slice', '0', '--outputdir', dir,
      '--export-3mf', 'job.gcode.3mf', ...(plate ? [] : [input])], dir, { timeout, settle });
    if (result.return_code !== 0) throw new Error(`Bambu Studio: ${result.error_string || `error ${result.return_code}`}`);
    const out = join(dir, 'job.gcode.3mf');
    if (!existsSync(out) || !statSync(out).size) throw new Error('Bambu Studio wrote no file.');
    const data = setPrinterModel(readFileSync(out), spec.modelId);
    const { problems, ...facts } = checkSliced(data, { ...spec, objects: plate?.objects });
    if (problems.length) throw new Error(problems.join(' '));
    return { data, sha256: sha256(data), ...facts };
  } finally { if (!keep) rmSync(dir, { recursive: true, force: true, maxRetries: 5 }); }
}
