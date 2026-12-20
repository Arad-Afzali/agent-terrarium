const test = require("node:test");
const assert = require("node:assert/strict");
const { buildPayload, isCoordLabel, shouldSyncLocation, canAutoLocate } = require("../web/js/settings.js");

test("settings payload builder uses the V13 key/value envelope", () => {
  assert.deepEqual(buildPayload("weather", { name: "Paris", lat: 48.86, lon: 2.35 }),
    { key: "weather", value: { name: "Paris", lat: 48.86, lon: 2.35 } });
  assert.deepEqual(buildPayload("calendar", null), { key: "calendar", value: null });
  assert.deepEqual(buildPayload("github", true), { key: "github", value: true });
  assert.deepEqual(buildPayload("workdays", [1, 2, 3, 4, 5]), { key: "workdays", value: [1, 2, 3, 4, 5] });
  assert.deepEqual(buildPayload("birthday", "02-29"), { key: "birthday", value: "02-29" });
});

test("settings payload builder rejects unknown keys and malformed values", () => {
  assert.equal(buildPayload("character", "local file"), null);
  assert.equal(buildPayload("weather", { name: "Paris", lat: NaN, lon: 2 }), null);
  assert.equal(buildPayload("github", "on"), null);
  assert.equal(buildPayload("workdays", [1, 1]), null);
  assert.equal(buildPayload("calendar_countdown", [""]), null);
});

test("isCoordLabel detects raw coordinate strings", () => {
  assert.equal(isCoordLabel("48.86, 2.35"), true);
  assert.equal(isCoordLabel("-33.87, 151.21"), true);
  assert.equal(isCoordLabel("Paris"), false);
  assert.equal(isCoordLabel(""), false);
});

test("shouldSyncLocation skips when already synced in the same city with a real name, and syncs otherwise", () => {
  const cached = { lat: 48.86, lon: 2.35, name: "Paris" };
  assert.equal(shouldSyncLocation("Paris", cached, 48.87, 2.35), false);
  assert.equal(shouldSyncLocation("48.86, 2.35", { lat: 48.86, lon: 2.35, name: "48.86, 2.35" }, 48.86, 2.35), true);
  assert.equal(shouldSyncLocation("Paris", cached, 45.76, 4.84), true);
  assert.equal(shouldSyncLocation("", cached, 48.86, 2.35), true);
  assert.equal(shouldSyncLocation("Paris", null, 48.86, 2.35), true);
  assert.equal(shouldSyncLocation("Lyon", cached, 48.86, 2.35), true);
  assert.equal(shouldSyncLocation("Paris", cached, NaN, 2.35), false);
});

test("canAutoLocate only allows automatic sync when geolocation permission is already granted", async () => {
  assert.equal(await canAutoLocate({ query: async () => ({ state: "granted" }) }), true);
  assert.equal(await canAutoLocate({ query: async () => ({ state: "prompt" }) }), false);
  assert.equal(await canAutoLocate({ query: async () => ({ state: "denied" }) }), false);
  assert.equal(await canAutoLocate({ query: async () => { throw new Error("unsupported"); } }), false);
  assert.equal(await canAutoLocate(null), false);
  assert.equal(await canAutoLocate({}), false);
});
