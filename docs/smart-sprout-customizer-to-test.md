# Smart Sprout 3D customizer: to test

Page: `/customizer/smart-sprout/`. Engine files are unchanged from the bundle (byte-compared).

## Checked in the cloud
- Page scripts parse (`node --check`); every element id that `app.js` uses exists in `index.html`.
- Headless Chromium (software WebGL), local static server, Dec 17:
  - Desktop 1440 x 900 and phone 390 x 844: page loads with no console errors or failed requests.
  - Case and ornament both grow; changing the bloom shape regrows it and updates the link.
  - All three modes work: take apart, see-through case, part labels, light effects, collapsed sheet on phone.
  - axe-core (WCAG 2.1 AA and best practice): no violations in any mode.
  - Add to cart stays off with "Smart Sprout is coming soon. Orders are not open yet."
  - The product page's "Customize in 3D" button links to `/customizer/smart-sprout/`.
- Fixed after the first run: the first camera fit ran before the ornament arrived and cut it off; the drawer and the phone sheet covered the model. The view now refits as parts arrive (until you move it) and centres the model in the part of the screen you can see.

## Needs a person
- [ ] Phone (real touch): one finger turns, two fingers zoom and pan, the page does not scroll, the bottom sheet opens and closes.
- [ ] Desktop: middle-drag turns, right-drag pans, wheel zooms; numpad 1, 3, 7 (Ctrl for the opposite side), Home fits.
- [ ] Speed on a mid-range phone: first load (about 19 MB of engine data and 2.3 MB of parts), case regrow time, ornament regrow time.
- [ ] Part fits look right next to the V4.1 Blender file: board height, stem position on the lid, USB cover, slide base, ornament seat on the stem.
- [ ] LED glow looks like the real unit (colour, brightness).
- [ ] Reduced motion setting: effects show a still frame, camera moves are instant.
- [ ] Screen reader: mode tabs, sliders with their values, part buttons.

## One bar, and Take apart that turns round (Dec 27)

The page is much simpler now. The notes above on panels, view buttons and How it works are history. The new page is described at the end of `docs/glowflora-clip-customizer-to-test.md`.
