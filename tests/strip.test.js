// Keeping the pets inside the strip: node --test tests/
const test = require("node:test");
const assert = require("node:assert");
const s = require("../web/js/00-strip.js");

test("fit leaves a piece that is already inside", () => {
  assert.strictEqual(s.fit(50, 20, 0, 200), 50);
});

test("fit pulls a piece back from either edge", () => {
  assert.strictEqual(s.fit(-30, 20, 8, 200), 8);
  assert.strictEqual(s.fit(500, 20, 8, 200), 180);
});

test("fit centres a piece that is wider than the room", () => {
  assert.strictEqual(s.fit(0, 100, 0, 60), -20);
});

test("standY puts the feet on the ground line", () => {
  const y = s.standY(187, 44, 45);
  assert.strictEqual(y + 45 * 13 / 15, 143);
});

test("outside names each side a box sticks out of", () => {
  const box = (x0, y0, x1, y1) => ({ x0, y0, x1, y1 });
  assert.deepStrictEqual(s.outside(box(0, 0, 100, 100), 100, 100), []);
  assert.deepStrictEqual(s.outside(box(-5, 0, 100, 100), 100, 100), ["left 5"]);
  assert.deepStrictEqual(s.outside(box(0, -2, 130, 104), 100, 100), ["right 30", "top 2", "bottom 4"]);
  assert.deepStrictEqual(s.outside(box(-1, 0, 100, 100), 100, 100, 2), []);
});

test("name tags with room stay under their pets", () => {
  const S = require("../web/js/00-strip.js");
  assert.deepStrictEqual(S.spreadTags([{ c: 50, w: 40 }, { c: 200, w: 40 }], 0, 300, 6), [0, 0]);
});

test("name tags that would cover each other slide apart, inside the strip", () => {
  const S = require("../web/js/00-strip.js");
  const items = [{ c: 100, w: 60 }, { c: 110, w: 60 }, { c: 280, w: 60 }];
  const shift = S.spreadTags(items, 8, 300, 6);
  const lefts = items.map((it, i) => it.c - it.w / 2 + shift[i]).sort((a, b) => a - b);
  for (let i = 1; i < lefts.length; i++) assert.ok(lefts[i] - lefts[i - 1] >= 60 + 6 - 1e-9, "overlap at " + i);
  assert.ok(lefts[0] >= 8 && lefts[2] + 60 <= 300);
});

test("name tags narrow so every one fits side by side", () => {
  const S = require("../web/js/00-strip.js");
  assert.strictEqual(S.tagWidth(1, 350, 6, 84), 84);
  assert.strictEqual(S.tagWidth(2, 350, 6, 84), 84);
  const w = S.tagWidth(5, 350, 6, 84);
  assert.ok(w * 5 + 6 * 4 <= 350 && w < 84);
});

test("freePetSpot places new pets in clear space without overlapping existing pets", () => {
  const boxes = [{ x0: 20, x1: 84 }, { x0: 220, x1: 284 }];
  for (const r of [0, 0.25, 0.5, 0.75, 1]) {
    const x = s.freePetSpot(boxes, 64, 8, 400, 10, () => r);
    assert.ok(x >= 8 && x + 64 <= 400);
    boxes.forEach((b) => {
      assert.ok(x + 64 <= b.x0 - 10 + 1e-9 || x >= b.x1 + 10 - 1e-9, "overlapped box at r=" + r);
    });
  }
});

test("petLaneSpot keeps each pet strictly between its neighbours with no crossing", () => {
  const lefts = [{ x0: 40, x1: 104 }];
  const rights = [{ x0: 320, x1: 384 }];
  for (const r of [0, 0.3, 0.7, 1]) {
    const x = s.petLaneSpot({
      rank: 1, total: 3, pw: 64, lo: 8, hi: 600, gap: 10,
      lefts, rights, flankL: 30, flankR: 30, rand: () => r,
    });
    assert.ok(x >= 114 - 1e-9, "crossed left neighbour: " + x);
    assert.ok(x + 64 <= 310 + 1e-9, "crossed right neighbour: " + x);
  }
});

test("petZones partitions the strip into strictly disjoint territories covering each pet and its helpers", () => {
  const specs = [
    { pw: 64, helpers: 0, mw: 26 },
    { pw: 64, helpers: 2, mw: 26 },
    { pw: 64, helpers: 4, mw: 26 },
    { pw: 64, helpers: 0, mw: 26 },
  ];
  const zones = s.petZones(specs, 8, 929, 14, 6);
  assert.strictEqual(zones.length, 4);
  zones.forEach((z, i) => {
    assert.ok(z.minX <= z.maxX, "valid walk span in zone " + i);
    assert.ok(z.minX - z.flankL >= z.zoneLo - 1e-9, "left helpers fit inside zone " + i);
    assert.ok(z.maxX + 64 + z.flankR <= z.zoneHi + 1e-9, "right helpers fit inside zone " + i);
    if (i > 0) assert.ok(z.zoneLo - zones[i - 1].zoneHi >= 14 - 1e-9, "zones separated by petGap");
  });
});

