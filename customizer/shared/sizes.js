// The sizes that are still being settled, in one place. Skyler, Dec 28. mm, and degrees from straight up.
// The first numbers of the three-bloom plant came from the product pictures (hyphi/lineup-renders, third round); the plants with four and five blooms
// and the two variations follow it.

export const PLANTER = {
  /** the flower sizes: the side of the square sheet. The first one is the usual one */
  flowers: { 150: "Large flowers", 120: "Medium flowers" },
  /** the plant: one standard shape, and two slight variations. lean: how much further out the side blooms lean. reach: longer or shorter branches */
  stems: { standard: { label: "Standard", lean: 0, reach: 0 }, open: { label: "Open", lean: 10, reach: 6 }, upright: { label: "Upright", lean: -8, reach: 0 } },
  from: 134,                                               // where the main stem leaves the ready-made part in the pot
  /** the main stem. long: for each number of flowers */
  main: { turn: 53, lean: [0, 16], long: { 3: 153, 4: 160, 5: 160 }, r: [3, 2.5] },
  /** the side branches: at how far up the main stem they start, which way they turn from the lean of the main stem, how they lean at the start and at the end, how long.
      Skyler, Dec 28: the first branch starts as low as on the plant with five, the four are a little further apart, the five have slightly longer stalks */
  sides: {
    3: [[0.205, 189, 13, 53, 88], [0.485, 306, 24, 75, 66]],
    4: [[0.2, 180, 13, 60, 104], [0.4, 300, 22, 78, 88], [0.48, 60, 24, 82, 79]],
    5: [[0.2, 215, 16, 62, 110], [0.3, 145, 18, 64, 94], [0.42, 300, 22, 76, 94], [0.5, 50, 24, 78, 84]],
  },
  sideR: [2.3, 2.1],
};

export const SPROUT = {
  // 33 mm of the stem shows between its base and its holder; models/stem.glb holds it (scripts/make-sprout-stem.mjs)
  corner: 40.41,                                           // how far the lowest corner of the ornament stands above the case
  /** corner to opposite corner; the one with four sides looks smaller, so it is a little bigger */
  ornament: { tetra: 36, cube: 32, octa: 32, dodeca: 32, icosa: 32 },
};
