# Glow Flora Clip 3D customizer: to test

Page: `/customizer/glowflora-clip/`. Built on the shared stage (`customizer/shared/stage.js`), the same one Smart Sprout and GlowFlora Home use.

## What it is
- Case (changed Dec 17, Skyler: the case is a Blender file with two parts): "Cover V2.blend" from the current Hyphi Drive folder (Jun 19 2026). Baked to 5 GLB files with its booleans applied: Front (28.5 mm round body with a neck, logo and HYPHI cut into the face), Back (slides on rails and snaps with spring arms and nubs), Switch Cover, and the Logo and HYPHI inlays. The hidden QR code and spiral are left out.
- Orientation: neck up, logo to the front, back cover to the back. The stem leaves through the round hole in the top of the neck.
- Drawn in the page (not in Cover V2): the folded lily (4 outer and 4 inner creased petals), the LED filament ring, the calyx heat shrink, the stem, the battery holder with its leads, a CR2032 coin cell, and an alligator clip on the back cover.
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
- [x] Is Cover V2 the case that ships? Yes, Skyler confirmed Dec 17.
- [ ] Battery holder size and shape next to a real one. The page draws it to fill the inside of Cover V2, round at the bottom with the switch at the top (see below).
- [ ] Which way the switch slides for on.
- [ ] Clip angle and how far the jaws reach past the case, next to a real Clip.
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

## Battery holder and angled clip (Dec 17)
Skyler's notes: the clip goes on at an angle, opposite the stem and clear of the switch, stuck across the back with 3M tape, and it is the Smart Sprout clip. Inside is the stock battery holder; the switch cover slots onto its switch. The holder's red and black leads are twisted around the aluminium wire, and the wire is glued to the base of the holder.
- Battery holder: the black CR2032 holder with a built-in switch from the AliExpress order of March 2026 ("25PCS Battery Holder Coin Cel...", black). The mail has no size, so it is drawn to fill the inside of Cover V2: 23.2 mm wide, round at the bottom, flat at the top, 5.8 mm thick. Its switch nub sits in the switch cover's slot (Cover V2 "Switch Cover Slot Cut", 2 x 2 mm) and slides with it.
- Leads: red and black, from the top left of the holder, up the wire channel in the case ("Stem Wire Clearance Cutaway"), out of the stem hole, twisted around the aluminium wire. A glue blob holds the wire end at the holder base.
- Clip: no Smart Sprout clip model was found (repo, Drive or the Smart Sprout page), so it is drawn as a stock 45 mm steel alligator hair clip. It sits at 45 degrees on a 1.1 mm foam tape pad: jaws past the lower left of the case (seen from the front), lever at the upper right, away from the switch.
- Take apart: front, back, holder, switch cover, coin cell and clip each move out. The switch cover lifts straight up off the holder's nub. 10 parts in all.
- Checked: back, front, see-through, take apart (two angles), clip open and phone shots. No console errors. axe: no violations in home, customize, how and control. Cart and nav tests pass.

## Wire, stem wiring and light tops (Dec 18)

Changed:
- The aluminium wire now comes down the stem, bends over the top corner of the battery holder beside the switch housing, and runs down the wire channel on the side of the holder. Its end is glued at the base.
- The red and black leads leave the side of the holder and twist around the wire, then go all the way up the stem to the light, inside the heat shrink. Turn on "See through the case and stem" in How it works to see them.
- New "Light top" choice in Customize, saved in the link (`light=`), not in the cart:
  - Double-ended filament: about 40 mm, a tab at each end, curled into a loop (AliExpress, warm, 40 mm).
  - Single-ended filament: 25 mm, both tabs at one end, coiled up (AliExpress "3V LED Same End Filament", 2200 K).
  - 5 mm colour-cycling LED: through-hole, slow RGB cycle (SparkFun COM-11450).
- The color-cycling LED changes color when the switch is on. With reduced motion turned on, it holds a steady glow.

Checked in the cloud: no console errors in 15 views; axe has no violations in all four panels; each light type updates the link, status line and part card; bend and pose changes rebuild the stem wires.

Needs a person:
- Is the wire bend at the right corner? I drew it over the top corner on the stem side, next to the switch housing.
- Real lengths and how each light top sits in the flower.
- The product page still names only the LED filament. I did not change it.

## Clip height, tight lead coil, hot glue (Dec 18, later)

- Skyler confirmed the wire bend over the holder corner as drawn.
- The clip is moved up 8 mm and in 1 mm, so its lever end just shows past the top corner on the stem side, where a finger can reach it.
- The red and black leads are wound tight around the aluminium wire, with the turns touching, inside the case and up the whole stem.
- A blob of hot glue covers the solder joints at the base of each light top.

Needs a person: is 8 mm the right height for the clip lever on the real case?

## Clip, joints and lead twist (Dec 18, latest)

- The clip sits a little further out and up (mount z +9.4), so its lever edge is just past the top corner and clear of the stem.
- Hot glue and the filament's soldered lead stubs show only when the Clip is assembled (Take apart at 0). Taken apart, the light shows on its own.
- The red and black leads come straight up out of the top of the holder beside the wire's bend and twist from that bend up the stem. Along the case the aluminium wire runs bare.
- The twist is now a middle setting (2.4 mm per turn): close turns with a little aluminium showing between them.
- To check: open the How view, tick See through, look at the top of the holder from the front and back; drag Take apart and see the glue and lead stubs go.

## Round of Dec 24 (Skyler's notes of Dec 23)
- The Power and Open clip buttons under the model are gone. Hover the clip or the switch on the model: it lights up and a small hint says what a click does. A click or tap opens or closes the clip (animated) or turns the light on or off.
- Phones: tap the clip or the switch. Keyboard: the On box (Light panel) and the Open the clip slider (How it works panel) still do the same.
- Pose and bend are a preview only. They are no longer in the link, the saved design, the cart line or the order. Old links that carry them still open, and set the view.
- Shorter links on all three customizers: `#d=1.<values in a fixed order>&m=<mode letter>`. Example for the Stem: `#d=1.white.textured.d&m=c`. Old long links still open and are rewritten to the short form. Saved designs keep their settings object, so they are not affected. The shop and admin read the settings object, not the link.
- The stem joint: the calyx heat shrink is now a smooth tube that hugs the stem and ends just inside the base of the flower. No more flat cylinder.

