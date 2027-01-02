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
| `pcb.glb` | `SmartSprout_Main_PCB_obj.zip` (Drive, models_all_2026-12-10) | `scripts/make-sprout-board.mjs`: all parts whole, the bare board as a plain plate of 0.8 mm. EasyEDA OBJ frame: x 0..14, y -50.9..0, board top at z 0. |
| `stem.glb` | The two ends of the stem: base and holder, version 8 (2026-12-29), with `scripts/make-sprout-stem.mjs` | Axis +z, 0 is the outside of the lid. |
| `stem_leaves.glb`, `stem_column.glb`, `stem_ribs.glb`, `stem_plain.glb` | The sleeve between them, one file for each stem design. Same script and file | As the stem. The page loads only the one you pick. |
| `inside.glb` | The LED board, folded for the 32 mm ornament with 12 sides, and the two wires. Same script and file | As the stem. Only for the cutaway view (`inside.js`). The sizes are targets: the board is not drawn at this size yet. |
| `case-cut.bin` | The openings and the inside of the case, version 3 (2026-12-28), with `scripts/make-sprout-case.mjs` | Frame of the case. `smart-sprout/worker.js` cuts the patterned skin with it. |
| `case-skin.bin` | The plain outside of the case, with no pattern, with `scripts/make-sprout-skin.mjs` | Frame of the case. `smart-sprout/skin.js` presses the pattern of the seed into it. |
| `button.glb` | The power button with the lit logo, from the model of the product pictures, with `scripts/make-sprout-cover.mjs` | Frame of the case. The strap is drawn, folded into the anchor hole. |
| `slide_base.glb` | `SmartSprout_Case_V4.1_14mm_Slide_Base.stl` | As is. |
| `usb_cover.glb` | `SmartSprout_USB_Cover_V4.2_TPU.stl`, 6k faces, with `scripts/make-sprout-cover.mjs` | Frame of the case. The strap is drawn, folded into the anchor hole. |

`slide_base.glb` was converted with Blender 5.3 (bpy): import, Decimate (collapse), export glTF binary with `export_yup=False` so the mm, z-up numbers stay as they are.

## Assembly

The case and the ornament come live from the worker. The fixed parts are placed in `app.js` with the numbers of the fit check of version 3 of the case (2026-12-28, frame of the case, mm):

- Board: rotated 90 degrees about z, USB end at +x, at (-25.09, -7), board top at z 2.73.
- Stem: axis at (-1.1, 0), 0 of the stem on the lid top (z 7.4). The corner of the ornament stands 40.4 mm above the lid.
- Slide base at z -4.5. The USB cover and the power button are in the frame of the case already.
- Drawn in `app.js` and `inside.js`, with no file: the battery, and the last bend of the flat tail to its connector.

## Hyphi Spire (`spire/`)

A preview. Spire is not in the catalog, so the page has no price and no cart. It is hidden: its switch is on the admin page, under Products (`products/lineup.json`).

- `column.js`: the shape, with all shape settings of the script, from the Gaudí column script in the sketchbook. Its first lines say what differs from the script. Roundness, taper and swell are additions. It also writes the print file.
- The print limits are in `column.js` too (`LIMITS`). No setting on the page, and no link, can go past them. A slider stops at the last value that prints and shows "Print limit". The limits: no 0.2 mm layer hangs out more than 45 degrees, a ridge is wide enough for one line of a 0.4 mm nozzle, room for the light core, and a height that fits a printer with 180 mm. They are checked with the real outlines and a slicer. They are estimates until a column at the limit is printed.
- `lights.js`: the light. A slim core has two spiral grooves, and takes two 300 mm warm filaments or two 300 mm pieces of thin addressable strip. A taller column gets the same length with fewer turns.
- `app.js`: the page. The light shines through the wall in a small shader, worked out from the spiral itself; there is no light map. On the screen the colors look as bright as warm white. In the hand they are about half as bright (estimate), because the strip must stay cool.
- `models/base.glb`: the base, from project files `hyphi/spire-customizer/light-core`, with `scripts/make-spire-base.mjs`. The ring between the base and the column is drawn in `app.js`, because each foot outline needs its own.

