# Glow Flora Clip 3D customizer: to test

Page: `/customizer/glowflora-clip/`. Built on the shared stage (`customizer/shared/stage.js`), the same one Smart Sprout and GlowFlora Home use.

## What it is
- Case (changed Dec 17, Skyler: the case is a Blender file with two parts): "Cover V2.blend" from the current Hyphi Drive folder (Jun 19 2026). Baked to 5 GLB files with its booleans applied: Front (28.5 mm round body with a neck, logo and HYPHI cut into the face), Back (slides on rails and snaps with spring arms and nubs), Switch Cover, and the Logo and HYPHI inlays. The hidden QR code and spiral are left out.
- Orientation: neck up, logo to the front, back cover to the back. The stem leaves through the round hole in the top of the neck.
- Drawn in the page (not in Cover V2): the folded lily (4 outer and 4 inner creased petals), the LED filament ring, the calyx heat shrink, the stem, a CR2032 coin cell inside the round body, and an alligator clip on the back cover.
- Stem: 150 mm tube from the hole in the top of the neck. Poses: straight, gentle curve, S curve, nodding, and the 90 degree shipping bend. The pose is a preview only and does not go in the cart.
- Finish: textured (grain and layer lines), glossy (clear coat), glossy holographic (iridescent).
- Switch: the on/off box turns the glow on or off and slides the switch cover 2 mm along its channel. Which end is on is a guess. Surroundings: daylight, dusk, night.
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
- [ ] Case orientation and which way the clip faces, next to a real Clip.
- [ ] Is Cover V2 the case that ships? Its Drive folder also has "Cover v2 - Front", "Back", "Logo", "HYPHI" and "Switch" STLs.
- [ ] What is inside the case, and which way the switch slides for on. The page draws a CR2032 coin cell, from the product page.
- [ ] How the clip attaches now. Cover V2 has no clip, so the page draws a steel alligator clip on the back cover, as in the product photo.
- [ ] The product page says "Runs on a single CR2032 coin cell" and "On/off switch built into the battery holder". Not changed.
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

## Cover V2 case (Dec 17)
- Replaces the Mico files used earlier the same day. Skyler said Mico is not the Clip case.
- Checked: desktop and phone shots, take apart (front, back, switch, coin cell and clip each move out), clip opening, switch off, night view. No console errors.
- axe: no violations in home, customize, how and control. Cart and the row, quick button and menu tests pass. The status line reads "CR2032 coin cell · On · Dusk".
- The case is to scale, so it is small next to the 150 mm stem and the flower. Zoom in to see it.
