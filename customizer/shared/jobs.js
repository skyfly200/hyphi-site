// Work done off the page's own thread. Apart from stage.js so tests can run it without three.js.

/**
 * Promise wrapper around a module worker that answers {id, type: "progress" | "error" | ...}.
 * A worker can hold on to a failed download, so after any error the next call starts a new worker: that is what makes
 * "Try again" work. When a worker can't start, every waiting call fails, so the page can say so and stop its spinner.
 * onStartError is only for a failure that no call is waiting on.
 */
export function workerClient(url, onStartError) {
  let nextId = 1, current = null;
  function start() {
    const w = { worker: new Worker(url, { type: "module" }), pending: new Map(), bad: false };
    const retire = () => { if (w.bad && !w.pending.size) w.worker.terminate?.(); };
    w.worker.onmessage = (ev) => {
      const msg = ev.data;
      const job = w.pending.get(msg.id);
      if (!job) return;
      if (msg.type === "progress") { job.progress?.(msg); return; }
      w.pending.delete(msg.id);
      if (msg.type === "error") { w.bad = true; job.reject(new Error(msg.message)); } else job.resolve(msg);
      retire();
    };
    w.worker.onerror = (e) => {
      w.bad = true;
      const jobs = [...w.pending.values()];
      w.pending.clear();
      retire();
      if (!jobs.length) onStartError?.(e);
      for (const job of jobs) job.reject(new Error(e?.message || "The worker stopped"));
    };
    return w;
  }
  try { current = start(); } catch { /* the first call tries again and reports it */ }
  return function call(type, payload = {}, progress) {
    return new Promise((resolve, reject) => {
      if (!current || current.bad) current = start();     // throws where workers can't run: the call fails
      const id = nextId++;
      current.pending.set(id, { resolve, reject, progress });
      current.worker.postMessage({ id, type, ...payload });
    });
  };
}

/**
 * Run fn one at a time. Calls made while it runs become one more run at the end, so ten quick clicks grow two
 * pictures and not ten. It starts after the code that called it is done: Randomize all makes many changes at once, and they are one run. fn gets fresh(): false once a newer run is waiting, so an old result is not shown.
 */
export function latestOnly(fn) {
  let running = false, again = false;
  async function all() {
    running = true;
    try {
      do { await null; again = false; await fn(() => !again); } while (again);
    } finally {
      running = false;
    }
  }
  return async function run() {
    if (running) { again = true; return; }
    await working(all());
  };
}

/** Work that changes the picture when it is done: files that load, patterns that grow. settled() waits until all of it is there, also what starts meanwhile. */
const going = new Set();
export function working(promise) {
  going.add(promise);
  const done = () => going.delete(promise);
  promise.then(done, done);
  return promise;
}
/** fn, with each of its runs as such work */
export const asWork = (fn) => (...all) => working(fn(...all));
export async function settled() {
  do { await null; await Promise.allSettled([...going]); } while (going.size);
}
