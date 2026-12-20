const test = require("node:test");
const assert = require("node:assert/strict");
const sky = require("../web/js/09-sky.js");

test("skyHeight leaves out the ground band so stars stay above the agents' feet", () => {
  assert.equal(sky.skyHeight(160, 44), 116);
  assert.equal(sky.skyHeight(150, 40), 110);
  assert.equal(sky.skyHeight(40, 44), 0);
  assert.equal(sky.skyHeight(120, 0), 120);
});

test("makeStars and starY place every star strictly above the ground line", () => {
  // Deterministic edge-heavy random sequence including 0 and ~1.
  const vals = [0, 0.999999, 0.5, 0.999999, 0.1, 0.999999, 0.999999, 0.999999];
  let idx = 0;
  const rand = () => vals[idx++ % vals.length];

  const H = 160;
  const ground = 44;
  const skyH = sky.skyHeight(H, ground);
  const stars = sky.makeStars(990, skyH, rand);
  assert.ok(stars.length >= 15);
  for (const s of stars) {
    assert.ok(s.y >= 0, "star y is non-negative");
    assert.ok(s.y + s.r <= skyH - 1 + 1e-9, `star bottom ${s.y + s.r} must stay above ground line ${skyH}`);
  }

  // Even at rand -> 1 and max star size, respawned star stays above the ground line.
  const worstY = sky.starY(skyH, 1.4, () => 0.999999);
  assert.ok(worstY + 1.4 <= skyH - 1 + 1e-6);
  assert.deepEqual(sky.makeStars(990, 0), []);
});

test("reset party matches only the provider whose window reset", () => {
  assert.equal(sky.matchesProvider("claude", 0), true);
  assert.equal(sky.matchesProvider("claude", 2), true);
  assert.equal(sky.matchesProvider("claude", 100), false);
  assert.equal(sky.matchesProvider("agy", 100), true);
  assert.equal(sky.matchesProvider("agy", 101), true);
  assert.equal(sky.matchesProvider("agy", 0), false);
  assert.notDeepEqual(sky.resetPalette("claude"), sky.resetPalette("agy"));
});
