// The two local channels of a Bambu printer in LAN Only + Developer Mode:
// MQTT on port 8883 (status and commands) and implicit FTPS on port 990 (files).
// No packages. Both send the access code, so both first check who answers.
import net from 'node:net';
import tls from 'node:tls';

/**
 * The printer's certificate is signed by Bambu, not by a public authority. Its
 * name is the serial number, and the first fingerprint we see is kept. A later
 * change stops the connection before the access code is sent.
 */
export function checkCert(cert, { serial, pins, channel }) {
  const name = cert?.subject?.CN, print = cert?.fingerprint256;
  if (name !== serial) throw new Error(`The device at this address is not your printer (it says it is "${name ?? 'nothing'}"). Check the IP address and the serial number.`);
  if (pins[channel] && pins[channel] !== print) throw new Error(`The printer's ${channel} certificate changed. If you updated or reset the printer, run setup again.`);
  pins[channel] = print;
}

/** Opens TLS to the printer, over `socket` if one is given. */
export function secure(printer, { port, channel, socket, session, timeout = 10_000 }) {
  return new Promise((done, fail) => {
    const s = tls.connect({ ...(socket ? { socket } : { host: printer.ip, port }), servername: printer.serial, rejectUnauthorized: false, session, maxVersion: 'TLSv1.2' });
    const no = (e) => { clearTimeout(timer); s.destroy(); fail(e); };
    const timer = setTimeout(() => no(new Error(`The printer did not answer on port ${port}.`)), timeout);
    s.once('error', no);
    s.once('secureConnect', () => {
      clearTimeout(timer);
      // A resumed session has no certificate: it was checked on the first connection.
      try { if (!s.isSessionReused()) checkCert(s.getPeerCertificate(), { ...printer, channel }); } catch (e) { return no(e); }
      done(s);
    });
  });
}

const str = (s) => { const b = Buffer.from(s); return Buffer.concat([Buffer.from([b.length >> 8, b.length & 255]), b]); };
export function packet(type, body = Buffer.alloc(0)) {
  const size = [];
  let n = body.length;
  do { const byte = n % 128; n = Math.floor(n / 128); size.push(n ? byte | 128 : byte); } while (n);
  return Buffer.concat([Buffer.from([type, ...size]), body]);
}
/** Cuts a byte stream into MQTT packets. */
export function packets(onPacket) {
  let held = Buffer.alloc(0);
  return (chunk) => {
    held = Buffer.concat([held, chunk]);
    for (;;) {
      let size = 0, i = 1, scale = 1;
      for (;;) {
        if (i >= held.length) return;
        size += (held[i] & 127) * scale; scale *= 128;
        if (!(held[i++] & 128)) break;
        if (i > 4) throw new Error('The printer sent a damaged message.');
      }
      if (held.length < i + size) return;
      const type = held[0], body = held.subarray(i, i + size);
      held = held.subarray(i + size);
      onPacket(type, body);
    }
  };
}

/** MQTT 3.1.1, QoS 0 only. Resolves once subscribed to the printer's reports. */
export async function mqtt(printer, onReport, { open = secure, onClose = () => {} } = {}) {
  const socket = await open(printer, { port: 8883, channel: 'mqtt' });
  let ready, broken, ping;
  const waiting = new Promise((done, fail) => { ready = done; broken = fail; });
  const timer = setTimeout(() => broken(new Error('The printer accepted the connection but did not answer.')), 10_000);
  const feed = packets((type, body) => {
    if (type >> 4 === 2) {
      if (body[1]) return broken(new Error('The printer refused the access code. Check it, and that LAN Only and Developer Mode are on.'));
      socket.write(packet(0x82, Buffer.concat([Buffer.from([0, 1]), str(`device/${printer.serial}/report`), Buffer.from([0])])));
    } else if (type >> 4 === 9) { clearTimeout(timer); ready(); }
    else if (type >> 4 === 3) {
      const nameEnd = 2 + body.readUInt16BE(0), from = (type & 6) ? nameEnd + 2 : nameEnd;
      let message;
      try { message = JSON.parse(body.subarray(from).toString('utf8')); } catch { return; }
      onReport(message);
    }
  });
  socket.on('data', (d) => { try { feed(d); } catch (e) { broken(e); socket.destroy(); } });
  socket.on('error', (e) => broken(e));
  socket.on('close', () => { clearInterval(ping); broken(new Error('The printer closed the connection.')); onClose(); });
  socket.write(packet(0x10, Buffer.concat([str('MQTT'), Buffer.from([4, 0xc2, 0, 60]), str(`hyphi-${process.pid}-${Date.now() % 1e6}`), str('bblp'), str(printer.code)])));
  try { await waiting; } catch (e) { clearTimeout(timer); socket.destroy(); throw e; }
  ping = setInterval(() => socket.write(packet(0xc0)), 30_000);
  return {
    publish: (message) => socket.write(packet(0x30, Buffer.concat([str(`device/${printer.serial}/request`), Buffer.from(JSON.stringify(message))]))),
    close: () => { clearInterval(ping); socket.end(packet(0xe0)); setTimeout(() => socket.destroy(), 500).unref(); },
  };
}

