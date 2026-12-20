// The Agents widget's order and truncation: node --test tests/
const test = require("node:test");
const assert = require("node:assert");
const A = require("../web/js/widgets/agents.js");

const chat = (c, mood, extra) => Object.assign({ c, mood, title: "t" + c, project: "p", tool: null, since: null, agents: 0, last: null }, extra);
const counts = (chats) => chats.reduce((o, x) => { o[x.mood] = (o[x.mood] || 0) + 1; return o; }, {});

test("order: needs you, working, done, idle, colour order inside", () => {
  const out = A.order([chat(0, "idle"), chat(3, "working"), chat(1, "done"), chat(2, "needs"), chat(1, "working"), chat(4, "sleep")]);
  assert.deepStrictEqual(out.map((x) => x.mood + x.c), ["needs2", "working1", "working3", "done1", "idle0", "sleep4"]);
});

test("describe: tool, minutes, helpers", () => {
  const now = 10000;
  assert.deepStrictEqual(A.describe(chat(0, "needs", { since: now - 840 }), now), { text: "Needs you · 14 min", tone: "" });
  assert.strictEqual(A.describe(chat(0, "working", { tool: "edit", since: now - 420, agents: 2 }), now).text, "Writing · 7 min · 2 helpers");
  assert.strictEqual(A.describe(chat(0, "working", { agents: 1 }), now).text, "Working · 1 helper");
  assert.deepStrictEqual(A.describe(chat(0, "done"), now), { text: "Done", tone: "good" });
  assert.strictEqual(A.describe(chat(0, "idle", { last: now - 1200 }), now).text, "Idle · 20 min");
  assert.strictEqual(A.describe(chat(0, "sleep"), now).text, "Idle");
  assert.strictEqual(A.describe(chat(0, "working", { since: now - 4500 }), now).text, "Working · 1h 15m");
});

test("large: five or fewer open show every row", () => {
  const cs = [chat(0, "needs"), chat(1, "working"), chat(2, "working"), chat(3, "done"), chat(4, "idle")];
  const l = A.layout(cs, counts(cs), [], "l");
  assert.strictEqual(l.mode, "list");
  assert.strictEqual(l.rows.length, 5);
  assert.strictEqual(l.more, null);
});

test("large: eight open show four rows then +4 more with the rest by mood", () => {
  const cs = [chat(0, "needs"), chat(1, "working"), chat(2, "working"), chat(3, "working"),
              chat(4, "working"), chat(5, "done"), chat(6, "idle")];
  const c = { needs: 1, working: 4, done: 1, idle: 2 };    // 8 open, 7 sent
  const l = A.layout(cs, c, [], "l");
  assert.strictEqual(l.rows.length, 4);
  assert.strictEqual(l.more.n, 4);
  assert.strictEqual(l.more.text, "1 working · 1 done · 2 idle");
  assert.strictEqual(l.more.hidden.length, 3);
  assert.strictEqual(l.open, 8);
  assert.deepStrictEqual(l.recent, []);
});

test("more counts chats beyond the six sent", () => {
  const cs = [0, 1, 2, 3, 4, 5].map((i) => chat(i, "working"));
  const l = A.layout(cs, { working: 11 }, [], "l");
  assert.strictEqual(l.open, 11);
  assert.strictEqual(l.more.n, 7);
  assert.strictEqual(l.more.text, "7 working");
});

test("medium: four fit in 2x2 grid, more show three chips and the more chip", () => {
  const four = [chat(0, "needs"), chat(1, "working"), chat(2, "done"), chat(3, "idle")];
  const m4 = A.layout(four, counts(four), [], "m");
  assert.strictEqual(m4.rows.length, 4);
  assert.strictEqual(m4.more, null);
  const five = four.concat(chat(4, "idle"));
  const m5 = A.layout(five, counts(five), [], "m");
  assert.strictEqual(m5.rows.length, 3);
  assert.strictEqual(m5.more.n, 2);
  assert.strictEqual(m5.more.text, "2 idle");
});

test("describeShort and summary format medium chips and header counts", () => {
  const now = 10000;
  assert.deepStrictEqual(A.describeShort(chat(0, "needs", { since: now - 840 }), now), { text: "Needs you · 14m", tone: "" });
  assert.deepStrictEqual(A.describeShort(chat(1, "working", { tool: "edit", since: now - 420, agents: 2 }), now), { text: "Writing · 7m +2", tone: "active" });
  assert.deepStrictEqual(A.describeShort(chat(2, "working", { tool: "bash", since: now - 3600 }), now), { text: "Commands · 1h", tone: "active" });
  assert.deepStrictEqual(A.describeShort(chat(3, "done"), now), { text: "Done", tone: "good" });
  assert.deepStrictEqual(A.describeShort(chat(4, "failed"), now), { text: "Failed", tone: "bad" });
  assert.deepStrictEqual(A.describeShort(chat(5, "idle", { last: now - 1200 }), now), { text: "Idle · 20m", tone: "" });

  assert.deepStrictEqual(A.summary({ needs: 1, working: 2, done: 1, idle: 1 }, []), [
    { text: "1 needs", tone: "needs" },
    { text: "2 active", tone: "active" },
    { text: "1 done", tone: "good" },
    { text: "1 idle", tone: "muted" },
  ]);
  assert.deepStrictEqual(A.summary(null, [chat(0, "working"), chat(1, "sleep")]), [
    { text: "1 active", tone: "active" },
    { text: "1 idle", tone: "muted" },
  ]);
  assert.deepStrictEqual(A.summary({}, []), []);
});

test("one chat is a card and keeps room for two recent", () => {
  const rec = [{ t: 3, ran: 60 }, { t: 2, ran: 60 }, { t: 1, ran: 60 }];
  const l = A.layout([chat(0, "working")], { working: 1 }, rec, "l");
  assert.strictEqual(l.mode, "one");
  assert.strictEqual(l.recent.length, 2);
  assert.strictEqual(A.layout([chat(0, "working")], { working: 1 }, rec, "m").recent.length, 0);
});

test("no chats lists the recent ones, never empty of a line", () => {
  const rec = [{ t: 3 }, { t: 2 }, { t: 1 }, { t: 0 }];
  assert.strictEqual(A.layout([], {}, rec, "l").mode, "empty");
  assert.strictEqual(A.layout([], {}, rec, "l").recent.length, 3);
  assert.strictEqual(A.layout([], {}, rec, "m").recent.length, 2);
  const none = A.layout([], null, null, "l");
  assert.deepStrictEqual([none.mode, none.open, none.recent], ["empty", 0, []]);
});

test("recent room shrinks as rows grow", () => {
  const rec = [{ t: 3 }, { t: 2 }, { t: 1 }];
  const mk = (n) => { const cs = []; for (let i = 0; i < n; i++) cs.push(chat(i, "working")); return A.layout(cs, counts(cs), rec, "l").recent.length; };
  assert.deepStrictEqual([mk(2), mk(3), mk(4), mk(5), mk(8)], [2, 1, 0, 0, 0]);
});

test("recentLine and span", () => {
  assert.strictEqual(A.recentLine({ t: 5, ran: 1380 }, () => "15:18"), "done 15:18 · ran 23 min");
  assert.strictEqual(A.recentLine({ t: 5, ran: null }, () => "15:18"), "done 15:18");
  assert.strictEqual(A.span(3900), "1h 5m");
});
