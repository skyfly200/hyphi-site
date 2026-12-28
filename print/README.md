# Print queue

A paid order becomes print jobs. A small helper on the PC slices them for the A1 Mini. A person starts each print.

| File | Function |
| --- | --- |
| `recipes.mjs` | Printers, plates, colors, and what each product needs printed |
| `plan.mjs` | The rules: which jobs an order makes, why a job waits, what each button does |
| `batch.mjs` | The rules for work across orders: what to print, make and pack together, and in which order |
| `helper/` | The programs for the PC. No packages to install |
| `helper/hyphi-print.mjs` | One command to slice, check and send any model. See **Print without clicks** |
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
| Case, white | 20 min, 5.3 g | 8 cases: 1 h 39 min, 41.7 g |
| Case, two colors | 27 min, 6.7 g | 7 cases: 1 h 43 min, 37.6 g |

The second color of a case is its logo and name, in the first two layers. Thus a plate changes filament 4 times, for 1 case or for 7.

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

## Print without clicks

`helper/hyphi-print.cmd` is one command for every agent. It does not use the shop or its database.

| Command | Function |
| --- | --- |
| `hyphi-print setup` | Saves the printer address and access code on this PC |
| `hyphi-print slice model.stl --color black --plate textured` | Makes a checked `.gcode.3mf`. Shows time and weight |
| `hyphi-print check file.gcode.3mf --slot 1` | Dry run. Reads the printer and shows what stops the print. Sends nothing |
| `hyphi-print send file.gcode.3mf --slot 1 --plate-clear` | Checks, uploads, checks again and starts |
| `hyphi-print status` | Shows the printer state and the loaded filament |
| `hyphi-print match project.3mf window.gcode.3mf` | Compares the command line with the Bambu Studio window |

Add `--json` for output that a program can read. For two colors, give `--slot` two times.

### Plate queue

The queue is on this PC. It does not use the shop queue or its database. The queue never starts a print. Each plate needs its own yes.

| Command | Function |
| --- | --- |
| `hyphi-print queue add file.gcode.3mf --slot 1` | Adds a plate. Keeps a copy of the file. Add `--priority` to print it first |
| `hyphi-print queue` | Shows the plates and their states |
| `hyphi-print queue next` | Dry run of the next plate. Sends nothing |
| `hyphi-print queue send --plate-clear` | Starts the next plate. The same rules as `send` apply |
| `hyphi-print queue done 3` | Marks a plate as printed. `retry` puts it in the queue again. `remove` deletes it |

The order is: priority plates, then plates for the plate surface of the last print, then the oldest. An agent gets a different code for each plate in the queue. One yes cannot start a second copy.

A plate has one of these states: `waiting`, `printing`, `done`, `failed` or `unknown`. `unknown` means that the program cannot tell what occurred. Look at the printer, then use `done` or `retry`.

### Notices

Run `hyphi-print watch` and leave the window open. It gives a notice when a print finishes, fails, stops or pauses, and records the result in the queue. It connects again if the connection drops. `--once` stops it after one print.

- On Windows, the notice is a Windows notification.
- For a notice on your phone, give an `https` address in `setup`. The program posts one line to that address. [ntfy](https://ntfy.sh) is free. Anyone who knows the topic name can read it, so use a long random name. The line contains the plate name and the result.
- Without an address, nothing goes to the internet.
- Run `hyphi-print test-notice` to try the notices without a printer.

LAN Only Mode stops the notices of the Bambu Handy app. `watch` replaces them only while the PC is on.

### Who can start a print

- A person at the PC types `PRINT`.
- An agent can start a print only if you permit it in `setup`. It then needs the code that `check` shows. The code is correct for one file and one set of slots.
- The code prevents an accident. It does not prevent an agent that ignores its instructions, because the agent can read the code.
- The printer cannot report the plate type, or tell if the plate is clear. A person must look. Then add `--plate-clear`.

### Set up the printer

`check`, `send` and `status` need **LAN Only Mode** and **Developer Mode** on the printer.

These modes disconnect the printer from Bambu's cloud. The Bambu Handy app and remote printing stop. Other agents can no longer send through the cloud. Bambu does not give support for Developer Mode. Protect your home network ([Bambu Lab](https://blog.bambulab.com/updates-and-third-party-integration-with-bambu-connect/)).

1. Update the printer firmware first, while the printer is on the cloud.
2. On the printer: **Settings**. Turn on **LAN Only Mode**, then **Developer Mode**.
3. In your router, reserve the IP address of the printer.
4. Put an SD card in the printer.
5. On the PC, run `hyphi-print setup`. Do not put the access code in a chat or in Drive.

The settings are in `%APPDATA%\Hyphi\printer.json`. The program keeps the fingerprint of the printer's certificate. If the certificate changes, the program stops before it sends the access code.

To go back, turn off LAN Only Mode and sign the printer in to your account again.

### Make sure that the command line matches the window

Do this one time on the PC. It needs no printer.

1. In Bambu Studio, open a project (`.3mf`) and slice it.
2. Use **Export plate sliced file**.
3. Run `hyphi-print match "project.3mf" "exported.gcode.3mf"`.

`MATCH` means that time and weight are within 2%, and that layers, printer, nozzle and plate are the same. The program also lists each setting that differs.

### Known differences from the window

Measured on the PC with Bambu Studio 02.09.01.70, Dec 27, 2026, on the smooth plate (sliced, not printed). A saved project and a plain model both gave `MATCH`.

| Difference | Effect |
| --- | --- |
| The command line limits acceleration to 6000. The window uses 20000 (travel: 9000) | The print moves are the same. The 19-minute test file differed by 4 seconds. We do not change this |
| `slice` uses the stock A1 Mini presets | Print settings saved in a `.3mf` are not used |
| `slice` reads the presets in the program folder | The window can download newer presets. Do the test above again after an update |

The acceleration limit is in Bambu's own file `resources/profiles/BBL/cli_config.json`. The command line applies it when it loads a printer preset for a model that does not name that printer. To remove it, the program must change the sliced file. A lower limit is safe, so the program does not do that. The effect on a long print is not measured.

## Records for the PhysNFT twin

Each job keeps the design, the sha256 of the design file, and the sha256 of the sliced file. These are the facts for `relic.designFiles` in the manifest of a piece. The queue does not write a manifest.

## Not tested

- The helper on Windows.
- A print from a file that the helper made, also in two colors and with a full plate.
- Smooth-plate settings on the holographic plate.
- `check`, `send` and `status` against a real printer. The tests use a stand-in printer. The protocol comes from community notes ([OpenBambuAPI](https://github.com/Doridian/OpenBambuAPI)) and two open-source clients, not from Bambu.
- A comparison with the window on the textured plate.
- `watch` and the queue against a real printer. In particular: that the printer reports the job name. If it does not, plates show as `unknown`.
- The Windows notification and the phone notice.
