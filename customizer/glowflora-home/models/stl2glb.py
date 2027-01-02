# Binary STL -> GLB (positions, crease normals, indices). usage: stl2glb.py in.stl out.glb [crease_deg]
import sys, struct, json, numpy as np
src, dst = sys.argv[1], sys.argv[2]
crease = np.radians(float(sys.argv[3]) if len(sys.argv) > 3 else 35)
b = open(src, 'rb').read()
n = struct.unpack('<I', b[80:84])[0]
rec = np.frombuffer(b[84:84 + n * 50], dtype=np.dtype([('n', '<f4', 3), ('v', '<f4', (3, 3)), ('a', '<u2')]))
V = rec['v'].reshape(-1, 3).astype(np.float64)
q = np.round(V / 1e-4).astype(np.int64)
_, pid, inv = np.unique(q, axis=0, return_index=True, return_inverse=True)
inv = inv.reshape(-1)
P = V[pid]
F = inv.reshape(-1, 3)
fn = np.cross(P[F[:, 1]] - P[F[:, 0]], P[F[:, 2]] - P[F[:, 0]])
area = np.linalg.norm(fn, axis=1)
keep = area > 1e-12
F, fn, area = F[keep], fn[keep], area[keep]
fu = fn / area[:, None]
# incident faces per vertex
inc = [[] for _ in range(len(P))]
for f, tri in enumerate(F):
    for v in tri: inc[v].append(f)
cos_c = np.cos(crease)
outP, outN, idx = [], [], np.zeros(F.shape, np.int64)
key = {}
for f, tri in enumerate(F):
    for c, v in enumerate(tri):
        fs = np.array(inc[v])
        ok = fs[(fu[fs] @ fu[f]) >= cos_c]
        k = (v, tuple(sorted(ok.tolist())))
        if k not in key:
            nrm = (fn[ok]).sum(0); nrm /= np.linalg.norm(nrm) + 1e-12
            key[k] = len(outP); outP.append(P[v]); outN.append(nrm)
        idx[f, c] = key[k]
pos = np.array(outP, np.float32); nor = np.array(outN, np.float32); ind = idx.reshape(-1).astype(np.uint32)
bin_ = pos.tobytes() + nor.tobytes() + ind.tobytes()
L = [len(pos.tobytes()), len(nor.tobytes()), len(ind.tobytes())]
gl = {"asset": {"version": "2.0", "generator": "stl2glb.py"}, "scene": 0, "scenes": [{"nodes": [0]}],
      "nodes": [{"mesh": 0, "name": dst.split('/')[-1][:-4]}], "meshes": [{"primitives": [{"attributes": {"POSITION": 0, "NORMAL": 1}, "indices": 2}]}],
      "buffers": [{"byteLength": sum(L)}],
      "bufferViews": [{"buffer": 0, "byteOffset": 0, "byteLength": L[0], "target": 34962}, {"buffer": 0, "byteOffset": L[0], "byteLength": L[1], "target": 34962},
                      {"buffer": 0, "byteOffset": L[0] + L[1], "byteLength": L[2], "target": 34963}],
      "accessors": [{"bufferView": 0, "componentType": 5126, "count": len(pos), "type": "VEC3", "min": pos.min(0).tolist(), "max": pos.max(0).tolist()},
                    {"bufferView": 1, "componentType": 5126, "count": len(nor), "type": "VEC3"},
                    {"bufferView": 2, "componentType": 5125, "count": len(ind), "type": "SCALAR"}]}
j = json.dumps(gl, separators=(',', ':')).encode(); j += b' ' * ((4 - len(j) % 4) % 4)
bin_ += b'\0' * ((4 - len(bin_) % 4) % 4)
out = struct.pack('<III', 0x46546C67, 2, 12 + 8 + len(j) + 8 + len(bin_)) + struct.pack('<II', len(j), 0x4E4F534A) + j + struct.pack('<II', len(bin_), 0x004E4942) + bin_
open(dst, 'wb').write(out)
print(dst, n, 'tris ->', len(pos), 'verts', len(out), 'bytes')
