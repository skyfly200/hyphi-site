/* Sets a product's new name in one step.
 *
 *   node scripts/set-name.mjs glow-flora-home "Hyphi Example"
 *
 * names/names.json is the source. This writes the name there, then writes it on
 * every page, email and catalog entry that shows the product. /names/, the page that
 * explains the change, keeps the old name and gets the new one next to it. tests/names.test.mjs
 * fails if a page and names.json do not agree.
 */
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const FILES = ['index.html', 'admin/sample.js', 'products/catalog.json'];
const FOLDERS = ['blog', 'brand', 'checkout', 'customizer/glowflora-clip', 'customizer/glowflora-home', 'customizer/smart-sprout',
  'email', 'products', 'subscribe', 'unsubscribe'];

/** Every file that can show a product name to a visitor. The blog's pages are built from its Markdown posts, so both change. */
export const pages = () => [...new Set([
  ...FILES,
  ...FOLDERS.flatMap(dir => readdirSync(root + dir, { recursive: true })
    .filter(f => (dir === 'blog' ? /\.(html|js|md|xml)$/ : /\.(html|js)$/).test(f)).map(f => `${dir}/${f.replaceAll('\\', '/')}`)),
])];

/** Swap a name in text, also where a title splits it: Hyphi <strong>Stem</strong>, or shows only its last part. */
export function swap(text, from, to) {
  const split = n => n.replace(/^(\S+) (.+)$/, '$1 <strong>$2</strong>');
  const short = n => n.replace(/^(\S+) (.+)$/, '<span class="sr-only">$1 </span>$2');
  return text.replaceAll(split(from), split(to)).replaceAll(short(from), short(to)).replaceAll(from, to);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [slug, name] = process.argv.slice(2);
  const names = JSON.parse(readFileSync(`${root}names/names.json`, 'utf8'));
  const product = names.products[slug];
  if (!product || !/^\S+ \S.*$/.test(name ?? '') || /[<>"&\\]/.test(name)) {
    console.error(`Use: node scripts/set-name.mjs <${Object.keys(names.products).join('|')}> "Hyphi Form"`);
    process.exit(1);
  }
  // What the pages say now.
  const from = JSON.parse(readFileSync(`${root}products/catalog.json`, 'utf8')).products.find(p => p.slug === slug).name;
  let changed = 0;
  for (const file of pages()) {
    const text = readFileSync(root + file, 'utf8');
    const next = swap(text, from, name);
    if (next !== text) { writeFileSync(root + file, next); changed++; }
  }
  product.new = name;
  const page = `${root}names/index.html`;
  writeFileSync(page, readFileSync(page, 'utf8')
    .replace(new RegExp(`<b[^>]* data-names-new="${slug}">[^<]*`), `<b data-names-new="${slug}">${name}`)
    .replaceAll(`${product.old} is now ${from}`, `${product.old} is now ${name}`));
  const line = p => `{ "old": ${JSON.stringify(p.old)}, "new": ${JSON.stringify(p.new)} }`;
  const { products, ...rest } = names;
  writeFileSync(`${root}names/names.json`, `${JSON.stringify(rest, null, 2).slice(0, -2)},\n  "products": {\n${
    Object.entries(products).map(([s, p]) => `    ${JSON.stringify(s)}: ${line(p)}`).join(',\n')}\n  }\n}\n`);
  console.log(`${from} is now ${name} in ${changed} files. Run npm test, then look at the pages.`);
}
