# GlowFlora Home 3D customizer: to test

Page: `/customizer/glowflora-home/`. Built on the shared stage (`customizer/shared/stage.js`), the same one Smart Sprout now uses.

## What it is
- Case parts: the current CAD rebuild (`hardware/glowflora-home/v2-rebuild`, "v2r"), baked to GLB (17 files, 3 MB).
- Shell and lid: drawn in the page as surfaces of revolution from the v2r numbers, so the pattern can be pressed in. A new case profile (the tapered redesign) only needs new numbers at the top of `app.js`.
- Pattern: `pattern-worker.js` runs the shared engine (`src/patterns.js`, unchanged) in a worker. Sides are an unrolled strip that fades flat at the back (behind the port); the top is a disk that fades round the nut. New seed domains (`glowflora-home.side.v1|`, `glowflora-home.top.v1|`), so GlowFlora patterns differ from Smart Sprout ones for the same seed. Pattern size 2x to 5x of Smart Sprout's, groove depth 0 to 1.2 mm.
- Blooms: stand-in lilies (6 creased petals, iridescent paper look). No folded origami model exists yet; the only lily file on Drive is the flat crease pattern.
- Board: a plain 100 mm disk (no board model in the v2r set). The 12 underside LEDs, wires and the 18650 are the v2r reference parts.
- Lights: two zones like the app, blooms and base ring, each with effect, colour and brightness. "Music" is a made-up beat, not real audio.
- Blooms (3, 4, 5) and pot colour come from `products/catalog.json`. Add to cart stays off while the product is "coming-soon".

## Checked in the cloud (headless Chromium, software WebGL, Dec 17)
- Desktop 1440 x 900 and phone 390 x 844: no console errors or failed requests.
- All 7 patterns grow in under 0.3 s each (reaction about 1.3 s). Seed, pattern, size, depth, blooms, pot and paper all update the view and the link.
- Take apart, see-through case, part picking and labels, light effects.
- axe-core (WCAG 2.1 AA and best practice): no violations in any mode.
- Smart Sprout retested after the stage move: same results, axe clean.

## Needs a person
- [ ] Real phone and GPU: speed of the depth slider, frame rate with 5 blooms lit, touch controls.
- [ ] Pattern size and depth look right on the real 106 mm case. Is 3x the right default?
- [ ] Bloom count and stem height: the stand-in stems put the blooms 230 to 270 mm up.
- [ ] Part fits next to the v2r renders.
- [ ] Glow colour and brightness next to the real lamp.
- [ ] Reduced motion: still frame for effects, instant camera.

## Not built yet
- STL export of the patterned shell and lid for printing.
- Controlling a real lamp (WLED) from the page.

## 14 mm base and the seven base patterns (Dec 22)

The Planter customizer now shows the 14 mm base (v2s variant E4) and offers the seven base patterns as customer options.

- Body: a pot taper from 110 mm at the foot to 118 mm at the rim, with the lip, the flat rim ring and the lid 2 mm down inside it. The shell edge is at 14 mm, above the glow band. The USB-C slot, the thumb wheel dish and the IR window are in the shell wall. The lid has the six-sepal calyx round the nut. The base and glow band are the print files (`models/v2s_base.glb`, `models/v2s_glow_band.glb`, made from the STL files with `models/stl2glb.py`). The shell and lid are drawn from the numbers in `gfh_v2s_model.py`.
- Patterns: Voronoi, Hyphae (denser), Contours, Pebbles (smaller), Truchet, Cellular automata (rule 30) and Moire ripples. Each has its own size and fixed settings from `hyphi/patterns/presets.json`. Cellular and ripples come from the shared Hyphi pattern module, copied into `customizer/src/hyphi/` (the engine files in `customizer/src/` are unchanged).
- The worker is the same code as `gfh_v2s_gen_maps.mjs`, with the same seed domains. With the seed `glowflora`, each option gives the same pattern fingerprint and settings as its print files (checked in Node for voronoi, hyphae, cellular and moire ripples).
- Picking a pattern sets its own size. The size slider then changes it. Groove depth is for the sides (default 1.0 mm); the top is 0.8 of it.
- Old links still open. A link with the old Reaction pattern opens on "Chosen by the seed". The seed draws a new pattern on the new base, because the base and seed scheme changed. The design record engine is now `glowflora-home-v2s-e4+seed-v2`.

