// The filament library: every roll we have or plan to buy, and which roll each color of a product is printed from.
// The customizers, the product pages, the admin page and the price check all read colors from here, so a color looks like its roll and can only be
// ordered while the roll is there. The list of rolls comes from Skyler's sheet "Filament Inventory" (Drive); roll numbers are its first column.
//
// STOCK: "stock" is what the sheet said on the day of "_checked". The switch of a roll on the shop's admin page (Filament) goes before it.
// A color whose roll is out still shows, marked "out of stock", and can't be ordered. A color with no roll at all (null) counts as out.
//
// COLOR: "from" says where the hex comes from.
//   photo      read from Skyler's own print of that roll, next to white (color card, Dec 25; one phone photo)
//   estimate   by eye, from the name and the maker's pictures. Replace it when there is a print to look at
// Plain data and small functions: no page, no database.
export const CHECKED = "2026-12-31";

const roll = (maker, name, material, line, finish, hex, from, stock, sheet, note = "") => ({ maker, name, material, line, finish, hex, from, stock, sheet, note });
export const ROLLS = {
  "inland-white": roll("Inland", "White", "PLA", "PLA Basics", "satin", "#f2efe8", "photo", true, [2, 6]),
  "inland-gray": roll("Inland", "Gray", "PLA", "PLA Basics", "satin", "#6f6f73", "photo", true, [1, 5]),
  "inland-red": roll("Inland", "True Red", "PLA", "Tough PLA", "matte", "#e02a3e", "photo", true, [3]),
  "inland-green": roll("Inland", "True Green", "PLA", "PLA Basics", "satin", "#5fa892", "photo", true, [4]),
  "inland-blue": roll("Inland", "Egypt Blue", "PLA", "PLA", "satin", "#1f4a9c", "estimate", true, [19]),
  "prusament-azure": roll("Prusament", "Azure Blue", "PLA", "PLA", "satin", "#2f78b7", "estimate", true, [18], "Bought in 2021. Old PLA can be brittle, so not for folded flowers before a fold test"),
  "inland-shimmer-purple": roll("Inland", "Purple", "PLA", "Shimmer PLA", "shimmer", "#8f459c", "estimate", true, [16]),
  "inland-shimmer-red": roll("Inland", "Dark Red", "PLA", "Shimmer PLA", "shimmer", "#7e1a26", "estimate", true, [14]),
  "overture-red-blue": roll("Overture", "Red / Blue", "PLA", "PLA", "matte", "#7a3a62", "estimate", true, [15], "Two colors side by side in the strand"),
  "prusament-gold": roll("Prusament", "Oh My Gold", "PLA", "PLA Blend", "silk", "#c9a13b", "estimate", true, [8], "Silk: does not work for folded flowers"),
  "inland-mystic": roll("Inland", "Mystic (copper, purple, green)", "PLA", "Mystic Silk PLA", "silk", "#7c6a7a", "estimate", true, [17], "Silk: does not work for folded flowers or a case. For a logo only (Skyler, Dec 31)"),
  "cookiecad-sunrise": roll("Cookiecad", "Sunrise (pink and yellow)", "PLA", "Dual color", "silk", "#f0a58a", "estimate", true, [22], "Silk: does not work for folded flowers"),
  "inland-petg-black": roll("Inland", "Black", "PETG", "PETG+", "glossy", "#1a1a1e", "estimate", true, [7]),
  "inland-petg-purple": roll("Inland", "Purple, see-through", "PETG", "PETG+", "glossy", "#6a3fa0", "estimate", true, [23]),
  "ic3d-petg-watermelon": roll("IC3D", "Watermelon", "PETG", "Recycled PETG", "glossy", "#ef6a74", "estimate", true, [9]),
  "ic3d-petg-natural": roll("IC3D", "Natural (clear)", "PETG", "Recycled PETG", "glossy", "#e4e6e2", "estimate", true, [24]),
  "prusament-pvb-smoke": roll("Prusament", "Smoky Black Transparent", "PVB", "PVB", "glossy", "#4a4a4e", "estimate", true, [10]),
  "prusament-pvb-blue": roll("Prusament", "Dark Blue Transparent", "PVB", "PVB", "glossy", "#1f3f7f", "estimate", true, [11]),
  "prusament-pvb-natural": roll("Prusament", "Natural Transparent", "PVB", "PVB", "glossy", "#ecece6", "estimate", true, [12]),
  "prusament-pvb-green": roll("Prusament", "Bright Green Transparent", "PVB", "PVB", "glossy", "#6fcf5a", "estimate", true, [13]),
  "ninjaflex-black": roll("NinjaTek", "Black", "TPU", "NinjaFlex 85A", "matte", "#26262b", "estimate", true, [20]),
  "inland-tpu-green": roll("Inland", "Green, see-through", "TPU", "TPU 95A", "glossy", "#4fae6b", "estimate", true, [21]),
  // on the way (see COMING), or on the shopping list: switch them on when they are here
  "protopasta-purple": roll("Protopasta", "Galactic Empire Purple", "HTPLA", "Metallic", "glitter", "#553389", "estimate", false, [25], "Shipped Dec 30. Dark, see-through purple with silver flecks"),
  "protopasta-teal": roll("Protopasta", "Mermaid's Tale Teal", "HTPLA", "Metallic", "glitter", "#1b7f86", "estimate", false, [26], "Shipped Dec 30"),
  "protopasta-red": roll("Protopasta", "Hearthrob Red", "HTPLA", "Metallic", "glitter", "#a51a2b", "estimate", false, [27], "Shipped Dec 30"),
  "protopasta-pink": roll("Protopasta", "Pretty in Pink", "HTPLA", "Pearl", "pearl", "#f09cbc", "estimate", false, [28], "Shipped Dec 30"),
  "inland-black": roll("Inland", "Black", "PLA", "PLA Basics", "satin", "#1c1c22", "estimate", false, [], "On the shopping list"),
  "inland-orange": roll("Inland", "Orange", "PLA", "PLA", "satin", "#ff6b35", "estimate", false, [], "On the shopping list"),
};

