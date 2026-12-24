// Runs in the page before its own scripts: time only moves when Kinoform says so.
(() => {
  const RealDate = Date;
  const channel = new MessageChannel();
  const realTimeout = window.setTimeout.bind(window);
  const EPOCH = 1_700_000_000_000;
  let now = 0;
  let nextId = 1;
  let pending = 0;
  const timers = new Map();
  const frames = new Map();

  const call = (fn, args) => {
    try {
      fn(...args);
    } catch (error) {
      window.reportError(error);
    }
  };
  const schedule = (fn, delay, args, repeats) => {
    if (typeof fn !== 'function') return 0;
    const wait = Math.max(repeats ? 1 : 0, Number(delay) || 0);
    timers.set(nextId, { fn, args, at: now + wait, every: repeats ? wait : 0 });
    return nextId++;
  };
  window.setTimeout = (fn, delay, ...args) => schedule(fn, delay, args, false);
  window.setInterval = (fn, delay, ...args) => schedule(fn, delay, args, true);
  window.clearTimeout = window.clearInterval = (id) => void timers.delete(id);
  window.requestAnimationFrame = (fn) => {
    frames.set(nextId, fn);
    return nextId++;
  };
  window.cancelAnimationFrame = (id) => void frames.delete(id);
  window.requestIdleCallback = (fn) => schedule(fn, 0, [{ didTimeout: false, timeRemaining: () => 10 }], false);
  window.cancelIdleCallback = window.clearTimeout;
  performance.now = () => now;
  window.Date = new Proxy(RealDate, {
    construct: (target, args, self) => Reflect.construct(target, args.length ? args : [EPOCH + now], self),
    apply: () => new RealDate(EPOCH + now).toString(),
    get: (target, key) => (key === 'now' ? () => EPOCH + now : Reflect.get(target, key)),
  });
  let seed = 0x2f6b1a;
  Math.random = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  const realFetch = window.fetch.bind(window);
  window.fetch = (...args) => {
    pending++;
    return realFetch(...args).finally(() => pending--);
  };
  const send = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.send = function (...args) {
    pending++;
    this.addEventListener('loadend', () => pending--, { once: true });
    return send.apply(this, args);
  };

  const clock = {
    now: () => now,
    pending: () => pending,
    /** Real time, to wait for the network. */
    sleep: (milliseconds) => new Promise((done) => realTimeout(done, milliseconds)),
    /** Runs what is due up to `time`: timers in order, then one batch of animation frame callbacks. */
    tick(time) {
      for (let guard = 0; guard < 2000; guard++) {
        let due = null;
        for (const entry of timers) if (entry[1].at <= time && (!due || entry[1].at < due[1].at)) due = entry;
        if (!due) break;
        const [id, timer] = due;
        now = Math.max(now, timer.at);
        if (timer.every) timer.at += timer.every;
        else timers.delete(id);
        call(timer.fn, timer.args);
      }
      now = time;
      for (const id of [...frames.keys()]) {
        const fn = frames.get(id);
        if (!fn) continue;
        frames.delete(id);
        call(fn, [now]);
      }
    },
    /** Lets promises and schedulers such as React's run. */
    yield: () => new Promise((done) => {
      channel.port1.onmessage = done;
      channel.port2.postMessage(0);
    }),
  };
  Object.defineProperty(window, '__kinoformClock', { value: clock });
})();