const plain = (host, port) => new Promise((done, fail) => {
  const s = net.connect({ host, port });
  s.once('error', fail); s.once('connect', () => done(s));
});

/** Puts one file in the top folder of the printer's storage and checks its size there. */
export async function upload(printer, name, data, { open = secure, dial = plain, timeout = 120_000 } = {}) {
  if (!/^[\w.-]+$/.test(name)) throw new Error(`"${name}" is not a safe file name.`);
  const control = await open(printer, { port: 990, channel: 'ftps' });
  let text = '', wake, failed;
  control.on('data', (d) => { text += d; wake?.(); });
  control.on('error', (e) => { failed = e; wake?.(); });
  control.on('close', () => { failed ??= new Error('The printer closed the file connection.'); wake?.(); });
  const reply = async () => {
    for (;;) {
      const end = text.match(/^(\d{3}) [^\n]*\n/m);
      if (end) { const got = text.slice(0, end.index + end[0].length); text = text.slice(got.length); return { code: Number(end[1]), line: end[0].trim() }; }
      if (failed) throw failed;
      await new Promise((done, fail) => {
        const timer = setTimeout(() => fail(new Error('The printer stopped answering during the upload.')), timeout);
        wake = () => { clearTimeout(timer); wake = null; done(); };
      });
    }
  };
  const say = async (command, ...want) => {
    if (command) control.write(`${command}\r\n`);
    const r = await reply();
    if (!want.includes(r.code)) throw new Error(`The printer refused ${command?.startsWith('PASS') ? 'the access code' : command ?? 'the connection'}: ${r.line}`);
    return r;
  };
  let pipe;
  try {
    await say(null, 220);
    await say('USER bblp', 331);
    await say(`PASS ${printer.code}`, 230);
    await say('PBSZ 0', 200);
    await say('PROT P', 200);
    await say('TYPE I', 200);
    const pasv = (await say('PASV', 227)).line.match(/\d+,\d+,\d+,\d+,(\d+),(\d+)/);
    if (!pasv) throw new Error('The printer gave no data port.');
    const port = Number(pasv[1]) * 256 + Number(pasv[2]);
    pipe = await dial(printer.ip, port);
    control.write(`STOR ${name}\r\n`);
    const started = await reply();
    if (![125, 150].includes(started.code)) throw new Error(`The printer refused the file: ${started.line}. Check the SD card.`);
    // The printer starts TLS on the data line only now, and wants the same session as the control line.
    pipe = await open(printer, { port, channel: 'ftps', socket: pipe, session: control.getSession?.() });
    await new Promise((done, fail) => { pipe.once('error', fail); pipe.end(data, done); });
    await say(null, 226);
    const size = Number((await say(`SIZE ${name}`, 213)).line.split(' ')[1]);
    if (size !== data.length) throw new Error(`The file on the printer is ${size} bytes, not ${data.length}. Send it again.`);
    control.write('QUIT\r\n');
  } finally { pipe?.destroy(); control.end(); setTimeout(() => control.destroy(), 500).unref(); }
}
