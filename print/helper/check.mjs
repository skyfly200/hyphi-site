// Reads a sliced .gcode.3mf the way the printer will, and says what is wrong
// with it. A file goes on the list to print only when `problems` is empty.
import { createHash } from 'node:crypto';
import { readZip, entryData, makeEntry, writeZip } from './zip.mjs';

const INFO = 'Metadata/slice_info.config';
const meta = (xml, key) => xml.match(new RegExp(`key="${key}" value="([^"]*)"`))?.[1];

/**
 * The command line leaves the printer model empty (seen in 02.09.01 and
 * 02.09.02). Bambu Studio then says that the file is for another printer.
 */
export function setPrinterModel(file, modelId) {
  const zip = readZip(file);
  const xml = entryData(zip.get(INFO))?.toString('utf8');
  if (!xml) throw new Error('The sliced file has no print information.');
  if (meta(xml, 'printer_model_id') === modelId) return file;
  zip.set(INFO, makeEntry(INFO, xml.replace(/(key="printer_model_id" value=")[^"]*"/g, `$1${modelId}"`)));
  return writeZip(zip);
}

/** Where the nozzle goes while it draws the part. Start, end and priming moves don't count. */
function extent(gcode) {
  const box = { x: [Infinity, -Infinity], y: [Infinity, -Infinity], z: 0 };
  let x = 0, y = 0, z = 0, inside = false, relative = true, e = 0;
  const grow = (axis, v) => { if (v < axis[0]) axis[0] = v; if (v > axis[1]) axis[1] = v; };
  for (const line of gcode.split('\n')) {
    if (line.startsWith('; FEATURE: ')) inside = !line.startsWith('; FEATURE: Custom');
    else if (line.startsWith('; MACHINE_END_GCODE_START')) inside = false;
    else if (line.startsWith('M82')) relative = false;
    else if (line.startsWith('M83')) relative = true;
    else if (/^G[0-3] /.test(line)) {
      const v = {};
      for (const [, k, n] of line.split(';')[0].matchAll(/([XYZE])(-?[\d.]+)/g)) v[k] = Number(n);
      const push = v.E === undefined ? 0 : relative ? v.E : v.E - e;
      if (v.E !== undefined) e = v.E;
      const drawn = inside && push > 0 && (v.X !== undefined || v.Y !== undefined);
      if (drawn) { grow(box.x, x); grow(box.y, y); }
      x = v.X ?? x; y = v.Y ?? y; z = v.Z ?? z;
      if (drawn) { grow(box.x, x); grow(box.y, y); box.z = Math.max(box.z, z); }
    }
  }
  return box;
}

/**
 * want: { machine, modelId, nozzle, bedType, material, hex, bed: [x, y, z], accent?: { hex }, objects? }
 * Returns { problems: [], seconds, grams, accentGrams, layers, box, warnings, slicer }.
 */
export function checkSliced(file, want) {
  const problems = [], zip = readZip(file);
  const xml = entryData(zip.get(INFO))?.toString('utf8') ?? '';
  const plates = [...zip.keys()].filter(n => /^Metadata\/plate_\d+\.gcode$/.test(n));
  if (plates.length !== 1) return { problems: [`The file has ${plates.length} plates. One job is one plate.`] };
  const bytes = entryData(zip.get(plates[0])), gcode = bytes.toString('latin1');

  const sum = entryData(zip.get(`${plates[0]}.md5`))?.toString('latin1').trim().toLowerCase();
  if (sum !== createHash('md5').update(bytes).digest('hex')) problems.push('The print instructions do not match their checksum.');

  const set = (key) => gcode.match(new RegExp(`^; ${key} = (.*)$`, 'm'))?.[1]?.trim();
  const same = (what, got, need) => { if (String(got) !== String(need)) problems.push(`${what} is "${got}", not "${need}".`); };
  same('The printer', set('printer_settings_id'), want.machine);
  same('The printer model', meta(xml, 'printer_model_id'), want.modelId);
  same('The nozzle', set('nozzle_diameter'), want.nozzle);
  same('The plate', set('curr_bed_type'), want.bedType);

  const used = [...xml.matchAll(/<filament [^>]*>/g)].map(([f]) => ({
    type: f.match(/ type="([^"]*)"/)?.[1], color: f.match(/ color="([^"]*)"/)?.[1], grams: Number(f.match(/ used_g="([^"]*)"/)?.[1]) }));
  const colors = want.accent ? [want.hex, want.accent.hex] : [want.hex];
  if (used.length !== colors.length) problems.push(`It uses ${used.length} filaments, not ${colors.length}.`);
  else used.forEach((f, i) => {
    same('The material', f.type, want.material);
    if (want.accent) same(`Color ${i + 1}`, f.color?.toUpperCase(), colors[i]?.toUpperCase());
  });
  if (want.objects) same('The number of parts', [...xml.matchAll(/<object [^>]*>/g)].length, want.objects);

  const seconds = Number(meta(xml, 'prediction')) || 0, grams = Number(meta(xml, 'weight')) || 0;
  const layers = Number(gcode.match(/^; total layer number: (\d+)/m)?.[1]) || 0;
  if (!(seconds > 0 && grams > 0 && layers > 0)) problems.push('It has no time, weight or layers.');
  if (meta(xml, 'outside') === 'true') problems.push('A part sits outside the plate.');

  const box = extent(gcode), [w, d, h] = want.bed;
  if (box.x[0] === Infinity) problems.push('Nothing is printed.');
  else if (box.x[0] < 0 || box.y[0] < 0 || box.x[1] > w || box.y[1] > d || box.z > h) problems.push('The nozzle would print outside the plate.');

  // Time-lapse notices say nothing about the print.
  const warnings = [...new Set([...xml.matchAll(/<warning msg="([^"]*)"/g)].map(m => m[1]).filter(m => !m.includes('timelapse')))];
  return { problems, seconds, grams, ...(want.accent && { accentGrams: used[1]?.grams }), layers, box, warnings, slicer: gcode.match(/^; (BambuStudio [\d.]+)/m)?.[1] ?? null };
}
