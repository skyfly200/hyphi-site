// The printer side: the checks before a start, the two local channels against a
// stand-in printer, and the one command. Nothing here talks to a real printer.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import net from 'node:net';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { makeEntry, writeZip } from '../print/helper/zip.mjs';
import { compareSliced, readSliced } from '../print/helper/sliced.mjs';
import { parseSlot, preflight, printerName, send, startCommand } from '../print/helper/printer.mjs';
import { checkCert, mqtt, packet, packets, upload } from '../print/helper/lan.mjs';
import { confirmCode, main, sliceSpec } from '../print/helper/hyphi-print.mjs';
import * as queue from '../print/helper/queue.mjs';
import { notify } from '../print/helper/notify.mjs';

const temp = mkdtempSync(join(tmpdir(), 'hyphi-printer-'));
const servers = [];
after(() => { rmSync(temp, { recursive: true, force: true }); servers.forEach(s => s.close()); });
const listen = (onSocket) => new Promise((done) => { const s = net.createServer(onSocket); servers.push(s); s.listen(0, '127.0.0.1', () => done(s.address().port)); });

function sliced({ seconds = 937, grams = 2.47, layer = '0.2', colors = ['#F4EFE6'], model = 'N1' } = {}) {
  const gcode = `; BambuStudio 02.09.02.62\n; total layer number: 41\n; CONFIG_BLOCK_START\n; printer_settings_id = Bambu Lab A1 mini 0.4 nozzle\n; nozzle_diameter = 0.4\n; curr_bed_type = Textured PEI Plate\n; layer_height = ${layer}\n; CONFIG_BLOCK_END\nG1 X10 Y10 E1\n`;
  const info = `<config><plate><metadata key="printer_model_id" value="${model}"/><metadata key="prediction" value="${seconds}"/><metadata key="weight" value="${grams}"/><metadata key="outside" value="false"/>${colors.map((c, i) => `<filament id="${i + 1}" type="PLA" color="${c}" used_g="${grams}"/>`).join('')}</plate></config>`;
  return writeZip(new Map([
    ['Metadata/slice_info.config', makeEntry('Metadata/slice_info.config', info)],
    ['Metadata/plate_1.gcode', makeEntry('Metadata/plate_1.gcode', gcode)],
    ['Metadata/plate_1.gcode.md5', makeEntry('Metadata/plate_1.gcode.md5', createHash('md5').update(gcode).digest('hex'))],
  ]));
}
const idle = (more = {}) => ({ command: 'push_status', gcode_state: 'IDLE', print_error: 0, nozzle_diameter: '0.4', sdcard: true, hms: [],
  ams: { ams: [{ id: '0', tray: [{ id: '0', tray_type: 'PLA', tray_color: 'FFFFFFFF', remain: 80, tray_weight: '1000' }, { id: '1' }] }] }, ...more });
const printer = { ip: '127.0.0.1', serial: '030SERIAL', code: '12345678', pins: {} };
const open = async (p, { port, socket }) => socket ?? new Promise((done, fail) => { const s = net.connect(servers.ports[port] ?? port, p.ip, () => done(s)); s.once('error', fail); });
servers.ports = {};

