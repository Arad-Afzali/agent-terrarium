// Placement and default layouts: node --test tests/
const test = require("node:test");
const assert = require("node:assert");
const g = require("../web/js/00-grid.js");

const WIDE = g.GRIDS.wide;
const NARROW = g.GRIDS.narrow;
const item = (id, size, cell, hidden) => ({ id, size, cell: cell || null, hidden: !!hidden });
const at = (out, id) => out.placed.find((p) => p.id === id);

// the cells each page covers, one letter per widget: the picture of a layout
function picture(out, grid, page, letters) {
  const rows = [];
  for (let r = 0; r < grid.rows; r++) rows.push(Array(grid.cols).fill("."));
  out.placed.filter((p) => p.page === page).forEach((p) => {
    const [w, h] = g.SIZES[p.size];
    for (let c = p.col; c < p.col + w; c++) for (let r = p.row; r < p.row + h; r++) rows[r][c] = letters[p.id];
  });
  return rows.map((r) => r.join(""));
}
const LETTERS = { usage: "U", clock: "C", weather: "W", calendar: "K", mac: "M", break: "B", battery: "T", prs: "P", agents: "A" };

function defaults(kind) {
  const layout = g.defaultLayout(kind);
  const widgets = layout.order.map((id) => ({ id, sizes: [layout.sizes[id]], on: true }));
  return g.place(g.resolve(layout, widgets), g.GRIDS[kind]);
}

test("saved cell free: the widget sits there", () => {
  const out = g.place([item("a", "s", { page: 0, col: 4, row: 2 })], WIDE);
  assert.deepStrictEqual(at(out, "a"), { id: "a", size: "s", page: 0, col: 4, row: 2 });
});

test("saved cell taken: the next widget takes the first free cell", () => {
  const out = g.place([item("a", "m", { page: 0, col: 0, row: 0 }), item("b", "s", { page: 0, col: 1, row: 0 })], WIDE);
  assert.deepStrictEqual(at(out, "b"), { id: "b", size: "s", page: 0, col: 2, row: 0 });
});

test("a footprint that overlaps a taken cell counts as taken", () => {
  const out = g.place([item("a", "s", { page: 0, col: 1, row: 0 }), item("b", "l", { page: 0, col: 0, row: 0 })], WIDE);
  // b would cover (1,0): first free 2x2 spot is col 2, row 0
  assert.deepStrictEqual([at(out, "b").col, at(out, "b").row], [2, 0]);
});

test("saved cell off the grid: first free cell instead", () => {
  const bad = [{ page: 0, col: 6, row: 0 }, { page: 0, col: 5, row: 0 }, { page: 0, col: 0, row: 3 },
               { page: 3, col: 0, row: 0 }, { page: 0, col: -1, row: 0 }, { page: 0, col: 0.5, row: 0 }];
  bad.forEach((cell, i) => {
    const sz = i === 1 ? "m" : "s";            // a medium at column 5 hangs off the right edge
    const out = g.place([item("x", sz, cell)], WIDE);
    assert.deepStrictEqual([at(out, "x").page, at(out, "x").col, at(out, "x").row], [0, 0, 0], "case " + i);
  });
});

test("no saved cell: first free cell, left to right then top to bottom", () => {
  const out = g.place([item("a", "l"), item("b", "s"), item("c", "m"), item("d", "s")], WIDE);
  assert.deepStrictEqual(out.placed.map((p) => [p.id, p.col, p.row]),
    [["a", 0, 0], ["b", 2, 0], ["c", 3, 0], ["d", 5, 0]]);
});

