const test = require("node:test");
const assert = require("node:assert/strict");
const helpers = import("../worker/settings.mjs");

test("settings parser accepts only the page settings contract", async () => {
  const { MAX_SETTINGS_BODY, parseSettingBody } = await helpers;
  assert.deepEqual(parseSettingBody('{"key":"github","value":true}'), { key: "github", value: true });
  assert.equal(parseSettingBody('{"key":"character","value":"./file"}'), null);
  assert.equal(parseSettingBody('{"key":"github","value":true,"extra":1}'), null);
  assert.equal(parseSettingBody("x".repeat(MAX_SETTINGS_BODY + 1)), null);
});

test("settings request origin must be same-origin", async () => {
  const { sameOrigin } = await helpers;
  assert.equal(sameOrigin(new Request("https://page.test/settings", {
    headers: { Origin: "https://page.test", "Sec-Fetch-Site": "same-origin" },
  })), true);
  assert.equal(sameOrigin(new Request("https://page.test/settings", {
    headers: { Origin: "https://attacker.test", "Sec-Fetch-Site": "cross-site" },
  })), false);
  assert.equal(sameOrigin(new Request("https://page.test/settings")), false);
});

test("settings request bodies are capped while being read", async () => {
  const { readBodyLimited } = await helpers;
  const underLimit = new Request("https://page.test/settings", { method: "POST", body: "ok" });
  assert.equal(await readBodyLimited(underLimit, 2), "ok");
  const overLimit = new Request("https://page.test/settings", { method: "POST", body: "too big" });
  assert.equal(await readBodyLimited(overLimit, 2), null);
});

test("place query is limited to a non-empty search", async () => {
  const { validPlaceQuery } = await helpers;
  assert.equal(validPlaceQuery("Paris"), true);
  assert.equal(validPlaceQuery(" "), false);
  assert.equal(validPlaceQuery("x".repeat(101)), false);
});

test("pending settings are retained until acknowledged", async () => {
  const { acknowledgeSettings, enqueueSetting } = await helpers;
  const first = enqueueSetting([], { key: "github", value: true }, "one");
  const pending = enqueueSetting(first, { key: "nowplaying", value: false }, "two");
  assert.deepEqual(acknowledgeSettings(pending, ["one"]), [{ id: "two", key: "nowplaying", value: false }]);
});

test("the live connection checks the origin, as settings and place do", () => {
  const source = require("node:fs").readFileSync(require("node:path").join(__dirname, "..", "worker", "index.js"), "utf8");
  const live = source.split('url.pathname === "/live"')[1].split("url.pathname ===")[0];
  assert.match(live, /if \(!sameOrigin\(request\)\) return new Response\("same-origin only", \{ status: 403 \}\);/);
  assert.ok(live.indexOf("sameOrigin") < live.indexOf("room.fetch"));
});