Differences from the print files:
- The relief is drawn on a 0.35 mm grid, so very thin grooves (Pebbles, 0.4 mm floors) look softer than in the STL.
- The opening shapes are close to the CAD (the same sizes and 45 degree flares), but the channels behind them are not drawn.
- The skin and inner wall of the shell are separate surfaces, not one solid.

To check: open the customizer with `#seed=glowflora&sp=<option>&tp=<option>` and compare with `hardware/glowflora-home/v2s-shell-redesign/renders/gfh_v2s_E4_7patterns_hero_2026-12-22b.jpg`.

## Zoom to the change, and stems that bend out (Dec 22, later)

Skyler: the view should zoom in on what a setting changes, above all the pattern when the seed changes; and the stems bend straight out from where they join, so the flowers face out, with no S bend back up.

- A new seed, a pattern, size, depth or pot change zooms to the base (side pattern: low view; top pattern: high view; the rest: a 3/4 view). Blooms or paper zoom to the flowers. The camera keeps its direction round the planter. Fit view goes back to the whole planter. (`focus()` in `shared/stage.js`.)
- Stems: one stem rises from the nut and ends in the top bloom, leaning about 18 degrees. The other blooms branch off it lower down, and each branch only leans further out along its length (20 to 58-68 degrees), so its bloom faces out. Reference: the event photo of the Planter.
- Checked: desktop 1300 x 850 and phone 390 x 844, no console errors.

## Take it apart in steps (Dec 22, later)

Skyler: How it works should be a stepper that takes the planter apart one stage at a time, with fewer labels, each stage about different parts.

- How it works now has Back and Next step buttons, a step title and one line on what happens, and a "Go to a step" slider (0 to 7). The quick Take apart button takes off the next part each time.
- Each step lifts the parts it takes off, shows only their labels and zooms to them (small parts get some of the planter round them). Parts from the step before are set aside, so the view is never busy. Tapping a part in the list goes to the step that takes it off. Leaving How it works puts it back together.
- Order: the v2r assembly order (`hardware/glowflora-home/v2-rebuild/README.md`, steps 9 to 2) run backwards: nut, lid, shell, collar, frame with the stem, board with the battery, glow band off the base.
- Inferred, not in the files: the lid comes off before the shell on the 14 mm base (the v2r notes say "lift the shell and lid off" together); the battery comes out with the board (the notes do not say where it sits); the collar slides up the stem (it is one part in the view, so it does not open into two halves).
- Stage hooks added for this (`explodeAt`, `showTag` in `shared/stage.js`); Smart Sprout and the Clip do not use them, so their Take apart slider is unchanged.

## One bar, and Take apart that turns round (Dec 27)

The page is much simpler now. The notes above on panels, view buttons and How it works are history. The new page is described at the end of `docs/glowflora-clip-customizer-to-test.md`.

## Four flowers, and the E6d base (Dec 29)

