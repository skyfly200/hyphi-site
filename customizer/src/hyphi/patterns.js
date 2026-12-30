// Hyphi pattern module for the site: the shared engine (../patterns.js, unchanged) plus the Hyphi-only patterns.
// cellular.js and ripples.js are copies of /mnt/project-files/hyphi/patterns/src (Dec 22) with the import paths
// changed to point at ../. Adding a pattern never changes an existing one.
export * from "../patterns.js";
import { PATTERN_FUNCS as UPSTREAM } from "../patterns.js";
import { patCellular } from "./cellular.js";
import { patRipples } from "./ripples.js";
import { patPanels, patPetals } from "./panels-petals.js";
export { patCellular, patRipples, patPanels, patPetals };
export { AROUND } from "./around.js";
export const PATTERN_FUNCS = { ...UPSTREAM, cellular: patCellular, ripples: patRipples, panels: patPanels, petals: patPetals };
