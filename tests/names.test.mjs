import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';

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
    // Settled names are also in the HTML, so the table is right without JavaScript.
    if (next && cell !== 'New name to come') assert.equal(cell, next);
    assert.ok(read(`products/${slug}/index.html`).includes('../../names/names.js'));
  });
}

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
