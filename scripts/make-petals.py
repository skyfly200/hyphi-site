"""Makes the patterns of the folded lily for the customizers (customizer/shared/petals/*.bin), from the design files:

  python3 scripts/make-petals.py <origami-generative folder> <lily-petal-patterns folder>

A .bin file is a small picture of the flat sheet with 10 dots for each millimetre: 4 bytes "HP" + sides + quarter, 2 bytes for the
number of dots in a row, then runs: a byte with the color number, and the length in 1 or more bytes (7 bits each, lowest first).
quarter: only the lower left quarter is in the file, and the other three are its mirror images.
sides: 2 when the two sides of the sheet differ: first the side that lies on the plate, then the other side.
petals/panels.bin has the same form: the panels of the sheet, from which customizer/shared/petal-grow.js grows a pattern (1 petal, 2 body,
3 the rest, 0 borders). Its maker is in the design files, origami-generative/site-petals-seeded-2026-12-30.
"""
import re, struct, sys, zipfile
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw

generative, petals = map(Path, sys.argv[1:3])
OUT = Path(__file__).resolve().parent.parent / "customizer/shared/petals"
N = 1000

def write(name, sides, quarter):
    cells = np.concatenate([s.ravel() for s in sides]).astype(np.uint8)
    cuts = np.flatnonzero(np.diff(cells)) + 1
    starts = np.r_[0, cuts]; lengths = np.diff(np.r_[starts, len(cells)])
    data = bytearray(b"HP" + bytes([len(sides), quarter]) + struct.pack("<H", sides[0].shape[0]))
    for v, n in zip(cells[starts], lengths):
        data.append(int(v)); n = int(n)
        while n > 127: data.append(n & 127 | 128); n >>= 7
        data.append(n)
    (OUT / f"{name}.bin").write_bytes(data); print(name, len(sides), "sides", len(data), "bytes")

# the five patterns with a border round each panel: 0 border and lines, 1 windows. Both layers of the print are the same
for name in ["cells", "veins", "streams", "drops", "triangles"]:
    w = np.load(generative / f"patterns/bordered_{name}.npz")["window"].reshape(N, 2, N, 2).mean((1, 3)) >= 0.5
    off = max((w != w[::-1]).mean(), (w != w[:, ::-1]).mean())
    if off > 0.01: raise SystemExit(f"{name} is not the same in its four quarters: {off:.3f}")
    write(name, [w[:N // 2, :N // 2]], 1)

# Stargazer 2, from its print file. On the plate: the color of the 0.1 mm film, and what shines through it. Other side: the 0.2 mm panel
model = zipfile.ZipFile(petals / "lily-sheet-v7-stargazer-v2-4-color.3mf").read("3D/3dmodel.model").decode()
film, panel = (np.full((N, N), 255, np.uint8) for _ in range(2))
WHITE, RED, GREEN, GRAY = range(4)
for part, body in re.findall(r'<object id="([1-4])"[^>]*>(.*?)</object>', model, re.S):
    v = np.array([[float(a) for a in p] for p in re.findall(r'<vertex x="([^"]+)" y="([^"]+)" z="([^"]+)"', body)])
    t = np.array([[int(a) for a in p] for p in re.findall(r'<triangle v1="(\d+)" v2="(\d+)" v3="(\d+)"', body)])
    for z, face in ((0, film), (0.3, panel)):
        picture = Image.fromarray(face); draw = ImageDraw.Draw(picture)
        for tri in v[t[(np.abs(v[t][:, :, 2] - z) < 0.01).all(1)]]:
            draw.polygon([((x + 50) * N / 100 - 0.5, (y + 50) * N / 100 - 0.5) for x, y, _ in tri], fill=int(part) - 1)
        face[:] = np.asarray(picture)
film[film == 255] = WHITE
# 0 white, 1 red, 2 green, 3 pink (white film on red), 4 deep red (red film on gray)
out = np.select([(film == WHITE) & (panel == RED), (film == RED) & (panel == GRAY), film == RED, film == GREEN], [3, 4, 1, 2], 0)
other = np.where(panel == 255, film, panel); other = np.select([other == RED, other == GREEN, other == GRAY], [1, 2, 4], 0)
write("stargazer", [out, other], 0)
