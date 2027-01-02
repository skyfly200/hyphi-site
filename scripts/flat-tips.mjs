// The petal tips of the lily, cut straight across: the last step for customizer/shared/lily-fold.js.
//
//   node scripts/flat-tips.mjs customizer/shared/lily-fold.js
//
// The corners of the sheet are cut straight, 2 mm deep. The fold then turns the two ends of that cut back over the petal, so the top layer of a tip has a
// notch, with the straight end of the layer below under it. When the layers lie on each other, the notch is closed and the tip reads as one straight cut.
// The model leaves 0.8 mm between the layers, so there the notch shows. This fills it, level with the top layer: the tip is as wide and as long as before.
// Run it one time only: it stops when the notch is filled already.
import { readFileSync, writeFileSync } from 'node:fs';

const file = process.argv[2], CUT = 2, TURN = Math.SQRT1_2;          // mm; the outer strips fold over at 22.5 degrees from the middle of the petal
if (!file) { console.error('node scripts/flat-tips.mjs <lily-fold.js>'); process.exit(1); }
let text = readFileSync(file, 'utf8');
const read = (name, Type) => new Type(Uint8Array.from(Buffer.from(text.match(new RegExp(`export const ${name} = "([^"]*)"`))[1], 'base64')).buffer);
const position = [...read('position', Int16Array)], normal = [...read('normal', Int16Array)], sheet = [...read('sheet', Uint16Array)];
let index = [...read('index', Uint16Array)];

const add = (a, b, k = 1) => a.map((v, i) => v + b[i] * k), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], unit = (a) => a.map((v) => v / Math.hypot(...a));
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const at = (i) => position.slice(i * 3, i * 3 + 3).map((v) => v / 200);
function facing(i) {
  let x = normal[i * 2] / 32767, y = normal[i * 2 + 1] / 32767;
  const z = 1 - Math.abs(x) - Math.abs(y);
  if (z < 0) [x, y] = [(1 - Math.abs(y)) * (x < 0 ? -1 : 1), (1 - Math.abs(x)) * (y < 0 ? -1 : 1)];
  return unit([x, y, z]);
}
function point(p, n, uv) {
  const sum = Math.abs(n[0]) + Math.abs(n[1]) + Math.abs(n[2]);
  let [x, y] = [n[0] / sum, n[1] / sum];
  if (n[2] < 0) [x, y] = [(1 - Math.abs(y)) * (x < 0 ? -1 : 1), (1 - Math.abs(x)) * (y < 0 ? -1 : 1)];
  position.push(...p.map((v) => Math.round(v * 200))); normal.push(Math.round(x * 32767), Math.round(y * 32767)); sheet.push(...uv.map((v) => Math.round(v * 100)));
  return position.length / 3 - 1;
}

