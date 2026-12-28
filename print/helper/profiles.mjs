// Bambu Studio's own presets, made whole.
//
// A preset file holds only what differs from its parent (`inherits`) and pulls
// in templates (`include`). The command line does not follow those links: give
// it the short file and it falls back to defaults without a word (a 0.16 mm
// preset printed at 0.2 mm). So the links are followed here first.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const LABELS = ['name', 'type', 'inherits', 'include', 'from', 'instantiation', 'setting_id', 'description'];
// Settings that make the slicer run a program or write its own G-code. The shop
// never needs them, so a change that names one is refused, whoever sent it.
const UNSAFE = /gcode|post_process|script|host|cmd/i;
const strip = (o) => Object.fromEntries(Object.entries(o).filter(([k]) => !LABELS.includes(k)));

/** kind: machine | process | filament */
export function fullPreset(profiles, kind, name, changes = {}) {
  const bad = Object.keys(changes).find(k => UNSAFE.test(k));
  if (bad) throw new Error(`The shop may not change the setting "${bad}".`);
  const read = (n) => {
    if (/[\\/]|\.\./.test(n)) throw new Error(`"${n}" is not a preset name.`);
    try { return JSON.parse(readFileSync(join(profiles, kind, `${n}.json`), 'utf8')); }
    catch (e) { throw new Error(e.code === 'ENOENT' ? `Bambu Studio has no ${kind} preset named "${n}".` : `The ${kind} preset "${n}" cannot be read: ${e.message}`); }
  };
  const walk = (n, depth = 0) => {
    if (depth > 20) throw new Error(`The ${kind} preset "${name}" links in a circle.`);
    const own = read(n);
    return Object.assign({}, own.inherits ? walk(own.inherits, depth + 1) : {},
      ...(own.include ?? []).map(t => strip(read(t))), strip(own));
  };
  return { type: kind, name, from: 'system', ...walk(name), ...changes };
}