- Four flowers are the default (Skyler, Dec 28), here and on the product page. Prices (Skyler, Dec 29): three flowers $315, four $333, five $345. The flower size, the stem shape, the pot and the pattern do not change the price.
- Plants (`shared/sizes.js`): the first branch starts 32 mm up the main stem on every plant (it was 37 mm with three and four flowers). With four, the flowers have about 6 mm more room between them. With five, each side stalk is 8 to 10 mm longer. With three, the top flower is 7 mm lower. The total height of the other two is not changed.
- Base: E6d (Skyler's pick). `models/v2s_base.glb` and `models/v2s_glow_band.glb` come from its print files with `models/stl2glb.py`. The shell and lid are the same as in E4, so all seven patterns work as before.
- Glow: the band goes down to the table, with no lines from ribs. The light on the band and the pool of light on the table are drawn, with the small unevenness of the light simulation. They are not measured on a real print. The band test arcs on the print list show the real glow.

## The new lid center (E6d3, Dec 29)

- Skyler picked the new lid center: small petals, a pattern that runs up to the nut, and a nut with facets from the lid to the stem and no hex.
- `models/v2s_nut.glb` is the nut from the E6d3 web model, in mm. It replaces the v2r hex nut. The nut has a flat ledge, 0.2 mm wide, in each of its dips at z 91.6, where the wall over the thread ends. On the page the ledge has the shading of the wall above it, because it showed as a bright line. The shape is not changed. The base, the glow band and the shell are the same as in E6d.
- The lid is drawn in `app.js` from numbers measured on the E6d3 lid file: hole radius 9.3 mm, petals 2.4 to 8 mm long and 2.2 mm high. The seven patterns start 0.5 mm from the hole. The flat triangles in the Cellular automata pattern belong to that pattern: the E6d3 lid file has them too.
- The top pattern has a new start radius, so the middle of the lid is not the same as before for the same seed. The pattern on the side does not change.
- The nut must turn, so a small gap shows between the nut and the lid: 0.65 mm at the ridges and 1.75 mm in the dips (from the print model, not measured on a print).

## The four-flower plant (Dec 29)

- The plant with four flowers has the branch layout of the pattern reel, which Skyler approved ("the spacing on the last planter looks great"). It replaces the four-flower numbers above. The numbers are in `shared/sizes.js`.
- The plant with four opens from the same side as in the reel, so each flower shows. The plants with three and five flowers are not changed.

## Side and top patterns apart (2026-12-29)

Skyler: the settings decide which pattern is on the top and which is on the side. The seed decides only how these patterns look. One checkbox lets the seed pick everything.

- The Pattern tab has two rows. The first row sets where the pattern goes: "Side and top", "Side" or "Top". The second row sets the pattern. A pick for "Side" or "Top" splits the two. "Side and top" makes them the same again.
- The Seed tab has the checkbox "Let the seed pick the patterns too". When it is on, the seed picks one of the patterns for each face, apart. When you clear it, the patterns that show stay.
- A new visitor starts with Cellular automata on both faces and the checkbox clear.
- In the link, `sp` and `tp` have the new value `any` (code `y`). The old value `auto` (code `a`) has the same result as before: one pattern for both faces, picked by the seed. A link with settings but without a pattern also opens as `auto`.
- The grooves of the lid now get less light the deeper they are. Before, the lid faced the light and its pattern was hard to see. The model did not change.
- Two ideas for richer patterns are drawn, not built: rippled panels and petals. The code of the drawings is `hyphi/patterns/planter-ideas-2026-12-29` in the project files.

## Stem cover and color (2026-12-29)

Skyler: color options for the heat shrink or the nylon cover on the Stem, the Planter and the Sprout, and a stem design choice on the Sprout.

- `customizer/shared/cover.js` holds the covers and the colors for the Stem and the Planter. The nylon is a braided sleeve (its wall: see the last section): 16 strands each way, two over and two under.
- Short pieces of heat shrink hold the ends of the sleeve. On the Planter they also cover the joints of the branches.
- The Sprout has four printed stem designs: Leaves, Diamond (before: Twisted), Flowing ribs and Plain (models of 2026-12-29, not printed). Heat shrink and nylon are for the Stem and the Planter only.
- On the Stem, only black heat shrink can be ordered. The other covers and colors have no price and nobody has made one. The colors are our picks.

## 2026-12-29: patterned flowers, a flower on the Sprout, and polytopes

Skyler: patterned multicolor flowers on the Stem, the Sprout and the Planter, flowers on the Sprout, and polytopes on the Stem and the Planter.

- `customizer/shared/petals.js` puts a printed pattern on the folded lily: Cells, Leaf veins, Streams, Drops, Triangles and Stargazer. `scripts/make-petals.py` makes the small files in `customizer/shared/petals/` from the print designs. The morel pattern is not used.
- The five patterns with a border have the flower color on the lines and white windows. A light flower has gray windows. Stargazer has its own five colors on the two sides of the sheet. All colors are estimates.
- `customizer/shared/polytope.js` puts a fold-up ornament of the Sprout on a stem. `scripts/make-polytopes.mjs` makes the models.
- Stem: a polytope is 36 mm from corner to corner. This is an estimate: it is the size that holds each light. The tetrahedron is too low for the lights, so the Stem does not have it.
- Planter: a polytope grows with the flower size, to 48 mm for the large size and 38 mm for the medium size. These are estimates. The polytopes do not touch each other on any plant.
- The open corner of a polytope is a round hole of 7 mm. The customizer shows a collar in it on the thinner stems. The collar is drawn, not designed.
- Sprout: the lily is folded from a sheet of 60 mm, about 33 mm high. This is an estimate. It has one light. The board with one LED on each face does not fit it.
- Nothing here adds to a price. On the Stem and the Sprout, each new choice shows "(soon)" and can't be ordered. The Planter is coming soon.

To check:

- [ ] A real print and fold of each pattern. The first print of Cells cracked at the folds.
- [ ] A lily from a 60 mm sheet: can you fold it, and does it stay in the cup?
- [ ] A collar for the 7 mm hole, on the Stem and on the Planter.
- [ ] The patterns on a phone: sharp from near and from far, and quick to change.

## Joints, sides and lists (Dec 29, evening)

- **Side patterns of the Planter:** each of them goes all the way round. The plain line was not in the case design. It came from the drawing method: a strip of 6 mm stayed flat where the two ends of the pattern meet. The print files that exist still have that line. Make them again before you print one.
- **Joint below the lily or the shape:** one form for the three products, in `customizer/shared/joint.js`. It starts level with the stem and ends level with what stands on it, with the same slope at both ends.
  - Stem and Planter with a lily: a second piece of heat shrink, as before. It must shrink onto a wide base, about 10 mm on the Stem. Nobody has tried that size.
  - Stem and Planter with a polytope: a printed calyx is necessary, because the end follows the faces of the shape. There is no print file.
  - Sprout: a printed calyx in the color of the stem. It takes the place of the cup of stem version 8, so that file must change. Put the calyx on the stem, put the wires through it, then glue the lily or the ornament in it. The sizes are estimates.
- **Sides of the Sprout case:** the plain sides in `customizer/assets/v4.2` had dents of up to 0.28 mm from an older pattern. Each new pattern came on top of them. `customizer/smart-sprout/skin.js` now starts from a clean outside and presses the pattern straight into the surface, also on the rounded edges. The top did not change. The print files of the case (version 3, Voronoi and Pebbles) do not have the double pattern. The printable export of the engine still uses the old sides.
- **Petal patterns:** Streams and Drops took the places of Ripples and Loops. Old links and saved designs open the new ones.
- **Lists on a computer:** from 721 px wide, the tabs and the choices go on in more lines. Where a row still slides, the mouse wheel and the arrow keys move it, it has a thin scroll bar, and its edge fades.

To check:
1. Turn the Planter with each side pattern, and look at the side above the IR window.
2. Look at the joint on each product, with the lily and with a shape.
3. Look at the sides of the Sprout with each pattern.
4. On a computer, open the Stem's Flower tab and pick the last choice with a mouse.

## The lily's depth (Dec 29, night)

Skyler: the fold panels of the lily "all look totally flat". The shape did not change. Its shading did, on the Stem, the Planter and the Sprout (`customizer/shared/lily-look.js`):

- Each panel between the folds looks a little round. `lily-fold.js` has a new map for it, `curve`.
- The folds also shade direct light. Before, they shaded only the soft light of the room.
- On the Planter and the Sprout, the light in the flower comes through the folds, less where layers overlap. Before, every petal had one even glow.
- Skyler, Dec 29, on the curve in a drawing: "Strong enough". The strengths are set by eye, with drawings from the page's own 3D code. They are not measured on a real flower.
- If a device cannot build the new shader, the petals go back to their plain look.

To do:

- [ ] Look at the lily from the side on your phone, with the light on and off.
- [ ] Turn it: does it move smoothly?

## Two more patterns: rippled panels and petals (Dec 29, late, draft)

Skyler picked "Both" of the two ideas.

- **Rippled panels:** cells with a groove round each one. Fine ripples fill each cell. They follow the edge, run one way, or go out in rings.
- **Petals:** rows of petals that overlap, with a rib and veins. On the top they open out from the stem.
- Each one can go on the side, the top, or both. On the side they go all the way round with no line.
- They cost nothing more. Links and designs that leave the choice to the seed in the old way ("auto") still pick from the first seven patterns.
- **No test print yet.** The ripples are 1.9 mm apart at the usual size. At the smallest size they are 0.8 mm apart, and a 0.4 mm nozzle can lose them.
- **Code:** `customizer/src/hyphi/panels-petals.js`.

## The joint below the lily

The sharp edges of the folds showed as thin light lines through the joint, by up to 0.06 mm. The joint is now 0.15 mm outside the lily (0.11 mm on the Sprout). This is on the Planter, the Stem and the Sprout.

## A slimmer nylon sleeve and more stem colors (Dec 29, late, draft)

Skyler: the nylon is "probably thicker than it really would need to be"; no heat shrink and nylon together; more colors for both. This is on the Stem and the Planter.

- **Nylon:** the sleeve goes straight over the wires. It is not on top of heat shrink. Only short pieces of heat shrink hold its ends.
- **Wall:** 0.51 mm (0.020 inch, plus or minus 0.015). The source is the Techflex data sheet for Nylon Multi, sizes 3/32 and 1/8 inch: https://www.cableorganizer.com/cdn/shop/files/NMN-Nylon_Multi.pdf
- **Heat shrink:** 0.48 mm after it is shrunk, for 3/32 and 1/8 inch. The source is NTE: https://blog.nteinc.com/hs_tubing/thin_wall.php
- So a Stem is 3.2 mm wide in nylon and 3.0 mm in heat shrink. Before, nylon was 4.2 mm.
- **Estimates:** the wires together are 2.2 mm wide, from our drawing. Nobody measured them. The look of the braid and the shades of the colors are by eye.
- **Colors (9, the same for both):** black, white, gray, dark green, blue, violet, red, orange, yellow. NTE sells heat shrink of these sizes in black, blue, red, green, yellow, white, clear, brown, gray, orange and violet. The Techflex sheet has nylon in black. White, gray, blue, orange, red, purple and yellow are special orders there. Shops sell paracord sleeve in small lengths in these colors and in green, for example https://mainframecustom.com/product-tag/lc-coreless-paracord . That page does not say what the sleeve is made of.
- The new colors have no price and are not in stock. On the Stem they can be viewed, not ordered.

## Ornament edges closed (Dec 30, draft)

Skyler: "There are some small gaps between the panels on the sprout here".

- **Cause:** an ornament prints flat and folds. Each folded panel stops 0.1 to 0.35 mm before its edge. Light showed through the slit.
- **Fix:** a thin bar in the color of the frame fills each edge, 0.006 mm below the faces. The corners also come to a point. This is on the five shapes of the Sprout, the Stem and the Planter.
- **Print files (not changed):** the folded print files of 2026-12-28 (32 mm) have the same slits, 0.3 to 0.8 mm wide. The edges that fold have a film behind the slit. Light goes straight through on the other edges: 4 of 6, 9 of 12, 7 of 12, 19 of 30 and 12 of 30 (4, 6, 8, 12 and 20 sides).
- **Code:** `customizer/shared/seams.js`.

## Lily patterns that grow from the seed (Dec 30, draft)

Cells, Leaf veins, Streams, Drops and Triangles are now made in the browser from the seed of the design. Stargazer stays a drawing.

- Planter: each flower gets its own drawing of the same kind. Push New: all of them change.
- Sprout (Lily charm): push New: the petals change with the case.
- Stem: it has no seed. Push the pattern that is on: the flower gets a new drawing. The first one is the approved drawing.
- Copy the link and open it in a private window: the flowers are the same.
- Old links: the Stem opens the same flower as before. On the Planter and the Sprout, a design with one of these five patterns keeps its pattern and color, but its petals now come from its seed.

## The calyx, the printed cup under the lily (Dec 30, draft)

- Stem and Planter with the lily: the cup from hyphi/calyx (round 2) holds the flower. It is 12.4 mm long on the Stem, and has two larger sizes for the 120 mm and 150 mm flowers. It has the color of the stem.
- The stem ends 3.5 mm above the closed point of the lily. Thus the flower of the Stem stands 6.5 mm higher than before. The branches of the Planter are shorter by the same difference, thus its flowers stay in their place.
- Take apart on the Stem: charm, light, calyx, sleeve.
- The lock bead is not drawn, because it is hidden in the flower.
- Polytopes: no cup exists yet. A short drawn joint takes its place.
- Sprout: its stem is too wide for this cup. The lily stands 6.5 mm lower, in a short drawn joint. It needs its own cup.
- To change a size: make the model again with `scripts/make-calyx.mjs`, then set its seat in `customizer/shared/calyx.js`.
- The cup is not printed or tested.

## The lily with space between its layers (Dec 30, draft)

- **Model:** site lily v7 from the lily project, in `customizer/shared/lily-fold.js`. The layers are 0.8 mm apart in the middle of a panel and 0.4 mm apart at a fold. All three customizers use it.
- **Do not make the file again** with `scripts/make-lily.mjs` alone. The model needs more steps, which are in the notes of the lily project (`site-lily-v7/HAND-OVER.md`). `scripts/flat-tips.mjs` is the last step.
- **`lily-look.js` is not changed.** The copy of the lily project has optional grooves between the panels, which are off. Skyler did not want them.
- **Collar:** the outline has a step of 0.3 to 0.5 mm at the collar, on two sides of the flower. It shows as a small corner at normal zoom.
- **Light:** less light comes through the body, because there are more layers in its way. The petals and the inside of the flower keep their light.
- **Speed:** the flower has 38,350 triangles (it was about 13,900 before). The page draws 48% more triangles for each picture on the Stem, 10% more on the Planter and 4% more on the Sprout. The file is 909 KB when sent (it was 543 KB). On our computer it takes about 0.1 s more to unpack.
- **To test on a phone:** turn the Planter with your finger. It must move without steps.
- **Petal tips:** Skyler: "the tips of the flowers are not cut off at like a flat angle". The 2 mm cut was in the model. But the fold turns the two ends of the cut back over the petal, and this makes a notch in the top layer, 0.85 mm deep. The space between the layers made the notch visible. `scripts/flat-tips.mjs` fills it, thus the end is one straight line. The tip keeps its length and its width (1.7 mm on the 100 mm sheet).
- **On a real flower** the layers lie on each other, and the layer below fills the notch.

## Dropdowns with a title (Dec 30, draft)

Skyler: "I don't really like how there's so many layers of scrollable buttons as selectors with no dividers", "maybe a drop down with a title, and then you select which version".

- **Each choice has a title.** Below the title there is a dropdown. This is the same on the Stem, the Planter, the Sprout and the Spire, and for the light mode in Lights.
- **Colors are dots.** You see the color itself, and the name of the picked color is beside the title. The colors of the Stem's case are a dropdown, because each one is a pair (case and logo).
- **Backs of the Stem** stay as buttons with a box, because you can pick more than one.
- **Solid, See-through and Cut open** in Explore stay as buttons. They change the view, not the design.
- **Stem, petal pattern:** the round arrow beside "Pattern" draws the same pattern again. "New" is only a small tag on the title.
- "(soon)" is now in words in the dropdown. A color that is not on sale yet has a dashed ring.
- Links, saved designs, prices and what can be ordered did not change.
- **Code:** `makeField` in `customizer/shared/dock.js`. The title is `data-title` on the select, and `data-dots` makes a row of colors.
