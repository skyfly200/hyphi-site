// What every page must have: a language, a title, one heading, a main part, a way
// to skip to it, names on fields and pictures, links that lead somewhere, and
// colors that can be read. Read from the files, so no browser is needed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const read = (p) => readFileSync(new URL(p, root), 'utf8');
const SKIP = /(^|\/)(node_modules|vendor|\.git|email|tests)(\/|$)/;   // emails are not pages of the site
const html = readdirSync(root, { recursive: true }).map(f => f.replaceAll('\\', '/')).filter(f => f.endsWith('.html') && !SKIP.test(f));
/** The page as a visitor gets it: no comments, scripts, styles or templates. */
const plain = (f) => read(f).replace(/<!--[\s\S]*?-->|<script\b[^>]*>[\s\S]*?<\/script>|<style\b[\s\S]*?<\/style>/g, '');
const tags = (s, name) => [...s.matchAll(new RegExp(`<${name}\\b((?:[^>"']|"[^"]*"|'[^']*')*)>`, 'g'))].map(m => m[1]);
const attr = (t, name) => t.match(new RegExp(`(?:^|\\s)${name}(?:="([^"]*)")?(?=[\\s/>]|$)`))?.slice(1).map(v => v ?? '')[0];

// The customizers are one full-screen tool, and the admin is one page with two states.
const pages = html.filter(f => !/^(customizer|admin)\//.test(f));
const PUBLIC = ['index.html', 'products/glow-flora-clip/index.html', 'products/glow-flora-home/index.html', 'products/smart-sprout/index.html', 'names/index.html', 'brand/index.html'];

test('the list of pages is not empty', () => {
  for (const f of [...PUBLIC, 'checkout/index.html', 'unsubscribe/index.html']) assert.ok(pages.includes(f), f);
});

for (const f of html) {
  const src = read(f), page = plain(f);
  test(`${f}: language, title, and a main part`, () => {
    assert.match(src, /<html lang="en">/);
    assert.match(src, /<title>[^<]{5,}<\/title>/);
    assert.ok(tags(page, 'main').length >= 1);
  });

  test(`${f}: every local link and file exists, and every #link has its target`, () => {
    const rules = read('_redirects').split('\n').map(l => l.trim().split(/\s+/)[0]).filter(l => l.startsWith('/'));
    for (const name of ['a', 'link', 'script', 'img', 'source', 'form']) {
      for (const t of tags(name === 'script' ? src : page + src.match(/<head>[\s\S]*<\/head>/)[0], name)) {
        const ref = attr(t, name === 'form' ? 'action' : ['a', 'link'].includes(name) ? 'href' : 'src');
        if (!ref || /^(https?:|mailto:|tel:|data:)/.test(ref)) continue;
        const url = new URL(ref, new URL(f, 'https://site.test/'));
        const path = decodeURIComponent(url.pathname);
        if (path.startsWith('/api/') || rules.includes(path)) continue;
        const file = new URL(`.${path}`, root);
        assert.ok(existsSync(file), `${ref} is missing`);
        const target = statSync(file).isDirectory() ? `${path}${path.endsWith('/') ? '' : '/'}index.html` : path;
        assert.ok(existsSync(new URL(`.${target}`, root)), `${ref} has no page`);
        if (url.hash && target.endsWith('.html')) assert.ok(read(target.slice(1)).includes(`id="${url.hash.slice(1)}"`), `${ref}: nothing has that id`);
      }
    }
  });

  test(`${f}: pictures have a text, fields and buttons have a name, ids are unique`, () => {
    for (const t of tags(page, 'img')) assert.notEqual(attr(t, 'alt'), undefined, t);
    for (const name of ['input', 'select', 'textarea']) {
      for (const t of tags(page, name)) {
        if (attr(t, 'type') === 'hidden' || attr(t, 'tabindex') === '-1') continue;   // -1: the trap for robots
        const id = attr(t, 'id');
        const wrapped = id && new RegExp(`<label\\b[^>]*>(?:(?!</label>)[\\s\\S])*id="${id}"`).test(page);
        assert.ok(attr(t, 'aria-label') || attr(t, 'aria-labelledby') || wrapped || (id && page.includes(`for="${id}"`)), `no name: ${t}`);
      }
    }
    for (const [, t, inside] of page.matchAll(/<button\b([^>]*)>([\s\S]*?)<\/button>/g)) {
      assert.ok(attr(t, 'aria-label') || attr(t, 'aria-labelledby') || attr(t, 'title') || attr(t, 'id') || inside.replace(/<[^>]+>/g, '').trim(), `no name: ${t}`);
    }
    const ids = [...page.matchAll(/\sid="([^"]+)"/g)].map(m => m[1]);
    assert.deepEqual(ids.filter((id, i) => ids.indexOf(id) !== i), []);
    for (const m of page.matchAll(/\saria-(?:labelledby|describedby|controls)="([^"]+)"/g)) for (const id of m[1].split(' ')) assert.ok(ids.includes(id), `aria points at a missing id: ${id}`);
  });
}

for (const f of pages) {
  test(`${f}: one heading at a time, and a skip link that comes first`, () => {
    const page = plain(f);
    // The order page holds one section per result and shows one of them.
    const shown = page.replace(/<section data-show="[^"]*" hidden>[\s\S]*?<\/section>/g, '');
    assert.equal(tags(shown, 'h1').length, 1);
    assert.equal(tags(page, 'main').length, 1);
    assert.match(tags(page, 'a')[0], /class="skip-link" href="#main"/);
    assert.match(tags(page, 'main')[0], /id="main"/);
  });
}

test('public pages have a description, a canonical address and a share picture; the rest stay out of search', () => {
  for (const f of pages) {
    const src = read(f);
    if (!PUBLIC.includes(f)) { assert.match(src, /<meta name="robots" content="noindex/, f); continue; }
    const at = `https://hyphi.art/${f.replace(/index\.html$/, '')}`;
    assert.doesNotMatch(src, /content="noindex/, f);
    assert.match(src, /<meta name="description" content="[^"]{30,}"/, f);
    assert.ok(src.includes(`<link rel="canonical" href="${at}">`), f);
    assert.ok(src.includes(`<meta property="og:url" content="${at}">`), f);
    const picture = src.match(/property="og:image" content="https:\/\/hyphi\.art([^"]+)"/)?.[1];
    assert.ok(picture && existsSync(new URL(`.${picture}`, root)), `${f}: ${picture}`);
  }
});

test('every page that counts visits uses the shared file, so previews are not counted', () => {
  for (const f of html) assert.doesNotMatch(read(f), /<script[^>]*googletagmanager/, f);
});

/* ── Colors ── */
const rgb = (hex) => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
const light = (c) => c.map(v => v / 255).map(v => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
const contrast = (a, b) => { const [x, y] = [light(rgb(a)), light(rgb(b))].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const tokens = (f) => Object.fromEntries([...read(f).match(/:root\s*\{([\s\S]*?)\}/)[1].matchAll(/--([\w-]+):\s*(#[0-9a-f]{6})\b/gi)].map(m => [m[1], m[2]]));

test('contrast is measured right', () => assert.equal(Math.round(contrast('#ffffff', '#000000')), 21));

for (const f of ['index.html', 'products/product.css', 'admin/admin.css']) {
  test(`${f}: text is 4.5 to 1 or more, field outlines 3 to 1 or more`, () => {
    const t = tokens(f);
    for (const on of ['bg', 'surface', 'panel']) {
      for (const name of ['text', 'sub', 'accent', 'accent2-text', 'violet', 'mint', 'amber']) if (t[name]) assert.ok(contrast(t[name], t[on]) >= 4.5, `${name} on ${on}: ${contrast(t[name], t[on]).toFixed(2)}`);
      assert.ok(contrast(t.field, t[on]) >= 3, `field on ${on}`);
    }
    assert.ok(contrast(t.bg, t.accent) >= 4.5, 'button text');
  });
}

test('the home page and the shared style sheet use the same colors', () => {
  const home = tokens('index.html'), shared = tokens('products/product.css');
  for (const [name, value] of Object.entries(shared)) assert.equal(home[name], value, name);
});

test('small text does not use the violet or gray that are too dark for it', () => {
  for (const f of ['products/product.css', 'products/badges.css', 'index.html']) {
    for (const [rule] of read(f).matchAll(/[^{}]+\{[^{}]*[^-]color:\s*var\(--(?:muted|accent2)\)[^{}]*\}/g)) {
      assert.match(rule, /::before|hero-wordmark/, `${f}: ${rule.trim().slice(0, 80)}`);   // drawn marks and a large title
    }
  }
});