test("a hidden widget leaves its cells empty and the others do not shift", () => {
  const items = [item("a", "s", { page: 0, col: 0, row: 0 }), item("b", "s", { page: 0, col: 1, row: 0 }, true),
                 item("c", "s", { page: 0, col: 2, row: 0 })];
  const out = g.place(items, WIDE);
  assert.strictEqual(at(out, "b"), undefined);
  assert.deepStrictEqual([at(out, "c").col, at(out, "c").row], [2, 0]);
  // a widget with no saved cell does not take the gap while the hidden one still has it
  const out2 = g.place(items.concat([item("d", "s")]), WIDE);
  assert.deepStrictEqual([at(out2, "d").col, at(out2, "d").row], [1, 0]);
});

test("a hidden widget never overflows or takes a page", () => {
  const out = g.place([item("a", "s", null, true)], NARROW);
  assert.deepStrictEqual(out, { placed: [], pages: 1, overflow: [] });
});

test("narrow: more widgets than one page adds pages, in order", () => {
  const items = ["a", "b", "c", "d", "e", "f", "g"].map((id) => item(id, "s"));
  const out = g.place(items, NARROW);
  assert.strictEqual(out.pages, 2);
  assert.deepStrictEqual(at(out, "f"), { id: "f", size: "s", page: 0, col: 1, row: 2 });
  assert.deepStrictEqual(at(out, "g"), { id: "g", size: "s", page: 1, col: 0, row: 0 });
});

test("narrow: a big widget that does not fit goes to the next page, a later small one fills the gap", () => {
  const items = [item("a", "l"), item("b", "l"), item("c", "s")];
  const out = g.place(items, NARROW);
  assert.strictEqual(at(out, "b").page, 1);
  assert.deepStrictEqual([at(out, "c").page, at(out, "c").col, at(out, "c").row], [0, 0, 2]);
});

test("narrow: a saved cell on a later page is kept, and empty pages are dropped", () => {
  const out = g.place([item("a", "s", { page: 0, col: 0, row: 0 }), item("b", "s", { page: 4, col: 1, row: 1 })], NARROW);
  assert.strictEqual(out.pages, 2);
  assert.deepStrictEqual([at(out, "b").page, at(out, "b").col, at(out, "b").row], [1, 1, 1]);
});

test("wide: more widgets than cells leaves the extras out, listed in overflow", () => {
  const items = [];
  for (let i = 0; i < 20; i++) items.push(item("w" + i, "s"));
  const out = g.place(items, WIDE);
  assert.strictEqual(out.placed.length, 18);
  assert.strictEqual(out.pages, 1);
  assert.deepStrictEqual(out.overflow, ["w18", "w19"]);
  // the first 18 keep their order
  assert.strictEqual(at(out, "w17").row, 2);
});

test("wide: a widget that finds no room does not stop the smaller ones after it", () => {
  const items = [item("a", "l", { page: 0, col: 0, row: 0 })];
  for (let c = 2; c < 6; c++) for (let r = 0; r < 3; r++) items.push(item("f" + c + r, "s", { page: 0, col: c, row: r }));
  items.push(item("big", "l"), item("small", "s"));
  const out = g.place(items, WIDE);
  assert.deepStrictEqual(out.overflow, ["big"]);
  assert.deepStrictEqual([at(out, "small").col, at(out, "small").row], [0, 2]);
});

test("an unknown size is drawn as small", () => {
  const out = g.place([item("a", "xl")], WIDE);
  assert.strictEqual(at(out, "a").size, "s");
});

test("default wide layout is the iPad picture", () => {
  assert.deepStrictEqual(picture(defaults("wide"), WIDE, 0, LETTERS), [
    "UUCWKK",
    "UUMMAA",
    "PPBTAA",
  ]);
  assert.strictEqual(defaults("wide").pages, 1);
  assert.deepStrictEqual(defaults("wide").overflow, []);
});

test("default narrow layout is the phone pages", () => {
  const out = defaults("narrow");
  assert.strictEqual(out.pages, 3);
  assert.deepStrictEqual(picture(out, NARROW, 0, LETTERS), ["CW", "UU", "UU"]);   // Clock, Weather, Usage
  assert.deepStrictEqual(picture(out, NARROW, 1, LETTERS), ["AA", "AA", "KK"]);   // Agents, Calendar
  assert.deepStrictEqual(picture(out, NARROW, 2, LETTERS), ["MM", "BT", "PP"]);   // Mac, Break, Battery, Pull requests
});

