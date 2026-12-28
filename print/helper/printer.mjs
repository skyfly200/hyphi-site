// One sliced file -> the A1 Mini: read the printer, refuse what would go wrong,
// put the file on it and start it.
import { mqtt as openMqtt, upload as ftpsUpload } from './lan.mjs';

const FREE = ['IDLE', 'FINISH', 'FAILED'];
const BUSY = ['PREPARE', 'SLICING', 'RUNNING', 'PAUSE'];

/** Asks for the full state once and waits for it. */
export async function readPrinter(printer, { mqtt = openMqtt, timeout = 15_000, keep = false } = {}) {
  const state = {};
  let got, listen = () => {};
  const full = new Promise((done) => { got = done; });
  const link = await mqtt(printer, (m) => {
    if (m.print) {
      if (m.print.command === undefined || m.print.command === 'push_status') Object.assign(state, m.print);
      listen(m.print);
      if (state.gcode_state && (state.ams || state.vt_tray) && state.nozzle_diameter) got();
    }
  });
  link.publish({ pushing: { sequence_id: '0', command: 'pushall' } });
  let timer;
  try {
    await Promise.race([full, new Promise((_, fail) => { timer = setTimeout(() => fail(new Error('The printer sent no full status. Check the serial number.')), timeout); })]);
  } catch (e) { link.close(); throw e; } finally { clearTimeout(timer); }
  if (!keep) link.close();
  return { state, link, on: (fn) => { listen = fn; } };
}

/** The AMS Lite slots are 1 to 4 for a person and 0 to 3 for the printer. "external" is the spool holder. */
export function parseSlot(s) {
  if (String(s).toLowerCase() === 'external') return 'external';
  const n = Number(s);
  if (!Number.isInteger(n) || n < 1 || n > 4) throw new Error(`"${s}" is not a slot. Use 1, 2, 3, 4 or external.`);
  return n - 1;
}
export const slotName = (s) => (s === 'external' ? 'the external spool' : `AMS slot ${s + 1}`);

export function trayAt(state, slot) {
  if (slot === 'external') return state.vt_tray?.tray_type ? state.vt_tray : null;
  const tray = state.ams?.ams?.find(a => Number(a.id) === 0)?.tray?.find(t => Number(t.id) === slot);
  return tray?.tray_type ? tray : null;
}

const rgb = (hex) => [0, 2, 4].map(i => parseInt(String(hex).replace('#', '').slice(i, i + 2), 16));
const near = (a, b) => Math.hypot(...rgb(a).map((v, i) => v - rgb(b)[i])) <= 60;

/** file: from readSliced. Returns { problems, warnings }. Start only when `problems` is empty. */
export function preflight(state, file, { slots, anyColor = false }) {
  const problems = [], warnings = [];
  if (file.modelId !== 'N1' || !/A1 mini/i.test(file.machine)) problems.push(`The file is for "${file.machine || 'an unknown printer'}", not the A1 Mini.`);
  if (file.outside) problems.push('A part sits outside the plate.');
  if (BUSY.includes(state.gcode_state)) problems.push(`The printer is busy (${state.gcode_state}).`);
  else if (!FREE.includes(state.gcode_state)) problems.push(`The printer is in a state this program does not know (${state.gcode_state}).`);
  if (Number(state.print_error)) problems.push('The printer shows an error. Clear it on the screen.');
  if (state.hms?.length) warnings.push('The printer has a health message. Look at the screen.');
  if (Number(state.nozzle_diameter) !== Number(file.nozzle)) problems.push(`The printer has a ${state.nozzle_diameter} mm nozzle. The file needs ${file.nozzle} mm.`);
  if (state.sdcard === false) problems.push('The printer has no SD card.');

  if (slots.length !== file.filaments.length) problems.push(`The file uses ${file.filaments.length} filament(s). Give one --slot for each.`);
  else if (slots.includes('external') && slots.length > 1) problems.push('A two-color file needs AMS slots, not the external spool.');
  else file.filaments.forEach((need, i) => {
    const slot = slots[i], tray = trayAt(state, slot);
    if (!tray) return problems.push(`There is no filament in ${slotName(slot)}.`);
    if (tray.tray_type !== need.type) problems.push(`${slotName(slot)} holds ${tray.tray_type}. The file needs ${need.type}.`);
    if (!anyColor && need.color && !near(need.color, tray.tray_color)) problems.push(`${slotName(slot)} holds #${String(tray.tray_color).slice(0, 6)}, and the file was sliced for ${need.color}. Add --any-color if that is what you want.`);
    const spool = Number(tray.tray_weight), left = Number(tray.remain);
    if (spool > 0 && left >= 0) {
      if (spool * left / 100 < need.grams + 3) problems.push(`${slotName(slot)} has about ${Math.round(spool * left / 100)} g left. The file needs ${need.grams} g.`);
    } else warnings.push(`The printer does not know how much filament is in ${slotName(slot)}. It needs ${need.grams} g.`);
  });
  return { problems, warnings };
}

export const printerName = (path) => `${path.replace(/^.*[\\/]/, '').replace(/\.gcode\.3mf$|\.3mf$|\.stl$/i, '').replace(/[^\w.-]+/g, '_').slice(0, 80) || 'job'}.gcode.3mf`;

export function startCommand(name, file, slots) {
  const ams = !slots.includes('external');
  return { print: {
    sequence_id: '0', command: 'project_file', param: file.plate, url: `ftp:///${name}`, subtask_name: name.replace('.gcode.3mf', ''),
    project_id: '0', profile_id: '0', task_id: '0', subtask_id: '0', file: '', md5: '',
    timelapse: false, bed_type: 'auto', bed_leveling: true, flow_cali: false, vibration_cali: true, layer_inspect: false,
    use_ams: ams, ams_mapping: ams ? slots : [],
  } };
}

/**
 * Checks, uploads, checks again, starts, and waits for the printer to take it.
 * Call this only after a person said yes to this file on this plate.
 */
export async function send(printer, data, file, name, { slots, anyColor, mqtt = openMqtt, upload = ftpsUpload, wait = 60_000, say = () => {} }) {
  const look = async (keep) => {
    const seen = await readPrinter(printer, { mqtt, keep });
    const { problems } = preflight(seen.state, file, { slots, anyColor });
    if (problems.length) { seen.link.close(); throw new Error(problems.join(' ')); }
    return seen;
  };
  await look(false);
  say('Uploading ...');
  await upload(printer, name, data);
  const { link, on } = await look(true); // the printer can change while a file uploads
  let timer;
  try {
    const taken = new Promise((done, fail) => {
      timer = setTimeout(() => fail(Object.assign(new Error('The printer did not confirm the start. Look at its screen before you send again.'), { unsure: true })), wait);
      on((p) => {
        if (p.command === 'project_file' && /fail/i.test(p.result ?? '')) fail(new Error(`The printer refused to start: ${p.reason || p.result}.`));
        else if (BUSY.includes(p.gcode_state)) done(p.gcode_state);
      });
    });
    say('Starting ...');
    link.publish(startCommand(name, file, slots));
    return await taken;
  } finally { clearTimeout(timer); link.close(); }
}
