# Print queue

A paid order becomes print jobs. A small helper on the PC slices them for the A1 Mini. A person starts each print.

| File | Function |
| --- | --- |
| `recipes.mjs` | Printers, plates, colors, and what each product needs printed |
| `plan.mjs` | The rules: which jobs an order makes, why a job waits, what each button does |
| `batch.mjs` | The rules for work across orders: what to print, make and pack together, and in which order |
| `helper/` | The program for the PC. No packages to install |
| `../admin/print.js`, `../admin/work.js` | The Print tab and the Work tab in `/admin/` |
| `../netlify/functions/lib/print.mjs` | The queue in Neon (tables: `db/migrations/010_print_queue.sql`, `011_print_plates_work.sql`) |
| `../netlify/functions/lib/work.mjs` | The facts for the Work tab, finished steps and times |
| `../netlify/functions/print-helper.mjs` | The calls the helper makes |

## Why the PC slices

- The PC has Bambu Studio and the design files, and it is on the same network as the printer. Cost: $0.
- A cloud slicer costs approximately $7 a month (Fly.io, 1 GB, Dec 2026) and still cannot reach the printer.
- The helper uses the command line of Bambu Studio. It does not use Bambu's cloud or network plug-in.
- Printing without a person needs LAN-only mode and Developer Mode on the printer. These disconnect the printer from Bambu's cloud and the Handy app. The plate must be cleared by hand after each print, so the gain is small.

## Set up the helper (once)

1. Install Node.js 22 or later on the PC.
2. Get this repository on the PC.
3. Open `/admin/`, **Print**, **PC helper**. Press **Make a key**. Copy the key.
4. Start `print/helper/Hyphi print helper.cmd`.
5. Paste the shop address and the key. Give the Hyphi folder that has the design files. Press Enter for the other two questions.

The settings go in `%APPDATA%\Hyphi\print-helper.json`. This file holds the key. Do not share it. A new key in `/admin/` stops the old key.

## Print

1. Start the helper. It slices the jobs and lists the files, in order.
2. Type the number of a file. Bambu Studio opens it.
3. Check the plate and the filament. Press Print in Bambu Studio.
4. In `/admin/`, press **Started**. When the print is good, press **Printed fine**. If it is not, open **It went wrong**.

The shop cannot see the printer. It knows only what you press.

The helper asks the shop for work when it starts, each 15 minutes, and when you press Enter. Do not make this interval shorter: each question wakes the Neon database (100 compute hours a month on the free plan) and counts as a Netlify function run.

## Print several pieces on one plate

1. Open `/admin/`, **Work**. Open a row under **Print**.
2. Press **Put 5 on one plate**. The helper slices one file for the plate.
3. Start it once. When it is done, press **All 5 printed fine**. If some pieces are bad, open **It went wrong** and tick only those.

Only the same part in the same colors can share a plate. A hold, a refund or a short roll takes a piece off its plate, and the helper slices the rest again.

Measured with Bambu Studio 02.09.02 on the A1 Mini, Dec 23, 2026 (sliced, not printed):

| Stem part | Alone | Full plate |
| --- | --- | --- |
| Flower sheet, 100 mm | 22 min, 3.2 g | One sheet fills the plate |
| Case, one color | 20 min, 5.3 g | 8 cases: 1 h 39 min, 41.7 g |
| Case, two colors | 27 min, 6.7 g | 7 cases: 1 h 43 min, 37.6 g |

The second color of a case is its logo and name, in the first two layers. Every case in the shop has two colors, so that the logo shows. Thus a plate changes filament 4 times, for 1 case or for 7.

## Work across orders

The **Work** tab puts the same work from all orders together, in three lists: Print, By hand, Pack and ship.

- **Print** stays on one plate surface and uses the loaded rolls first.
- **By hand** shows a piece as ready when its prints and earlier steps are done. The steps are in `recipes.mjs` (`steps`). They come from the take-apart view of the customizer.
- A step has no time until a person writes one down under **How long it takes**. The tab does not guess.
- **Pack and ship** shows orders when all steps of all pieces are done.

## Approve a file

Orders print only files that are approved under **Print files**. The approval is for the exact content (sha256).

1. Press the test print button of the part.
2. Print it and check it.
3. Press **Approve for orders**.

To use a new version of a file, put its name and sha256 in `recipes.mjs`. The jobs that did not start change to the new version and wait for the approval.

## What the helper checks in each sliced file

- One plate, the correct number of parts, and the checksum of the print instructions is correct.
- Printer, nozzle, plate type, material and (for two colors) the colors are the ones in the job.
- The nozzle prints inside 180 x 180 x 180 mm.
- Time, weight and layers are more than zero.

It also writes the printer model (`N1`) into the file. The command line leaves it empty, and Bambu Studio then reports a different printer.

It works around these faults of the command line:

- It ignores parent presets. The helper gives it complete presets.
- On Windows it sometimes does not stop after it writes the result ([BambuStudio issue 12692](https://github.com/bambulab/BambuStudio/issues/12692)). The helper goes on when the result is complete.

## Records for the PhysNFT twin

Each job keeps the design, the sha256 of the design file, and the sha256 of the sliced file. These are the facts for `relic.designFiles` in the manifest of a piece. The queue does not write a manifest.

## Not tested

- The helper on Windows.
- A print from a file that the helper made, also in two colors and with a full plate.
- Smooth-plate settings on the holographic plate.