test("the defaults arrive in saved order, so sizes and cells round trip", () => {
  const l = g.defaultLayout("wide");
  assert.deepStrictEqual(l.order, ["usage", "clock", "weather", "calendar", "mac", "break", "battery", "prs", "agents"]);
  assert.deepStrictEqual(g.sanitize(JSON.parse(JSON.stringify(l))), l);
});

test("resolve: saved order first, new widgets last, size falls back, on:false hides", () => {
  const layout = { order: ["b", "a", "gone"], cells: {}, sizes: { a: "l", b: "m" }, hidden: { c: false } };
  const widgets = [{ id: "a", sizes: ["s", "m"], on: true }, { id: "b", sizes: ["m"], on: true },
                   { id: "c", sizes: ["s"], on: false }, { id: "d", sizes: ["s"], on: false }];
  const items = g.resolve(layout, widgets);
  assert.deepStrictEqual(items.map((i) => i.id), ["b", "a", "c", "d"]);
  assert.strictEqual(items[1].size, "s");                    // saved "l" is not one of a's sizes
  assert.deepStrictEqual(items.map((i) => i.hidden), [false, false, false, true]);
});

test("the layout is saved per device and per kind of screen, and reset forgets it", () => {
  const mem = { data: {}, getItem(k) { return k in this.data ? this.data[k] : null; }, setItem(k, v) { this.data[k] = String(v); } };
  const l = g.defaultLayout("wide");
  l.hidden.clock = true;
  g.save("wide", l, mem);
  assert.deepStrictEqual(g.load("wide", mem), l);
  assert.deepStrictEqual(g.load("narrow", mem), g.defaultLayout("narrow"));
  g.reset("wide", mem);
  assert.deepStrictEqual(g.load("wide", mem), g.defaultLayout("wide"));
});

test("junk in storage gives the default layout", () => {
  const mem = { getItem: () => "{not json" , setItem() {} };
  assert.deepStrictEqual(g.load("wide", mem), g.defaultLayout("wide"));
  const odd = { getItem: () => JSON.stringify({ wide: { order: "x" }, narrow: { order: ["a"], cells: { a: { page: "0", col: 1, row: 1 } }, sizes: { a: "q" } } }), setItem() {} };
  assert.deepStrictEqual(g.load("wide", odd), g.defaultLayout("wide"));
  assert.deepStrictEqual(g.load("narrow", odd), { order: ["a"], cells: {}, sizes: {}, hidden: {} });
});

test("the current narrow page is saved and restored within the available pages", () => {
  const mem = { data: {}, getItem(k) { return this.data[k] || null; }, setItem(k, v) { this.data[k] = String(v); } };
  assert.strictEqual(g.page("narrow", mem, 3), 0);
  g.savePage("narrow", 2, mem);
  g.savePage("wide", 0, mem);
  assert.strictEqual(g.page("narrow", mem, 3), 2);
  assert.strictEqual(g.page("narrow", mem, 2), 1);
  assert.strictEqual(g.page("wide", mem, 1), 0);
  const junk = { getItem: () => "{bad", setItem() {} };
  assert.strictEqual(g.page("narrow", junk, 3), 0);
});

test("horizontal gestures change one page, ignore vertical movement and stay in bounds", () => {
  assert.strictEqual(g.gesturePage(0, -50, 0, 3, 40), 1);
  assert.strictEqual(g.gesturePage(1, 50, 0, 3, 40), 0);
  assert.strictEqual(g.gesturePage(1, 30, 0, 3, 40), 1);
  assert.strictEqual(g.gesturePage(1, 50, 60, 3, 40), 1);
  assert.strictEqual(g.gesturePage(2, -60, 0, 3, 40), 2);
});

