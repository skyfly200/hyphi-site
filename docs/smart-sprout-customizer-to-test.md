# Smart Sprout 3D customizer: to test

Page: `/customizer/smart-sprout/`. Engine files are unchanged from the bundle (byte-compared).

## Checked in the cloud
- Page scripts parse (`node --check`); every element id that `app.js` uses exists in `index.html`.
- Results from the deploy preview are in the PR description.

## Needs a person
- [ ] Phone (real touch): one finger turns, two fingers zoom and pan, the page does not scroll, the bottom sheet opens and closes.
- [ ] Desktop: middle-drag turns, right-drag pans, wheel zooms; numpad 1, 3, 7 (Ctrl for the opposite side), Home fits.
- [ ] Speed on a mid-range phone: first load (about 19 MB of engine data and 2.3 MB of parts), case regrow time, ornament regrow time.
- [ ] Part fits look right next to the V4.1 Blender file: board height, stem position on the lid, USB cover, slide base, ornament seat on the stem.
- [ ] LED glow looks like the real unit (colour, brightness).
- [ ] Reduced motion setting: effects show a still frame, camera moves are instant.
- [ ] Screen reader: mode tabs, sliders with their values, part buttons.
