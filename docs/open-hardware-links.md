# Open hardware links

Hyphi's published hardware designs live on OSHWLab (EasyEDA's project site). The site links to them, and each OSHWLab project should link back to the site.

## Links on the site

- Home page, Ethos, Open Source Hardware: [GlowFlora Home](https://oshwlab.com/skyfly200/glow-flora-home) and the [Hyphi profile](https://oshwlab.com/skyfly200).
- Product page `products/glow-flora-home/`: "Design files on OSHWLab".

When a new project goes up on OSHWLab, add its link in both places (home pillar and the product page).

## Link-back blurb (Skyler pastes it)

Paste this at the end of the description of each new OSHWLab project, and in the remark of each PCB order that is shared from a project:

> Made by Hyphi in Boulder, Colorado. Build guides and docs: https://wiki.hyphi.art. Shop and news: https://hyphi.art.

Short form, for fields with a small character limit:

> Hyphi: https://hyphi.art

## Manual steps (Skyler only)

1. Add the blurb to the GlowFlora Home project on OSHWLab.
2. Add the blurb to each new OSHWLab project and order.
3. Change the license of GlowFlora Home on OSHWLab from CC BY-NC-SA 4.0 to CERN-OHL-S 2.0. On Dec 18, 2026 Skyler said the project was never meant to be non-commercial; on Dec 22 Skyler chose CERN-OHL-S 2.0 for design files. Until it changes, the site's open hardware badge on GlowFlora Home does not match its OSHWLab license. If OSHWLab's license list does not offer CERN-OHL-S 2.0, pick its closest option and state CERN-OHL-S 2.0 in the project description, with a LICENSE file in the attachments.

## Publishing rule (Skyler, Dec 22, 2026)

- Hardware design files (schematics, PCB layouts, BOMs): **CERN-OHL-S 2.0**. It is on OSHWA's recommended list for hardware, keeps derivatives open, and has patent terms.
- Build guides, documentation and photos: **CC BY-SA 4.0**.
- Never a non-commercial (NC) or no-derivatives (ND) license. Those do not meet the Open Source Hardware Definition, and a product with such a design must not show the open hardware badge.

This replaces the Dec 18 rule of CC BY-SA 4.0 for everything.

## Wiki pages that still state the old rule

`hyphi-wiki/docs/open-source.md` (wiki.hyphi.art/open-source), not changed here:

- "Hardware Design Files" section: says CC BY-SA 4.0. New rule: CERN-OHL-S 2.0.
- Summary table, "Hardware design files" row: says CC BY-SA 4.0.
- "Product Images & Marketing Assets" and the table row "Product images & renders": say CC BY-NC-SA 4.0. New rule for photos: CC BY-SA 4.0.
- "3D Models & Laser Cut Files", open files: say CC BY-SA 4.0. The Dec 22 choice does not say whether case and 3D files count as design files (CERN-OHL-S 2.0) or stay CC BY-SA 4.0. Open for Skyler.

## Launch step: publish design files (Skyler, Dec 22, 2026)

Clip and Smart Sprout show the open hardware badge now, for promotion. Their badge note says the design files will be published under CERN-OHL-S 2.0 once the product ships. Publishing those files is a launch step for each product:

- [ ] GlowFlora Clip: post the design files on OSHWLab under CERN-OHL-S 2.0, add the link-back blurb, link the project from the home page and the product page, then remove the "will be published" note from the Clip's badge in `products/catalog.json`.
- [ ] Smart Sprout: the same steps.