All sizes are estimates: nothing is printed or measured.

## Filament library (Dec 31)

`products/filaments.js` is the one list of our rolls: maker, name, material, color and stock. `PRINTED` in the same file says which roll each color of
the Stem, the Planter and the Sprout is printed from (a Stem case has two rolls). The customizers, the product pages, the checkout and the admin page
read colors from there, so change a color or add a roll only there.

- **Stock:** the switch of a roll is on the admin page, under Products, Filament (table `filament_stock`, migration 013). It goes before `stock` in the file.
- **Out of stock:** the color still shows, with "Out of stock" on its card, and can't be ordered. Randomize all can pick it too. A new visitor to the Stem starts with colors that are there; a saved or shared design keeps its own.
- **Colors:** `from: "photo"` was read from Skyler's print of that roll. `from: "estimate"` is by eye: replace it when there is a print to look at.
- Heat shrink and nylon are not filament, so `customizer/shared/cover.js` keeps those colors.
- After a color changes, draw the cards again: `node scripts/make-cards.mjs <page>`.

## Three modes, and parts that open (Dec 31)

The bar at the bottom has three modes (`shared/modes.js`), so each view shows only what you need there. Only Recenter floats over the product. The Spire
still has the round buttons.

- **Customize:** the small round button **Randomize all** (`shared/random.js`: every choice and the seed; Back in the browser returns the design from before. The new design shows in one go, and a small Hyphi loader turns on the button until then: `together()` in `shared/stage.js`, which waits for all that `asWork` or `latestOnly` of `shared/jobs.js` runs), under it **New patterns** (only what is grown by code grows anew, the choices stay; not there when nothing is grown), the cards, Share and the order button.
- **Control:** the lights, and a button for each part that opens or moves (`opens` of `createLights`). The parts also work with a tap on the model, in every mode.
- **Explore:** three buttons, and each does one thing (`createExplore`):
  - **How you see it:** each press is the next one: Solid, See-through, Cut open (only the Sprout with 12 sides), Wireframe (`shared/wire.js`).
  - **Info:** a dot on each part that you can see, in every view. A tap on a dot tells about that part under the buttons. The same button closes Info.
  - **Take apart:** every part comes off, one after the other (`shared/stepper.js`). The next press puts them back, also in the middle of a move.
- **Sprout:** tap the USB cover to open and close it (`smart-sprout/usb-cover.js`). **Stem:** tap the back to take it off, then the battery holder for its door (`shared/hand.js` moves both).

## Details, the tags on the model (Dec 29)

- `shared/cards.js`: the choices of the Stem, Planter and Sprout as cards with pictures, in place of the tabs and dropdowns of `shared/dock.js`, which the Spire has. `scripts/make-cards.mjs` draws the pictures from the page's own model. Draw them again after a change to the model, the lights, a color or the options.
- `shared/flat.js`: draws the product without WebGL.
- `shared/details.js`: the tags, their lines and the bar text. A page calls `createDetails({ stage, items })`. An item has a name, one line of text, more text, and the parts it is about. On a page with modes the tags are dots, there can be more than six, and an item with no place now has no dot. The Spire still has the tags with names. It can also have a dashed outline (`trace`) for a thing inside, and a button (`act`).
- `shared/sight.js`: finds if a mesh is between the camera and a place on the model.
- `glowflora-clip/backs.js`: the three backs of the Stem and how they swap.

## The unlisted address for friends

The live site shows this branch's customizers under a hard to guess folder, `/<word>/customizer/`. Rules in `_redirects` of the **main** branch pass that folder on to the deploy preview of this branch, so each push here shows there after its build. The address stays the same.

- `products/place.js` notices the folder (`window.HyphiBase`) and adds the class `is-shared`: no cart, no order button, no price, and links that stay inside the folder.
- Keep the addresses of files in the customizer pages relative (`../../products/...`), and put `HyphiBase` before an address in a script. `tests/place.test.mjs` checks this.
- `"friends": false` in `products/lineup.json` leaves a product out there.
- When this branch goes live, point those rules at the live folders (`/customizer/:splat 200`), so that old links keep working.
