// Links, saved designs and the catalog, through the real customizer pages.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newDisk, openCustomizer, readJson, tick, until } from './helpers/page.mjs';
import { seedDigest } from '../customizer/src/seed.js';

const catalog = readJson('products/catalog.json');
const PAGES = { 'smart-sprout': 'smart-sprout', 'glowflora-home': 'glow-flora-home', 'glowflora-clip': 'glow-flora-clip' };
const own = (p) => p.$('own-design')?.textContent;

test('every choice in the catalog can be picked, saved, found again and shared', async () => {
  const open = structuredClone(catalog);
  for (const p of open.products) {
    p.status = 'available';
    for (const o of p.options) for (const c of o.choices) { delete c.soon; delete c.hidden; }
  }
  // kept only for the names in old orders; the page turns it into one of the four designs
  const finish = open.products.find(p => p.slug === 'glow-flora-clip').options.find(o => o.id === 'finish');
  finish.choices = finish.choices.filter(c => c.id !== 'holographic');
  // and a choice newer than the lists in the pages
  const options = (slug, id) => open.products.find(p => p.slug === slug).options.find(o => o.id === id).choices;
  options('glow-flora-clip', 'color').push({ id: 'blue', label: 'Blue', swatch: '#2244cc', delta: 200 });
  options('glow-flora-clip', 'case').push({ id: 'green', label: 'Green', swatch: '#227744', delta: 0 });
  options('glow-flora-home', 'pot').push({ id: 'sand', label: 'Sand', swatch: '#d8c8a0', delta: 100 });
  options('glow-flora-home', 'blooms').push({ id: '6', label: '6 blooms', delta: 6000 });

  for (const [name, slug] of Object.entries(PAGES)) {
    const product = open.products.find(p => p.slug === slug);
    const longest = Math.max(...product.options.map(o => o.choices.length));
    for (let i = 0; i < longest; i++) {
      const disk = new Map(), want = {};
      let price = product.price;
      let p = await openCustomizer(name, { disk, catalog: open });
      for (const o of product.options) {
        const c = o.choices[i % o.choices.length];
        want[o.id] = c.id;
        price += c.delta ?? 0;
        p.set(o.id, c.id);
      }
      if (want.petals && !['lily', 'morel'].includes(want.topper)) want.petals = 'plain';      // a polytope has no petals, and no row for them
      const shows = () => ({ picked: Object.fromEntries(product.options.map(o => [o.id, p.$(o.id).value || want[o.id]])), price: p.$('price').textContent });
      const expected = { picked: want, price: `$${(price / 100).toFixed(2)}` };
      assert.deepEqual(shows(), expected, `${name}: picked`);
      const link = location.hash;
      p = await openCustomizer(name, { disk, catalog: open });
      assert.deepEqual(shows(), expected, `${name}: next visit`);
      p = await openCustomizer(name, { hash: link, catalog: open });
      assert.deepEqual(shows(), expected, `${name}: shared link ${link}`);
      p.$('add-cart').click();
      assert.deepEqual(p.cart()[0].options, want, `${name}: cart`);
      assert.deepEqual(p.errors, []);
    }
  }
});

test('choices the shop does not sell fall back, without counting as a change by the visitor', async () => {
  const p = await openCustomizer('glowflora-clip', { disk: newDisk({ 'hyphi-designs-v1': { 'glow-flora-clip': { current: { settings: { color: 'teal', light: 'gone', topper: 'morel', finish: 'glossy' }, touched: false } } } }) });
  assert.deepEqual([p.$('color').value, p.$('light').value, p.$('topper').value, p.$('finish').value], ['white', 'double', 'lily', 'glossy']);
  const { settings, touched } = p.saved('glow-flora-clip').current;
  assert.deepEqual([settings.color, settings.light, settings.topper, settings.finish, touched], ['white', 'double', 'lily', 'glossy', false]);
});

