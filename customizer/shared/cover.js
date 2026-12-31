// What covers a stem: heat shrink, or a braided nylon sleeve in its place, straight over the wires (Skyler, Dec 29). Used by the Stem and the Planter.
// The wall of the sleeve is that of Techflex Nylon Multi, 3/32 and 1/8 inch: 0.020 inch, give or take 0.015 (its data sheet, NMN). Heat shrink of these
// sizes is about as thick: 0.48 mm once it is shrunk (NTE thin wall). So a stem is about as thick in nylon as in heat shrink. The braid is drawn with
// 16 flat strands each way, two over and two under: an estimate. Nobody has made a stem with the sleeve yet.
// Each color is one that shops sell in both: heat shrink from 3/32 to 3/16 inch (NTE), and nylon multifilament or paracord sleeve. The shades are by eye.
import * as THREE from "three";

export const COVERS = { shrink: "Heat shrink", nylon: "Braided nylon" };
export const COVER_COLORS = { black: ["Black", 0x15151a], white: ["White", 0xe6e3da], gray: ["Gray", 0x74777d], green: ["Dark green", 0x2c3a2e], blue: ["Blue", 0x1c4fa6], violet: ["Violet", 0x783cc2], red: ["Red", 0xa3202c], orange: ["Orange", 0xd9621a], yellow: ["Yellow", 0xe0b51c] };
/** entries for fillSelect */
export const coverColors = (colors = COVER_COLORS) => Object.entries(colors).map(([id, [label, hex]]) => [id, label, false, `#${hex.toString(16).padStart(6, "0")}`]);
const NYLON_WALL = 0.51, SHRINK_WALL = 0.4;               // mm; the stems are drawn with heat shrink this thick over their wires
/** how much further out a stem goes in nylon than in heat shrink */
export const NYLON_MORE = NYLON_WALL - SHRINK_WALL;

const TILE = 4, SIZE = 256;                                // strands each way in one picture, and its size
const AROUND = 4;                                          // pictures round the stem
let made = null;
/** The braid as pictures that repeat: the shade of its color, and the direction its surface faces. */
function weave() {
  if (made) return made;
  const high = new Float32Array(SIZE * SIZE), wide = 0.45, mod = (a, n) => ((a % n) + n) % n;
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
    const a = ((x + y) / SIZE) * TILE, b = ((x - y) / SIZE) * TILE, i = Math.floor(a), j = Math.floor(b);
    const strand = (across, t) => {                        // t: how far along its two steps on top, 0 to 1
      const c = across - Math.floor(across) - 0.5;
      if (Math.abs(c) > wide) return -1;
      const round = Math.sqrt(1 - (c / 0.52) ** 2), thread = 0.88 + 0.12 * Math.abs(Math.sin((c + 0.5) * Math.PI * 4));      // four fine threads in a strand
      return (0.4 + 0.35 * round) * thread + 0.25 * Math.sin(Math.PI * t);      // it dives under at both ends
    };
    const step = mod(i - j, 4), over = step < 2;           // which of the two strands is on top here
    const ha = strand(a, (1 - step + (b - j)) / 2), hb = strand(b, (step - 2 + (a - i)) / 2);
    const first = over ? ha : hb, second = over ? hb : ha;
    high[y * SIZE + x] = first >= 0 ? first : second >= 0 ? 0.2 : 0;
  }
  const shade = new Uint8Array(SIZE * SIZE * 4), face = new Uint8Array(SIZE * SIZE * 4), at = (x, y) => high[mod(y, SIZE) * SIZE + mod(x, SIZE)];
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
    const k = (y * SIZE + x) * 4, h = at(x, y), n = new THREE.Vector3((at(x - 1, y) - at(x + 1, y)) * 5, (at(x, y - 1) - at(x, y + 1)) * 5, 1).normalize();
    shade.set([0, 1, 2].map(() => 255 * (0.25 + 0.75 * Math.min(1, h * 1.05))).concat(255), k);
    face.set([(n.x * 0.5 + 0.5) * 255, (n.y * 0.5 + 0.5) * 255, (n.z * 0.5 + 0.5) * 255, 255], k);
  }
  const picture = (data) => {
    const t = new THREE.DataTexture(data, SIZE, SIZE);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true;
    return t;
  };
  return (made = { map: picture(shade), normalMap: picture(face) });
}

/** Give a TubeGeometry of this length and radius (mm) the scale of the braid. */
export function braidTube(geometry, length, radius) {
  const uv = geometry.attributes.uv, along = (length * AROUND) / (2 * Math.PI * radius);
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * along, uv.getY(i) * AROUND);
  return geometry;
}

/** Color a material, and give it the look of the cover. gloss: the roughness of the heat shrink */
export function paintCover(material, cover, hex, gloss = 0.45) {
  const nylon = cover === "nylon", { map, normalMap } = nylon ? weave() : { map: null, normalMap: null };
  material.color.setHex(hex);
  material.roughness = nylon ? 0.62 : gloss;
  if (material.map !== map) { material.map = map; material.normalMap = normalMap; material.needsUpdate = true; }
}