### Checked in the cloud (headless Chromium, software WebGL)
- Hover over the switch shows "Click to switch it off"; a click turns it off. Hover over the clip shows "Click to open the clip"; a click opens it to 100%.
- Old Stem link with pose=s and bend=0.6 opens with that pose and is rewritten to `#d=1.pink.glossy.r&m=c`. Old Planter and Sprout links open and are rewritten too.
- Phone 390 x 844 and desktop 1300 x 850: no console errors.
- npm test: 123 pass, including a new short link test.

### Needs a person
- [ ] Real hover and tap on a phone and a mouse. Software WebGL cannot show real touch.
- [ ] Is the hint pill easy to read over the model?

## Take apart in steps (Dec 24, Skyler's notes)
- How it works now takes the Stem apart in 7 steps, like the Planter, with Back and Next step buttons. Each step shows only the labels of the parts it takes off. Parts stay where they were moved, so step 7 is the whole exploded view.
- Steps: cut off the calyx; pull the flower off the light; slide off the stem heat shrink; peel the clip off the back; slide off the back cover; take off the front cover and the switch cover; take out the coin cell.
- The battery holder comes with its leads, so the holder, its leads and the aluminium wire twisted around them are one part: "Battery holder and stem core". The stem heat shrink is its own part and slides off sideways to show the bare core.
- The calyx is a second piece of heat shrink, its own part, cut off to the other side. A printed calyx can replace it later in one place in the code.
- The light and the flower come further apart. The hot glue shows until the light comes off.
- The 3M foam tape is its own part, between the back cover and the clip.
- Checked: no label overlaps at 1300 x 850 or 390 x 844 at any step, no console errors.

## One-button take apart and the real battery holder (Dec 24)
- How it works: one Take it apart button plays every step in turn, waiting on each long enough to read it, then the same button puts it back together. Back and Next are small buttons under it; the Go to a step slider stays. Reduced motion: parts jump to each step instead of moving. The Planter uses the same player (customizer/shared/stepper.js).
- The battery holder is modelled from Skyler's photos: base with the pocket and two screws, a fixed lid at the straight end, and the round flap on a living hinge with two grooves, two latch tabs at the round end, a copper side spring on the left wall and an L-shaped strip on the floor. A rectangular cut in the right wall.
- Step 7 turns the view to the lid side; the tabs spring free and the flap folds back toward the wires. Step 8: the coin cell tips up at the round end and slides out.
- Size: kept at the room Cover V2 was built around (23.2 x 29.8 x 5.8 mm). The photos suggest a little longer (about 1.34 to 1 against 1.28 to 1), but they have no scale.
- Which face of the holder faces the back cover: the lid, taken from the photos (wires at the left, switch right of centre, seen from the lid). Check against a real Stem.

## Stem length and case colours (Dec 24)
- Stem length: 4 to 12 cm in 1 cm steps, shown as "about N cm". Opens at 12 cm, about today's length (Skyler: 11 or 12 cm). The model was 15 cm before. In the short link and saved design as `len` (mm); old links and designs open at 12 cm.
- Checked: at every length from 4 cm and every pose, the flower's points stay out of the case, switch and clip boxes. At 4 cm the Nodding pose hangs the flower in front of the case.
- Case colour (catalog option `case`, shared with the shop): white (default), black with purple logo, black with white logo, gray with white logo. The accent is the Hyphi logo and name set into the front cover. Black and the light purple are not confirmed in the Filament Inventory sheet.
- Topper colours: not added yet; the printed morel is still "soon".

## New editing layout, all three customizers (Dec 24)
- Phones: the settings sit in a sheet under the model with three heights: model only (a 48 px handle), half (the model above, about 46% of the screen for settings) and tall (74%, the model still in view at the top; the status line and view buttons step aside). Drag the handle between them, or tap it to fold and unfold.
- Wide screens: the side panel folds away with the tab on its edge, and the model takes the whole screen.
- A Full screen button sits with Take apart and Fit view; it toggles the model-only view and the last editing state.
- Each section with two or more groups shows one group at a time, with tabs at the top (arrow keys move between tabs). The Order row opens the summary tab.
- Zoom to what a setting changes, and clicking the clip and switch on the model, work in every state. The sheet drags only by its handle, so it does not clash with the model.
- Checked: Stem, Planter and Sprout at 390 x 844 and the Stem at 1300 x 850; no console errors; axe-core finds no violations in any mode.

## Click the device instead of buttons (Dec 24, Skyler's yes)
- Stem: click the clip to open or close it, the switch to turn it on or off, and the stem to bend it to the next pose (gentle curve, S curve, nodding, straight, bent to ship). The pose, bend, clip and On controls are gone from the settings. The pose is still a preview only.
- Planter and Sprout: click the blooms to switch the lights on or off. The Lights button under the model is gone; the Light panel keeps its switch, because those lights are also switched from the app.
- A soft holographic band passes over each part you can click, about 2.5 s after the model loads and then every 45 s, and stops on a part once you have used it. None with reduced motion.
- Keyboard and screen readers: each clickable part has a button that stays hidden until it takes the focus, with the same words as the hover hint.
- A click only counts when the pointer moves less than 6 px, so turning the model by drag never clicks a part.
- Checked: hover hints, clicks, keyboard buttons and the shimmer on all three; the Stem at 390 x 844; no console errors; npm test passes.

## Easier to touch, less text (Dec 27)

Asked for by Skyler after a look at the preview.

