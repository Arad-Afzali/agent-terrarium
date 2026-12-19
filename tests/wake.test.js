const test = require("node:test");
const assert = require("node:assert/strict");
const wake = require("../web/js/03-wake.js");

function makeSentinel() {
  const listeners = [];
  const s = {
    released: false,
    releaseCalls: 0,
    addEventListener(type, fn) {
      if (type === "release") listeners.push(fn);
    },
    release() {
      s.releaseCalls += 1;
      s.drop();
      return Promise.resolve();
    },
    drop() {
      if (s.released) return;
      s.released = true;
      for (const fn of listeners.splice(0)) fn();
    },
  };
  return s;
}

test("holds one sentinel, ignores repeated clicks while held, and re-acquires on release while visible", async () => {
  let visible = true;
  let now = 1000;
  let requests = 0;
  let fallbackStarts = 0;
  const sentinels = [];

  const keeper = wake.create({
    isVisible: () => visible,
    now: () => now,
    requestLock: () => {
      requests += 1;
      const s = makeSentinel();
      sentinels.push(s);
      return Promise.resolve(s);
    },
    startFallback: () => { fallbackStarts += 1; return Promise.resolve(true); },
  });

  await keeper.start();
  assert.equal(requests, 1);
  assert.equal(fallbackStarts, 0);
  assert.equal(keeper.state().locked, true);

  // Repeated taps and periodic checks do not request a new lock while one is held.
  await keeper.onGesture();
  await keeper.onGesture();
  await keeper.check();
  assert.equal(requests, 1);
  assert.equal(fallbackStarts, 0);

  // Dropping the lock while visible re-acquires it automatically.
  now += 5000;
  sentinels[0].drop();
  await Promise.resolve();
  await Promise.resolve();
  assert.equal(requests, 2);
  assert.equal(keeper.state().locked, true);
  assert.equal(fallbackStarts, 0);

  // Dropping while hidden does not re-acquire until the page is visible again.
  visible = false;
  sentinels[1].drop();
  await keeper.onVisibilityChange();
  assert.equal(requests, 2);
  assert.equal(keeper.state().locked, false);

  visible = true;
  await keeper.onVisibilityChange();
  assert.equal(requests, 3);
  assert.equal(keeper.state().locked, true);
});

test("deduplicates concurrent in-flight wake lock requests", async () => {
  let requests = 0;
  let resolveLock;
  const keeper = wake.create({
    isVisible: () => true,
    requestLock: () => {
      requests += 1;
      return new Promise((r) => { resolveLock = r; });
    },
  });

  const p1 = keeper.start();
  const p2 = keeper.onGesture();
  const p3 = keeper.ensure(false);
  assert.equal(requests, 1);

  resolveLock(makeSentinel());
  await Promise.all([p1, p2, p3]);
  assert.equal(requests, 1);
  assert.equal(keeper.state().locked, true);
});

test("uses video fallback after a gesture when Wake Lock is missing or refused, and stops it when Wake Lock returns", async () => {
  let visible = true;
  let allowLock = false;
  let fallbackPlaying = false;
  let fallbackStarts = 0;
  let fallbackStops = 0;

  const keeper = wake.create({
    isVisible: () => visible,
    requestLock: () => (allowLock ? Promise.resolve(makeSentinel()) : Promise.reject(new Error("refused"))),
    startFallback: () => {
      fallbackStarts += 1;
      fallbackPlaying = true;
      return Promise.resolve(true);
    },
    stopFallback: () => {
      if (fallbackPlaying) fallbackStops += 1;
      fallbackPlaying = false;
    },
    isFallbackActive: () => fallbackPlaying,
  });

  // Load fails silently without starting video before any user gesture.
  await keeper.start();
  assert.equal(keeper.state().locked, false);
  assert.equal(fallbackStarts, 0);
  assert.equal(fallbackPlaying, false);

  // First gesture falls back to the video when Wake Lock is refused.
  await keeper.onGesture();
  assert.equal(fallbackStarts, 1);
  assert.equal(fallbackPlaying, true);
  assert.equal(keeper.state().fallback, true);

  // Hiding pauses the fallback; returning resumes it.
  visible = false;
  await keeper.onVisibilityChange();
  assert.equal(fallbackPlaying, false);
  assert.equal(fallbackStops, 1);

  visible = true;
  await keeper.onVisibilityChange();
  assert.equal(fallbackPlaying, true);
  assert.equal(fallbackStarts, 2);

  // If Wake Lock becomes available later, periodic check takes over and stops the fallback.
  allowLock = true;
  await keeper.check();
  assert.equal(keeper.state().locked, true);
  assert.equal(keeper.state().fallback, false);
  assert.equal(fallbackPlaying, false);
});

