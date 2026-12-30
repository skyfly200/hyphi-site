# Makes customizer/glowflora-home/models/board.glb and board-top.png, board-under.png from the Planter's real board: the 3D export of EasyEDA (May 10),
# as it stands in gfh_v2_assembly.blend. read_board.py put its mesh in an .npz file: P points in mm, C the corners, O where each face starts, M the
# material of each face, cols and metal the materials. Top of the board: z = 0.
#   python3 scripts/make-planter-board.py board.npz customizer/glowflora-home/models
# The board, its copper and its print are flat, and 240 000 triangles in the export: here they are two pictures on one plate. The parts on it keep their real shape.
import json, struct, sys
import numpy as np
from PIL import Image, ImageDraw
from shapely.geometry import Polygon
from shapely.ops import unary_union

src, out = sys.argv[1:3]
d = np.load(src); P, M, cols, metal = d['P'].astype(float), d['M'], d['cols'], d['metal']
F = d['C'].reshape(-1, 3)
SILK, MASK, COPPER, HIDDEN = 24, 25, 26, 27                     # flat art; HIDDEN is copper under the mask
R, SIZE, BIG = 50.0, 1024, 4                                    # mm, px, drawn larger and made smaller, so the lines are smooth
z = P[F][:, :, 2]; mid = P[F].mean(1)
print({m: (z[M == m].min().round(2), z[M == m].max().round(2)) for m in (SILK, MASK, COPPER, HIDDEN)})

def art(top, name):
    im = Image.new('RGB', (SIZE * BIG, SIZE * BIG), (0, 84, 166)); dr = ImageDraw.Draw(im); k = SIZE * BIG / (2 * R)
    side = mid[:, 2] > -0.85 if top else mid[:, 2] <= -0.85
    flat = np.ptp(z, axis=1) < 0.02
    # the board still wears a logo from before Dec 2026, which the site does not show: its place stays empty
    old = top & (np.abs(mid[:, 0] - 20.7) < 5) & (np.abs(mid[:, 1] - 37.6) < 5) if top else np.zeros(len(F), bool)
    for m, color in ((MASK, (0, 84, 166)), (HIDDEN, (0, 66, 140)), (COPPER, (196, 168, 96)), (SILK, (240, 240, 240))):
        for t in F[(M == m) & side & flat & ~(old & (m == SILK))]:
            dr.polygon([((x + R) * k, (R - y) * k) for x, y in P[t][:, :2]], fill=color)
    im.resize((SIZE, SIZE), Image.LANCZOS).quantize(48).save(f'{out}/{name}.png', optimize=True)
art(True, 'board-top'); art(False, 'board-under')

# the outline with its larger holes, from all that is flat on top
top = [Polygon(P[t][:, :2]) for t in F[(M >= SILK) & (z.max(1) > -0.2) & (np.ptp(z, axis=1) < 0.02)]]
body = unary_union([p.buffer(0.02) for p in top if p.is_valid and p.area > 1e-6])
if body.geom_type != 'Polygon': body = max(body.geoms, key=lambda g: g.area)
hull = Polygon(body.exterior).buffer(0); holes = [Polygon(h) for h in body.interiors]
print('board', round(hull.area), 'mm2, holes', sorted(round(h.area, 1) for h in holes)[-12:])
keep = [h for h in holes if h.area > 5]
print([(round(h.area, 1), [round(v, 1) for v in h.bounds]) for h in keep])
rings = [list(hull.simplify(0.02).exterior.coords)[:-1]] + [list(h.simplify(0.02).exterior.coords)[:-1] for h in keep]

# the parts on the board, one mesh for each color; the LEDs under it are a file of their own, because they light up
rad = np.hypot(mid[:, 0], mid[:, 1])
parts = {}
for m in range(SILK):
    f = F[(M == m) & ~((mid[:, 2] < -1.71) & (rad > 43) & (rad < 47.8))]
    if len(f): parts.setdefault((*cols[m].round(2),), []).append(f)
blob, views, acc, meshes, nodes, mats = b'', [], [], [], [], []
def view(a, target):
    global blob
    views.append({'buffer': 0, 'byteOffset': len(blob), 'byteLength': a.nbytes, 'target': target}); blob += a.tobytes(); blob += b'\0' * (-len(blob) % 4); return len(views) - 1
lin = lambda c: [float(((v + 0.055) / 1.055) ** 2.4 if v > 0.04045 else v / 12.92) for v in c]
for color, fs in parts.items():
    f = np.concatenate(fs); q = np.round(P[f.ravel()], 3); v, ix = np.unique(q, axis=0, return_inverse=True); ix = ix.reshape(-1, 3)
    ix = ix[(ix[:, 0] != ix[:, 1]) & (ix[:, 1] != ix[:, 2]) & (ix[:, 0] != ix[:, 2])]
    v = v.astype('<f4'); ix = ix.astype('<u2' if len(v) < 65536 else '<u4')
    a = len(acc)
    acc += [{'bufferView': view(v, 34962), 'componentType': 5126, 'count': len(v), 'type': 'VEC3', 'min': v.min(0).tolist(), 'max': v.max(0).tolist()},
            {'bufferView': view(ix.ravel(), 34963), 'componentType': 5123 if ix.dtype == np.dtype('<u2') else 5125, 'count': ix.size, 'type': 'SCALAR'}]
    shiny = color[0] > 0.55
    mats.append({'pbrMetallicRoughness': {'baseColorFactor': [*lin(color), 1], 'metallicFactor': 0.55 if shiny else 0, 'roughnessFactor': 0.4 if shiny else 0.6}})
    meshes.append({'primitives': [{'attributes': {'POSITION': a}, 'indices': a + 1, 'material': len(mats) - 1}]}); nodes.append({'mesh': len(meshes) - 1})
doc = {'asset': {'version': '2.0', 'generator': 'make-planter-board.py'}, 'scene': 0, 'scenes': [{'nodes': list(range(len(nodes)))}], 'nodes': nodes, 'meshes': meshes, 'materials': mats, 'accessors': acc, 'bufferViews': views,
       'buffers': [{'byteLength': len(blob)}], 'extras': {'outline': [[[round(x, 2), round(y, 2)] for x, y in r] for r in rings]}}
text = json.dumps(doc, separators=(',', ':')).encode(); text += b' ' * (-len(text) % 4)
open(f'{out}/board.glb', 'wb').write(struct.pack('<4sII', b'glTF', 2, 12 + 8 + len(text) + 8 + len(blob)) + struct.pack('<I4s', len(text), b'JSON') + text + struct.pack('<I4s', len(blob), b'BIN\0') + blob)
print(len(parts), 'colors,', sum(len(f) for x in parts.values() for f in x), 'faces')