- **Touch:** a tap within 34 px of the stem, the clip or the switch counts (12 px for a mouse). The flower and the case also switch the light. The calyx also bends the stem.
- **Bends:** the nodding bend goes sideways. Before, the flower came down in front of the stem and took the taps. The calyx bends along the stem. The last 8 mm stay straight, as the glued joints do.
- **Glimmer:** stays on the parts that nobody has used yet. When you tap a part, the edges of the whole product light up for 0.7 s. Neither runs with reduced motion.
- **Text:** the top shows the logo, the short name (Stem, Sprout, Planter) and if the light is on. The specs and the link to the product page are under the order. All three customizers do this.

To test by hand, on a phone and on a computer:

1. Tap the stem at different heights through all five bends.
2. Tap the case, the flower and the clip.
3. Look at the calyx in each bend, at 4 cm and at 12 cm.
4. Look at the light on the edges after a tap. It is new, and no test has seen the picture.

## One bar, and Take apart that turns round (Dec 27, later)

Asked for by Skyler: keep the layout simple, and keep the product large and in the middle. All three customizers have the same page now. This replaces the layout notes above.

- **Page:** the logo, the product name with its menu, Take apart, the product and one bar. The bar is always open and always the same height. It has one tab for each option, the choices of that tab, the price, Details, the link button and Add to cart.
- **View:** the camera fits what it shows into the free space between the title and the bar. A tab shows the parts that it changes. Whole view goes back, and shows only when it does something.
- **Take apart:** one part comes off at a time and stays in view. The button changes to Assemble at once. A press turns the move round, also in the middle of a part. The Stem has 11 steps, the Planter 7 and the Sprout 5.
- **Calyx (replaced on Dec 28, see the last section):** the heat shrink now goes over the last 7.5 mm of the stem's heat shrink, over the 6.5 mm of bare wires and over the base of the flower. It is tight on each of them.
- **Taken out:** the tray and the side panel, How it works with its part texts, part names on the model, the see-through view, the view and zoom buttons, full screen, the surroundings, the quantity box (use the cart), the order summary and the specs (use Details). The message about a saved design is out too. A saved design just opens. A link from another person shows one small button, "Open my own design".
- **Planter and Sprout:** one pattern choice sets the sides and the top. The size and the depth of the pattern, the petal paper and the separate light zones have no control now. Old links with these settings still open as they were.

To test by hand, on a phone and on a computer. No test has seen the picture:

1. Look at the heat shrink in each bend, at 4 cm and at 12 cm.
2. Press Take apart, then press the button again in the middle. Do this a few times.
3. Open each tab and look at the size and the place of the product.
4. Turn the phone on its side.

## Case logo and light choices (Dec 27, 9:20 PM)

- **White case:** the logo and the name are black now. Before, they were white on white. Every case has a logo in another color, and a test checks it. An old link or design with the white case opens with the black logo.
- **Cost:** a white case now prints in two colors. That is 27 minutes in place of 20, and it needs a black roll. Black is not confirmed in the Filament Inventory sheet.
- **Animated LED:** taken out. An old link, design or cart with it goes to the double-ended filament. The 5 mm color-cycling LED is a different part, and it stays.

## Stamens, filaments and Details on the Stem (Dec 28)

Asked for by Skyler. The color-cycling LED stays.

- **Fairy light stamens:** three fairy lights of different lengths. Each has one LED in a clear drop, on a thin flexible tail. The tails come together at the base, where their wires meet the two leads. The price is +$10. The part is not on sale yet: the model shows it, a link and a saved design keep it, and Add to cart says "Coming soon".
- **Filaments:** both are the same flexible strip, 2.1 mm wide and covered in yellow rubber. The double-ended one is about 40 mm long, has one tab at each end and makes a loop. The single-ended one is about 25 mm long, has both tabs side by side at one end, and its other end is free and rounded in rubber. It stands almost straight, with about 1 mm of bend. These lengths and the width are estimates. Measure the real parts.
- **Fit:** each light now stays between the inner petals. Before, the lights went through them. The 5 mm LED sits 14 mm above the base of the flower, on its long legs.
- **Joints:** each lead now goes from its real end in the stem to its own tab, in each bend and at each length. Taken apart, the light has no lead, solder or glue on it.
- **Details:** the button shows five tags on the model, and one line about the open tag in the bar, with Back and Next. The model turns to the feature. A tag opens its own line. Close, or Escape, goes back to the same view. The text has only facts from the product page. Run time, size and weight are not there, because they are not settled. The Planter and the Sprout still link to the product page.

To test by hand, on a phone and on a computer. No test has seen the picture:

1. Look at each light, on and off, assembled and taken apart. Compare the filaments with the real parts.
2. Look at the wires and the heat shrink below each light, in each bend.
3. Open Details and step through the five tags. Look at the place of each tag and its line.

## Softer light and the loader (Dec 28, 11:40 PM)

Asked for by Skyler after a look at the preview.

- **Light:** all four lights were so bright that the flower and the lights turned white. The light inside the flower is much lower now, and the glow in the air has no edge. A lit part is brightest in its middle and darker at its outline, where its gloss catches the room. The numbers are in `paintGlow` in `customizer/glowflora-clip/app.js`.
- **How it was checked:** a rough software picture with the same light units, tone curve and blending as three.js. It showed the same white-out before the change. It is not the real picture.
- **Loader:** all three customizers show the Hyphi loader from the brand page until the first picture is ready, or for 8 seconds at most. The options stay hidden until then. With reduced motion the mark is still.

To test by hand: open each customizer on a phone. Look at the first second, then at each light in the flower and taken apart.

## Light that behaves like an LED (Dec 28, 12:10 AM)

Asked for by Skyler. This replaces the light part of the section above. The shape of the single-ended filament is approved: do not change it.

