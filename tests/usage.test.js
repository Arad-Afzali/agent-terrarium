// The Usage widget's pure maths: node --test tests/
const test = require("node:test");
const assert = require("node:assert");
const u = require("../web/js/widgets/usage.js");

test("arcDash fills a share of the 270 degree arc", () => {
  const d = u.arcDash(50, 100);
  const arc = 2 * Math.PI * 100 * 0.75;
  assert.ok(Math.abs(d.track - arc) < 1e-9);
  assert.ok(Math.abs(d.fill - arc / 2) < 1e-9);
  assert.strictEqual(u.arcDash(-5, 10).fill, 0);
  assert.ok(Math.abs(u.arcDash(250, 10).fill - u.arcDash(100, 10).track) < 1e-9);
});

test("paceMark sits on the arc: start at bottom left, half at the top", () => {
  const top = u.paceMark(50, 100, 100, 50, 10);
  assert.ok(Math.abs(top.x1 - 100) < 1e-9 && Math.abs(top.y1 - 60) < 1e-9);   // radius 40, straight up
  assert.ok(Math.abs(top.y2 - 40) < 1e-9);                                     // radius 60
  const start = u.paceMark(0, 100, 100, 50, 0);
  assert.ok(start.x1 < 100 && start.y1 > 100);                                 // bottom left
  const end = u.paceMark(100, 100, 100, 50, 0);
  assert.ok(end.x1 > 100 && end.y1 > 100);                                     // bottom right
});

test("freshness: lost, none, old, fresh", () => {
  const now = 10000;
  const usage = { five_hour: { pct: 1 }, t: now - 60 };
  assert.strictEqual(u.freshness(usage, false, now).kind, "fresh");
  assert.strictEqual(u.freshness({ five_hour: { pct: 1 }, t: now - 301 }, false, now).kind, "old");
  assert.strictEqual(u.freshness({}, false, now).kind, "none");
  assert.strictEqual(u.freshness(null, false, now).kind, "none");
  assert.strictEqual(u.freshness(usage, true, now).kind, "lost");
  assert.strictEqual(u.freshness(usage, true, now).t, now - 60);
});

test("forecastLine only when the limit comes before the reset", () => {
  const fmt = () => "16:40";
  assert.strictEqual(u.forecastLine(null, 1000, fmt), null);
  assert.strictEqual(u.forecastLine(2000, 1000, fmt), null);
  assert.strictEqual(u.forecastLine(1000, 1000, fmt), null);
  assert.strictEqual(u.forecastLine(1000 - 49 * 60, 1000, fmt),
    "At this pace the session runs out around 16:40, 49 min before it resets.");
  assert.ok(u.forecastLine(1000 - 125 * 60, 1000, fmt).includes("2h 5m before"));
});

test("shown: hidden on a PC until usage arrives, always on a Mac", () => {
  // Windows' desktop app gives no usage, so an empty card would never fill
  assert.strictEqual(u.shown({ host: "pc", usage: {} }), false);
  assert.strictEqual(u.shown({ host: "pc" }), false);
  assert.strictEqual(u.shown({ host: "pc", usage: { five_hour: { pct: 1 } } }), true);
  assert.strictEqual(u.shown({ host: "pc", usage: { seven_day: { pct: 1 } } }), true);
  assert.strictEqual(u.shown({ host: "mac", usage: {} }), true);
  assert.strictEqual(u.shown({ usage: {} }), true);
  assert.strictEqual(u.shown(null), true);
});
