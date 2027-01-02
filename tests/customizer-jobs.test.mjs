// The worker client: failed starts, failed downloads and late answers (customizer/shared/jobs.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { workerClient, latestOnly } from '../customizer/shared/jobs.js';
import { openCustomizer, runWorker, tick, until } from './helpers/page.mjs';

let made;
const fakeWorker = (answer) => {
  made = [];
  globalThis.Worker = class {
    constructor() { this.asked = []; made.push(this); if (answer === 'throws') throw new Error('no workers here'); }
    postMessage(m) { this.asked.push(m); }
    terminate() { this.ended = true; }
    say(m) { this.onmessage({ data: m }); }
  };
};

test('a worker that cannot start fails every waiting job, and the next call tries again', async () => {
  fakeWorker();
  const said = [];
  const call = workerClient('w.js', (e) => said.push(e));
  const jobs = [call('a'), call('b')];
  made[0].onerror({ message: 'Failed to load module script' });
  for (const j of jobs) await assert.rejects(j, /Failed to load/);
  assert.equal(said.length, 0, 'the jobs already say it');
  const again = call('a');
  assert.equal(made.length, 2);
  made[1].say({ id: made[1].asked[0].id, type: 'done' });
  assert.equal((await again).type, 'done');
});

test('where workers cannot run at all, a call fails instead of stopping the page', async () => {
  fakeWorker('throws');
  const call = workerClient('w.js');
  await assert.rejects(call('a'), /no workers here/);
});

test('after an error the next job gets a new worker, and the old one ends when its last job is done', async () => {
  fakeWorker();
  const call = workerClient('w.js');
  const [a, b] = [call('a'), call('b')];
  made[0].say({ id: 1, type: 'error', message: 'download failed' });
  await assert.rejects(a, /download failed/);
  const c = call('c');
  assert.deepEqual(made[1].asked.map(m => m.type), ['c']);
  assert.ok(!made[0].ended, 'b still runs there');
  made[0].say({ id: 2, type: 'done', of: 'b' });
  assert.equal((await b).of, 'b');
  assert.ok(made[0].ended);
  made[0].say({ id: 3, type: 'done' });      // nobody asked this worker for 3
  made[1].say({ id: 3, type: 'done', of: 'c' });
  assert.equal((await c).of, 'c');
});

test('calls made during a run become one more run, and the old result is not fresh', async () => {
  const runs = [];
  const run = latestOnly(async (fresh) => { const r = { }; runs.push(r); await tick(5); r.fresh = fresh(); });
  const first = run();
  await tick(1);
  for (let i = 0; i < 9; i++) run();
  await first;
  assert.deepEqual(runs, [{ fresh: false }, { fresh: true }]);
  await run();
  assert.equal(runs.length, 3);
});

test('Sprout: one dropped download, then Try again grows it and takes the message away', async () => {
  // each new worker in the page gets a new copy of the real worker file, as in a browser
  const copies = new Map();
  let drop = true, line = Promise.resolve();
  const answer = (w, m) => {
    copies.has(w) || copies.set(w, line = line.then(() => runWorker(w.url.endsWith('web/worker.js') ? 'customizer/web/worker.js' : 'customizer/smart-sprout/worker.js')).then((ask) => {
      const net = globalThis.fetch;
      globalThis.fetch = async (url, init) => {
        if (drop && /case-skin\.bin/.test(url?.url ?? String(url))) { drop = false; throw new TypeError('Failed to fetch'); }
        return net(url, init);
      };
      return ask;
    }));
    line = line.then(async () => { for (const r of await (await copies.get(w))(m)) w.onmessage({ data: r }); });
  };
  const p = await openCustomizer('smart-sprout', { hash: '#solid=cube&seed=moss', worker: answer });
  const quiet = console.error;
  console.error = () => {};
  try {
    await until(() => /texture did not grow/.test(p.$('error-text').textContent) && !p.$('error').hidden, 'the error', 60000);
    assert.equal(p.$('error-retry').hidden, false);
    p.$('error-retry').click();
    await until(() => p.$('error').hidden && p.$('busy').hidden, 'the case', 60000);
  } finally { console.error = quiet; }
  assert.equal(p.$('error').hidden, true);
  assert.equal(p.workers.length, 3, 'the charm has its own, and the case got a new one');
});

test('Sprout: when the worker cannot start, the spinner stops and Try again shows', async () => {
  const p = await openCustomizer('smart-sprout');
  const quiet = console.error;
  console.error = () => {};
  for (const w of [...p.workers]) w.onerror({ message: 'Failed to load module script' });
  await tick(20);
  console.error = quiet;
  assert.equal(p.$('error').hidden, false);
  assert.equal(p.$('error-retry').hidden, false);
  const asked = p.jobs.length;
  p.$('error-retry').click();
  await tick(5);
  assert.deepEqual(p.jobs.slice(asked).map(([, m]) => m.type).sort(), ['case', 'ornament-preview'], 'both jobs run again');
});

test('Sprout: ten quick changes grow two pictures, not ten', async () => {
  const p = await openCustomizer('smart-sprout');
  const count = () => p.jobs.filter(([, m]) => m.type === 'case').length;
  assert.equal(count(), 1);
  for (let i = 0; i < 10; i++) p.set('pattern', i % 2 ? 'hyphae' : 'contours');
  assert.equal(count(), 1, 'the first is still running');
  const [w, m] = p.jobs.find(([, x]) => x.type === 'case');
  w.onmessage({ data: { id: m.id, type: 'error', message: 'old' } });
  await tick(5);
  assert.equal(count(), 2);
  assert.equal(p.jobs.findLast(([, x]) => x.type === 'case')[1].pattern, 'hyphae');
  assert.doesNotMatch(p.$('error-text').textContent, /texture did not grow/, 'the old failure is not shown');
});