test('a good job passes the checks, and each thing that would spoil it stops it', () => {
  const file = readSliced(sliced());
  assert.equal(file.seconds, 937);
  assert.deepEqual(preflight(idle(), file, { slots: [0] }).problems, []);
  const says = (state, re, options = { slots: [0] }, f = file) => assert.match(preflight(state, f, options).problems.join(' '), re);
  says(idle({ gcode_state: 'RUNNING' }), /busy/);
  says(idle({ gcode_state: 'ODD' }), /does not know/);
  says(idle({ print_error: 5 }), /error/);
  says(idle({ nozzle_diameter: '0.2' }), /nozzle/);
  says(idle({ sdcard: false }), /SD card/);
  says(idle(), /no filament in AMS slot 2/, { slots: [1] });
  says(idle(), /one --slot for each/i, { slots: [0, 1] });
  says(idle(), /sliced for #1B1B22/, { slots: [0] }, readSliced(sliced({ colors: ['#1B1B22'] })));
  assert.deepEqual(preflight(idle(), readSliced(sliced({ colors: ['#1B1B22'] })), { slots: [0], anyColor: true }).problems, []);
  says(idle(), /not the A1 Mini/, { slots: [0] }, readSliced(sliced({ model: 'C11' })));
  says(idle(), /g left/, { slots: [0] }, readSliced(sliced({ grams: 900 })));
});

test('slots, names and the start command', () => {
  assert.equal(parseSlot('1'), 0);
  assert.equal(parseSlot('external'), 'external');
  assert.throws(() => parseSlot('5'), /not a slot/);
  assert.equal(printerName('C:\\x\\Stem case, white.gcode.3mf'), 'Stem_case_white.gcode.3mf');
  assert.equal(printerName('/a/part.stl'), 'part.gcode.3mf');
  const file = readSliced(sliced());
  const { print } = startCommand('a.gcode.3mf', file, [2]);
  assert.deepEqual([print.url, print.param, print.use_ams, print.ams_mapping], ['ftp:///a.gcode.3mf', 'Metadata/plate_1.gcode', true, [2]]);
  assert.equal(startCommand('a.gcode.3mf', file, ['external']).print.use_ams, false);
});

test('compare says where the command line differs from the window', () => {
  assert.equal(compareSliced(readSliced(sliced()), readSliced(sliced({ seconds: 945 }))).match, true);
  const r = compareSliced(readSliced(sliced()), readSliced(sliced({ seconds: 1400, layer: '0.16' })));
  assert.equal(r.match, false);
  assert.deepEqual(r.settings, [{ key: 'layer_height', reference: '0.2', ours: '0.16' }]);
  assert.deepEqual(r.notes, []);
  const window = readSliced(sliced()), line = readSliced(sliced());
  window.settings.machine_max_acceleration_x = '20000,20000';
  line.settings.machine_max_acceleration_x = '6000,6000';
  const capped = compareSliced(window, line);
  assert.equal(capped.match, true);
  assert.match(capped.notes[0], /machine_max_acceleration_x: 20000,20000 .* 6000,6000/);
});

test('slicing a 3MF says that its saved settings are not used', async () => {
  const model = join(temp, 'project.3mf'), lines = [];
  writeFileSync(model, 'x');
  const slice = async () => ({ data: sliced(), seconds: 60, grams: 1, layers: 2, warnings: [] });
  assert.equal(await main(['slice', model, '--out', join(temp, 'out')], { say: (l) => lines.push(l), deps: { slice } }), 0);
  assert.match(lines[0], /saved in the 3MF were not used/);
});

test('the certificate must carry the serial number and must not change', () => {
  const pins = {}, cert = (CN, fingerprint256) => ({ subject: { CN }, fingerprint256 });
  checkCert(cert('030SERIAL', 'AA'), { serial: '030SERIAL', pins, channel: 'mqtt' });
  assert.throws(() => checkCert(cert('OTHER', 'AA'), { serial: '030SERIAL', pins, channel: 'mqtt' }), /not your printer/);
  assert.throws(() => checkCert(cert('030SERIAL', 'BB'), { serial: '030SERIAL', pins, channel: 'mqtt' }), /changed/);
});

test('long MQTT messages survive being cut into pieces', () => {
  const got = [], feed = packets((type, body) => got.push([type, body.length]));
  const bytes = Buffer.concat([packet(0x30, Buffer.alloc(20000)), packet(0xd0)]);
  for (let i = 0; i < bytes.length; i += 7) feed(bytes.subarray(i, i + 7));
  assert.deepEqual(got, [[0x30, 20000], [0xd0, 0]]);
});

/** A stand-in printer: MQTT and FTP on this computer, without TLS. */
async function standIn({ state = idle(), code = printer.code, refuse } = {}) {
  const log = { files: {}, commands: [] };
  const topic = Buffer.from(`device/${printer.serial}/report`);
  const report = (s, print) => s.write(packet(0x30, Buffer.concat([Buffer.from([0, topic.length]), topic, Buffer.from(JSON.stringify({ print }))])));
  servers.ports[8883] = await listen((s) => s.on('data', packets((type, body) => {
    if (type >> 4 === 1) s.write(packet(0x20, Buffer.from([0, body.includes(code) ? 0 : 5])));
    else if (type >> 4 === 8) s.write(packet(0x90, Buffer.from([0, 1, 0])));
    else if (type >> 4 === 3) {
      const m = JSON.parse(body.subarray(2 + body.readUInt16BE(0)).toString());
      if (m.pushing) return report(s, state);
      log.commands.push(m.print);
      if (refuse) report(s, { command: 'project_file', result: 'fail', reason: refuse });
      else report(s, { command: 'push_status', gcode_state: 'PREPARE' });
    }
  })));
  let waiting;
  const data = await listen((s) => { const parts = []; s.on('data', d => parts.push(d)); s.on('end', () => waiting(Buffer.concat(parts))); });
  servers.ports[990] = await listen((s) => {
    const say = (line) => s.write(`${line}\r\n`);
    say('220 ready');
    s.on('data', (d) => {
      for (const line of d.toString().split('\r\n').filter(Boolean)) {
        const [verb, arg] = line.split(' ');
        if (verb === 'USER') say('331 code?');
        else if (verb === 'PASS') say(arg === code ? '230 in' : '530 no');
        else if (verb === 'PASV') say(`227 Entering Passive Mode (10,9,9,9,${data >> 8},${data & 255})`);
        else if (verb === 'STOR') { waiting = (buf) => { log.files[arg] = buf; say('226 done'); }; say('150 go'); }
        else if (verb === 'SIZE') say(`213 ${log.files[arg].length}`);
        else say('200 ok');
      }
    });
  });
  return log;
}
const lan = { mqtt: (p, on) => mqtt(p, on, { open }), upload: (p, n, d) => upload(p, n, d, { open }) };

test('a send uploads the whole file, then starts that file', async () => {
  const log = await standIn(), data = sliced(), file = readSliced(data);
  assert.equal(await send(printer, data, file, 'job.gcode.3mf', { slots: [0], ...lan }), 'PREPARE');
  assert.deepEqual(log.files['job.gcode.3mf'], data);
  assert.equal(log.commands.length, 1);
  assert.equal(log.commands[0].url, 'ftp:///job.gcode.3mf');
});

test('a busy printer gets no file, and a wrong code or a refusal is said', async () => {
  const data = sliced(), file = readSliced(data);
  const busy = await standIn({ state: idle({ gcode_state: 'RUNNING' }) });
  await assert.rejects(send(printer, data, file, 'job.gcode.3mf', { slots: [0], ...lan }), /busy/);
  assert.deepEqual([busy.files, busy.commands], [{}, []]);
  await standIn({ code: 'different' });
  await assert.rejects(send(printer, data, file, 'job.gcode.3mf', { slots: [0], ...lan }), /access code/);
  await standIn({ refuse: 'bad plate' });
  await assert.rejects(send(printer, data, file, 'job.gcode.3mf', { slots: [0], ...lan }), /refused to start: bad plate/);
});

test('the command sends nothing without a clear plate and a yes', async () => {
  const config = join(temp, 'printer.json'), path = join(temp, 'job.gcode.3mf'), data = sliced();
  process.env.HYPHI_PRINTER_CONFIG = config;
  writeFileSync(path, data);
  writeFileSync(config, JSON.stringify(printer));
  let sends = 0, lines = [];
  const run = (args, deps = {}) => main(args, { say: (l) => lines.push(l), deps: { send: async () => { sends++; return 'PREPARE'; }, tty: false, ...deps } });
  const argv = ['send', path, '--slot', '1'];
  await assert.rejects(run(argv), /plate/i);
  await assert.rejects(run([...argv, '--plate-clear']), /person must start/);
  await assert.rejects(run([...argv, '--plate-clear', '--confirm', confirmCode(data, [0])]), /person must start/);
  await assert.rejects(run([...argv, '--plate-clear'], { tty: true, ask: async () => 'yes' }), /Not sent/);
  assert.equal(sends, 0);
  assert.equal(await run([...argv, '--plate-clear'], { tty: true, ask: async () => 'PRINT' }), 0);
  writeFileSync(config, JSON.stringify({ ...printer, agentSend: true }));
  await assert.rejects(run([...argv, '--plate-clear', '--confirm', confirmCode(data, [1])]), /confirm/);
  assert.equal(await run([...argv, '--plate-clear', '--confirm', confirmCode(data, [0])]), 0);
  assert.equal(sends, 2);
  lines = [];
  assert.equal(await run(['check', path, '--slot', '1', '--offline', '--json']), 0);
  assert.equal(JSON.parse(lines[0]).sent, false);
  delete process.env.HYPHI_PRINTER_CONFIG;
});

test('a slice request uses the A1 Mini presets and refuses what it does not know', () => {
  const stl = join(temp, 'part.stl');
  writeFileSync(stl, 'x');
  const spec = sliceSpec(stl, { color: 'black', plate: 'smooth' });
  assert.deepEqual([spec.machine, spec.bedType, spec.hex, spec.arrange], ['Bambu Lab A1 mini 0.4 nozzle', 'High Temp Plate', '#1B1B22', true]);
  assert.throws(() => sliceSpec(stl, { color: 'beige' }), /no color/);
  assert.throws(() => sliceSpec(stl, { plate: 'glass' }), /no plate/);
});

const freshQueue = (name, more = {}) => {
  const home = mkdtempSync(join(temp, `${name}-`)), config = join(home, 'printer.json'), dir = join(home, 'queue');
  process.env.HYPHI_PRINTER_CONFIG = config;
  writeFileSync(config, JSON.stringify({ ...printer, ...more }));
  const file = (n, options) => { const path = join(home, `${n}.gcode.3mf`); writeFileSync(path, sliced(options)); return path; };
  return { dir, file };
};

test('the queue keeps its own copies and puts priority, then the same plate, first', async () => {
  const { dir, file } = freshQueue('order');
  const data = sliced(), read = readSliced(data);
  const smooth = { ...read, bedType: 'High Temp Plate' };
  queue.add(dir, data, read, 'a.gcode.3mf', { slots: [0] });
  queue.add(dir, data, smooth, 'b.gcode.3mf', { slots: [0] });
  queue.add(dir, data, read, 'c.gcode.3mf', { slots: [0] });
  queue.add(dir, data, smooth, 'd.gcode.3mf', { slots: [0], priority: true });
  const names = () => queue.waiting(queue.load(dir)).map(i => i.name[0]).join('');
  assert.equal(names(), 'dabc');
  queue.set(dir, 'q1', 'printing'); // the textured plate is now on the printer
  assert.equal(names(), 'dcb');
  assert.throws(() => queue.remove(dir, [1]), /is printing/);
  queue.remove(dir, ['q2']);
  assert.equal(names(), 'dc');
  assert.throws(() => queue.add(dir, data, read, 'e.gcode.3mf', { slots: [0, 1] }), /one --slot/);
  writeFileSync(queue.plateFile(dir, { id: 3 }), 'changed');
  assert.throws(() => queue.plateData(dir, queue.find(queue.load(dir), 3)), /changed after/);
  await assert.rejects(main(['queue', 'add', file('x')], { say: () => {} }), /which slot/);
  delete process.env.HYPHI_PRINTER_CONFIG;
});

test('each queued plate needs its own yes, and a printing one blocks the next', async () => {
  const { dir, file } = freshQueue('send', { agentSend: true });
  const path = file('lily'), sent = [];
  let state = idle(), lines = [];
  const run = (args) => main(args, { say: (l) => lines.push(l), deps: {
    tty: false,
    readPrinter: async () => ({ state }),
    send: async (p, data, f, name) => { sent.push(name); return 'PREPARE'; },
  } });
  const codeFor = async () => { lines = []; assert.equal(await run(['queue', 'next', '--offline', '--json']), 0); return JSON.parse(lines[0]).confirm; };

  assert.equal(await run(['queue', 'send']), 2); // nothing waits
  await run(['queue', 'add', path, '--slot', '1']);
  await run(['queue', 'add', path, '--slot', '1']); // the same file twice
  const first = await codeFor();
  await assert.rejects(run(['queue', 'send', '--confirm', first]), /plate/i);
  await assert.rejects(run(['queue', 'send', '--plate-clear']), /queue next/);
  assert.equal(await run(['queue', 'send', '--plate-clear', '--confirm', first]), 0);
  assert.deepEqual(sent, ['q1_lily.gcode.3mf']);

  state = idle({ gcode_state: 'RUNNING', subtask_name: 'q1_lily' });
  const second = await codeFor();
  assert.notEqual(second, first);
  await assert.rejects(run(['queue', 'send', '--plate-clear', '--confirm', second]), /q1 is still printing/);
  state = idle({ gcode_state: 'FINISH', subtask_name: 'q1_lily' });
  await assert.rejects(run(['queue', 'send', '--plate-clear', '--confirm', first]), /person must start|--confirm/);
  assert.equal(queue.load(dir).items[0].state, 'done');
  assert.equal(await run(['queue', 'send', '--plate-clear', '--confirm', second]), 0);
  assert.equal(sent.length, 2);
  delete process.env.HYPHI_PRINTER_CONFIG;
});

test('a start that was not confirmed is not offered again', async () => {
  const { dir, file } = freshQueue('unsure');
  const run = (args, deps) => main(args, { say: () => {}, deps });
  await run(['queue', 'add', file('a'), '--slot', '1']);
  const send = async () => { throw Object.assign(new Error('did not confirm'), { unsure: true }); };
  await assert.rejects(run(['queue', 'send', '--plate-clear'], { tty: true, ask: async () => 'PRINT', send }), /did not confirm/);
  assert.equal(queue.load(dir).items[0].state, 'unknown');
  assert.deepEqual(queue.waiting(queue.load(dir)), []);
  await run(['queue', 'retry', '1']);
  assert.equal(queue.waiting(queue.load(dir))[0].attempt, 2);
  delete process.env.HYPHI_PRINTER_CONFIG;
});

test('a finish, a failure and a pause are said once, and the queue records them', async () => {
  const notices = [];
  const watchWith = async (states, args = ['watch']) => {
    notices.length = 0;
    await main(args, { say: () => {}, deps: {
      notify: async (text) => { notices.push(text); return []; },
      watch: async (p, onState) => { for (const s of states) if (onState(s)) return; },
    } });
  };
  const job = (gcode_state, more = {}) => idle({ gcode_state, subtask_name: 'q1_a', ...more });
  const setup = () => {
    const q = freshQueue('watch');
    const data = sliced();
    queue.add(q.dir, data, readSliced(data), 'a.gcode.3mf', { slots: [0] });
    queue.add(q.dir, data, readSliced(data), 'b.gcode.3mf', { slots: [0] });
    queue.set(q.dir, 1, 'printing');
    return () => queue.load(q.dir).items[0].state;
  };

  let first = setup();
  await watchWith([job('RUNNING'), job('PAUSE'), job('RUNNING'), job('FINISH'), job('FINISH'), job('PREPARE')]);
  assert.equal(notices.length, 2);
  assert.match(notices[0], /paused/);
  assert.match(notices[1], /q1 a finished\. Clear the plate\. 1 plate\(s\) wait/);
  assert.equal(first(), 'done');

  first = setup();
  await watchWith([job('RUNNING'), job('FAILED', { print_error: 50348044 })]);
  assert.match(notices[0], /q1 a failed or was stopped\. Error 300400C\./);
  assert.equal(first(), 'failed');

  first = setup(); // it ended while nobody watched
  await watchWith([job('FINISH')], ['watch', '--once']);
  assert.equal(notices.length, 1);
  assert.equal(first(), 'done');
  await watchWith([job('FINISH')], ['watch', '--once']); // and is not said again
  assert.deepEqual(notices, []);

  first = setup(); // the printer no longer knows the job
  await watchWith([idle({ subtask_name: '' })]);
  assert.match(notices[0], /does not say how q1 ended/);
  assert.equal(first(), 'unknown');
  delete process.env.HYPHI_PRINTER_CONFIG;
});

test('the watch comes back after the line drops', async () => {
  let connections = 0, gone = 0;
  const mqttStandIn = async (p, onReport, { onClose }) => {
    const turn = ++connections;
    if (turn === 2) throw new Error('The printer did not answer on port 8883.');
    return { close: () => {}, publish: () => setImmediate(() => {
      onReport({ print: idle({ gcode_state: turn === 1 ? 'RUNNING' : 'FINISH' }) });
      if (turn === 1) onClose();
    }) };
  };
  const seen = [];
  await queue.watch(printer, (s) => { seen.push(s.gcode_state); return s.gcode_state === 'FINISH'; }, { mqtt: mqttStandIn, pause: 1, lost: () => gone++ });
  assert.deepEqual([seen, connections, gone], [['RUNNING', 'FINISH'], 3, 1]);
  await assert.rejects(queue.watch(printer, () => true, { mqtt: async () => { throw new Error('refused the access code'); } }), /access code/);
});

test('a notice goes to Windows and to the phone only where set, and its text is never run', async () => {
  const runs = [], posts = [];
  const exec = (cmd, args, o, done) => { runs.push({ cmd, args, env: o.env }); done(); };
  const post = async (url, o) => { posts.push([url, o.body]); return { ok: false, status: 403 }; };
  const text = 'q1 $(Remove-Item x) finished.';
  assert.deepEqual(await notify(text, { exec, post, platform: 'win32' }), []);
  assert.equal(runs[0].env.HYPHI_NOTICE, text);
  assert.ok(!runs[0].args.join(' ').includes('Remove-Item'));
  assert.equal(posts.length, 0);
  assert.deepEqual(await notify(text, { exec, post, platform: 'linux', url: 'https://example.test/t' }), ['phone notice (403)']);
  assert.deepEqual([runs.length, posts], [1, [['https://example.test/t', text]]]);
});

test('the watch reads a stand-in printer over MQTT', async () => {
  await standIn({ state: idle({ gcode_state: 'FINISH' }) });
  const seen = [];
  await queue.watch(printer, (s) => { seen.push(s.gcode_state); return true; }, { mqtt: lan.mqtt });
  assert.deepEqual(seen, ['FINISH']);
});