test("starts fallback synchronously on gesture when Wake Lock API is missing (plain http)", async () => {
  let syncCalled = false;
  let playing = false;

  const keeper = wake.create({
    isVisible: () => true,
    requestLock: null,
    startFallback: () => {
      syncCalled = true;
      playing = true;
      return Promise.resolve(true);
    },
    stopFallback: () => { playing = false; },
    isFallbackActive: () => playing,
  });

  await keeper.start();
  assert.equal(syncCalled, false);

  const p = keeper.onGesture();
  assert.equal(syncCalled, true, "video.play() must start synchronously inside the gesture");
  await p;
  assert.equal(keeper.state().fallback, true);
});

test("periodic check re-acquires a lock that was silently lost", async () => {
  let tick = null;
  let requests = 0;
  const sentinels = [];

  const keeper = wake.create({
    isVisible: () => true,
    requestLock: () => {
      requests += 1;
      const s = makeSentinel();
      sentinels.push(s);
      return Promise.resolve(s);
    },
    setInterval: (fn) => { tick = fn; return 1; },
    clearInterval: () => { tick = null; },
    checkMs: 30000,
  });

  await keeper.start();
  assert.equal(requests, 1);
  assert.equal(typeof tick, "function");

  // Simulate a sentinel flipping to released without firing a release event.
  sentinels[0].released = true;
  tick();
  await Promise.resolve();
  await Promise.resolve();
  assert.equal(requests, 2);
  assert.equal(keeper.state().locked, true);

  keeper.stop();
  assert.equal(tick, null);
});

test("stops tight re-acquire loops if the browser immediately drops the lock", async () => {
  let now = 1000;
  let requests = 0;
  let fallbackPlaying = false;
  const sentinels = [];

  const keeper = wake.create({
    isVisible: () => true,
    now: () => now,
    requestLock: () => {
      requests += 1;
      const s = makeSentinel();
      sentinels.push(s);
      return Promise.resolve(s);
    },
    startFallback: () => { fallbackPlaying = true; return Promise.resolve(true); },
    stopFallback: () => { fallbackPlaying = false; },
    isFallbackActive: () => fallbackPlaying,
  });

  await keeper.onGesture();
  assert.equal(requests, 1);

  // Two immediate drops within 1s stop immediate re-acquire and switch to fallback.
  now += 10;
  sentinels[0].drop();
  await Promise.resolve();
  await Promise.resolve();
  assert.equal(requests, 2);

  now += 10;
  sentinels[1].drop();
  await Promise.resolve();
  await Promise.resolve();
  assert.equal(requests, 2);
  assert.equal(fallbackPlaying, true);
});

