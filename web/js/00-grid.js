  // ---------- the grid: where each widget sits ----------
  // The pure part (placement, default layouts, saving) touches no page, so Node
  // can test it: tests/grid.test.js loads this file.
  (function () {
    const SIZES = { s: [1, 1], m: [2, 1], l: [2, 2] };   // columns x rows
    const MAX_PAGES = 12;
    const GRIDS = {
      wide: { cols: 6, rows: 3, pages: 1 },              // landscape tablet
      narrow: { cols: 2, rows: 3, pages: MAX_PAGES },    // phone: pages in order
    };
    const WIDE_FROM = 900;                               // px of width
    const KEY = "terrarium-layout";
    const PAGE_KEY = "terrarium-page";

    // [id, size, page, column, row], all counted from 0. This is the design.
    const DEFAULTS = {
      wide: [
        ["usage", "l", 0, 0, 0], ["clock", "s", 0, 2, 0], ["weather", "s", 0, 3, 0],
        ["calendar", "m", 0, 4, 0], ["mac", "m", 0, 2, 1], ["break", "s", 0, 2, 2],
        ["battery", "s", 0, 3, 2], ["prs", "m", 0, 0, 2], ["agents", "l", 0, 4, 1],
      ],
      narrow: [
        ["clock", "s", 0, 0, 0], ["weather", "s", 0, 1, 0], ["usage", "l", 0, 0, 1],
        ["agents", "l", 1, 0, 0], ["calendar", "m", 1, 0, 2],
        ["mac", "m", 2, 0, 0], ["break", "s", 2, 0, 1], ["battery", "s", 2, 1, 1], ["prs", "m", 2, 0, 2],
      ],
    };

    function kindFor(width) { return width >= WIDE_FROM ? "wide" : "narrow"; }

    // A layout: the order widgets are placed in, each one's saved cell and
    // size, and which are hidden (anything not listed there follows its `on`).
    // `shown`, the ids that have data now, is optional: when some of the
    // design's cards are missing (Claude on Windows until usage arrives, or no
    // calendar), the ones there are packed instead, so no holes are left.
    function defaultLayout(kind, shown) {
      const l = { order: [], cells: {}, sizes: {}, hidden: {} };
      const rows = DEFAULTS[kind];
      const missing = Array.isArray(shown) && rows.some(([id]) => shown.indexOf(id) < 0);
      if (!missing) {
        rows.forEach(([id, size, page, col, row]) => {
          l.order.push(id);
          l.sizes[id] = size;
          l.cells[id] = { page, col, row };
        });
        return l;
      }
      // biggest first, each into the first free spot reading down each column,
      // left to right, page by page; the design's order breaks ties
      const grid = GRIDS[kind];
      const area = (size) => SIZES[size][0] * SIZES[size][1];
      const kept = rows.filter(([id]) => shown.indexOf(id) >= 0)
        .sort((a, b) => area(b[1]) - area(a[1]) || rows.indexOf(a) - rows.indexOf(b));
      const taken = {};
      const free = (page, col, row, w, h) => {
        if (col + w > grid.cols || row + h > grid.rows) return false;
        for (let c = col; c < col + w; c++) for (let r = row; r < row + h; r++) if (taken[page + ":" + c + ":" + r]) return false;
        return true;
      };
      kept.forEach(([id, size]) => {
        const [w, h] = SIZES[size];
        l.order.push(id);
        l.sizes[id] = size;
        for (let page = 0; page < grid.pages; page++) {
          for (let col = 0; col < grid.cols; col++) {
            for (let row = 0; row < grid.rows; row++) {
              if (l.cells[id] || !free(page, col, row, w, h)) continue;
              l.cells[id] = { page, col, row };
              for (let c = col; c < col + w; c++) for (let r = row; r < row + h; r++) taken[page + ":" + c + ":" + r] = true;
            }
          }
        }
      });
      rows.forEach(([id, size]) => {
        if (l.order.indexOf(id) >= 0) return;
        l.order.push(id);
        l.sizes[id] = size;
      });
      return l;
    }

    // How many columns the placed widgets reach across.
    function span(placed) {
      return placed.reduce((n, p) => Math.max(n, p.col + (SIZES[p.size] || SIZES.s)[0]), 0);
    }

    // Widgets in placement order, ready for place(). `widgets` is a list of
    // { id, sizes, on }. Widgets the layout has not seen yet go last, with no cell.
    function resolve(layout, widgets) {
      const known = {};
      widgets.forEach((w) => { known[w.id] = w; });
      const ids = [];
      layout.order.forEach((id) => { if (known[id] && ids.indexOf(id) < 0) ids.push(id); });
      widgets.forEach((w) => { if (ids.indexOf(w.id) < 0) ids.push(w.id); });
      return ids.map((id) => {
        const w = known[id];
        let size = layout.sizes[id];
        if (w.sizes.indexOf(size) < 0) size = w.sizes[0];
        return { id, size, cell: layout.cells[id] || null,
                 hidden: id in layout.hidden ? !!layout.hidden[id] : w.on === false };
      });
    }

    // The placement rule. Items go in order, each at its saved cell if the
    // whole footprint is on the grid and free, otherwise at the first free spot
    // reading left to right, top to bottom, page by page. Hidden items take
    // nothing and nobody moves into their cells. Returns
    //   placed:   [{ id, size, page, col, row }]
    //   pages:    how many pages are used (at least 1; empty ones are dropped)
    //   overflow: ids that found no room (only when the grid has one page)
    function place(items, grid) {
      const taken = [];                       // per page: "col,row" -> true
      const placed = [];
      const overflow = [];
      const free = (page, col, row, w, h) => {
        if (col < 0 || row < 0 || col + w > grid.cols || row + h > grid.rows) return false;
        const t = taken[page] || {};
        for (let c = col; c < col + w; c++) for (let r = row; r < row + h; r++) if (t[c + "," + r]) return false;
        return true;
      };
      items.forEach((it) => {
        if (it.hidden) return;
        const size = SIZES[it.size] ? it.size : "s";
        const [w, h] = SIZES[size];
        let at = null;
        const s = it.cell;
        if (s && Number.isInteger(s.page) && Number.isInteger(s.col) && Number.isInteger(s.row) &&
            s.page >= 0 && s.page < grid.pages && free(s.page, s.col, s.row, w, h)) at = s;
        for (let page = 0; !at && page < grid.pages; page++) {
          for (let row = 0; !at && row < grid.rows; row++) {
            for (let col = 0; !at && col < grid.cols; col++) {
              if (free(page, col, row, w, h)) at = { page, col, row };
            }
          }
        }
        if (!at) { overflow.push(it.id); return; }
        const t = taken[at.page] || (taken[at.page] = {});
        for (let c = at.col; c < at.col + w; c++) for (let r = at.row; r < at.row + h; r++) t[c + "," + r] = true;
        placed.push({ id: it.id, size, page: at.page, col: at.col, row: at.row });
      });
      // a page nobody sits on is dropped, so the pages that remain stay in order
      const used = [];
      placed.forEach((p) => { if (used.indexOf(p.page) < 0) used.push(p.page); });
      used.sort((a, b) => a - b);
      placed.forEach((p) => { p.page = used.indexOf(p.page); });
      return { placed, pages: Math.max(1, used.length), overflow };
    }

    function copyLayout(layout) {
      const clean = sanitize(layout);
      return clean || { order: [], cells: {}, sizes: {}, hidden: {} };
    }

    function settle(layout, widgets, grid) {
      const out = place(resolve(layout, widgets).filter((it) => !it.hidden), grid);
      out.placed.forEach((p) => { layout.cells[p.id] = { page: p.page, col: p.col, row: p.row }; });
      return out;
    }

    function move(layout, id, cell, widgets, grid) {
      const l = copyLayout(layout);
      const widget = widgets.find((w) => w.id === id);
      if (!widget || !cell || ![cell.page, cell.col, cell.row].every(Number.isInteger)) return l;
      const origin = l.cells[id];
      if (!l.order.includes(id)) l.order.push(id);
      l.hidden[id] = false;
      const size = l.sizes[id] && widget.sizes.includes(l.sizes[id]) ? l.sizes[id] : widget.sizes[0];
      l.sizes[id] = size;
      settle(l, widgets, grid);
      const others = place(resolve(l, widgets).filter((it) => it.id !== id && !it.hidden), grid).placed;
      const [width, height] = SIZES[size];
      const occupied = {};
      others.forEach((p) => {
        const [w, h] = SIZES[p.size];
        for (let x = p.col; x < p.col + w; x++) for (let y = p.row; y < p.row + h; y++) occupied[p.page + ":" + x + ":" + y] = true;
      });
      const target = {
        page: Math.max(0, Math.min(grid.pages - 1, cell.page)),
        col: Math.max(0, Math.min(grid.cols - width, cell.col)),
        row: Math.max(0, Math.min(grid.rows - height, cell.row)),
      };
      // Dropped on other widgets: they swap places with it, as on iOS.
      const hit = others.filter((p) => p.page === target.page &&
        p.col < target.col + width && target.col < p.col + SIZES[p.size][0] &&
        p.row < target.row + height && target.row < p.row + SIZES[p.size][1]);
      if (hit.length) {
        const swapped = swap(l, id, origin, target, hit, widgets, grid);
        if (swapped) return swapped;
      }
      let best = null, bestScore = Infinity;
      for (let page = 0; page < grid.pages; page++) {
        for (let row = 0; row <= grid.rows - height; row++) {
          for (let col = 0; col <= grid.cols - width; col++) {
            let free = true;
            for (let x = col; free && x < col + width; x++) {
              for (let y = row; y < row + height; y++) {
                if (occupied[page + ":" + x + ":" + y]) { free = false; break; }
              }
            }
            if (!free) continue;
            const stayingPut = origin && origin.page === page && origin.col === col && origin.row === row &&
              (target.page !== origin.page || target.col !== origin.col || target.row !== origin.row);
            const score = Math.pow(page - target.page, 2) * 10000 +
              Math.pow(col - target.col, 2) + Math.pow(row - target.row, 2) + (stayingPut ? .01 : 0);
            if (score < bestScore) { best = { page, col, row }; bestScore = score; }
          }
        }
      }
      if (best) l.cells[id] = best;
      settle(l, widgets, grid);
      return l;
    }

    // The widget goes to target; the ones it lands on (hit) move over by the
    // same step the other way, into the room it left. Everyone else stays put.
    // Null when that does not fit (then move() looks for the nearest free cell).
    function swap(layout, id, origin, target, hit, widgets, grid) {
      if (!origin) return null;
      const l = copyLayout(layout);
      const dp = origin.page - target.page, dc = origin.col - target.col, dr = origin.row - target.row;
      l.cells[id] = { page: target.page, col: target.col, row: target.row };
      const moved = hit.map((p) => p.id);
      hit.forEach((p) => { l.cells[p.id] = { page: p.page + dp, col: p.col + dc, row: p.row + dr }; });
      const items = resolve(l, widgets).filter((it) => !it.hidden);
      // it first, then those keeping their cells, then the swapped ones, and
      // last any with no cell yet, so they cannot take the swapped ones' room
      const stays = (it) => it.id !== id && moved.indexOf(it.id) < 0;
      const ordered = items.filter((it) => it.id === id)
        .concat(items.filter((it) => stays(it) && it.cell))
        .concat(items.filter((it) => moved.indexOf(it.id) >= 0))
        .concat(items.filter((it) => stays(it) && !it.cell));
      const out = place(ordered, grid);
      // nobody who had room before may lose it
      const before = place(resolve(layout, widgets).filter((it) => !it.hidden), grid).placed.map((p) => p.id);
      if (before.some((pid) => !out.placed.some((p) => p.id === pid))) return null;
      const me = out.placed.find((p) => p.id === id);
      if (!me || me.col !== target.col || me.row !== target.row) return null;
      out.placed.forEach((p) => { l.cells[p.id] = { page: p.page, col: p.col, row: p.row }; });
      return l;
    }

    function resize(layout, id, size, widgets, grid) {
      const l = copyLayout(layout);
      const widget = widgets.find((w) => w.id === id);
      if (!widget || !widget.sizes.includes(size)) return l;
      const oldSize = l.sizes[id];
      l.sizes[id] = size;
      const out = settle(l, widgets, grid);
      if (!out.placed.some((p) => p.id === id)) {
        if (oldSize) l.sizes[id] = oldSize;
        else delete l.sizes[id];
        settle(l, widgets, grid);
      }
      return l;
    }

    function hide(layout, id, hidden, widgets, grid) {
      const l = copyLayout(layout);
      if (!widgets.some((w) => w.id === id)) return l;
      if (!l.order.includes(id)) l.order.push(id);
      settle(l, widgets, grid);
      l.hidden[id] = !!hidden;
      return l;
    }

    function add(layout, id, widgets, grid) {
      const l = copyLayout(layout);
      if (!widgets.some((w) => w.id === id)) return l;
      if (!l.order.includes(id)) l.order.push(id);
      l.hidden[id] = false;
      settle(l, widgets, grid);
      return l;
    }

    function reorder(layout, id, delta, widgets, grid) {
      const l = copyLayout(layout);
      const at = l.order.indexOf(id);
      const to = at + Math.sign(delta);
      if (at < 0 || to < 0 || to >= l.order.length) return l;
      l.order.splice(at, 1);
      l.order.splice(to, 0, id);
      if (widgets && grid) {
        delete l.cells[id];
        settle(l, widgets, grid);
      }
      return l;
    }

    // What came back from storage, made safe: anything odd is dropped.
    function sanitize(raw) {
      if (!raw || typeof raw !== "object" || !Array.isArray(raw.order)) return null;
      const l = { order: [], cells: {}, sizes: {}, hidden: {} };
      raw.order.forEach((id) => { if (typeof id === "string" && l.order.indexOf(id) < 0) l.order.push(id); });
      const obj = (o) => (o && typeof o === "object" ? o : {});
      Object.keys(obj(raw.cells)).forEach((id) => {
        const c = raw.cells[id];
        if (c && Number.isInteger(c.page) && Number.isInteger(c.col) && Number.isInteger(c.row)) {
          l.cells[id] = { page: c.page, col: c.col, row: c.row };
        }
      });
      Object.keys(obj(raw.sizes)).forEach((id) => { if (SIZES[raw.sizes[id]]) l.sizes[id] = raw.sizes[id]; });
      Object.keys(obj(raw.hidden)).forEach((id) => { if (typeof raw.hidden[id] === "boolean") l.hidden[id] = raw.hidden[id]; });
      return l;
    }

    // Layouts are kept on this device, one per kind of screen.
    function store() { try { return typeof localStorage !== "undefined" ? localStorage : null; } catch (e) { return null; } }
    function saved(storage) {
      try { return JSON.parse((storage || store()).getItem(KEY)) || {}; } catch (e) { return {}; }
    }
    // The ids that have data now, as the page last drew them: load() packs the
    // default layout around the cards that are missing (see defaultLayout).
    let present = null;
    function showing(ids) { present = Array.isArray(ids) ? ids.slice() : null; }
    function load(kind, storage, shown) {
      return sanitize(saved(storage)[kind]) || defaultLayout(kind, shown || present);
    }
    // Nothing saved for this kind of screen: the page shows the default layout.
    function isDefault(kind, storage) { return !sanitize(saved(storage)[kind]); }
    function save(kind, layout, storage) {
      const s = storage || store();
      if (!s) return;
      const all = saved(s);
      all[kind] = layout;
      try { s.setItem(KEY, JSON.stringify(all)); } catch (e) {}
    }
    function reset(kind, storage) {
      const s = storage || store();
      if (!s) return;
      const all = saved(s);
      delete all[kind];
      try { s.setItem(KEY, JSON.stringify(all)); } catch (e) {}
    }

    function page(kind, storage, count) {
      let n = 0;
      try {
        const all = JSON.parse((storage || store()).getItem(PAGE_KEY)) || {};
        n = Number.isInteger(all[kind]) ? all[kind] : 0;
      } catch (e) {}
      const total = Number.isInteger(count) && count > 0 ? count : 1;
      return Math.max(0, Math.min(n, total - 1));
    }
    function savePage(kind, index, storage) {
      const s = storage || store();
      if (!s || !Number.isInteger(index) || index < 0) return;
      let all = {};
      try { all = JSON.parse(s.getItem(PAGE_KEY)) || {}; } catch (e) {}
      all[kind] = index;
      try { s.setItem(PAGE_KEY, JSON.stringify(all)); } catch (e) {}
    }

    function gesturePage(index, dx, dy, count, threshold) {
      const current = Math.max(0, Math.min(index, count - 1));
      if (Math.abs(dx) < threshold || Math.abs(dx) < Math.abs(dy)) return current;
      return Math.max(0, Math.min(current + (dx < 0 ? 1 : -1), count - 1));
    }

    const api = { SIZES, GRIDS, DEFAULTS, kindFor, defaultLayout, span, showing, isDefault, resolve, place, sanitize, load, save, reset, page, savePage, gesturePage, swap,
                  move, resize, hide, add, reorder };
    if (typeof module !== "undefined") module.exports = api;
    if (typeof Terrarium !== "undefined") Terrarium.grid = api;
  })();