- **Direction:** one light shines up and out of the flower, strongest along its axis. It lights nothing below or behind it. Before, a light in all directions went through the petals and lit the stem and the case.
- **Blocked:** the petals cast shadows. A quarter of the light goes through a petal, because the petals are thin.
- **Glow in the petals:** the plastic near the light glows a little in the color of the light and the flower. It fades toward the tips.
- **Bright point:** the LED itself is small and very bright. The glare round it is small from the side and stays inside the flower. It is large only when you look straight down into the light. The filaments and the fairy lights have less glare than the 5 mm LED.
- **Room:** the light in the room is a little lower, so the glow shows.
- **How it was checked:** in a software picture with the same light, shadow and tone settings, from the side, from above, straight down and taken apart. It is not the real picture.
- **Printed morel:** it has `"hidden": true` in the catalog, so no page shows it. Skyler does not want to promote it yet.

The numbers are in `LAMP`, `aimGlow` and `paintGlow` in `customizer/glowflora-clip/app.js`.

To test by hand on a phone: look at each light from the side, from above and straight down. Bend the stem, take it apart, and see if the movement stays smooth. The shadows are new work for the phone.

## The finished origami lily (Dec 28, evening)

Asked for by Skyler: the finished paper lily goes in the customizer, in place of the drawn flower.

- **Model:** the last pose of the fold-by-fold paper lily. `scripts/make-lily.mjs` makes `customizer/shared/lily-data.js` from it. It has 388 triangles and is 16 KB. Hidden layers are left out. It agrees with the exported 3D model (`lily_folded`) to 0.01 mm.
- **Size:** a 100 mm sheet, the same as the print file. The flower is 54.6 mm high and 56.2 mm across.
- **Stem (replaced on Dec 28, see the last section):** the closed point of the lily sits 3 mm below the tip of the stem. The calyx is square there, like the lily, and holds the last 7 mm of the point. The two leads go on inside the flower. The light starts 22 mm up, so the lights end at the mouth of the flower. The shape of the single-ended filament did not change.
- **Planter:** the blooms are the same lily, on the same 100 mm sheet. Before, each bloom had six drawn petals and was larger. The light of each bloom shines out of the flower and not back through it. The size of the sheet for the Planter is not confirmed.
- **Sprout:** it has no lily.

The model is ideal paper with no thickness. Before you print a calyx for it, measure a real printed and folded lily.

To test by hand on a phone: look into the flower with each light, bend the stem, take it apart, and look at the Planter with 3, 4 and 5 blooms.

## See inside the flower (Dec 28, evening)

Asked for by Skyler: look at the light without the flower.

- One button beside Take apart. The first tap makes the flower see-through. The second tap hides the flower. The third tap shows it again. On a phone, the button is a flower icon.
- It changes only the view. It does not change the design, the price or the order.
- Take apart and Details bring the flower back, because they show every part.

To test by hand on a phone: use the button with each of the four lights, and turn the Stem while the flower is see-through.

## The rounder lily, and a choice of petal tips (Dec 28, night)

Asked for by Skyler: a lily with bent panels, depth and the features of the sheet, and the version with the hole and the rounded corners as an option.

- **Models:** `lily_folded_web_sharp.glb` and `lily_folded_web.glb` from the lily project. `scripts/make-lily.mjs` keeps only the faces that can be seen (9,840 of 19,421 and 8,934 of 16,088). Each file is about 100 KB on the network. The rounded one loads when it is picked.
- **Petals tab:** "Pointed" or "Rounded with hole", on the Stem and the Planter. On the Stem, the rounded one can be looked at but not ordered ("soon"), because its sheet (v7: 8 mm corners, 6 mm hole) has no test print. The sheet in the shop has pointed corners.
- **Hinges (removed later on Dec 28):** the lines of the sheet show on the petals. They are a little darker with the light off, and brighter near the light. How much brighter is a guess.
- **Lights:** the inner folds leave four open sides. The three stamens now stand in three of them, and the 5 mm LED sits 4 mm higher on longer legs. The two filaments did not change.

To test by hand on a phone: change the petals on each page, look into the flower with each light, turn the model and see if it moves smoothly, and look at five blooms on the Planter.

## The joint below the flower, and the holographic finish (Dec 28)

- **Joint:** the closed point of the lily is 10 mm below the tip of the stem. The heat shrink of the stem goes up to the tip, so the base of the flower overlaps it. The second heat shrink goes from 12 mm below the tip to 1 mm above it. It is never thinner than the stem. This replaces the joint with 6.5 mm of bare wires. The light stays 22 mm up the lily.
- **Planter:** the same joint, with a 3 mm stem radius. The code is `customizer/shared/joint.js`.
- **Finish (replaced later on Dec 28, see the last section):** `customizer/shared/holo.js` adds the rainbow of a fine grating to the petals. The color changes with the light, the view and the angle of the surface. The groove distance (1500 nm) and the strength are estimates. Compare them with a real print.
- **Light:** one light goes around the flower in 14 s. The camera does not move. The light stops while you touch or turn the model, and for 2.5 s after. It stays still with reduced motion. It runs only with the holographic finish on the Stem, and always on the Planter.
- **Speed:** the light moves at most about 33 times each second.

To test on a phone:

1. Look at the joint in each bend, at 4 cm and at 12 cm.
2. Select Take apart. The order is: second heat shrink, flower, light, stem heat shrink.
3. Select the holographic finish. Look for slow bands of color.
4. Turn the model. The light stops, and the colors change with the view.
5. Make sure that the model stays smooth and that the phone does not become hot.

## Four holographic designs that show only at the right angle (Dec 28, late)

The look of the designs is replaced. See the last section.

Skyler: the finish was too intense. It must look like a plain gloss until you catch the right angle, and then the design of the plate shows.

- **Finishes:** Textured, Glossy, Holo carbon, Holo stars, Holo swirl, Holo waves. All are in the same Finish tab and have the same price. An old link with `holographic` opens Holo waves.
- **Look:** a holographic finish is the same material as Glossy. The design shows only in a band near the reflection of the light. In the check drawings, it shows on 0 to 13 percent of the petals at a time.
- **Side:** the design is on the outside of the sheet, which is the side on the print plate. The inside of the sheet does not show on the folded flower.
- **Light:** one light goes around in 14 s. It is high at the back and low in front.
- **Planter:** the iridescent papers show the waves design in the same way.
- **Print queue:** each design has its own plate name in `print/recipes.mjs`. The bed settings are a guess until a test print.
- **Estimates:** the size of each design, its colors and its strength are by eye. Compare them with prints from the real plates.

