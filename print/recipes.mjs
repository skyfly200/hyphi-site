// What each product needs printed, and how. The shop turns a paid order into
// print jobs from this file (netlify/functions/lib/print.mjs); the helper on
// the PC slices exactly what a job says.
//
// A design file is named by its name and sha256, never by a folder, so a folder
// move changes nothing and an edited file cannot print until it is checked and
// its new sha256 is written here. The files themselves are not in this repo.
//
// Nothing prints for an order until its file is approved in /admin/ (Print >
// Print files). That approval belongs to the sha256, so a new version asks again.
//
// `estimate` is what Bambu Studio 02.09.02 gave for one piece on the A1 Mini
// (Dec 23, 2026, sliced by print/helper). It shows until the job is sliced.

export const PRINTERS = {
  'a1-mini': { name: 'A1 Mini', on: true, slicer: 'bambu-studio', machine: 'Bambu Lab A1 mini 0.4 nozzle', modelId: 'N1', nozzle: 0.4, bed: [180, 180, 180] },
  // Out of service (Skyler, Dec 23). To add it: a slicer adapter beside print/helper/slice.mjs,
  // its presets and bed here, `on: true`, and a `printer` on the parts that should go to it.
  'mk3s': { name: 'Prusa MK3S', on: false },
};
export const PRINTER = 'a1-mini';

// bedType is Bambu Studio's name. It sets the bed heat and the first-layer height offset.
export const PLATES = {
  textured: { name: 'Textured PEI plate', bedType: 'Textured PEI Plate' },
  smooth: { name: 'Smooth plate', bedType: 'High Temp Plate' },
  // Bambu Studio has no holographic entry. Smooth-plate settings are our guess until a test print.
  // One plate for each design. `holographic` is for orders from before the designs had names.
  'holo-shards': { name: 'Holographic plate, shards', bedType: 'High Temp Plate' },
  'holo-stars': { name: 'Holographic plate, stars', bedType: 'High Temp Plate' },
  'holo-swirl': { name: 'Holographic plate, swirl', bedType: 'High Temp Plate' },
  'holo-waves': { name: 'Holographic plate, waves', bedType: 'High Temp Plate' },
  holographic: { name: 'Holographic plate', bedType: 'High Temp Plate' },
};

export const MATERIALS = {
  PLA: { name: 'PLA', filament: 'Generic PLA @BBL A1M' },
};

export const COLORS = {
  white: { name: 'White', hex: '#F4EFE6' }, red: { name: 'Red', hex: '#C8202F' }, pink: { name: 'Pink', hex: '#F2A7B8' },
  gray: { name: 'Gray', hex: '#8A8D91' }, green: { name: 'Green', hex: '#2E9E4F' }, black: { name: 'Black', hex: '#1B1B22' },
  purple: { name: 'Purple', hex: '#8F459C' }, mystic: { name: 'Mystic', hex: '#7C6A7A' },      // mystic: copper, purple and green in one silk strand, for logos only
};

const cover = (name, sha256) => ({ name: `Cover V6 - ${name}.3mf`, sha256 });

