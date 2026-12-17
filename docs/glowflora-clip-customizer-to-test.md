# Glow Flora Clip 3D customizer: to test

Page: `/customizer/glowflora-clip/`. Built on the shared stage (`customizer/shared/stage.js`), the same one Smart Sprout and GlowFlora Home use.

## What it is
- Case: the printed slide-switch CR2032 holder from Drive ("Slide Switch CR2032 Holder", Oct 2025): base, cover, switch and nub, baked to GLB (4 files). The "GlowFlora Clip Mico" set on Drive is a 15 mm magnetic-switch micro case for a different LED module, so it is not used.
- Orientation: tab down, cover and switch nub to the front, flat base to the back. The alligator clip sits on the flat back. This is a guess from the assembly steps and photos.
- Drawn in the page (no models exist): the folded lily (4 outer and 4 inner creased petals), the LED filament ring, the calyx heat shrink, the stem, the CR2032 cell and the steel alligator clip.
- Stem: 150 mm tube from the top of the case. Poses: straight, gentle curve, S curve, nodding, and the 90 degree shipping bend. The pose is a preview only and does not go in the cart.
- Finish: textured (grain and layer lines), glossy (clear coat), glossy holographic (iridescent).
- Switch: the on/off box slides the switch 2.5 mm (travel is an estimate) and turns the glow on or off. Surroundings: daylight, dusk, night.
- Glow colour and brightness are shown but turned off, with the reason: one warm LED filament, no firmware.
- Colour, finish, price and max quantity come from `products/catalog.json`. Add to cart is live because the Clip is "available"; it adds `{color, finish}` with qty 1 to 10.
- Product page: "Customize in 3D" button added; "Get updates" is now a ghost button.

## Checked in the cloud (headless Chromium, software WebGL, Dec 17)
- Desktop 1440 x 900 and phone 390 x 844: no console errors or failed requests.
- All poses, colours and finishes; take apart; clip opening; switch off; night view.
- Cart: pink holographic, qty 25 is capped to 10 and saved as one line in `hyphi-cart-v1`.
- Link keeps colour, finish, pose, bend and mode. Bend turns off with a reason for straight and shipping poses.
- axe-core (WCAG 2.1 AA and best practice): no violations in any mode.

## Needs a person
- [ ] Case orientation and which side the clip is glued on, next to a real Clip.
- [ ] Is the Oct 2025 slide-switch holder the case that ships today?
- [ ] Switch travel and which end is "on".
- [ ] Flower shape and size next to a real folded lily (drawn, not scanned).
- [ ] Colours and holographic finish next to real prints.
- [ ] Real phone and GPU: frame rate, touch, bend slider speed.
- [ ] Reduced motion: instant camera.
- [ ] Add to cart on the deploy preview, then checkout in test mode.

## Not built yet
- A 3D scan or model of the folded flower.
- A smart Clip with colour control.

## Tesla-style layout (Dec 17, all three customizers)

Skyler asked for the feel of the Tesla app. The shared stage now has:

- A grey studio sweep behind the product and a glossy floor with a soft reflection.
- The product name at the top left, with a menu to switch product, and a live status line under it.
- Four round quick buttons under the product (power, a product action, take apart, fit view).
- An overview of four rows (Customize, How it works, Lights, Order). Each row opens its settings with a back button. Escape also goes back.
- A link with no mode opens on the overview rows.

Checked headless (Dec 17): desktop 1440 x 900 and phone 390 x 844 for all three, no page errors; axe finds no violations in the overview and the three detail views; cart still saves the right options; rows, back, Escape, product menu and quick buttons work.

Needs a person:

- [ ] On a real phone: the sheet height, the quick buttons above it and the grab bar to hide the sheet.
- [ ] Is the floor reflection strong enough, or too strong, on a real screen?
- [ ] Does the studio grey read well on a bright phone screen?