test("dropping on a widget swaps the two, and the layout is kept in storage", () => {
  const widgets = [{ id: "a", sizes: ["s", "m"], on: true }, { id: "b", sizes: ["s"], on: true }];
  const layout = { order: ["a", "b"], cells: { a: { page: 0, col: 0, row: 0 }, b: { page: 0, col: 1, row: 0 } },
                   sizes: { a: "s", b: "s" }, hidden: {} };
  const moved = g.move(layout, "a", { page: 0, col: 1, row: 0 }, widgets, WIDE);
  assert.deepStrictEqual(moved.cells.a, { page: 0, col: 1, row: 0 });
  assert.deepStrictEqual(moved.cells.b, { page: 0, col: 0, row: 0 });
  const mem = { data: {}, getItem(k) { return this.data[k] || null; }, setItem(k, v) { this.data[k] = String(v); } };
  g.save("wide", moved, mem);
  assert.deepStrictEqual(g.load("wide", mem), moved);
});

test("resize accepts only allowed sizes and finds room for the new footprint", () => {
  const widgets = [{ id: "a", sizes: ["s", "m", "l"], on: true }, { id: "b", sizes: ["s"], on: true }];
  const layout = { order: ["a", "b"], cells: { a: { page: 0, col: 0, row: 0 }, b: { page: 0, col: 1, row: 0 } },
                   sizes: { a: "s", b: "s" }, hidden: {} };
  const resized = g.resize(layout, "a", "l", widgets, WIDE);
  assert.equal(resized.sizes.a, "l");
  assert.deepStrictEqual(resized.cells.a, { page: 0, col: 0, row: 0 });
  assert.notDeepStrictEqual(g.resize(layout, "b", "l", widgets, WIDE).sizes.b, "l");
});

test("hide and add keep widgets in order and allow V12 widgets back", () => {
  const widgets = [{ id: "clock", sizes: ["s"], on: true }, { id: "focus", sizes: ["s"], on: false }];
  const layout = g.defaultLayout("narrow");
  const hidden = g.hide(layout, "clock", true, widgets, NARROW);
  assert.equal(hidden.hidden.clock, true);
  const added = g.add(hidden, "focus", widgets, NARROW);
  assert.equal(added.hidden.focus, false);
  assert.ok(added.order.includes("focus"));
});

test("reset returns each screen kind to its default and page changes move a tile", () => {
  const widgets = [{ id: "a", sizes: ["s"], on: true }, { id: "b", sizes: ["s"], on: true }];
  const layout = { order: ["a", "b"], cells: { a: { page: 0, col: 0, row: 0 }, b: { page: 0, col: 1, row: 0 } },
                   sizes: { a: "s", b: "s" }, hidden: {} };
  const next = g.move(layout, "a", { page: 1, col: 1, row: 2 }, widgets, NARROW);
  assert.deepStrictEqual(next.cells.a, { page: 1, col: 1, row: 2 });
  const mem = { data: {}, getItem(k) { return this.data[k] || null; }, setItem(k, v) { this.data[k] = String(v); } };
  g.save("narrow", next, mem);
  g.reset("narrow", mem);
  assert.deepStrictEqual(g.load("narrow", mem), g.defaultLayout("narrow"));
});

test("the kind follows the width", () => {
  assert.strictEqual(g.kindFor(1180), "wide");
  assert.strictEqual(g.kindFor(900), "wide");
  assert.strictEqual(g.kindFor(899), "narrow");
  assert.strictEqual(g.kindFor(390), "narrow");
});

