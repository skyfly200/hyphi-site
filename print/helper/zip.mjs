// Just enough zip to read a 3MF, and to swap one small file inside it without
// touching the rest. No packages. No zip64: a print file is far below 4 GB.
import { crc32, deflateRawSync, inflateRawSync } from 'node:zlib';

const END = 0x06054b50, DIR = 0x02014b50, LOCAL = 0x04034b50;

/** Map of name -> entry. Throws on a file that is cut short or not a zip. */
export function readZip(buf) {
  let end = buf.length - 22;
  while (end >= 0 && buf.readUInt32LE(end) !== END) end--;
  if (end < 0) throw new Error('This is not a complete 3MF file.');
  const count = buf.readUInt16LE(end + 10), out = new Map();
  let at = buf.readUInt32LE(end + 16);
  for (let i = 0; i < count; i++) {
    if (buf.readUInt32LE(at) !== DIR) throw new Error('The 3MF file list is damaged.');
    const nameLen = buf.readUInt16LE(at + 28), extra = buf.readUInt16LE(at + 30), note = buf.readUInt16LE(at + 32);
    const name = buf.toString('utf8', at + 46, at + 46 + nameLen);
    const local = buf.readUInt32LE(at + 42);
    if (buf.readUInt32LE(local) !== LOCAL) throw new Error('The 3MF file is damaged.');
    const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
    const packed = buf.readUInt32LE(at + 20);
    out.set(name, {
      name, method: buf.readUInt16LE(at + 10), time: buf.readUInt32LE(at + 12), crc: buf.readUInt32LE(at + 16),
      size: buf.readUInt32LE(at + 24), raw: buf.subarray(start, start + packed),
    });
    at += 46 + nameLen + extra + note;
  }
  return out;
}

export function entryData(entry) {
  if (!entry) return null;
  const data = entry.method === 0 ? entry.raw : entry.method === 8 ? inflateRawSync(entry.raw) : null;
  if (!data) throw new Error(`${entry.name} uses a compression this helper does not know.`);
  if (crc32(data) !== entry.crc) throw new Error(`${entry.name} is damaged.`);
  return data;
}

export function makeEntry(name, data) {
  const body = Buffer.from(data);
  return { name, method: 8, time: 0x21 << 16, crc: crc32(body), size: body.length, raw: deflateRawSync(body) };
}

/** Entries back to a zip. Untouched entries keep their packed bytes. */
export function writeZip(entries) {
  const parts = [], dir = [];
  let at = 0;
  for (const e of entries.values()) {
    const name = Buffer.from(e.name, 'utf8');
    const head = Buffer.alloc(30);
    head.writeUInt32LE(LOCAL, 0); head.writeUInt16LE(20, 4); head.writeUInt16LE(0x800, 6); head.writeUInt16LE(e.method, 8);
    head.writeUInt32LE(e.time, 10); head.writeUInt32LE(e.crc, 14); head.writeUInt32LE(e.raw.length, 18);
    head.writeUInt32LE(e.size, 22); head.writeUInt16LE(name.length, 26);
    const row = Buffer.alloc(46);
    row.writeUInt32LE(DIR, 0); row.writeUInt16LE(20, 4); head.copy(row, 6, 4, 28); row.writeUInt16LE(0, 30); row.writeUInt32LE(at, 42);
    parts.push(head, name, e.raw); dir.push(row, name);
    at += head.length + name.length + e.raw.length;
  }
  const list = Buffer.concat(dir), end = Buffer.alloc(22);
  end.writeUInt32LE(END, 0); end.writeUInt16LE(entries.size, 8); end.writeUInt16LE(entries.size, 10);
  end.writeUInt32LE(list.length, 12); end.writeUInt32LE(at, 16);
  return Buffer.concat([...parts, list, end]);
}
