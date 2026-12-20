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

test("1B visuals: Claude helper is head+boots only, umbrella is centered & behind head, no tap-jump or close-up", () => {
  const { miniSvg, umbrellaParts } = (() => {
    const ctx = {
      settings: { pet: "pip" },
      babies: [],
      localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
      document: { documentElement: { style: { setProperty: () => {} } } },
    };
    vm.runInNewContext(charsSrc + "\nthis._exports = { miniSvg, umbrellaParts };", ctx);
    return ctx._exports;
  })();

  const claudeHelper = miniSvg(false, "#e8845c");
  assert.match(claudeHelper, /class="legA"/, "Claude helper has left boot");
  assert.match(claudeHelper, /class="legB"/, "Claude helper has right boot");
  assert.doesNotMatch(claudeHelper, /class="torso"/, "Claude helper has no torso body");

  const agyHelper = miniSvg(true, "#688bff");
  assert.match(agyHelper, /class="thruster"/, "Antigravity helper has hover thruster");
  assert.doesNotMatch(agyHelper, /class="legA"/, "Antigravity helper has no boots");

  const umb = umbrellaParts(false);
  assert.match(umb.back, /x1="0" y1="3" x2="0"/, "umbrella pole runs dead-center on x=0");
  assert.match(umb.back, /M -42 -72 A 42 17\.5 0 0 1 42 -72/, "umbrella canopy is symmetric around x=0");
  assert.match(umb.back, /cx="0"/, "umbrella top cap is centered on x=0");

  // Umbrella back sits before .art in shell.html so the stick passes behind the head
  assert.ok(shell.indexOf('p-umbrella-back') < shell.indexOf('class="art"'), "umbrella back renders behind head");

  // No tap: jump and no double-tap close-up
  const babySrc = fs.readFileSync(path.join(root, "web", "js", "05-baby.js"), "utf8");
  const touchSrc = fs.readFileSync(path.join(root, "web", "js", "11-touch.js"), "utf8");
  assert.doesNotMatch(babySrc, /"jump"/, "tap jump removed");
  assert.doesNotMatch(babySrc, /closeUp\(/, "closeUp removed from 05-baby.js");
  assert.doesNotMatch(touchSrc, /"close"/, "double-tap close-up removed from 11-touch.js");
});

test("looksFor: morning-only sunglasses, rain umbrella + right-hand tool coexist, limits isolated per provider", () => {
  const renderSrc = fs.readFileSync(path.join(root, "web", "js", "02-render.js"), "utf8");
  const baseCtx = {
    settings: { tools: "on", weather: "on", acc: "on" },
    isAgy: (c) => c >= 100,
    isNight: () => false,
    forecast: () => null,
    weatherNow: () => ({ day: 1, kind: "clear", temp: 20 }),
    data: {
      usage: { five_hour: { pct: 100 }, seven_day: { pct: 20 } },
      antigravity: { five_hour: { pct: 10 }, seven_day: { pct: 15 } },
    },
  };

  function runLooks(hour, weather, chat) {
    const FakeDate = class extends Date {
      getHours() { return hour; }
      getMonth() { return 5; }
      getDate() { return 15; }
    };
    const ctx = { ...baseCtx, Date: FakeDate, weatherNow: () => weather, chat };
    vm.runInNewContext(renderSrc + "\nthis._out = looksFor({ mood: chat.mood }, chat);", ctx);
    return ctx._out;
  }

  // Morning (09:00) clear day gets sunglasses; afternoon (15:00) clear day does not
  const morning = runLooks(9, { day: 1, kind: "clear", temp: 22 }, { c: 0, mood: "idle" });
  const afternoon = runLooks(15, { day: 1, kind: "clear", temp: 22 }, { c: 0, mood: "idle" });
  assert.match(morning, /\ba-sun\b/, "sunglasses on clear morning");
  assert.doesNotMatch(afternoon, /\ba-sun\b/, "no sunglasses on clear afternoon");

  // Rain + working tool keeps BOTH umbrella (left hand) and tool (right hand)
  const rainyWork = runLooks(14, { day: 1, kind: "rain", temp: 14 }, { c: 0, mood: "working", tool: "edit" });
  assert.match(rainyWork, /\bp-umbrella\b/, "umbrella active in rain");
  assert.match(rainyWork, /\bp-edit\b/, "edit tool stays active alongside left-hand umbrella");

  // Claude at 100% makes Claude sad, while Antigravity stays focused & unaffected
  const claudeAtLimit = runLooks(14, { day: 1, kind: "cloudy", temp: 18 }, { c: 0, mood: "working", tool: "edit" });
  const agyUnaffected = runLooks(14, { day: 1, kind: "cloudy", temp: 18 }, { c: 100, mood: "working", tool: "edit" });
  assert.match(claudeAtLimit, /\bx-sad\b/, "Claude reflects Claude 100% limit");
  assert.doesNotMatch(agyUnaffected, /\bx-sad\b/, "Antigravity unaffected by Claude 100% limit");
  assert.match(agyUnaffected, /\bx-focus\b/, "Antigravity stays focused");
});
