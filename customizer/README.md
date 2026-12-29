# Customizer

Full-page 3D product customizers. First product: Smart Sprout, at `/customizer/smart-sprout/`.

## Layout

| Path | What | Edit? |
|---|---|---|
| `src/`, `assets/v4.2/`, `web/worker.js`, `vendor/three/three*.js`, `vendor/three/addons/controls/`, `vendor/manifold-3d/` | The Smart Sprout customizer engine from Vector's bundle (2026-12-11 hand-off), copied as is. `assets/v4.2/ref_main_shell.*` and `src/assets-node.js` are left out (tests and Node only). | No. The seed scheme and geometry are frozen and parity-tested. Change them in the bundle, then copy again. |
| `vendor/three/addons/loaders/GLTFLoader.js`, `vendor/three/addons/utils/` | three.js 0.187.0 addons from the npm package, to load the GLB parts. | Only to match a new three.js version. |
| `smart-sprout/` | The page: `index.html`, `style.css`, `app.js`. | Yes. |
| `smart-sprout/models/` | Web copies of the fixed parts, mm, z up. | Make again with the steps below. |

## Models

| File | Source | Notes |
|---|---|---|
| `pcb.glb` | `SmartSprout_Main_PCB_obj.zip` (Drive, models_all_2026-12-10) | Decimated from 70k to 26k faces. EasyEDA OBJ frame: x 0..14, y -50.9..0, board top at z 0. |
| `stem.glb` | The 30 mm print parts of the stem (2026-12-28), with `scripts/make-sprout-stem.mjs` | Axis +z, base at z 0. |
| `flex.glb` | The LED board of the Sprout, folded for the 32 mm ornament with 12 sides (2026-12-28) | As is, z up. Only for the cutaway view (`inside.js`). The sizes are targets: the board is not drawn at this size yet. |
| `slide_base.glb` | `SmartSprout_Case_V4.1_14mm_Slide_Base.stl` | As is. |
| `usb_cover.glb` | `SmartSprout_USB_Cover_V4.2_TPU.stl` | Decimated to 6k faces. |

Converted with Blender 5.3 (bpy): import, Decimate (collapse), export glTF binary with `export_yup=False` so the mm, z-up numbers stay as they are.

## Assembly (approximate)

The case and the ornament come live from the worker. The fixed parts are placed in `app.js` from their bounding boxes and the hand-offs, not from a measured assembly:

- Board: rotated 90 degrees about z, USB end at +x, centred in the case, board top at z 2.43 (resting on the slide base rails).
- Stem: axis at board (7.0, 23.1) from the stem hand-off, base on the lid top (z 7.4).
- Ornament: the bottom of the folded ornament sits 2 mm down over the stem top (the stem's plain end).
- Slide base at the case bottom (z -4.7). USB cover over the port end, raised 1 mm.

Check these against the V4.1 Blender file before using the view for anything that needs real fits.