To test on a phone: select each design, wait for one turn of the light, and turn the model slowly.

## Smooth petals, and designs copied from the real plates (Dec 28, night)

Skyler: the bent petals show repeating lines when a light moves across them. The holographic designs are not the same as the real plates. Skyler sent four videos of the plates.

- **Cause of the lines:** the lily model has two bends in each petal, and each bend starts and stops at once. The small copy for the site rounded the surface directions to 8 bits and had too few points where the petals leave the body. The soft boxes that the gloss reflects had hard edges.
- **Petals:** each petal is one continuous curve now (Skyler: "two spots where it bends a little bit more"). The export bends 38.5 degrees at the rim, is flat for 7 mm, then bends 100 degrees. `scripts/make-lily.mjs` spreads the same 138.5 degrees along the whole petal (`oneCurve`), and adds points until the drawn direction is within 0.4 degrees of the exact direction on the open petals. Fold creases stay sharp. Points move at most 2.2 mm from the export. This is the shape on the site only: the lily model file still has the two bends. A flower has about 17,000 triangles (it was 9,800), and its file is about 200 KB when sent (it was 100 KB).
- **Hinge lines and edge bands:** they do not show now, and no more light comes through them. The petals are one even material.
- **Reflections:** the three soft boxes in `customizer/shared/stage.js` now fade toward their edges. This changes the gloss on all three customizers.
- **Holo shards** (it was Holo carbon): pointed flakes, 2 to 7 mm. Each flake lights up in one color. An old link with `holo-carbon` opens it.
- **Holo stars:** stars with four long and four short points, small stars and dots, 1 to 6 mm. Each star has one color.
- **Holo swirl:** silver lines, like melted glass. No rainbow.
- **Holo waves:** fine silver ripples, 3 to 4 mm apart. No rainbow.
- **Light:** two lights, a quarter turn apart, go around together. From other angles the finish is plain gloss.
- **Estimates:** sizes come from the ruler in the videos, by eye. Colors and strength are by eye.

To test on a phone:

1. Select Glossy. Turn the flower slowly. Look for lines across the bend of a petal.
2. Select each design on a dark color. Compare it with the plate.
3. Do the same on the Planter, with Pointed and with Flat tips.
4. Make sure that the model stays smooth.

## The light and the view of the sample pictures (Dec 28, late night)

Skyler: the customizer must have the same lighting as the sample pictures of the holographic finishes.

The lamps were already the same. Two other things were different, and they are changed:

- **Side:** the samples look into the flower from a little above. From there the soft box above the product shines along the back petal, and you see the light in the flower. The Stem now starts from that side, and "Whole view" goes back to it. The tabs for the flower use it too. If you turn the flower and go to another tab for the flower, your side stays. The Case tab looks from lower down, at the logo.
- **Background:** a lighter grey sweep, the same as in the samples. It stays dark grey at the edges, so the black stem shows better. The Planter and the Sprout have the same background. Their start side did not change.

The holographic designs, the lights, the heat shrink and the petals did not change.

On a draft preview, Netlify adds a toolbar that covered the price and the cart button on a phone. The three customizers hide it.

To test on a phone: open the Stem, select a dark color and each finish, and turn the flower slowly. Then select the Case tab.

## Fairy light stamens, drawn like the real string (Dec 28, late night)

Skyler: the shell is too round and then goes straight into a tube; it must taper slowly. Show the two wires, and a small LED soldered between them that shines to one side only.

- **Drop:** clear epoxy, 2.4 mm wide and 7 mm long. It is round on top and gets thinner slowly, down to the wires. There is no rubber tail now.
- **LED:** a small white body, 1.25 x 1.1 mm, between the two wires. Its yellow window is on one side. From the back you see the body, and only a little light comes round it.
- **Wires:** two thin wires in a light twist, one turn in 5 mm. They open to the two ends of the LED.
- **Direction:** each of the three is turned its own way, so you see a lit side and a back together.
- **Glow:** the soft light round a lamp made the grey studio behind it darker. That is repaired on all three customizers.

The size of the drop is read from a photo of the string (1.3 to 2 mm wide, 4 to 6 mm long) and drawn a little larger. The size of the LED is an estimate. The filaments and the 5 mm LED did not change.

## Folds, shadows and depth on the flower, and the names of the petal tips (Dec 28, late night)

Skyler: the sides of the flower do not show the folds, shadows or depth that the sample pictures have. The petal tips must be named "Pointed" and "Flat tips", with no word about the hole.

- **Cause:** on the page, the light of the room reached each place of the flower equally, and the LED's glow went through the walls as if there were no folds behind them. Only the sample pictures calculated this shadow.
- **Shadow in the folds:** `scripts/make-lily.mjs` now measures it from the shape, for each side of the sheet: how much of the room each place sees, and how many layers of the fold are between the light and that place. The page uses the result as a small picture (`folds` in the lily files). There are no painted lines and no dark edges. It adds no work for the phone's graphics chip, apart from one more picture to read.
- **Newer lily:** both shapes come from the newer lily model (`lily_folded_web_tension.glb`). The inner points stand out like small tents, and the panels bend a little. Each petal is still one continuous curve. The pointed shape is made with the same method and pointed corners.
- **Open question:** the newer lily has small gaps at the corners between the petals. Nobody has compared them with a real folded flower. To go back to the lily before it, revert the commit that has only the lily files.
- **Cut edges:** the thin edge of the sheet had the shading of the sheet beside it, so it looked speckled. Each edge has its own direction now.
- **Size:** a lily file is about 300 KB when sent (it was 200 KB). A flower has about 13,300 triangles (it was 17,000).

