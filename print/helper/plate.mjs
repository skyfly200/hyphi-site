// Several pieces, or two colors, on one plate.
//
// Bambu Studio's command line can load a list of parts, each with a count and a
// filament, and arrange them (--load-assemble-list). It takes STL files, so the
// parts of a 3MF are written out as STL first, at the same place and size.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { entryData, readZip } from './zip.mjs';

const numbers = (s) => (s ?? '').trim().split(/\s+/).map(Number);
const attr = (tag, name) => tag.match(new RegExp(` ${name}="([^"]*)"`))?.[1];
/** A part may be moved on its plate, not turned or scaled: then its mesh is right as it is. */
function flat(tag, what) {
  const t = attr(tag, 'transform');
  if (t && numbers(t).slice(0, 9).some((v, i) => Math.abs(v - (i % 4 ? 0 : 1)) > 1e-6)) throw new Error(`${what} is turned or scaled in its file. Print it alone, or save it flat.`);
  return t ? numbers(t).slice(9) : [0, 0, 0];
}

/** The things on the plate of a 3MF: [{ name, meshes: [{ name, triangles }] }], triangles as 9 numbers each. */
export function partsOf3mf(file) {
  const xml = entryData(readZip(file).get('3D/3dmodel.model'))?.toString('utf8');
  if (!xml) throw new Error('This 3MF has no model.');
  const objects = new Map([...xml.matchAll(/<object\b([^>]*)>([\s\S]*?)<\/object>/g)].map(([, head, body]) => [attr(head, 'id'), { name: attr(head, 'name') ?? '', body }]));
  const mesh = (o, [dx, dy, dz]) => {
    const v = [...o.body.matchAll(/<vertex\b([^>]*)\/>/g)].map(([, t]) => [Number(attr(t, 'x')) + dx, Number(attr(t, 'y')) + dy, Number(attr(t, 'z')) + dz]);
    const triangles = [...o.body.matchAll(/<triangle\b([^>]*)\/>/g)].map(([, t]) => ['v1', 'v2', 'v3'].flatMap(k => v[Number(attr(t, k))]));
    if (!triangles.length || triangles.some(t => t.length !== 9 || t.some(n => !Number.isFinite(n)))) throw new Error(`The part "${o.name}" is damaged.`);
    return { name: o.name, triangles };
  };
  return [...xml.matchAll(/<item\b([^>]*)\/>/g)].map(([, item]) => {
    const o = objects.get(attr(item, 'objectid'));
    if (!o) throw new Error('This 3MF names a part it does not hold.');
    flat(item, `"${o.name}"`);
    const inside = [...o.body.matchAll(/<component\b([^>]*)\/>/g)].map(([, c]) => ({ o: objects.get(attr(c, 'objectid')), at: flat(c, `A part of "${o.name}"`) }));
    return { name: o.name, meshes: inside.length ? inside.map(c => mesh(c.o, c.at)) : [mesh(o, [0, 0, 0])] };
  });
}

export function stl(triangles) {
  const b = Buffer.alloc(84 + 50 * triangles.length);
  b.writeUInt32LE(triangles.length, 80);
  triangles.forEach((t, i) => t.forEach((n, k) => b.writeFloatLE(n, 84 + 50 * i + 12 + 4 * k)));
  return b;
}

/**
 * files: [{ path, count }], accent: names of the meshes in the second color.
 * Writes the parts and the list into `dir`. Returns { list, objects }.
 */
export function writePlate(dir, files, accent = []) {
  const objects = [], want = new Set(accent);
  let group = 0, n = 0, things = 0;
  for (const { path, count } of files) {
    const items = /\.stl$/i.test(path) ? [{ meshes: [{ name: '', path }] }] : partsOf3mf(readFileSync(path));
    for (const item of items) {
      things += count;
      // Meshes of one thing keep their places to each other when they share a number.
      const together = item.meshes.length > 1 ? Array.from({ length: count }, () => ++group) : null;
      for (const m of item.meshes) {
        const file = m.path ?? join(dir, `part-${++n}.stl`);
        if (!m.path) writeFileSync(file, stl(m.triangles));
        objects.push({ path: file, count, filaments: [want.delete(m.name) || accent.includes(m.name) ? 2 : 1], ...(together && { assemble_index: together, pos_x: [0], pos_y: [0], pos_z: [0] }) });
      }
    }
  }
  if (want.size) throw new Error(`The file has no part named ${[...want].join(' or ')} for the second color.`);
  const list = join(dir, 'plate-list.json');
  writeFileSync(list, JSON.stringify({ plates: [{ plate_name: 'plate', need_arrange: true, objects }] }));
  return { list, objects: things };
}
