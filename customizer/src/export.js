// Binary STL and 3MF (store-only zip) writers for { positions: Float32Array, indices: Uint32Array }.

export function toSTL({ positions, indices }, header = "Smart Sprout customizer") {
  const nTri = indices.length / 3;
  const buf = new ArrayBuffer(84 + nTri * 50);
  const view = new DataView(buf);
  const h = new TextEncoder().encode(header.slice(0, 80));
  new Uint8Array(buf, 0, h.length).set(h);
  view.setUint32(80, nTri, true);
  let o = 84;
  for (let t = 0; t < nTri; t++) {
    const a = indices[t * 3] * 3, b = indices[t * 3 + 1] * 3, c = indices[t * 3 + 2] * 3;
    const ux = positions[b] - positions[a], uy = positions[b + 1] - positions[a + 1], uz = positions[b + 2] - positions[a + 2];
    const vx = positions[c] - positions[a], vy = positions[c + 1] - positions[a + 1], vz = positions[c + 2] - positions[a + 2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const L = Math.hypot(nx, ny, nz) || 1;
    nx /= L; ny /= L; nz /= L;
    view.setFloat32(o, nx, true); view.setFloat32(o + 4, ny, true); view.setFloat32(o + 8, nz, true);
    o += 12;
    for (const p of [a, b, c]) {
      view.setFloat32(o, positions[p], true);
      view.setFloat32(o + 4, positions[p + 1], true);
      view.setFloat32(o + 8, positions[p + 2], true);
      o += 12;
    }
    view.setUint16(o, 0, true);
    o += 2;
  }
  return new Uint8Array(buf);
}

function modelParts({ positions, indices }, meta) {
  const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  // shift onto the plate (min z = 0) as slicers expect for 3MF build items
  let minz = Infinity;
  for (let k = 2; k < positions.length; k += 3) minz = Math.min(minz, positions[k]);
  const parts = [];
  parts.push('<?xml version="1.0" encoding="UTF-8"?>\n<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02">\n');
  for (const [k, v] of Object.entries(meta)) parts.push(` <metadata name="${esc(k)}">${esc(v)}</metadata>\n`);
  parts.push(' <resources>\n  <object id="1" type="model" name="Smart Sprout shell">\n   <mesh>\n    <vertices>\n');
  for (let k = 0; k < positions.length; k += 3) {
    parts.push(`     <vertex x="${positions[k].toFixed(5)}" y="${positions[k + 1].toFixed(5)}" z="${(positions[k + 2] - minz).toFixed(5)}"/>\n`);
  }
  parts.push("    </vertices>\n    <triangles>\n");
  for (let t = 0; t < indices.length; t += 3) parts.push(`     <triangle v1="${indices[t]}" v2="${indices[t + 1]}" v3="${indices[t + 2]}"/>\n`);
  parts.push('    </triangles>\n   </mesh>\n  </object>\n </resources>\n <build>\n  <item objectid="1"/>\n </build>\n</model>\n');
  return new TextEncoder().encode(parts.join(""));
}

function packageFiles(model) {
  const types = new TextEncoder().encode('<?xml version="1.0" encoding="UTF-8"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>');
  const rels = new TextEncoder().encode('<?xml version="1.0" encoding="UTF-8"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>');
  return [["[Content_Types].xml", types], ["_rels/.rels", rels], ["3D/3dmodel.model", model]];
}

/** 3MF, uncompressed zip (sync). */
export function to3MF(mesh, meta = {}) {
  return zip(packageFiles(modelParts(mesh, meta)).map(([n, d]) => [n, d, null]));
}

/** 3MF with deflate-compressed entries (about 3x smaller); needs CompressionStream (browsers, Node 18+). */
export async function to3MFCompressed(mesh, meta = {}) {
  if (typeof CompressionStream === "undefined") return to3MF(mesh, meta);
  const files = packageFiles(modelParts(mesh, meta));
  const out = [];
  for (const [name, data] of files) {
    const stream = new Blob([data]).stream().pipeThrough(new CompressionStream("deflate-raw"));
    out.push([name, data, new Uint8Array(await new Response(stream).arrayBuffer())]);
  }
  return zip(out);
}

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(data) {
  let c = 0xffffffff;
  for (let i = 0; i < data.length; i++) c = CRC_TABLE[(c ^ data[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

// entries: [name, raw bytes, deflated bytes | null]
function zip(files) {
  const enc = new TextEncoder();
  const chunks = [];
  const central = [];
  let offset = 0;
  for (const [name, raw, deflated] of files) {
    const nameBytes = enc.encode(name);
    const crc = crc32(raw);
    const data = deflated ?? raw;
    const method = deflated ? 8 : 0;
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 20, true);
    local.setUint16(8, method, true);
    local.setUint32(14, crc, true);
    local.setUint32(18, data.length, true);
    local.setUint32(22, raw.length, true);
    local.setUint16(26, nameBytes.length, true);
    chunks.push(new Uint8Array(local.buffer), nameBytes, data);
    const cd = new DataView(new ArrayBuffer(46));
    cd.setUint32(0, 0x02014b50, true);
    cd.setUint16(4, 20, true);
    cd.setUint16(6, 20, true);
    cd.setUint16(10, method, true);
    cd.setUint32(16, crc, true);
    cd.setUint32(20, data.length, true);
    cd.setUint32(24, raw.length, true);
    cd.setUint16(28, nameBytes.length, true);
    cd.setUint32(42, offset, true);
    central.push(new Uint8Array(cd.buffer), nameBytes);
    offset += 30 + nameBytes.length + data.length;
  }
  const cdSize = central.reduce((s, c) => s + c.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, files.length, true);
  end.setUint16(10, files.length, true);
  end.setUint32(12, cdSize, true);
  end.setUint32(16, offset, true);
  const all = [...chunks, ...central, new Uint8Array(end.buffer)];
  const out = new Uint8Array(all.reduce((s, c) => s + c.length, 0));
  let p = 0;
  for (const c of all) {
    out.set(c, p);
    p += c.length;
  }
  return out;
}

/**
 * Multi-part 3MF: every part is a mesh object, combined as components of one build object so slicers
 * (Bambu Studio / Orca / Prusa) import them as parts of a single model and a filament can be set per part.
 * parts: [{ name, color: "#RRGGBB", mesh: { positions, indices } }]
 */
export async function to3MFParts(parts, meta = {}, { compress = true } = {}) {
  const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  let minz = Infinity;
  for (const p of parts) for (let k = 2; k < p.mesh.positions.length; k += 3) minz = Math.min(minz, p.mesh.positions[k]);
  const out = [];
  out.push('<?xml version="1.0" encoding="UTF-8"?>\n<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02">\n');
  for (const [k, v] of Object.entries(meta)) out.push(` <metadata name="${esc(k)}">${esc(v)}</metadata>\n`);
  out.push(' <resources>\n  <basematerials id="100">\n');
  for (const p of parts) out.push(`   <base name="${esc(p.name)}" displaycolor="${p.color ?? "#808080"}"/>\n`);
  out.push("  </basematerials>\n");
  parts.forEach((p, i) => {
    const { positions, indices } = p.mesh;
    out.push(`  <object id="${i + 1}" type="model" name="${esc(p.name)}" pid="100" pindex="${i}">\n   <mesh>\n    <vertices>\n`);
    for (let k = 0; k < positions.length; k += 3) {
      out.push(`     <vertex x="${positions[k].toFixed(5)}" y="${positions[k + 1].toFixed(5)}" z="${(positions[k + 2] - minz).toFixed(5)}"/>\n`);
    }
    out.push("    </vertices>\n    <triangles>\n");
    for (let t = 0; t < indices.length; t += 3) out.push(`     <triangle v1="${indices[t]}" v2="${indices[t + 1]}" v3="${indices[t + 2]}"/>\n`);
    out.push("    </triangles>\n   </mesh>\n  </object>\n");
  });
  const asm = parts.length + 1;
  out.push(`  <object id="${asm}" type="model" name="${esc(meta.Title ?? "Smart Sprout")}">\n   <components>\n`);
  parts.forEach((p, i) => out.push(`    <component objectid="${i + 1}"/>\n`));
  out.push(`   </components>\n  </object>\n </resources>\n <build>\n  <item objectid="${asm}"/>\n </build>\n</model>\n`);
  const model = new TextEncoder().encode(out.join(""));
  const files = packageFiles(model);
  if (!compress || typeof CompressionStream === "undefined") return zip(files.map(([n, d]) => [n, d, null]));
  const entries = [];
  for (const [name, data] of files) {
    const stream = new Blob([data]).stream().pipeThrough(new CompressionStream("deflate-raw"));
    entries.push([name, data, new Uint8Array(await new Response(stream).arrayBuffer())]);
  }
  return zip(entries);
}