test("edgeX picks offscreen coordinates past the nearest side of the strip", () => {
  assert.strictEqual(s.edgeX(100, 26, 900, 20), -46);
  assert.strictEqual(s.edgeX(600, 26, 900, 20), 920);
  assert.strictEqual(s.edgeX(430, 26, 900), -46);
  assert.strictEqual(s.edgeX(440, 26, 900), 920);
});

test("parentPalette covers both body and wider or shifted name tag inside the strip", () => {
  assert.deepStrictEqual(s.parentPalette(200, 64, 40, 8, 892), { x0: 200, x1: 264 });
  assert.deepStrictEqual(s.parentPalette(200, 64, 120, 8, 892), { x0: 172, x1: 292 });
  // near left wall: tag is clamped to strip lo=8 so palette extends right to 8 + 84 = 92
  assert.deepStrictEqual(s.parentPalette(12, 44, 84, 8, 367), { x0: 8, x1: 92 });
  // shifted right by layoutTags
  assert.deepStrictEqual(s.parentPalette(200, 64, 100, 8, 892, 10), { x0: 192, x1: 292 });
});

const apart = (xs, mw) => xs.slice().sort((a, b) => a - b).every((x, i, l) => !i || x - l[i - 1] >= mw - 1e-6);
const clear = (x, mw, body) => x + mw <= body.x0 + 1e-6 || x >= body.x1 - 1e-6;

test("helperSettle gives every helper its own place, however many there are", () => {
  const room = { mw: 28, gap: 6, zoneLo: 8, zoneHi: 1100, body: { x0: 500, x1: 616 } };
  for (const count of [1, 4, 5, 9, 16, 28]) {
    const xs = s.helperSettle({ ...room, xs: Array(count).fill(null) });
    assert.strictEqual(xs.length, count);
    assert.ok(apart(xs, 28), count + " helpers stand on each other");
    xs.forEach((x) => {
      assert.ok(x >= 8 - 1e-6 && x + 28 <= 1100 + 1e-6, "outside the zone");
      assert.ok(clear(x, 28, room.body), "under the pet");
    });
  }
});

test("helperSettle moves only the helpers standing in a bad place", () => {
  const room = { mw: 28, gap: 6, zoneLo: 8, zoneHi: 900, body: { x0: 400, x1: 464 } };
  assert.deepStrictEqual(s.helperSettle({ ...room, xs: [20, 300, 800] }), [20, 300, 800]);
  const xs = s.helperSettle({ ...room, xs: [20, 420, 800, 950] });
  assert.strictEqual(xs[0], 20);
  assert.strictEqual(xs[2], 800);
  assert.ok(clear(xs[1], 28, room.body) && xs[3] + 28 <= 900);
  assert.ok(apart(xs, 28));
});

test("helperSettle spreads a crowd that can't fit so each one still shows", () => {
  const room = { mw: 14, gap: 1, zoneLo: 8, zoneHi: 120, body: { x0: 40, x1: 86 } };
  const xs = s.helperSettle({ ...room, xs: Array(8).fill(null) });
  assert.strictEqual(new Set(xs.map((x) => x.toFixed(2))).size, 8, "two in the same place");
  xs.forEach((x) => assert.ok(x >= 8 && x + 14 <= 120 && clear(x, 14, room.body)));
  assert.deepStrictEqual(s.helperSettle({ ...room, xs }), xs, "a second look moves nobody");
});

test("helperRoam walks to free places on both sides of the pet", () => {
  const opts = { x: 100, others: [200, 700], mw: 28, gap: 6, zoneLo: 8, zoneHi: 900, body: { x0: 400, x1: 464 } };
  let left = 0, right = 0;
  for (let r = 0; r < 1; r += .02) {
    const x = s.helperRoam({ ...opts, rand: () => r });
    assert.ok(x >= 8 && x + 28 <= 900 && clear(x, 28, opts.body));
    assert.ok(Math.abs(x - 100) >= 14 - 1e-6, "didn't move");
    assert.ok(apart([x, 200, 700], 28), "walks onto a sibling");
    if (x < 400) left++; else right++;
  }
  assert.ok(left > 5 && right > 5, "keeps to one side");
  assert.strictEqual(s.helperRoam({ ...opts, zoneLo: 380, zoneHi: 480, others: [] }), null);
});

test("helperScale shrinks helpers only when they don't fit", () => {
  assert.strictEqual(s.helperScale(1100, 300, 0, 28, 6, .6), 1);
  assert.strictEqual(s.helperScale(1100, 300, 10, 28, 6, .6), 1);
  const some = s.helperScale(1100, 300, 28, 28, 6, .6);
  assert.ok(some < 1 && some > .6);
  assert.strictEqual(s.helperScale(360, 200, 30, 22, 4, .6), .6);
});

test("petZones keeps room for more than four helpers", () => {
  const z = s.petZones([{ pw: 64, helpers: 10, mw: 28 }, { pw: 64, helpers: 0, mw: 28 }], 8, 1100, 14, 6);
  assert.ok(z[0].zoneHi - z[0].zoneLo >= 64 + 10 * (28 + 6));
});