for (let corner = 0; corner < 4; corner++) {
  const flip = [corner & 1, corner & 2];
  // a place on the sheet: how far from the corner along the middle of the petal, and how far to the side; and back
  const place = (i) => { const [u, v] = [0, 1].map((k) => { const x = sheet[i * 2 + k] / 100; return flip[k] ? 100 - x : x; }); return [(u + v) * TURN, (u - v) * TURN]; };
  const back = (s, t) => [(s + t) * TURN, (s - t) * TURN].map((x, k) => (flip[k] ? 100 - x : x));
  const onCut = (i) => { const [s, t] = place(i); return Math.abs(s - CUT) < 0.012 && Math.abs(t) > 0.82; };
  if (sheet.some((_, i) => i % 2 === 0 && place(i / 2)[0] < CUT - 0.3)) throw new Error('the tips are filled already');
  // the ends of the cut, on the front and on the back of the two outer strips
  const chains = [];
  for (let f = 0; f < index.length; f += 3) {
    const t = index.slice(f, f + 3), k = t.findIndex((i) => !onCut(i));
    if (t.filter(onCut).length !== 2 || place(t[k])[0] > 8) continue;
    const [a, b] = [t[(k + 1) % 3], t[(k + 2) % 3]], [ta, tb] = [place(a)[1], place(b)[1]];
    if (Math.abs(ta - tb) < 0.01) continue;                          // the side of a strip
    const n = unit(cross(add(at(b), at(a), -1), add(at(t[k]), at(a), -1))), side = Math.sign(ta), front = n[2] > 0;
    let chain = chains.find((c) => c.side === side && c.front === front);
    if (!chain) chains.push(chain = { side, front, ids: new Map() });
    for (const i of [a, b]) chain.ids.set(Math.abs(place(i)[1]).toFixed(2), i);
  }
  if (chains.length !== 4) throw new Error(`corner ${corner}: ${chains.length} edges, not 4`);
  for (const c of chains) {
    c.list = [...c.ids].sort((a, b) => a[0] - b[0]).map(([, i]) => i);
    if (c.list.length < 5 || Math.abs(Math.abs(place(c.list.at(-1))[1]) - CUT) > 0.02) throw new Error(`corner ${corner}: this tip has no notch`);
  }
  // the walls of the notch go: they would be inside
  const layer = new Set(chains.flatMap((c) => c.list.map((i) => position.slice(i * 3, i * 3 + 3).join())));
  const before = index.length;
  index = index.filter((_, i) => { const f = i - (i % 3); return ![0, 1, 2].every((k) => onCut(index[f + k]) && layer.has(position.slice(index[f + k] * 3, index[f + k] * 3 + 3).join())); });
  const gone = (before - index.length) / 3, face = (a, b, c, n) => {
    const m = cross(add(at(b), at(a), -1), add(at(c), at(a), -1));
    if (Math.hypot(...m) < 1e-4) return;
    index.push(...(dot(m, n) > 0 ? [a, b, c] : [a, c, b]));
  };
  for (const c of chains) {
    // straight across from one end of the notch to the other, with the piece of sheet that the cut took off
    const ends = [c, chains.find((o) => o.front === c.front && o.side !== c.side)].map((o) => at(o.list[0])), middle = add(ends[0], ends[1]).map((v) => v / 2);
    const wide = Math.hypot(...add(ends[0], middle, -1)), aside = unit(add(ends[0], middle, -1)), flat = facing(c.list[3]);
    const level = unit(add(flat, aside, -dot(flat, aside)));
    c.line = c.list.map((i, k) => {
      const w = k ? Math.min(wide, Math.max(0, dot(add(at(i), middle, -1), aside))) : wide, p = add(middle, aside, w);
      return point(p, k < 2 ? facing(i) : level, back(TURN * (CUT + w), c.side * TURN * (CUT - w)));
    });
    for (let k = 0; k + 1 < c.list.length; k++) { const n = facing(c.list[3]); face(c.list[k], c.list[k + 1], c.line[k + 1], n); face(c.list[k], c.line[k + 1], c.line[k], n); }
  }
  // the edge of the new cut
  for (const c of chains.filter((x) => x.front)) {
    const under = chains.find((o) => !o.front && o.side === c.side), out = unit(add(at(c.line.at(-1)), at(c.list.at(-1)), -1));
    const [a, b] = [c, under].map((o) => [o.line[0], o.line.at(-1)].map((i) => point(at(i), out, [0, 1].map((k) => sheet[i * 2 + k] / 100))));
    // the back takes the places on the sheet of the front, so that the edge is a line on it, like the other edges
    b.forEach((i, k) => { sheet[i * 2] = sheet[a[k] * 2]; sheet[i * 2 + 1] = sheet[a[k] * 2 + 1]; });
    face(a[0], a[1], b[1], out); face(a[0], b[1], b[0], out);
  }
  console.log(`corner ${corner}: notch ${(Math.hypot(...add(at(chains[0].line.at(-1)), at(chains[0].list.at(-1)), -1))).toFixed(2)} mm deep filled, ${gone} faces out`);
}
const pack = (Type, list) => Buffer.from(Type.from(list).buffer).toString('base64');
for (const [name, Type, list] of [['position', Int16Array, position], ['normal', Int16Array, normal], ['sheet', Uint16Array, sheet], ['index', Uint16Array, index]]) text = text.replace(new RegExp(`(export const ${name} = ")[^"]*"`), (_, a) => `${a}${pack(Type, list)}"`);
writeFileSync(file, text);
console.log(`${index.length / 3} triangles, ${position.length / 3} points`);