test("embedded fallback MP4 is a well-formed faststart data URL with video and silent audio tracks", () => {
  assert.ok(wake.VIDEO_SRC.startsWith("data:video/mp4;base64,"));
  const buf = Buffer.from(wake.VIDEO_SRC.slice("data:video/mp4;base64,".length), "base64");
  const top = [];
  let pos = 0;
  while (pos < buf.length) {
    const size = buf.readUInt32BE(pos);
    const type = buf.subarray(pos + 4, pos + 8).toString("ascii");
    assert.ok(size >= 8 && pos + size <= buf.length, "valid box size for " + type);
    top.push({ type, pos, size });
    pos += size;
  }
  const types = top.map((b) => b.type);
  assert.equal(types[0], "ftyp");
  assert.ok(types.indexOf("moov") > 0 && types.indexOf("moov") < types.indexOf("mdat"), "moov precedes mdat");
  assert.ok(buf.includes(Buffer.from("avcC")));
  assert.ok(buf.includes(Buffer.from("vide")));
  assert.ok(buf.includes(Buffer.from("mp4a")));
  assert.ok(buf.includes(Buffer.from("soun")));
  const mdat = top.find((b) => b.type === "mdat");
  const mdatStart = mdat.pos + 8;
  const mdatEnd = mdat.pos + mdat.size;
  let stcoCount = 0;
  let idx = 0;
  while ((idx = buf.indexOf(Buffer.from("stco"), idx)) !== -1) {
    const count = buf.readUInt32BE(idx + 8);
    assert.ok(count > 0);
    for (let k = 0; k < count; k++) {
      const off = buf.readUInt32BE(idx + 12 + k * 4);
      assert.ok(off >= mdatStart && off < mdatEnd, "stco offset points inside mdat");
    }
    stcoCount += 1;
    idx += 4;
  }
  assert.equal(stcoCount, 2, "both video and audio tracks have stco chunk offsets");
});

test("reinforce mode (iOS/iPadOS standalone PWA) keeps video running alongside Wake Lock and upgrades to unmuted on gesture", async () => {
  let visible = true;
  let playing = false;
  let audible = false;
  const starts = [];
  let stops = 0;

  const keeper = wake.create({
    isVisible: () => visible,
    reinforce: true,
    requestLock: () => Promise.resolve(makeSentinel()),
    startFallback: (fromGesture) => {
      starts.push(fromGesture);
      playing = true;
      if (fromGesture) audible = true;
      return Promise.resolve(true);
    },
    stopFallback: () => {
      if (playing) stops += 1;
      playing = false;
      audible = false;
    },
    isFallbackActive: () => playing,
    isFallbackAudible: () => playing && audible,
  });

  // On load: both Wake Lock and muted video start, and Wake Lock resolving does NOT stop the video.
  await keeper.start();
  assert.equal(keeper.state().locked, true);
  assert.equal(keeper.state().fallback, true);
  assert.deepEqual(starts, [false]);
  assert.equal(stops, 0);

  // First gesture synchronously upgrades the playing muted video to unmuted.
  await keeper.onGesture();
  assert.equal(keeper.state().locked, true);
  assert.equal(keeper.state().fallback, true);
  assert.equal(audible, true);
  assert.deepEqual(starts, [false, true]);

  // Repeated gestures do nothing once already unmuted and playing.
  await keeper.onGesture();
  assert.deepEqual(starts, [false, true]);

  // Hiding stops the video; returning restarts both lock and video.
  visible = false;
  await keeper.onVisibilityChange();
  assert.equal(playing, false);
  assert.equal(stops, 1);

  visible = true;
  await keeper.onVisibilityChange();
  assert.equal(keeper.state().locked, true);
  assert.equal(playing, true);
  assert.deepEqual(starts, [false, true, false]);
});

test("isAppleStandalone detects iPadOS and iPhone Home Screen web apps only", () => {
  const standaloneMM = (q) => ({ matches: q === "(display-mode: standalone)" });
  const browserMM = () => ({ matches: false });
  assert.equal(wake.isAppleStandalone({ userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", platform: "MacIntel", maxTouchPoints: 5, standalone: true }, browserMM), true);
  assert.equal(wake.isAppleStandalone({ userAgent: "Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X)", standalone: false }, standaloneMM), true);
  assert.equal(wake.isAppleStandalone({ userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)", standalone: true }, browserMM), true);
  assert.equal(wake.isAppleStandalone({ userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", platform: "MacIntel", maxTouchPoints: 5, standalone: false }, browserMM), false);
  assert.equal(wake.isAppleStandalone({ userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", platform: "MacIntel", maxTouchPoints: 0, standalone: true }, standaloneMM), false);
  assert.equal(wake.isAppleStandalone({ userAgent: "Mozilla/5.0 (Linux; Android 14)", maxTouchPoints: 5 }, standaloneMM), false);
});