test("dropping a widget on another swaps them, even on a full grid", () => {
  const defs = g.DEFAULTS.wide.map(([id, size]) => ({ id, sizes: ["s", "m", "l"], on: true }));
  const full = g.defaultLayout("wide");
  // clock (small, column 2) dropped on weather (small, column 3)
  const a = g.move(full, "clock", { page: 0, col: 3, row: 0 }, defs, WIDE);
  assert.deepStrictEqual([a.cells.clock.col, a.cells.weather.col], [3, 2]);
  // usage (large, columns 0-1) dropped on agents (large, columns 4-5, rows 1-2)
  const b = g.move(full, "usage", { page: 0, col: 4, row: 1 }, defs, WIDE);
  assert.deepStrictEqual(b.cells.usage, { page: 0, col: 4, row: 1 });
  assert.deepStrictEqual(b.cells.agents, { page: 0, col: 0, row: 0 });
  // nobody else moved, and nothing fell off the grid
  const out = g.place(g.resolve(b, defs), WIDE);
  assert.strictEqual(out.overflow.length, 0);
  assert.deepStrictEqual(b.cells.mac, full.cells.mac);
});

test("a swap that cannot fit leaves the layout as it was", () => {
  const defs = g.DEFAULTS.wide.map(([id]) => ({ id, sizes: ["s", "m", "l"], on: true }));
  const full = g.defaultLayout("wide");
  // the small clock onto the large usage tile: usage cannot fit in the clock's one cell
  const c = g.move(full, "clock", { page: 0, col: 0, row: 0 }, defs, WIDE);
  assert.deepStrictEqual(c.cells.usage, full.cells.usage);
  const out = g.place(g.resolve(c, defs), WIDE);
  assert.strictEqual(out.overflow.length, 0);
});

test("a swap still works when some switched-on widget has no room on the full grid", () => {
  const defs = g.DEFAULTS.wide.map(([id]) => ({ id, sizes: ["s", "m", "l"], on: true }))
    .concat([{ id: "extra", sizes: ["s"], on: true }]);
  const full = g.defaultLayout("wide");
  const a = g.move(full, "clock", { page: 0, col: 3, row: 0 }, defs, WIDE);
  assert.deepStrictEqual([a.cells.clock.col, a.cells.weather.col], [3, 2]);
});

// When some of the default cards have no data (on Windows, Claude until usage
// arrives), the default layout packs the rest with no holes.
const PC = ["clock", "mac", "break", "battery", "agents"];
function packed(kind, shown) {
  const layout = g.defaultLayout(kind, shown);
  const widgets = shown.map((id) => ({ id, sizes: [g.DEFAULTS[kind].find((d) => d[0] === id)[1]], on: true }));
  return g.place(g.resolve(layout, widgets), g.GRIDS[kind]);
}

test("default layout packs the cards there are when some defaults are missing", () => {
  const out = packed("wide", PC);
  assert.deepStrictEqual(picture(out, WIDE, 0, LETTERS), ["AAC...", "AAB...", "MMT..."]);
  assert.strictEqual(g.span(out.placed), 3);
});

test("default layout packs pages on a phone too", () => {
  const out = packed("narrow", PC);
  assert.deepStrictEqual(picture(out, NARROW, 0, LETTERS), ["AA", "AA", "MM"]);
  assert.deepStrictEqual(picture(out, NARROW, 1, LETTERS), ["C.", "B.", "T."]);
});

test("default layout keeps the design when every default card is there", () => {
  const all = g.DEFAULTS.wide.map((d) => d[0]);
  assert.deepStrictEqual(g.defaultLayout("wide", all), g.defaultLayout("wide"));
});

test("load packs only the default; a saved layout stays as it was", () => {
  const mem = { v: {}, getItem(k) { return this.v[k] || null; }, setItem(k, x) { this.v[k] = x; } };
  assert.deepStrictEqual(g.load("wide", mem, PC), g.defaultLayout("wide", PC));
  const mine = g.defaultLayout("wide");
  g.save("wide", mine, mem);
  assert.deepStrictEqual(g.load("wide", mem, PC), mine);
  assert.strictEqual(g.isDefault("wide", mem), false);
  g.reset("wide", mem);
  assert.strictEqual(g.isDefault("wide", mem), true);
});
