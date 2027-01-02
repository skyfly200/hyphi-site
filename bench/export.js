// STL, 3MF and zip writers. License: MIT
const enc = new TextEncoder();
const CRC = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
const crc32 = b => { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
export function zip(files) {
  const chunks = [], dir = []; let at = 0;
  for (const [name, data] of Object.entries(files)) {
    const n = enc.encode(name), d = typeof data === 'string' ? enc.encode(data) : data, c = crc32(d);
    const h = new DataView(new ArrayBuffer(30)); h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint32(10, 0x00210000, true);
    h.setUint32(14, c, true); h.setUint32(18, d.length, true); h.setUint32(22, d.length, true); h.setUint16(26, n.length, true);
    const e = new DataView(new ArrayBuffer(46)); e.setUint32(0, 0x02014b50, true); e.setUint16(4, 20, true); e.setUint16(6, 20, true); e.setUint32(12, 0x00210000, true);
    e.setUint32(16, c, true); e.setUint32(20, d.length, true); e.setUint32(24, d.length, true); e.setUint16(28, n.length, true); e.setUint32(42, at, true);
    chunks.push(new Uint8Array(h.buffer), n, d); dir.push(new Uint8Array(e.buffer), n); at += 30 + n.length + d.length;
  }
  const size = dir.reduce((s, x) => s + x.length, 0), end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, dir.length / 2, true); end.setUint16(10, dir.length / 2, true); end.setUint32(12, size, true); end.setUint32(16, at, true);
  const all = [...chunks, ...dir, new Uint8Array(end.buffer)], out = new Uint8Array(all.reduce((s, x) => s + x.length, 0));
  let o = 0; for (const x of all) { out.set(x, o); o += x.length; } return out;
}
export function stl(parts) {
  const n = parts.reduce((s, p) => s + p.mesh.t.length / 3, 0), b = new DataView(new ArrayBuffer(84 + n * 50));
  let o = 84; b.setUint32(80, n, true);
  for (const { mesh: { v, t } } of parts) for (let i = 0; i < t.length; i += 3) {
    const p = [0, 1, 2].map(k => [v[t[i + k] * 3], v[t[i + k] * 3 + 1], v[t[i + k] * 3 + 2]]);
    const a = p[1].map((x, k) => x - p[0][k]), c = p[2].map((x, k) => x - p[0][k]);
    let nr = [a[1] * c[2] - a[2] * c[1], a[2] * c[0] - a[0] * c[2], a[0] * c[1] - a[1] * c[0]];
    const L = Math.hypot(...nr) || 1; nr = nr.map(x => x / L);
    [nr, ...p].flat().forEach(x => { b.setFloat32(o, x, true); o += 4; }); o += 2;
  }
  return new Uint8Array(b.buffer);
}
const num = x => +x.toFixed(5);
const meshXml = ({ v, t }, dz = 0) => {
  let s = '<vertices>\n'; for (let i = 0; i < v.length; i += 3) s += `<vertex x="${num(v[i])}" y="${num(v[i + 1])}" z="${num(v[i + 2] - dz)}"/>\n`;
  s += '</vertices>\n<triangles>\n'; for (let i = 0; i < t.length; i += 3) s += `<triangle v1="${t[i]}" v2="${t[i + 1]}" v3="${t[i + 2]}"/>\n`;
  return s + '</triangles>';
};
const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
// Plain 3MF: one object per part, in its place on the plate, centred on an A1 mini bed (90, 90).
export function plain3mf(parts) {
  const res = parts.map((p, i) => `<object id="${i + 1}" name="${esc(p.name)}" type="model"><mesh>${meshXml(p.mesh)}</mesh></object>`).join('\n');
  const items = parts.map((p, i) => `<item objectid="${i + 1}" transform="1 0 0 0 1 0 0 0 1 90 90 0"/>`).join('');
  return zip({
    '[Content_Types].xml': '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>',
    '_rels/.rels': '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>',
    '3D/3dmodel.model': `<?xml version="1.0" encoding="UTF-8"?><model unit="millimeter" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02"><resources>${res}</resources><build>${items}</build></model>`,
  });
}
// Bambu Studio project for a lily sheet: Skyler's v11 project with the new mesh and the settings that go with it.
export function lily3mf(template, part, params, name, png) {
  const f = { ...template }, z = part.stats.box, hz = (z.min[2] + z.max[2]) / 2, faces = part.mesh.t.length / 3;
  const sub = (s, re, rep) => { if (!re.test(s)) throw new Error('The project template does not match.'); return s.replace(re, rep); };
  f['3D/Objects/object_1.model'] = f['3D/Objects/object_1.model'].replace('@MESH@', () => meshXml(part.mesh, hz));
  f['3D/3dmodel.model'] = sub(f['3D/3dmodel.model'], /(<item objectid="2"[^>]*transform=")[^"]*/, `$11 0 0 0 1 0 0 0 1 90 90 ${num(hz)}`);
  let c = f['Metadata/model_settings.config'].replace(/Lily sheet v11 - 100mm, wide folds\.stl/g, () => esc(name + '.stl')).replace(/face_count="\d+"/g, `face_count="${faces}"`);
  c = c.replace(/(source_offset_z" value=")[^"]*/, `$1${num(hz)}`);
  f['Metadata/model_settings.config'] = sub(c, /(<assemble_item [^>]*transform=")[^"]*/, `$11 0 0 0 1 0 0 0 1 90 90 ${num(hz)}`);
  const j = JSON.parse(f['Metadata/project_settings.config']);
  j.layer_height = j.initial_layer_print_height = String(params.layer);
  j.filament_flow_ratio = j.filament_flow_ratio.map(() => String(params.flow));
  f['Metadata/project_settings.config'] = JSON.stringify(j, null, 4);
  const p = JSON.parse(f['Metadata/plate_1.json']);
  Object.assign(p.bbox_objects[0], { name: name + '.stl', layer_height: params.layer }); f['Metadata/plate_1.json'] = JSON.stringify(p);
  if (png) for (const k of ['plate_1', 'plate_no_light_1', 'top_1', 'plate_1_small', 'pick_1']) f[`Metadata/${k}.png`] = png;
  return zip(f);
}