To test on a phone: turn the flower until you see its side and its underside, with the light on and off, in white and in a dark color.

## The color LED follows the real one (Dec 28, late night)

Skyler sent a video of the 5 mm color LED in a white flower. The page has the same order now: red, green, blue, yellow, sky blue, purple, white, and red again. It holds each color for 3 s and fades to the next one in 2.8 s, with no dark gap. One round takes about 41 s. It starts on red each time that you switch it on. The color also reaches more of the petals, as in the video. The colors are by eye, because a camera changes them. If the phone is set to reduce motion, the LED stays red.


## Sizes of the Planter and the Sprout (Dec 28, night)

Skyler: the first branch of the Planter is too tall, and its flowers must be bigger, from a 150 mm sheet. The Sprout has a 30 mm stem and a 32 mm ornament. All these numbers are in `customizer/shared/sizes.js`.

- **Planter flowers:** Large (150 mm sheet) is the usual one. Medium (120 mm sheet) is a choice in the Flower tab. Medium is our pick for the smaller size.
- **Planter stem:** one standard shape, with the proportions of the product pictures. The Blooms tab also has Open and Upright, which are slight changes of it. The names are our pick.
- **Sprout:** the stem comes from the real 30 mm print parts, so the color of the stem now shows on the sleeve and the cup. One corner of the ornament stands in the cup.
- **Sprout ornament:** 32 mm from corner to corner. The one with 4 sides is 36 mm, because it looks smaller. That size is our pick.
- **Not changed:** the price, the pre-order state and the pattern of the pot. A design that was saved before opens with the Large flower and the Standard stem.

To test on a phone: on the Planter, select 3, 4 and 5 blooms with each stem shape and flower size. On the Sprout, select each solid and each stem color.

## A look inside the Sprout (Dec 28, night, draft)

Skyler liked the cutaway picture of the Sprout and said that it can maybe be a view in the customizer. The inside must be the custom flex PCB, not a filament.

- **Button:** "Look inside", next to Take apart. It cuts the ornament and the stem in half. Close puts them back. Take apart also closes it.
- **Inside:** the flex PCB folded into 12 panels, one LED on each panel, the flat tail in the stem, and the two aluminum wires. The shapes come from the parts set of the 30 mm stem. The board is shown at its new target size. It is not drawn as a board yet.
- **Tags:** Flex PCB, LEDs, Flex tail and Wires, with one line in the bar, the same as Details on the Stem. There is no new panel.
- **Lights:** each LED has the color of its window.
- **Only for the shape with 12 sides:** the board is made for it. With the other shapes, the button does not show.
- **Hinges:** the first hinge rods of the ornament model do not show in this view, because the board is there now.

To test on a phone: open the Sprout with the Dodecahedron, press the icon next to Take apart, turn the model, and go through the tags.

## The Sprout's case, its openings and its inside (Dec 29)

Skyler: the cutout for the USB plug does not look right; the PCB shows for a moment while the page loads, and something is wrong with it; cut the bottom case open too; make the cup and the collar as short as possible.

- **USB cutout:** the page showed only the outer skin of the case, with no openings. The USB cover stuck out through it. Now the case has all its openings: USB, power button, microphones, eject hole and stem. `scripts/make-sprout-case.mjs` makes the cuts one time, from the list of the engine and the changes of version 3 of the case. The worker of the page (`smart-sprout/worker.js`) keeps the part of the patterned skin that is inside. The engine files do not change.
- **Check against the real file:** the inside of this case and of the version 3 print file (Voronoi, seed 1) are the same within 0.2 mm3.
- **Power button:** it is there now, with the logo with 30 dots. It is drawn for the product pictures.
- **Main board:** in the old web file the parts were damaged. One chip had 1 triangle of 426. `scripts/make-sprout-board.mjs` makes it again from the board file of Dec 10, and the file is 60 % smaller.
- **Loading:** the loader stays until the full product is there. The main board loads after that, and shows only when the case is open.
- **Look inside** cuts the case also. The tags are Flex PCB, Wires, Flex tail, Main board and Battery.
- **Drawn here, not from a file:** the battery (12 mm wide is the plan; the length and the height are what fits), and the last bend of the flat tail to its connector. The LED board has its target size, but it is not drawn as a board yet.
- **Stem:** version 7 of the parts, with a holder of 2.4 mm, a base of 4.8 mm and 33 mm of stem between them.

To test on a phone: open the Sprout. Look at the USB end. Reload the page and look for parts that show too early. Press Look inside and go through the five tags.

The strap of the USB cover (Skyler, Dec 28: "tucked in so that it is the tether"): it now goes down along the wall and into the anchor hole under the opening. The folded strap is drawn, in the web copy only. In the files, the strap is a flat tab of 2.4 x 0.8 mm, 3.9 mm long, with an eye of 2.8 mm. The anchor hole is 1.3 mm wide and 3 mm deep, so that tab does not go in. The real parts need a thinner, longer strap with a barb, or a wider hole.

The stem is version 8 now (Dec 29): the cup at the ornament and the base at the case are 5.2 mm wide and level with the stem. Do not mix its parts with version 7.

## One lily, with the petal tips cut straight (Dec 29)

Skyler: cut the petal tips straight, 60 % of the depth of the rounded ones, and use one tip. Later, about the fold: "That lily fold is perfect."

- **Model:** `lily_folded_web_tension_cut2_hole10.glb` from the lily project, through `scripts/make-lily.mjs`, in `customizer/shared/lily-fold.js`. The sheet has a straight cut of 2 mm on each corner and a hole of 10 mm in the center. The two older shapes are not in the site now.
- **No Petals choice:** it is not in the Stem, the Planter, the shop catalog or the saved designs. Old links with it still open, with the rest of the design.
- **On the stems:** the flower now starts 4.7 mm above its closed point. The second heat shrink covers that opening on the Stem and on the Planter.
- **Not changed:** the print queue still has the old sheet file, with pointed corners and no hole (`print/recipes.mjs`). The new sheet (v9) is not sliced and not test printed. Change the file after its test print is good.

