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

test("helperSlots places up to 4 baby helpers close to mother without overlapping mother, each other, or other pets", () => {
  const motherX = 300, pw = 64, mw = 26, gap = 5;
  const blocked = [{ x0: 100, x1: 164 }, { x0: 500, x1: 564 }];
  const slots = s.helperSlots(motherX, pw, 4, mw, 4, 800, blocked, gap);
  assert.strictEqual(slots.length, 4);
  slots.forEach((sl, i) => {
    assert.ok(sl.x >= 4 && sl.x + mw <= 800, "inside strip");
    // never under mother
    assert.ok(sl.x + mw <= motherX - gap + 1e-9 || sl.x >= motherX + pw + gap - 1e-9, "under mother: " + sl.x);
    // close to mother (within two flanking tiers)
    assert.ok(Math.abs((sl.x + mw / 2) - (motherX + pw / 2)) <= pw / 2 + 2 * (mw + gap) + 12, "too far from mother");
    // never under other pets
    blocked.forEach((b) => {
      assert.ok(sl.x + mw <= b.x0 - gap + 1e-9 || sl.x >= b.x1 + gap - 1e-9, "under neighbour pet");
    });
    // never under sibling helpers (even across micro-wander range [lo, hi])
    for (let j = i + 1; j < slots.length; j++) {
      const o = slots[j];
      assert.ok(sl.hi + mw <= o.lo + 1e-9 || o.hi + mw <= sl.lo + 1e-9, "sibling helpers could overlap");
    }
  });
});

test("helperSlots shifts all helpers to the free side when mother stands near a wall or neighbour", () => {
  const motherX = 12, pw = 64, mw = 26, gap = 5;
  const slots = s.helperSlots(motherX, pw, 3, mw, 4, 500, [], gap);
  assert.strictEqual(slots.length, 3);
  slots.forEach((sl, i) => {
    assert.ok(sl.x >= motherX + pw + gap - 1e-9, "placed on clear right side");
    for (let j = i + 1; j < slots.length; j++) {
      assert.ok(sl.x + mw <= slots[j].x - gap + 1e-9 || slots[j].x + mw <= sl.x - gap + 1e-9, "disjoint");
    }
  });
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

test("helperFollowSlots keeps helpers clear of parent body and tag with disjoint wander ranges", () => {
  const motherX = 400, pw = 64, tagW = 116, mw = 26, gap = 6, radius = 22;
  const pal = s.parentPalette(motherX, pw, tagW, 8, 892);
  for (const count of [1, 2, 3, 4]) {
    const slots = s.helperFollowSlots({
      motherX, pw, tagW, count, mw, zoneLo: 8, zoneHi: 892, gap, radius, stripLo: 8, stripHi: 892,
    });
    assert.strictEqual(slots.length, count);
    slots.forEach((sl, i) => {
      assert.ok(sl.lo >= 8 - 1e-9 && sl.hi + mw <= 892 + 1e-9, "inside zone");
      assert.ok(sl.lo <= sl.x && sl.x <= sl.hi, "base inside wander range");
      // entire wander range stays strictly outside parent's body + tag palette
      assert.ok(sl.hi + mw <= pal.x0 - gap + 1e-9 || sl.lo >= pal.x1 + gap - 1e-9,
        "overlapped parent palette for count=" + count + " slot=" + i);
      // real wander room when strip is wide, bounded by radius
      assert.ok(sl.hi - sl.lo >= 6 && sl.hi - sl.lo <= radius + 1e-9, "bounded wander span");
      if (i > 0) {
        assert.ok(slots[i - 1].hi + mw <= sl.lo - gap + 1e-9, "disjoint sibling wander ranges");
      }
    });
  }
});

test("helperFollowSlots moves helpers to the open flank when parent stands near an edge", () => {
  const slots = s.helperFollowSlots({
    motherX: 12, pw: 44, tagW: 84, count: 2, mw: 18,
    zoneLo: 4, zoneHi: 370, gap: 4, radius: 15, stripLo: 8, stripHi: 367,
  });
  const pal = s.parentPalette(12, 44, 84, 8, 367);
  assert.strictEqual(slots.length, 2);
  slots.forEach((sl, i) => {
    assert.ok(sl.lo >= pal.x1 + 4 - 1e-9, "clear of right edge of tag");
    assert.ok(sl.hi + 18 <= 370 + 1e-9, "inside zone");
    if (i > 0) assert.ok(slots[i - 1].hi + 18 <= sl.lo - 4 + 1e-9, "siblings disjoint");
  });
});

test("pickWanderX steps visibly inside bounds and clamps when tight", () => {
  for (const r of [0, 0.25, 0.5, 0.75, 1]) {
    const x = s.pickWanderX(110, 100, 122, () => r);
    assert.ok(x >= 100 && x <= 122);
    assert.ok(Math.abs(x - 110) >= 3.9, "moved away from current position at r=" + r);
  }
  assert.strictEqual(s.pickWanderX(50, 100, 101, () => 0.5), 100);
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
