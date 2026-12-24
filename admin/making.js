/* Small pieces the Print and Work tabs share. */
export const time = (s) => (s == null ? '' : s < 3570 ? `${Math.max(1, Math.round(s / 60))} min` : `${Math.floor((s + 30) / 3600)} h ${Math.floor(((s + 30) % 3600) / 60)} min`);
export const grams = (g) => `${Number(g).toFixed(g < 100 ? 1 : 0)} g`;
export const sum = (list, key) => list.reduce((n, j) => n + (j[key] ?? 0), 0);

export default function making({ h }) {
  const dot = (color) => h('i', { className: `dot c-${color}` });
  return {
    /** Dots and names of one or two colors. */
    filament: (j, labels) => {
      const names = [j.color, j.accent].map(c => labels.colors[c]?.name).filter(Boolean);
      return h('span', {}, dot(j.color), j.accent ? dot(j.accent) : null, names.map((n, i) => (i ? n.toLowerCase() : n)).join(' and '));
    },
    fact: (label, value) => (value == null || value === '' ? null : h('div', {}, h('dt', {}, label), h('dd', {}, value))),
  };
}
