// What the shop has right now, from /api/availability: products that are sold out, customizers that are listed, and the filament switches.
// Asked once for a page. Without an answer nothing is switched: the lists in this folder count, and checkout still checks.
let answer = null;
export const availability = () => (answer ??= (globalThis.HyphiBase ? Promise.reject() : fetch("/api/availability")).then((r) => r.json()).then((a) => ({ soldOut: a.soldOut ?? [], shown: a.shown ?? [], filaments: a.filaments ?? {} })).catch(() => ({ soldOut: [], shown: [], filaments: {} })));
/** ask again next time. For tests, which open many pages in one go */
export const forget = () => { answer = null; };