## Explore, Share, Lights and the Charm tab (Dec 29, late, draft)

Skyler picked this layout from a mock-up.

- **Three buttons over the product:** Explore, Share and Lights. An open panel takes the place of the tabs. Only one panel is open at a time.
- **Explore** replaces Look inside, See-through and Take apart. It has the choices Solid, See-through and, on the 12-sided Sprout, Cut open. The buttons + and − take one part off or put it back. When the panel closes, the product is whole and solid again.
- **See-through** fades the case and the charm on each product. The battery, the board, the switch and the wires stay solid. The Planter shows its real board. `scripts/make-planter-board.py` makes that model from the board file. The page loads it only when a person opens Explore.
- **Lights** has the switch, the effect, the brightness and the speed. A tap on the product still switches the light.
- **Tabs:** The Color, Finish and Flower tabs are now one tab, Charm. The shape comes first. Stem: Charm, Light, Stem, Case. Planter: Seed, Pot, Charm, Stem. Sprout: Seed, Charm, Stem, Case. Spire: Shape, Star 1, Star 2, Size.
- **Words:** An order line reads "Charm", "Charm color" and "Charm finish". The lily keeps its name. Old orders keep the words they had.
- **Links:** No key changed, so old links and saved designs open as before.
- **Code:** `customizer/shared/panels.js` makes both panels. `customizer/shared/stepper.js` moves the parts.

The earlier sections about Look inside, See-through and Take apart describe the old buttons.

To test on a phone:

1. Open each customizer. Press Explore, See-through, and then + a few times. Press − once. Close the panel.
2. On the Sprout, pick the Dodecahedron. Press Explore and Cut open. Go through the five tags.
3. Press Lights. Use the switch and the sliders.
4. Press Share. Paste the link in a new tab. The same design must open.

## Each light falls in its own way (Dec 29, late, draft)

Skyler asked for the light of each option to fall inside the charms as the real one does.

- **Lily:** `lily-fold.js` has a light map for each option (`cast`): both filaments, the color LED, the fairy light stamens, and one LED low in the flower for the Planter and the Sprout. The folded layers are in the way of the light. The whole flower glows, also below the light. The color LED lights the open petals most.
- **Polytopes:** The shader works out the light from the same points. The windows near the light are brighter. On the Sprout, each window has its LED 1 mm behind its middle, as on the folded board.
- **Brightness:** The mean glow on the Stem did not change. The Planter's flowers have a brighter middle.
- **Taken apart:** The charm does not glow when the light is out of it.
- **Estimates:** How much light goes each way from each LED, how much goes round inside, and the place of the Planter's LED. Nobody measured these.
- **Not shown:** The bright streaks that the lens of the color LED makes.
- **If a device can't build the shader,** the petals get one even glow.
- **Code:** `customizer/shared/light-cast.js`. The maps come from `bake_cast.py` of the lily model, which is not in this repository.

This change is one commit, so `git revert` takes it back.

## Tags that follow their parts, and backs you can swap (Dec 29)

- **Tags:** Details is now on the Stem, the Planter, the Sprout and the Spire. Each tag stays beside its part while you turn the model or take it apart. Its short line ends in a dot on the part. Tags do not cover each other. A tag whose part is behind the product fades and has no line. A tag whose part is not on the screen is not shown.
- **Text:** each tag has one line in the bar. "More" adds one to three short sentences. The text has only facts from the product pages, the print files and the assembly steps. The battery shows as a dashed outline, because it is inside.
- **Stem tags:** Charm (flower and light together), Posable stem, Switch, Case, Battery, Swappable back.
- **Backs (Case tab):** Clip, Magnet and Blank. You can pick more than one. The model shows the swap: the two side arms bend out 1.45 mm, the back slides 3 mm down, comes off and goes away below. The next one comes on the same way back. This is how case V8 opens. With reduced motion, the back changes at once.
- **Not for sale yet:** the magnet back is only a drawing. The blank back is the printed V8 back without the clip. No price is set for either, or for more than one back.
- **In Explore:** the same tags show when the product is see-through or in parts. The view does not turn. Tap a tag to read its line, and tap it again to close the line. There are no tags on the whole, solid product. Cut open keeps its own five tags.
- **Speed:** `customizer/shared/sight.js` finds what is in front of a tag. It takes a few milliseconds for each picture on a computer. It is not measured on a phone.

To test on a phone:

1. Open the Stem and press Details. Turn the model with a finger and look at the tags.
2. Go to Swappable back. Press Swap to magnet back and look at the arms.
3. Open the Case tab. Pick two backs. Make sure that the button says Coming soon.
4. Do step 1 on the Planter, the Sprout and the Spire.

Before the magnet back can be sold (read Dec 29 on the official pages; not legal advice):

- The magnets must not come loose. Shut them inside the plastic, and test the back with drops and pulls. Swallowed magnets can pull together through the gut and cause death (CPSC). The federal magnet rule (16 CFR 1262) is for products for jewelry, entertainment or stress relief with magnets that are loose or can come off. A magnet of that kind that fits in the small parts cylinder must have a flux index less than 50.
- Tell people to keep it at least 6 inches (15 cm) from a pacemaker or another implant (FDA). This is important, because a magnet back is worn on the chest.
- The coin cell rule (16 CFR 1263) is for each back, not only for the clip back. To open the back, a person must use a tool or two hand movements at the same time. The battery must not come out in the use and abuse tests. The box, the manual and, if practicable, the light need the warnings.

## The real metal clip (Dec 29, late, draft)

Skyler said that the clip did not look like the real one, and that the Sprout had none.