test("petZones reserves tag overhang padding for pets with helpers and degrades cleanly when tight", () => {
  const specs = [
    { pw: 64, helpers: 2, mw: 26, padL: 24, padR: 24 },
    { pw: 64, helpers: 1, mw: 26, padL: 20, padR: 20 },
  ];
  const zones = s.petZones(specs, 8, 920, 14, 6);
  assert.ok(zones[0].flankL >= 26 + 6 + 24);
  assert.ok(zones[0].flankR >= 26 + 6 + 24);
  assert.ok(zones[1].flankL >= 26 + 6 + 20);
  assert.strictEqual(zones[1].flankR, 0);
  // tight screen fallback still returns valid disjoint zones
  const tight = s.petZones(specs, 8, 220, 14, 6);
  assert.strictEqual(tight.length, 2);
  assert.ok(tight[0].zoneHi <= tight[1].zoneLo);
});

test("rain, drizzle, and storm always enable left-hand umbrella alongside right-hand tools", () => {
  const fs = require("node:fs");
  const path = require("node:path");
  const vm = require("node:vm");
  const src = fs.readFileSync(path.join(__dirname, "..", "web/js/02-render.js"), "utf8");
  const makeCtx = (wx, acc) => {
    const ctx = {
      data: { usage: {}, antigravity: {} },
      settings: { weather: "on", tools: "on", acc: acc ? "on" : "off", gauges: "" },
      isAgy: () => false,
      forecast: () => null,
      weatherNow: () => wx,
      isNight: () => false,
      lostMac: () => false,
      captions: {},
    };
    vm.runInNewContext(src, ctx);
    return ctx;
  };
  for (const kind of ["rain", "drizzle", "storm"]) {
    for (const acc of [false, true]) {
      const ctx = makeCtx({ kind, temp: 15 }, acc);
      for (const mood of ["idle", "working", "needs", "done", "failed", "sleep"]) {
        const cls = ctx.looksFor({ mood }, { c: 1, mood, tool: "edit" }).split(" ");
        assert.ok(cls.includes("p-umbrella"), "missing umbrella for " + kind + " mood=" + mood + " acc=" + acc);
        if (mood === "working") {
          assert.ok(cls.includes("p-edit"), "right-hand work tool coexists with left-hand umbrella");
          assert.ok(cls.includes("working") && cls.includes("x-focus"), "still shows working face/mood");
        } else {
          assert.ok(!cls.includes("p-edit"), "work tool hidden when not working");
        }
        assert.equal(cls.includes("storm-wind"), kind === "storm", "storm wind sway only in thunderstorm");
      }
      const bashCls = ctx.looksFor({ mood: "working" }, { c: 1, mood: "working", tool: "bash" }).split(" ");
      assert.ok(bashCls.includes("p-umbrella") && bashCls.includes("h-hardhat"));
    }
  }
  const clearCtx = makeCtx({ kind: "clear", day: 1, temp: 20 }, true);
  const clearWork = clearCtx.looksFor({ mood: "working" }, { c: 1, mood: "working", tool: "read" }).split(" ");
  assert.ok(!clearWork.includes("p-umbrella") && clearWork.includes("p-read"));
});

test("sunglasses show only on clear mornings (07:00-12:00) when accessories are enabled", () => {
  const fs = require("node:fs");
  const path = require("node:path");
  const vm = require("node:vm");
  const src = fs.readFileSync(path.join(__dirname, "..", "web/js/02-render.js"), "utf8");
  const hasSun = (wx, acc = true, hour = 9) => {
    const FakeDate = class extends Date {
      getHours() { return hour; }
      getMonth() { return 5; }
      getDate() { return 15; }
    };
    const ctx = {
      Date: FakeDate,
      data: { usage: {}, antigravity: {} },
      settings: { weather: "on", tools: "on", acc: acc ? "on" : "off", gauges: "" },
      isAgy: () => false,
      forecast: () => null,
      weatherNow: () => wx,
      isNight: () => false,
      lostMac: () => false,
      captions: {},
    };
    vm.runInNewContext(src, ctx);
    return ctx.looksFor({ mood: "idle" }, { c: 1, mood: "idle" }).split(" ").includes("a-sun");
  };
  assert.equal(hasSun({ kind: "clear", day: 1, temp: 20 }, true, 9), true);
  assert.equal(hasSun({ kind: "clear", day: 1, temp: 20 }, true, 12), false);
  assert.equal(hasSun({ kind: "clear", day: 1, temp: 20 }, true, 15), false);
  assert.equal(hasSun({ kind: "clear", day: 1, temp: 20 }, true, 6), false);
  assert.equal(hasSun({ kind: "clear", day: 0, temp: 20 }, true, 9), false);
  assert.equal(hasSun({ kind: "clear", temp: 20 }, true, 9), false);
  assert.equal(hasSun({ kind: "cloudy", day: 1, temp: 20 }, true, 9), false);
  assert.equal(hasSun({ kind: "rain", day: 1, temp: 20 }, true, 9), false);
  assert.equal(hasSun(null, true, 9), false);
  assert.equal(hasSun({ kind: "clear", day: 1, temp: 20 }, false, 9), false);
});
