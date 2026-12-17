const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const csp = import("../worker/csp.mjs");

// the same policy the Mac's page_csp() gives for this page (tests/test_security.py)
const TINY_POLICY = "default-src 'none'; script-src 'sha256-ypeBEsobvcr6wjGzmiPcTaeG7/gUfE5yuYB3ha/uSLs='; " +
  "style-src 'unsafe-inline'; img-src 'self' data:; media-src data:; connect-src 'self'; manifest-src 'self'; " +
  "base-uri 'none'; form-action 'none'; frame-ancestors 'none'";

test("the Worker's policy matches the Mac's for a tiny page", async () => {
  const { pageCsp } = await csp;
  assert.equal(await pageCsp("<p></p><script>a</script>"), TINY_POLICY);
});

test("the Worker names its own WebSocket host", async () => {
  const { pageCsp } = await csp;
  assert.match(await pageCsp("<script>a</script>", "page.test"), /connect-src 'self' wss:\/\/page\.test;/);
});

test("the Worker's policy allows exactly the built page's script", async () => {
  const { pageCsp } = await csp;
  const page = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
  const script = page.split("<script>")[1].split("</script>")[0];
  const digest = crypto.createHash("sha256").update(script, "utf8").digest("base64");
  const policy = await pageCsp(page, "page.test");
  assert.ok(policy.includes("script-src 'sha256-" + digest + "';"));
  assert.ok(!/script-src[^;]*unsafe/.test(policy));
});
