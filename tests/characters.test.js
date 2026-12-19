const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.join(__dirname, "..");
const shell = fs.readFileSync(path.join(root, "web", "shell.html"), "utf8");
const charsSrc = fs.readFileSync(path.join(root, "web", "js", "06-characters.js"), "utf8");

function loadCharacters() {
  const ctx = {
    settings: { pet: "pip", style: "pixel" },
    babies: [],
    localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
    document: { documentElement: { style: { setProperty: () => {} } } },
  };
  vm.runInNewContext(charsSrc + "\nthis._exports = { KINDS, ROBOT_EYES, sunLayout };", ctx);
  return ctx._exports;
}

test("sunglasses live inside .gaze so they move with the eyes when facing left or right", () => {
  const gaze = shell.match(/<g class="gaze">([\s\S]*?)<\/g><\/g>/);
  assert.ok(gaze, "gaze group found in shell.html");
  assert.match(gaze[1], /<g class="acc sun">/, "sunglasses are inside .gaze");
  const eyesEnd = gaze[1].indexOf("</g>");
  const sunStart = gaze[1].indexOf('<g class="acc sun">');
  assert.ok(sunStart > eyesEnd, "sunglasses render on top of .eyes, not inside .eyes");
});

test("sunLayout centres each lens on its eye and covers the full eye for every built-in and custom character", () => {
  const { KINDS, sunLayout } = loadCharacters();
  const cases = Object.entries(KINDS).map(([name, k]) => [name, k.eyes]);
  cases.push(["custom-shifted", [[4.5, 3.6, 1.2, 2.2], [10.3, 3.6, 1.2, 2.2]]]);

  for (const [name, eyes] of cases) {
    const sun = sunLayout(eyes);
    const [L, R] = eyes;
    const lcx = L[0] + L[2] / 2, lcy = L[1] + L[3] / 2;
    const rcx = R[0] + R[2] / 2, rcy = R[1] + R[3] / 2;

    assert.ok(Math.abs((sun.L.x + sun.L.width / 2) - lcx) < 0.02, `${name}: left lens centred on left eye X`);
    assert.ok(Math.abs((sun.L.y + sun.L.height / 2) - lcy) < 0.02, `${name}: left lens centred on left eye Y`);
    assert.ok(Math.abs((sun.R.x + sun.R.width / 2) - rcx) < 0.02, `${name}: right lens centred on right eye X`);
    assert.ok(Math.abs((sun.R.y + sun.R.height / 2) - rcy) < 0.02, `${name}: right lens centred on right eye Y`);

    // Full coverage vertically and horizontally (including +0.5 peek horizontally).
    assert.ok(sun.L.x <= L[0] - 0.5 && sun.L.x + sun.L.width >= L[0] + L[2] + 0.5, `${name}: left lens covers eye X + peek`);
    assert.ok(sun.R.x <= R[0] - 0.5 && sun.R.x + sun.R.width >= R[0] + R[2] + 0.5, `${name}: right lens covers eye X + peek`);
    assert.ok(sun.L.y <= L[1] && sun.L.y + sun.L.height >= L[1] + L[3] + 0.15, `${name}: left lens covers full eye height`);
    assert.ok(sun.R.y <= R[1] && sun.R.y + sun.R.height >= R[1] + R[3] + 0.15, `${name}: right lens covers full eye height`);
    assert.ok(Math.abs((sun.L.x + sun.L.width) - sun.B.x) < 0.02, `${name}: bridge meets left lens`);
    assert.ok(Math.abs((sun.B.x + sun.B.width) - sun.R.x) < 0.02, `${name}: bridge meets right lens`);
  }
});
