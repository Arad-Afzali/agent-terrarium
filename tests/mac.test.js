// The Mac widget's maths: node --test tests/
const test = require("node:test");
const assert = require("node:assert");
const mac = require("../web/js/widgets/mac.js");

test("swap note: none, some, swapping, unknown", () => {
  assert.deepStrictEqual(mac.swapNote({ swap: 0, swapping: false }), { text: "no swap", swapping: false });
  assert.deepStrictEqual(mac.swapNote({ swap: 1.4, swapping: false }), { text: "swap 1.4 GB", swapping: false });
  assert.deepStrictEqual(mac.swapNote({ swap: 2, swapping: true }), { text: "swap 2 GB", swapping: true });
  assert.deepStrictEqual(mac.swapNote({}), { text: "", swapping: false });
  assert.deepStrictEqual(mac.swapNote(null), { text: "", swapping: false });
});

test("freshness: ok, old by age, old when the Mac is lost, missing", () => {
  const now = 1e12;
  assert.strictEqual(mac.freshness({ t: now / 1000 - 20 }, now, false), "ok");
  assert.strictEqual(mac.freshness({ t: now / 1000 - 200 }, now, false), "old");
  assert.strictEqual(mac.freshness({ t: now / 1000 }, now, true), "old");
  assert.strictEqual(mac.freshness({}, now, false), "old");
  assert.strictEqual(mac.freshness(null, now, false), "missing");
});

test("largeStyle: Option A thresholds for CPU, GPU, memory pressure, and heat", () => {
  // Calm idle: vivid arcs, neutral white numbers below 35%, cool heat, no pulse
  const calm = mac.largeStyle({ cpu: 15, gpu: 10, mem: 45, squeeze: 0, heat: 0 });
  assert.strictEqual(calm.cpuArc, "var(--w-green)");
  assert.strictEqual(calm.cpuNum, "var(--w-text)");
  assert.strictEqual(calm.gpuArc, "var(--w-purple)");
  assert.strictEqual(calm.gpuNum, "var(--w-text)");
  assert.strictEqual(calm.memArc, "var(--w-blue)");
  assert.strictEqual(calm.memNum, "var(--w-text)");
  assert.strictEqual(calm.memSub, "memory");
  assert.strictEqual(calm.memSubBold, false);
  assert.strictEqual(calm.heatWord, "cool");
  assert.strictEqual(calm.heatWordColor, "var(--w-green)");
  assert.strictEqual(calm.heatPulse, false);

  // Active: CPU 35..69 green number, GPU 35..74 purple number, warm heat
  const active = mac.largeStyle({ cpu: 65, gpu: 40, mem: 65, squeeze: 0, heat: 1 });
  assert.strictEqual(active.cpuArc, "var(--w-green)");
  assert.strictEqual(active.cpuNum, "var(--w-green)");
  assert.strictEqual(active.gpuArc, "var(--w-purple)");
  assert.strictEqual(active.gpuNum, "var(--w-purple)");
  assert.strictEqual(active.heatWord, "warm");
  assert.strictEqual(active.heatWordColor, "var(--w-amber)");
  assert.strictEqual(active.heatPulse, false);

  // Heavy: CPU 70..84 amber, GPU 75..89 amber, tight memory amber, hot heat pulses in orange
  const heavy = mac.largeStyle({ cpu: 70, gpu: 75, mem: 80, squeeze: 1, heat: 2 });
  assert.strictEqual(heavy.cpuArc, "var(--w-amber)");
  assert.strictEqual(heavy.cpuNum, "var(--w-amber)");
  assert.strictEqual(heavy.gpuArc, "var(--w-amber)");
  assert.strictEqual(heavy.gpuNum, "var(--w-amber)");
  assert.strictEqual(heavy.memArc, "var(--w-amber)");
  assert.strictEqual(heavy.memNum, "var(--w-amber)");
  assert.strictEqual(heavy.memSub, "tight mem");
  assert.strictEqual(heavy.memSubBold, true);
  assert.strictEqual(heavy.heatWord, "hot");
  assert.strictEqual(heavy.heatWordColor, "#eb8a4d");
  assert.strictEqual(heavy.heatPulse, true);

  // Saturated: CPU 85+ red, GPU 90+ red, squeezed memory red, very hot pulses in red
  const hot = mac.largeStyle({ cpu: 85, gpu: 90, mem: 92, squeeze: 2, heat: 3 });
  assert.strictEqual(hot.cpuArc, "var(--w-red)");
  assert.strictEqual(hot.cpuNum, "var(--w-red)");
  assert.strictEqual(hot.gpuArc, "var(--w-red)");
  assert.strictEqual(hot.gpuNum, "var(--w-red)");
  assert.strictEqual(hot.memArc, "var(--w-red)");
  assert.strictEqual(hot.memNum, "var(--w-red)");
  assert.strictEqual(hot.memSub, "squeezed mem");
  assert.strictEqual(hot.heatWord, "very hot");
  assert.strictEqual(hot.heatWordColor, "var(--w-red)");
  assert.strictEqual(hot.heatPulse, true);

  // Missing / null reading falls back gracefully
  const empty = mac.largeStyle(null);
  assert.strictEqual(empty.cpu, null);
  assert.strictEqual(empty.gpu, null);
  assert.strictEqual(empty.mem, null);
  assert.strictEqual(empty.cpuNum, "var(--w-text)");
  assert.strictEqual(empty.gpuNum, "var(--w-text)");
  assert.strictEqual(empty.heatWord, "-");
  assert.strictEqual(empty.heatPulse, false);
});

test("arcPath builds clockwise and counter-clockwise arcs cleanly", () => {
  const cw = mac.arcPath(105, 105, 92, 140, 250);
  const ccw = mac.arcPath(105, 105, 92, 40, -70);
  assert.match(cw, /^M[\d.]+ [\d.]+ A92 92 0 0 1 [\d.]+ [\d.]+$/);
  assert.match(ccw, /^M[\d.]+ [\d.]+ A92 92 0 0 0 [\d.]+ [\d.]+$/);
});

test("fanStyle: number, ring, colour and turning speed", () => {
  const idle = mac.fanStyle([2300, 6800]);
  assert.strictEqual(idle.text, "2,300");
  assert.strictEqual(idle.color, "var(--w-lblue)");
  assert.strictEqual(idle.loud, false);
  assert.strictEqual(idle.turns, .25);
  assert.ok(Math.abs(idle.fill - 33.8) < .1);
  const busy = mac.fanStyle([4500, 6800]);
  assert.strictEqual(busy.color, "var(--w-amber)");
  assert.ok(busy.turns > idle.turns && busy.turns < 2);
  const full = mac.fanStyle([7000, 6800]);
  assert.strictEqual(full.color, "var(--w-red)");
  assert.strictEqual(full.fill, 100);
  assert.ok(Math.abs(full.turns - 2) < 1e-9);
  const off = mac.fanStyle([0, 6800]);
  assert.strictEqual(off.text, "off");
  assert.strictEqual(off.turns, 0);
});