test('the logo shows on every case, and a design with the old white case or the animated LED still opens', async () => {
  const light = (hex) => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(v => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
  const cases = catalog.products.find(p => p.slug === 'glow-flora-clip').options.find(o => o.id === 'case').choices;
  for (const c of cases) {
    const [a, b] = [light(c.swatch), light(c.accent)].sort((x, y) => y - x);
    assert.ok((a + 0.05) / (b + 0.05) > 2.5, `${c.label}: the logo is hard to see`);
  }
  for (const o of [{ hash: '#d=1.red.glossy.c.lily.w.80&m=c' }, { hash: '#color=red&finish=glossy&light=chase' },
    { disk: newDisk({ 'hyphi-designs-v1': { 'glow-flora-clip': { current: { settings: { color: 'red', finish: 'glossy', light: 'chase', case: 'white' }, touched: true } } } }) }]) {
    const p = await openCustomizer('glowflora-clip', o);
    assert.deepEqual([p.$('color').value, p.$('finish').value, p.$('light').value, p.$('case').value], ['red', 'glossy', 'double', 'white']);
    assert.deepEqual(p.errors, []);
    for (const c of cases) {
      p.set('case', c.id);
      const inlay = p.stage.parts.front.materials, colors = [...inlay].map(m => m.color.getHexString());
      assert.ok(colors.includes(c.swatch.slice(1)) && colors.includes(c.accent.slice(1)), `${c.label} on the model: ${colors}`);
    }
  }
});

test('hostile links open a working page and save nothing broken', async () => {
  const bad = ['constructor', '__proto__', 'NaN', '', '1e999', '0xzz', '\ud83c', 'x'.repeat(5000), '<img src=x onerror=alert(1)>', '%E0%A4%A'];
  const keys = {
    'smart-sprout': ['solid', 'seed', 'pattern', 'opattern', 'case', 'stem', 'look', 'design', 'petals', 'petalcolor'],
    'glowflora-home': ['seed', 'sp', 'tp', 'size', 'depth', 'blooms', 'pot', 'paper', 'look', 'flower', 'plant', 'cover', 'covercolor', 'top', 'petals'],
    'glowflora-clip': ['color', 'finish', 'light', 'topper', 'case', 'len', 'petals', 'pose', 'bend'],
  };
  const schema = readJson('products/design-schema.json');
  for (const [name, slug] of Object.entries(PAGES)) {
    const allowed = (key) => {
      const f = schema.products[slug].fields.find(x => x.key === key);
      return f.kind === 'choice' ? Object.keys(f.values) : f.kind === 'option' ? catalog.products.find(p => p.slug === slug).options.find(o => o.id === key).choices.filter(c => !c.soon).map(c => c.id) : null;
    };
    for (const value of bad) {
      const raw = value.startsWith('%') ? value : encodeURIComponent(value.toWellFormed());
      const disk = new Map();
      for (const hash of [`#${keys[name].map(k => `${k}=${raw}`).join('&')}&mode=${raw}`, `#d=1.${keys[name].map(() => raw).join('.')}&m=${raw}`, '']) {
        const p = await openCustomizer(name, { hash, disk });     // the last visit has no link: what was saved must work
        const what = `${name} ${hash.slice(0, 60)}`;
        assert.deepEqual(p.errors, [], what);
        p.set(name === 'glowflora-clip' ? 'color' : name === 'smart-sprout' ? 'solid' : 'blooms', { 'glowflora-clip': 'pink', 'smart-sprout': 'cube', 'glowflora-home': '5' }[name]);
        const { settings } = p.saved(slug).current;
        for (const [k, v] of Object.entries(settings)) {
          if (allowed(k)) assert.ok(allowed(k).includes(v), `${what} saved ${k}=${v.slice(0, 40)}`);
          else if (k === 'seed') assert.ok(v && v.length <= 200 && !/^0xzz/.test(v), `${what} saved seed ${v.slice(0, 40)}`);
          else assert.ok(Number.isFinite(Number(v)) && v !== '', `${what} saved ${k}=${v}`);
        }
      }
    }
  }
});

test('a typed seed that cannot grow is explained and never saved', async () => {
  for (const [name, slug, other] of [['glowflora-home', 'glow-flora-home', ['pot', 'terracotta']], ['smart-sprout', 'smart-sprout', ['solid', 'cube']]]) {
    const p = await openCustomizer(name, { hash: '#seed=moss' });
    p.set('seed', '0xhello', 'input');
    await tick(650);
    assert.match(p.$('seed-note').textContent, /0 to 9 and a to f/);
    assert.equal(p.$('seed').getAttribute('aria-invalid'), 'true');
    p.set(...other);
    assert.equal(p.saved(slug).current.settings.seed, 'moss');
    p.set('seed', '0xbeef', 'input', 'change');       // leaving the box uses it at once
    assert.equal(p.$('seed-note').textContent, '');
    assert.equal(p.saved(slug).current.settings.seed, '0xbeef');
    assert.deepEqual(p.errors, []);
  }
});

test('another design opened on the same page is loaded', async () => {
  const p = await openCustomizer('glowflora-clip');
  p.set('color', 'red');
  p.win.dispatchEvent({ type: 'hashchange' });     // what the browser sends after "See it in 3D" in the cart
  assert.equal(p.reloads, 1);
  location.hash = '#main';                          // a jump inside the page is not a design
  p.win.dispatchEvent({ type: 'hashchange' });
  assert.equal(p.reloads, 1);
});

test('your own design opens without a word; a friend\'s link gets one small button back to it', async () => {
  const disk = new Map(), saved = (p) => p.saved('smart-sprout');
  let p = await openCustomizer('smart-sprout', { disk, hash: '#seed=my-work' });
  p.set('solid', 'cube');
  p = await openCustomizer('smart-sprout', { disk });
  assert.equal(p.$('seed').value, 'my-work');
  assert.equal(own(p), undefined);
  assert.doesNotMatch(p.doc.body.textContent, /still here|start fresh/i);
  p = await openCustomizer('smart-sprout', { disk, hash: '#d=1.icosa.friend.a.a.sage.natural.1&m=c' });
  assert.notEqual(saved(p).current.settings.seed, 'friend', 'looking does not save');
  assert.equal(own(p), 'Open my own design');
  p.$('own-design').click();
  assert.equal(p.reloads, 1);
  assert.equal(location.hash, '');
  p = await openCustomizer('smart-sprout', { disk, hash: '#d=1.icosa.friend.a.a.sage.natural.1' });
  p.set('solid', 'octa');
  assert.equal(own(p), undefined, 'gone once the link\'s design is yours');
  assert.equal(saved(p).current.settings.seed, 'friend');
  assert.equal(saved(p).previous.settings.seed, 'my-work');
});

test('Back to an older design of your own is not called a shared one', async () => {
  const disk = new Map();
  let p = await openCustomizer('glowflora-clip', { disk });
  p.set('color', 'red');
  const kept = { hash: location.hash, historyState: history.state };
  HyphiDesigns.merge('glow-flora-clip', { color: 'pink' });      // changed on the product page
  p = await openCustomizer('glowflora-clip', { disk, ...kept });
  assert.equal(own(p), 'Open my latest design');
  assert.equal(p.$('color').value, 'red');
  assert.equal(p.saved('glow-flora-clip').current.settings.color, 'pink');
  p = await openCustomizer('glowflora-clip', { disk, hash: kept.hash });       // the same address from a friend
  assert.equal(own(p), 'Open my own design');
});

test('a sold-out batch cannot be added from any customizer', async () => {
  const open = structuredClone(catalog);
  for (const p of open.products) p.status = 'available';
  for (const [name, slug] of Object.entries(PAGES)) {
    const p = await openCustomizer(name, { catalog: open, soldOut: [slug] });
    assert.equal(p.$('add-cart').disabled, true, name);
    assert.match(p.$('cart-reason').textContent, /sold out/);
  }
});

test('the Planter: the side and the top have their own pattern, and the seed picks only when its box is on', async () => {
  const disk = newDisk(), picks = (p) => { const { sp, tp } = p.saved('glow-flora-home').current.settings; return [sp, tp]; };
  let p = await openCustomizer('glowflora-home', { disk });
  assert.deepEqual([p.$('seed-picks').checked, p.$('face').value, p.$('pattern').value, ...picks(p)], [false, 'both', 'cellular', 'cellular', 'cellular']);
  p.$('seed-random').click(); await tick(20);
  assert.deepEqual(picks(p), ['cellular', 'cellular'], 'a new seed keeps the picked pattern');
  p.set('pattern', 'voronoi');
  assert.deepEqual(picks(p), ['voronoi', 'voronoi']);
  p.set('face', 'top');
  p.set('pattern', 'moire');
  assert.deepEqual(picks(p), ['voronoi', 'moire']);
  p.set('face', 'side');
  assert.equal(p.$('pattern').value, 'voronoi');
  p.set('pattern', 'none');
  assert.deepEqual(picks(p), ['none', 'moire']);
  p = await openCustomizer('glowflora-home', { hash: location.hash });
  assert.deepEqual([p.$('face').value, p.$('pattern').value], ['side', 'none'], 'a split design opens split');
  p.set('face', 'both');
  assert.deepEqual([p.$('pattern').value, p.$('seed-picks').checked], ['none', false]);
  p.$('seed-picks').checked = true; p.$('seed-picks').onchange();
  const link = location.hash, shows = () => { const out = ['side', 'top'].map((f) => { p.set('face', f); return p.$('pattern').value; }); return out; };
  assert.match(link, /\.y\.y\./);
  const both = shows();
  p = await openCustomizer('glowflora-home', { hash: link });
  assert.deepEqual([shows(), p.$('seed-picks').checked], [both, true], 'the same seed picks the same two');
  p.$('seed-picks').checked = false; p.$('seed-picks').onchange();
  assert.deepEqual(shows(), both, 'switching it off keeps what shows');
  assert.equal(p.$('seed-picks').checked, false);
  assert.deepEqual(p.errors, []);
});

test('the Planter: a link from before the two choices still shows one pattern, picked by the seed', async () => {
  for (const seed of ['moss', 'creek stones', '0x0123456789abcdef']) {
    const p = await openCustomizer('glowflora-home', { hash: `#d=1.${encodeURIComponent(seed)}.a.a.45.10.4.black.white.1.p.150.s` });
    const want = ['voronoi', 'hyphae', 'contours', 'pebbles', 'truchet', 'cellular', 'moire'][seedDigest(seed, 'glowflorahome.top.v1|')[0] % 7];
    assert.deepEqual([p.$('seed-picks').checked, p.$('face').value, p.$('pattern').value], [true, 'both', want]);
    assert.match(location.hash, /\.a\.a\./, 'the link stays as it is');
  }
});

test('the Planter: rippled panels and petals can each go on the side or the top, and a link keeps them', async () => {
  let p = await openCustomizer('glowflora-home');
  p.set('face', 'side'); p.set('pattern', 'panels');
  p.set('face', 'top'); p.set('pattern', 'petals');
  p = await openCustomizer('glowflora-home', { hash: location.hash });
  assert.deepEqual(['side', 'top'].map((f) => { p.set('face', f); return p.$('pattern').value; }), ['panels', 'petals']);
  assert.deepEqual(p.errors, []);
});

test('the Stem: each edge texture has its model, only the smooth one is sold, and an old link opens the smooth one', async () => {
  const edges = catalog.products.find(p => p.slug === 'glow-flora-clip').options.find(o => o.id === 'edge').choices;
  assert.deepEqual(edges.filter(c => !c.soon).map(c => c.id), ['smooth']);
  const p = await openCustomizer('glowflora-clip', { hash: '#d=1.red.glossy.d.lily.w.80.p' });
  assert.equal(p.$('edge').value, 'smooth');
  for (const c of edges) {
    p.set('edge', c.id);
    await tick(60);
    assert.ok(p.stage.parts.back.group.children[0].children.length === 1, c.label);
    assert.equal(p.$('add-cart').disabled, !!c.soon, c.label);
    assert.equal(p.$('cart-reason').textContent, c.why ?? '');
  }
  assert.deepEqual(p.errors, []);
});

test('a link from before Streams and Drops opens the pattern that took the place of Ripples and Loops', async () => {
  for (const [page, before] of [['glowflora-clip', '#topper=lily&petals='], ['glowflora-home', '#blooms=4&petals='], ['smart-sprout', '#solid=lily&seed=moss&petals=']]) for (const [was, now] of [['ripples', 'streams'], ['loops', 'drops'], ['cells', 'cells']]) {
    const p = await openCustomizer(page, { hash: before + was });
    assert.equal(p.$('petals').value, now, `${page} ${was}`);
    assert.deepEqual(p.errors, []);
  }
});

test('the stems: each cover and color has its look, a nylon sleeve makes the stem thicker, and old links open as before', async () => {
  const width = (m) => { m.geometry.computeBoundingBox(); const b = m.geometry.boundingBox; return b.max.y - b.min.y; };
  let p = await openCustomizer('glowflora-clip', { hash: '#d=1.red.glossy.d.lily.w.80.p' });
  assert.deepEqual([p.$('cover').value, p.$('covercolor').value, p.$('add-cart').disabled], ['shrink', 'black', false]);
  const stem = () => p.stage.parts.stem.group.children.find(m => m.isMesh), thin = width(stem());
  p.set('cover', 'nylon'); await tick(20);
  assert.ok(Math.abs(width(stem()) - thin - 0.22) < 0.02, 'nylon straight over the wires is about as thick as heat shrink');
  assert.ok(stem().material.map && stem().material.normalMap);
  assert.equal(p.$('add-cart').disabled, true, 'it has no price yet');
  p.set('covercolor', 'violet'); p.set('cover', 'shrink'); await tick(20);
  assert.ok(!stem().material.map && Math.abs(width(stem()) - thin) < 0.01);
  assert.equal(p.$('add-cart').disabled, true);
  p.set('covercolor', 'black');
  assert.equal(p.$('add-cart').disabled, false);
  assert.deepEqual(p.errors, []);

  const colors = p.$('covercolor').options.map(o => o.value);
  p = await openCustomizer('glowflora-home', { hash: '#d=1.moss.a.a.45.10.4.black.white.1.p.150.s' });
  assert.deepEqual(p.$('covercolor').options.map(o => o.value), colors, 'the same colors on both');
  assert.equal(colors.length, 9);
  assert.deepEqual([p.$('cover').value, p.$('covercolor').value], ['shrink', 'green']);
  p.set('cover', 'nylon'); p.set('covercolor', 'white');
  p = await openCustomizer('glowflora-home', { hash: location.hash });
  assert.deepEqual([p.$('cover').value, p.$('covercolor').value], ['nylon', 'white']);
  assert.deepEqual(p.errors, []);

  p = await openCustomizer('smart-sprout', { hash: '#d=1.cube.moss.a.a.sage.black' });
  assert.deepEqual([p.$('design').value, p.$('stem-colour').value], ['leaves', 'black']);
  for (const id of [...p.$('design').options].map(o => o.value)) {
    p.set('design', id); await tick(60);
    const set = p.stage.parts.stem.group.children.find(g => g.isGroup && g.children.some(c => c.isMesh || c.children.length));
    assert.ok(set, id);
  }
  // the Sprout has no covers any more: a link with one opens the plain printed stem
  for (const code of ['s', 'n']) {
    p = await openCustomizer('smart-sprout', { hash: `#d=1.cube.moss.a.a.sage.black.1.${code}` });
    assert.equal(p.$('design').value, 'plain', code);
  }
  assert.deepEqual(p.errors, []);
});

/** Every mesh of a group, with where its points are in the scene. */
function points(p, group) {
  const T = p.stage.THREE, out = [];
  p.stage.scene.updateMatrixWorld(true);
  group.traverse(m => { if (!m.isMesh) return; const at = m.geometry.attributes.position; out.push({ m, at: Array.from({ length: at.count }, (_, i) => new T.Vector3().fromBufferAttribute(at, i).applyMatrix4(m.matrixWorld)) }); });
  return out;
}

test('the patterned flowers: each picture covers the whole sheet, is worn on all three products, and is not sold', async () => {
  const { PETALS } = await import('../customizer/shared/petals.js');
  const names = Object.keys(PETALS).filter(n => n !== 'plain');
  assert.ok(!names.some(n => /morel/i.test(n + PETALS[n])));
  const stem = catalog.products.find(p => p.slug === 'glow-flora-clip').options.find(o => o.id === 'petals');
  assert.deepEqual(stem.choices.map(c => [c.id, c.label, c.delta, !c.soon]), Object.entries(PETALS).map(([id, label]) => [id, label, 0, id === 'plain']));
  for (const [name, hash, row, part, color] of [['glowflora-clip', '#color=red', 'petals', 'flower', 'color'], ['glowflora-home', '#paper=red', 'petals', 'blooms', 'paper'], ['smart-sprout', '#solid=lily&petalcolor=red', 'petals', 'ornament', 'petal-colour']]) {
    const p = await openCustomizer(name, { hash }), petal = [...p.stage.parts[part].materials].find(m => m.map && m.aoMap);
    assert.equal(petal.map.image.width, 1);
    const plain = petal.color.getHexString();
    assert.notEqual(plain, 'ffffff');
    for (const n of names) {
      p.set(row, n);
      await until(() => petal.map.image.width > 1 && petal.userData.seen !== petal.map, `${name} ${n}`, 20000);
      petal.userData.seen = petal.map;
      const { width, height, data } = petal.map.image, inks = new Set(new Uint32Array(data.buffer));
      assert.deepEqual([width / height, height, data.length], [n === 'stargazer' ? 2 : 1, 1000, width * height * 4]);
      assert.equal(inks.size, n === 'stargazer' ? 5 : 2, `${name} ${n}: ${inks.size} colors`);
      assert.ok([...inks].every(v => v >>> 24 === 255), 'no empty places');
      assert.equal(petal.color.getHexString(), 'ffffff');
      assert.equal(p.$(color).options.length > 1, n !== 'stargazer', `${name} ${n}: Stargazer has its own colors`);
    }
    p.set(row, 'plain'); await until(() => petal.map.image.width === 1, 'plain again');
    assert.equal(petal.color.getHexString(), plain);
    assert.deepEqual(p.errors, []);
  }
});

test('the polytopes: closed onto the stem, on the Stem and on every plant without touching each other', async () => {
  const { POLYTOPES } = await import('../customizer/shared/polytope.js');
  const p = await openCustomizer('glowflora-clip'), T = p.stage.THREE, { flower, calyx } = p.stage.parts;
  const shapes = () => points(p, flower.group).filter(x => !x.m.material.map);
  const { led } = p.stage.parts, back = new T.Matrix4(), v = new T.Vector3();
  // the one with 4 sides is too low for the lights, so the Stem does not have it
  for (const id of Object.keys(POLYTOPES).filter(k => k !== 'tetra')) {
    const was = shapes()[0]?.m.geometry;
    p.set('topper', id);
    await until(() => shapes().length === 2 && shapes()[0].m.geometry !== was, id, 20000);
    assert.equal(p.$('petals').options.length, 0, 'only the lily has petals');
    const at = shapes().flatMap(x => x.at), box = new T.Box3().setFromPoints(at), long = at.reduce((most, q) => Math.max(most, q.distanceTo(at[0])), 0);
    assert.ok(long > 30 && long < 37, `${id}: ${long.toFixed(1)} mm`);
    const collar = new T.Box3().setFromObject(calyx.group);
    assert.ok(collar.intersectsBox(box), `${id}: the collar reaches it`);
    // every light fits: above the collar, no point of it is outside any face
    const faces = shapes().flatMap(x => { const n = []; for (let i = 0; i < x.at.length; i += 3) { const w = x.at[i + 1].clone().sub(x.at[i]).cross(v.copy(x.at[i + 2]).sub(x.at[i])); if (w.length() > 4) n.push(w.normalize()); } return n; });
    for (const lamp of p.$('light').options.filter(o => o.value)) {
      p.set('light', lamp.value); await tick(20);
      p.stage.scene.updateMatrixWorld(true);
      back.copy(flower.group.children[0].matrixWorld).invert();
      const now = shapes().flatMap(x => x.at), parts = points(p, led.group).flatMap(x => x.at).filter(q => v.copy(q).applyMatrix4(back).z > 4);
      for (const n of faces.filter((f, i) => faces.findIndex(g => g.dot(f) > 0.999) === i)) {
        const out = Math.max(...parts.map(q => q.dot(n))) - now.reduce((most, q) => Math.max(most, q.dot(n)), -Infinity);
        assert.ok(out < 0, `${id}: the light ${lamp.value} sticks out ${out.toFixed(1)} mm`);
      }
    }
  }
  p.set('topper', 'lily'); await until(() => shapes().length === 0, 'the lily');
  assert.ok(p.$('petals').options.length > 1);
  assert.deepEqual(p.errors, []);
  for (const blooms of ['3', '4', '5']) for (const plant of ['standard', 'open', 'upright']) for (const top of Object.keys(POLYTOPES)) {
    const h = await openCustomizer('glowflora-home', { hash: `#blooms=${blooms}&plant=${plant}&top=${top}` }), all = h.stage.parts.blooms.group;
    const frames = () => points(h, all).filter(x => x.m.geometry.attributes.position.count > 9000 && !x.m.material.map);
    await until(() => frames().length >= Number(blooms), `${top} ${blooms}`, 20000);
    const each = all.children.filter(c => c.isGroup).map(c => points(h, c).slice(0, 2).flatMap(x => x.at));
    assert.equal(each.length, Number(blooms));
    // each is convex: two of them are apart when the middle of one is further from the other than its own reach
    const balls = each.map(at => new T.Box3().setFromPoints(at).getCenter(new T.Vector3())).map((c, i) => ({ c, r: each[i].reduce((most, q) => Math.max(most, q.distanceTo(c)), 0) }));
    balls.forEach((a, i) => balls.slice(i + 1).forEach((b, j) => {
      if (a.c.distanceTo(b.c) > a.r + b.r) return;
      const way = b.c.clone().sub(a.c).normalize(), hi = Math.max(...each[i].map(q => q.dot(way))), lo = Math.min(...each[i + 1 + j].map(q => q.dot(way)));
      assert.ok(hi < lo, `${top}, ${blooms} blooms, ${plant}: ${i} and ${i + 1 + j} run ${(hi - lo).toFixed(1)} mm into each other`);
    }));
    assert.deepEqual(h.errors, []);
  }
});