// A rule is a fixed value, or { from, values, otherwise }: the customer's choice `from`
// looks up `values`. `otherwise` is the choice to assume when the order has none.
//
// `accent` is a second color for the objects named in `accentParts`. They sit in
// the first two layers, so a plate swaps filament 4 times, for 1 case or for 7.
//
// `estimate` and `together` are per case: [one color, two colors]. A plate of n pieces
// takes about start + each x n. `max` is how many Bambu Studio could arrange on the
// 180 mm plate (Dec 23, 2026: 8 fit and 9 did not; in two colors, 7 fit and 8 did not).
// No `together`: one piece fills the plate.
//
// `steps` is the hand work on one piece, in order (from the take-apart view in the
// customizer). `needs` names the parts and steps that come first. `by` names the
// choices that split a batch: do all of one kind, then the next.
export const PRODUCTS = {
  'glow-flora-clip': {
    parts: [
      {
        id: 'flower', name: 'Flower sheet',
        // The morel top is "soon" in the shop. Until its file is here, an order for one waits.
        file: { from: 'topper', otherwise: 'lily', values: {
          lily: { name: 'Lily_Single Color-100mm.stl', sha256: '07bc29a115bae26c5f965efde08b412ef7826d9eaa5516919afce5600fade99a' },
        } },
        color: { from: 'color' },
        // The plate makes the finish, so the customer's finish picks the plate.
        plate: { from: 'finish', values: { textured: 'textured', glossy: 'smooth', 'holo-shards': 'holo-shards', 'holo-stars': 'holo-stars', 'holo-swirl': 'holo-swirl', 'holo-waves': 'holo-waves', holographic: 'holographic' }, otherwise: 'textured' },
        material: 'PLA', process: '0.20mm Standard @BBL A1M',
        // From Skyler's own project file "Lily_Single Color - 100mm 0.4mm nozle.3mf".
        settings: { initial_layer_print_height: '0.1', bottom_surface_pattern: 'octagramspiral' },
        arrange: true, estimate: [{ seconds: 1320, grams: 3.21 }],
        ask: 'Is the 100 mm lily the size you sell? There are also 75 mm and 150 mm files.',
      },
      {
        id: 'case', name: 'Case', about: 'front, back and slider on one plate',
        // `edge` is not a shop option yet. When it is, its value picks the back.
        file: { from: 'edge', otherwise: 'smooth', values: {
          smooth: cover('Full case, Smooth', '7661f8b78dd564bee52a1344c82a4e892190683b6ed5bb318f463a673d976f7e'),
          truchet: cover('Full case, Truchet', 'e0906d77030cea43ea64898e027fbe61799cfd2562ac3412f2c0fc6fa6ee9f96'),
          voronoi: cover('Full case, Voronoi', '0027bce0f201f0d8be56f645703e62cf499bef8d924a828f6ea9c4c6cf4b04f6'),
          cellular: cover('Full case, Cellular', '2570b95d31811be828440e6def544c13da5163759afa617b3bdd116dbed59a30'),
          moire: cover('Full case, Moire ripples', '64f5214dac5ea06b5ba1554ac3f7c10be1df7e1a676bff2e98d39e629c81a95e'),
          hyphae: cover('Full case, Hyphae', '8e8933d94890fbf8ff71ac7bb76d7665cd6d0b62901283fa10898f4566d135cb'),
          contours: cover('Full case, Contours', '8e70afc75be43e8867c64dc79fd4566296330d75ad972b3614a2d6480f6f9877'),
          pebbles: cover('Full case, Pebbles', '46bd500b2d6e6435bf925214c05e4703a1dca19c9b760ffd847e3bccef1594e1'),
        } },
        // The logo never has the color of the case (Skyler, Dec 27). The ids are the shop's `case` option.
        color: { from: 'case', otherwise: 'white', values: { white: 'white', 'black-purple': 'black', 'black-white': 'black', 'gray-white': 'gray', 'white-purple': 'white', 'purple-white': 'purple', 'white-mystic': 'white' } },
        accent: { from: 'case', otherwise: 'white', values: { white: 'black', 'black-purple': 'purple', 'black-white': 'white', 'gray-white': 'white', 'white-purple': 'purple', 'purple-white': 'white', 'white-mystic': 'mystic' } },
        accentParts: ['Logo', 'HYPHI'],
        plate: 'textured', material: 'PLA', process: '0.20mm Standard @BBL A1M', settings: {},
        arrange: false,
        estimate: [{ seconds: 1171, grams: 5.27 }, { seconds: 1639, grams: 6.68, accentGrams: 0.92 }],
        together: [
          { max: 8, start: { seconds: 487, grams: 0.07 }, each: { seconds: 680, grams: 5.2 } },
          { max: 7, start: { seconds: 881, grams: 1.49, accentGrams: 0.81 }, each: { seconds: 758, grams: 5.2, accentGrams: 0.11 } },
        ],
        ask: 'Print the fit test first. Does the slider move the switch to both ends?',
        test: { name: 'Case fit test', about: 'front and slider only', estimate: [{ seconds: 937, grams: 2.47 }],
          file: cover('Fit test, front and slider', 'f1dd7f02e0677a65893be1dda82493d68ceae120fbb419b5d9f1a27e022666dc') },
      },
    ],
    steps: [
      { id: 'stem-fold', short: 'Fold', name: 'Fold the flower', needs: ['flower'], by: ['topper', 'color'] },
      { id: 'stem-solder', short: 'Solder', name: 'Build the stem and solder the light', needs: [], by: ['light'], also: ['len'] },
      { id: 'stem-shrink', short: 'Heat shrink', name: 'Glue on the flower and heat shrink the calyx', needs: ['stem-fold', 'stem-solder'], by: [] },
      { id: 'stem-case', short: 'Case', name: 'Fit the case, clip and coin cell', needs: ['case', 'stem-shrink'], by: ['case'] },
    ],
  },
};
