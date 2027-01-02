import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { pages, swap } from '../scripts/set-name.mjs';

const root = new URL('../', import.meta.url);
const read = path => readFileSync(new URL(path, root), 'utf8');
const names = JSON.parse(read('names/names.json'));
const page = read('names/index.html');

test('the change date is empty or a real day', () => {
  if (!names.changed) return;
  assert.match(names.changed, /^\d{4}-\d{2}-\d{2}$/);
  assert.equal(new Date(`${names.changed}T00:00:00Z`).toISOString().slice(0, 10), names.changed);
  assert.ok(page.includes(`datetime="${names.changed}"`), 'the page has the same day');
});

for (const [slug, { old, new: next }] of Object.entries(names.products)) {
  test(`${old}: listed on the page, and its product page loads names.js`, () => {
    assert.ok(page.includes(`</span>${old}</th>`), 'old name is in the table');
    const cell = page.match(new RegExp(`data-names-new="${slug}">([^<]*)<`))?.[1];
    assert.ok(cell, 'has a new name cell');
    // The new names are also in the HTML, so the table is right without JavaScript.
    if (next) assert.equal(cell, next);
    // The search description and the link preview name it too.
    if (next) assert.equal(page.split(`${old} is now ${next}`).length - 1, 2);
    assert.ok(read(`products/${slug}/index.html`).includes('../../names/names.js'));
  });
}

for (const [slug, { old, new: next }] of Object.entries(names.products)) {
  const shown = next || old;
  test(`${shown}: the catalog, the page title and the menus agree with names.json`, () => {
    const catalog = JSON.parse(read('products/catalog.json'));
    assert.equal(catalog.products.find(p => p.slug === slug).name, shown);
    const html = read(`products/${slug}/index.html`);
    assert.ok(html.includes(`<title>${shown} - Hyphi</title>`));
    assert.equal(html.match(/<h1>(.*?)<\/h1>/)[1].replace(/<[^>]+>/g, ''), shown);
    for (const file of pages().filter(f => f.endsWith('.html'))) {
      for (const [, label] of read(file).replaceAll('<span class="sr-only">Hyphi </span>', 'Hyphi ').matchAll(new RegExp(`<li><a href="[^"]*/${slug}/"[^>]*>([^<]*)<`, 'g'))) {
        assert.equal(label.replace(' →', ''), shown, file);
      }
    }
  });
  // Some pages we link to still have the old name. The link then says "(it still says ...)".
  // A blog post can say what a product was called at the time.
  if (next) test(`${old}: no page still uses the old name`, () => {
    const words = new RegExp(old.replace('GlowFlora', 'Glow ?Flora'), 'gi');
    for (const file of pages().filter(f => !f.startsWith('blog/'))) {
      const left = read(file).replace(/\(it still says [^)]*\)/g, '').match(words);
      assert.equal(left, null, file);
    }
  });
}

test('set-name also changes the names in blog posts', () => {
  assert.ok(pages().includes('blog/posts/dance-continua.md'));
  assert.ok(pages().includes('blog/dance-continua/index.html'));
});

test('set-name also changes a name that a title splits', () => {
  assert.equal(swap('<h1>GlowFlora <strong>Home</strong></h1> GlowFlora Home', 'GlowFlora Home', 'Hyphi Example'),
    '<h1>Hyphi <strong>Example</strong></h1> Hyphi Example');
  assert.equal(swap('<span class="sr-only">Hyphi </span>Stem<', 'Hyphi Stem', 'Hyphi Example'), '<span class="sr-only">Hyphi </span>Example<');
});

test('every local link and image on the page exists', () => {
  for (const [, ref] of page.matchAll(/(?:href|src)="(?!https?:|mailto:|#)([^"#]*)/g)) {
    const url = new URL(ref || './', new URL('names/', root));
    assert.ok(existsSync(url.href.endsWith('/') ? new URL('index.html', url) : url), ref);
  }
});

test('old-name redirects point at pages that exist', () => {
  const rules = read('_redirects').split('\n').filter(l => /^\/(name-changes|glowflora|smart-sprout)/.test(l));
  assert.equal(rules.length, 5);
  for (const rule of rules) {
    const to = rule.split(/\s+/)[1].split('#')[0];
    assert.ok(existsSync(new URL(`.${to}index.html`, root)), rule);
  }
});
