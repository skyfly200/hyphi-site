// What any sliced .gcode.3mf says about itself, whether the Bambu Studio window
// or its command line made it. Used to check a file against the printer, and to
// compare the two.
import { createHash } from 'node:crypto';
import { entryData, readZip } from './zip.mjs';

export function readSliced(file) {
  const zip = readZip(file);
  const xml = entryData(zip.get('Metadata/slice_info.config'))?.toString('utf8');
  const plates = [...zip.keys()].filter(n => /^Metadata\/plate_\d+\.gcode$/.test(n));
  if (!xml || !plates.length) throw new Error('This file is not sliced. In Bambu Studio, use "Export plate sliced file".');
  if (plates.length > 1) throw new Error(`The file has ${plates.length} plates. Export one plate.`);
  const bytes = entryData(zip.get(plates[0])), gcode = bytes.toString('latin1');
  const sum = entryData(zip.get(`${plates[0]}.md5`))?.toString('latin1').trim().toLowerCase();
  if (sum !== createHash('md5').update(bytes).digest('hex')) throw new Error('The print instructions do not match their checksum.');

  const meta = (key) => xml.match(new RegExp(`key="${key}" value="([^"]*)"`))?.[1];
  const attr = (tag, key) => tag.match(new RegExp(` ${key}="([^"]*)"`))?.[1];
  const block = gcode.match(/^; CONFIG_BLOCK_START$([\s\S]*?)^; CONFIG_BLOCK_END$/m)?.[1] ?? '';
  const settings = Object.fromEntries([...block.matchAll(/^; ([\w-]+) = (.*?)\r?$/gm)].map(([, k, v]) => [k, v.trim()]));
  return {
    plate: plates[0],
    slicer: gcode.match(/^; (BambuStudio [\d.]+)/m)?.[1] ?? null,
    modelId: meta('printer_model_id') ?? '',
    machine: settings.printer_settings_id?.replace(/^"|"$/g, '') ?? '',
    nozzle: settings.nozzle_diameter?.split(',')[0] ?? '',
    bedType: settings.curr_bed_type ?? '',
    seconds: Number(meta('prediction')) || 0,
    grams: Number(meta('weight')) || 0,
    layers: Number(gcode.match(/^; total layer number: (\d+)/m)?.[1]) || 0,
    filaments: [...xml.matchAll(/<filament [^>]*>/g)].map(([f]) => ({
      id: Number(attr(f, 'id')), type: attr(f, 'type'), color: attr(f, 'color'), grams: Number(attr(f, 'used_g')) })),
    outside: meta('outside') === 'true',
    settings,
  };
}

/** `a` is the reference (the Bambu Studio window), `b` is what the command line made. */
export function compareSliced(a, b) {
  const off = (x, y) => (x ? Math.abs(y - x) / x : y ? 1 : 0);
  const settings = [...new Set([...Object.keys(a.settings), ...Object.keys(b.settings)])].sort()
    .filter(k => a.settings[k] !== b.settings[k]).map(k => ({ key: k, reference: a.settings[k] ?? null, ours: b.settings[k] ?? null }));
  const facts = {
    seconds: [a.seconds, b.seconds], grams: [a.grams, b.grams], layers: [a.layers, b.layers],
    machine: [a.machine, b.machine], nozzle: [a.nozzle, b.nozzle], bedType: [a.bedType, b.bedType], slicer: [a.slicer, b.slicer],
  };
  const match = off(a.seconds, b.seconds) <= 0.02 && off(a.grams, b.grams) <= 0.02 && a.layers === b.layers
    && a.machine === b.machine && a.nozzle === b.nozzle && a.bedType === b.bedType;
  // Not part of the verdict: the command line lowers these limits on purpose. Say so anyway.
  const notes = settings.filter(s => s.key.startsWith('machine_max_'))
    .map(s => `Motion limit ${s.key}: ${s.reference} in the reference, ${s.ours} in the other file.`);
  return { match, facts, settings, notes };
}