/** Rolls that are ours but have not arrived. They count as out until the admin page switches them on. */
export const COMING = ["protopasta-purple", "protopasta-teal", "protopasta-red", "protopasta-pink"];
/** Where a roll is, in words for the admin page. */
export const placeOf = (id, switches = {}) => (hasRoll(id, switches) ? "In stock" : COMING.includes(id) && !(id in switches) ? "On the way" : "Out");

/** A strand with colors side by side: which one you see changes from place to place. By eye, from the names of the colors. The hex of the roll is their mean. */
export const STRANDS = { "inland-mystic": ["#b8703f", "#7b4fa3", "#3f9270"] };
/** The colors of the folded lily: the same rolls on every product. */
const LILY = { white: "inland-white", pink: "protopasta-pink", red: "inland-red", green: "inland-green", violet: "protopasta-purple", gray: "inland-gray" };
/** product -> option (as in catalog.json and design-schema.json) -> choice -> its roll. Two rolls: the body, then the logo and the name. */
export const PRINTED = {
  "glow-flora-clip": {
    color: LILY,
    case: { white: ["inland-white", "inland-black"], "black-purple": ["inland-black", "inland-shimmer-purple"], "black-white": ["inland-black", "inland-white"], "gray-white": ["inland-gray", "inland-white"],
      "white-purple": ["inland-white", "inland-shimmer-purple"], "purple-white": ["inland-shimmer-purple", "inland-white"], "white-mystic": ["inland-white", "inland-mystic"] },
  },
  "glow-flora-home": { paper: LILY, pot: { black: "inland-black", gray: "inland-gray", white: "inland-white", terracotta: null } },
  "smart-sprout": {
    petalcolor: LILY,
    case: { gray: "inland-gray", white: "inland-white", green: "inland-green", blue: "inland-blue", purple: "inland-shimmer-purple", black: "inland-black", orange: "inland-orange" },
    stem: { natural: null, black: "ninjaflex-black", green: "inland-tpu-green" },
  },
};
const rollsOf = (slug, option, choice) => { const r = PRINTED[slug]?.[option]?.[choice]; return r === undefined ? undefined : [r].flat(); };

/** Is this roll here? switches: { roll: true | false } from the admin page. */
export const hasRoll = (id, switches = {}) => !!ROLLS[id] && (switches[id] ?? ROLLS[id].stock);
/** Can this color be printed now? True for a choice that no filament makes, such as a finish or the heat shrink of a stem. */
export const inStock = (slug, option, choice, switches = {}) => rollsOf(slug, option, choice)?.every((id) => hasRoll(id, switches)) ?? true;
/** The color of a choice as "#rrggbb", or undefined when it has no roll. part 1 is the logo of a case. */
export const colorOf = (slug, option, choice, part = 0) => ROLLS[rollsOf(slug, option, choice)?.[part]]?.hex;
/** The colors of the logo of a case when its strand has more than one, or undefined. */
export const strandOf = (slug, option, choice, part = 1) => STRANDS[rollsOf(slug, option, choice)?.[part]];
/** A choice as the background of a small round sample: the body, then the logo. */
export const sampleOf = (c) => (c.accent && c.accent !== c.swatch ? `linear-gradient(90deg, ${c.swatch} 60%, ${(c.strand ?? [c.accent]).map((hex, i, all) => `${hex} ${60 + (40 * i) / all.length}% ${60 + (40 * (i + 1)) / all.length}%`).join(", ")})` : c.swatch);
/** The same as a number, for a material. */
export const hexNumber = (id) => parseInt(ROLLS[id].hex.slice(1), 16);

/** The catalog with the colors of our rolls. A choice that is out can be looked at ("preview") but not ordered ("soon"); "out" says why. */
export function withStock(catalog, switches = {}) {
  return { ...catalog, products: catalog.products.map((p) => (PRINTED[p.slug] ? { ...p, options: p.options?.map((o) => (PRINTED[p.slug][o.id] ? { ...o, choices: o.choices.map((c) => {
    const swatch = colorOf(p.slug, o.id, c.id), accent = colorOf(p.slug, o.id, c.id, 1), strand = strandOf(p.slug, o.id, c.id), out = !inStock(p.slug, o.id, c.id, switches);
    return { ...c, ...(swatch && { swatch }), ...(accent && { accent }), ...(strand && { strand }), sample: sampleOf({ swatch: swatch ?? c.swatch, accent: accent ?? c.accent, strand }), ...(out && { out, soon: true, preview: true }) };
  }) } : o)) } : p)) };
}