- **What it is:** a single-prong alligator clip with teeth. A long trough with teeth on both edges is stuck to the case. A narrow prong presses into it. It has a pin with ears, a wire spring and two levers with a lip.
- **Where the shape comes from:** Skyler's product photos `03.jpg` and `04.jpg` of the Stem. The size, 47.5 x 8 mm, is that of the stand-in clip in the Blender files "Smart Sprout Nano Prototype V3" and "GlowFlora Clip Mico". It is the same part on both products there.
- **Sprout:** The clip lies along the bottom of the case, with its levers past the USB end. The Sprout stands on it. Tap it to open it. Take apart has it as its own step.
- **Estimates:** the thickness of the metal (0.5 mm), the spacing of the teeth (3 mm), the pin, the spring, how far it opens, and the foam tape under the Sprout.
- **Not used:** The better clip of the later Blender file `V4.1_14mm.blend`. The file is 194 MB, too large for our Drive tool to read.
- **Code:** `customizer/shared/clip.js`.

## The gaps on the lily's panels are out again (Dec 29, late, draft)

Skyler: "That's not what I meant. I meant gaps in the other direction". So the gaps on the face of the lily are gone. The curved panels, the shadows of the folds and the light stay as they were. The space between the layers that lie on each other comes with the next lily model.

## Light, ripple, backdrops and the stem hole (Dec 30, 2026)

This part replaces the part "Blocked" about shadows above.

- **Lamp in the flower** (`shared/lamp.js`): the light in the heart of the lily lights only the petals of its own flower, and only where it can see them. What it sees is drawn once for each place of the lamp (1024 x 1024 pixels) and kept. Before, the Stem drew a shadow for each new picture, and the Planter and the Sprout had no shadow, so light and reflections went through petals.
- **Colors:** `evenly()` gives dim colors, such as blue and red, more power. All colors light the flower about as well.
- **Room** (`stage.js`, `room` in each `app.js`): the room gets darker when the light goes on. With the light off, it looks as it did with the light on before. The lamps of the room are a little warm.
- **Ripple:** a click sends the rainbow of the shimmer out from the place of the click. A key press starts it in the middle of the part. There is no ripple with reduced motion.
- **Hover:** the edges of the part shine. Its light does not change.
- **Backdrops** (`shared/backdrop.js`): one of six slow pictures, at random for each page. `SPEED` sets how fast they move. `?backdrop=6` to `11` shows one, `?backdrop=0` shows none.
- **Hole of the stem:** the hole in the case (V8 and V9) is 5.0 mm wide. The wires (2.2 mm in our drawing) with two walls of heat shrink (0.4 to 0.48 mm) come to 3.0 to 3.2 mm. The stem is drawn at 3.3 mm, before at 3.0 mm. No real stem was measured. The heat shrink goes 1.7 mm down into the hole, into a blob of hot glue. The glue stays on the holder when the model comes apart.
- **Lines about sale:** the lines that said when a choice opens are gone. "Coming soon" stays, and these choices still cannot be ordered.

To test by hand on a phone: movement and heat with each backdrop, the ripple from a tap on each part, and each light with the room on and off.

## Freezes, the new lily and the lights of closed shapes (Dec 30, 2026)

- **Freezes:** the graphics card builds a program for each new kind of material. This stopped the page for up to 15 seconds at the first click on a finish or a pattern (measured on Skyler's computer). `built()` in `shared/stage.js` now builds the programs beside the page, and the old picture stays until they are ready. `warm()` builds what later clicks need. The mirrored product uses the same programs as the product. Do not add or remove `bumpMap` or `clearcoat` of a material with a click: change its strength.
- **3D memory:** the backdrop gives its memory back when the product loses its own. A page that the browser keeps for the Back button gives back both, and loads again.
- **Lily:** `shared/lily-fold.js` is version 8 (project files, `hyphi/lily-model/site-lily-v8`): thin round folds and a seam down each petal. It has 39,399 triangles, before 38,350. Do not run `scripts/flat-tips.mjs` or `scripts/make-lily.mjs` on it.
- **Lights of closed shapes:** only the lily has the single-ended filament and the fairy lights. The rule is `"only"` in `products/catalog.json`, read by `products/offered.js`. The page, the price check and the saved designs all use it.

## The picture without 3D, and small fixes (Dec 30, 2026)

- **Without WebGL** (`shared/flat.js`, all four pages): the processor draws the same scene into a 2D canvas. All choices show, and you can turn the product. The page draws a rough picture while something moves, and a fine one after it. The fine one is made in parts of 24 ms, so the page does not stop. A light that changes color goes in slow steps.
- **It leaves out:** the mirror in the floor, the moving backdrops, the grain of the print, the rainbow of the holographic finishes, and the ripple.
- **A 3D picture that is lost:** if it does not come back in 4 seconds, this picture takes its place.
- **When you change a shader:** the light of the product is worked out in `lightUp()` too. Change it there as well.
- **Lily:** `shared/lily-fold.js` is version 9 (project files, `hyphi/lily-model/site-lily-v9`): the outer panels of the body are flatter.
- **Hints:** three words at most. A test checks it.

To test by hand: open a customizer in a browser with WebGL switched off, on a phone and on a computer.

## Picture cards on the Stem (Dec 30, 2026)

- **The bar** (`shared/cards.js`): Charm, Light, Stem and Case are cards with pictures. Press a card to open its choices. Back is at the left, and the next choice is at the right. The Planter and the Sprout have the same cards. The Spire keeps `shared/dock.js`.
- **The price** floats at the top, with Details and the button.
- **The pictures** (`glowflora-clip/cards/`) come from the page's own model. Draw them again after a change to the model, the lights, a color or the options: `DRAW_TOOLS=<folder> xvfb-run -a node scripts/make-cards.mjs glowflora-clip`. The folder has the npm packages `gl@9.0.0-rc.9` and `@napi-rs/canvas`. A test checks that each option has its picture.
- **Draw a pattern again:** press the picked pattern a second time. The round arrow is gone.
- **Closed shapes** have no Pattern and no Finish, and only two lights.
- **Lights on offer** follow the same rule as before (`isOffered`).

To test by hand: a real phone, a phone on its side, a screen reader, and the keyboard (arrow keys pick, Escape goes back).
