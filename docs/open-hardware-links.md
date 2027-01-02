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

Everything is published, generator scripts included.

| What | License |
| --- | --- |
| Boards, cases, mounts and stems (schematics, PCB layouts, BOMs, CAD) | **CERN-OHL-S 2.0** |
| Charm designs, build guides, docs and photos | **CC BY-SA 4.0** |
| Generator scripts (code that makes designs) | **MIT** |

Never a non-commercial (NC) or no-derivatives (ND) license. Those do not meet the Open Source Hardware Definition, and a product with such a design must not show the open hardware badge.

This replaces the Dec 18 rule (CC BY-SA 4.0 for everything) and the first Dec 22 rule (CERN-OHL-S 2.0 for design files, CC BY-SA 4.0 for guides and photos).

### Check before publishing scripts under MIT

The geometry generators in the project files (amanitagen, crystalgen, flowergen, fungigen, morel_topper, htm_model, the Smart Sprout pattern JS) use only libraries with permissive licenses: numpy, SciPy, scikit-image, Shapely (BSD), trimesh (MIT), manifold3d (Apache 2.0), Pillow (HPND). These fit MIT.

The six Blender render scripts (render_amanita.py, render_crystal.py, render_flower.py, render_fungi.py, render_topper.py, topper-mount blrender.py) import `bpy` or `mathutils`. Blender's license page asks that published scripts using its Python API carry a GPL-compliant license. The FSF lists the Expat license (the MIT text) as GPL-compatible, so MIT works for these too. None of the six copies Blender's own code: each is a short script (80 to 189 lines) that only calls the API.

## Wiki pages that still state an old rule

`hyphi-wiki/docs/open-source.md` (wiki.hyphi.art/open-source). Draft PR 5 on hyphi-wiki fixes all of these; not merged:

- "Hardware Design Files" section and its table row: say CC BY-SA 4.0. New rule: CERN-OHL-S 2.0.
- "3D Models & Laser Cut Files": say CC BY-SA 4.0 for open files, with proprietary branded files and CC BY-NC-SA GlowForge files. New rule: cases, mounts and stems CERN-OHL-S 2.0; Charm designs CC BY-SA 4.0; no NC.
- "Product Images & Marketing Assets" and the table row "Product images & renders": say CC BY-NC-SA 4.0. New rule: CC BY-SA 4.0.
- No line for generator scripts. New rule: MIT.

## Launch step: publish design files (Skyler, Dec 22, 2026)

Clip and Smart Sprout show the open hardware badge now, for promotion. Their badge note says the design files will be published under CERN-OHL-S 2.0 once the product ships. Publishing those files is a launch step for each product:

- [ ] GlowFlora Clip: post the design files on OSHWLab under CERN-OHL-S 2.0, add the link-back blurb, link the project from the home page and the product page, then remove the "will be published" note from the Clip's badge in `products/catalog.json`.
- [ ] Smart Sprout: the same steps.
