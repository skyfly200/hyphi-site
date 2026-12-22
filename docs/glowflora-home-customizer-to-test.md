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
