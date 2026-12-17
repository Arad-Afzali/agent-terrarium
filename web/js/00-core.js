  // ---------- widgets: the registry and the render loop ----------
  // Every widget registers itself with Terrarium.widget({...}); the contract is
  // in docs/v2/WIDGETS.md. grid.js decides where each tile sits.
  const Terrarium = (() => {
    const registry = [];      // widget definitions, in the order they registered
    const tiles = {};         // id -> the tile element, built once and kept
    const failed = {};        // ids whose render threw, so the console hears it once
    let state = null;         // the last thing the Mac sent (null before the first)
    let onHome = true;        // the widgets show on the home view only
    let queued = false;
    let pageIndex = 0;        // the page showing on a narrow screen
    let wantedPageIndex = 0;  // restored page, even before all widget data arrives
    let pageKind = null;
    let pointerStart = null;
    let wheelAt = 0;          // the last wheel event that could turn a page

    // widget({ id, name, sizes, on, needs, shows, render(el, data, size) })
    function widget(def) {
      const sizes = (def.sizes || []).filter((s) => s === "s" || s === "m" || s === "l");
      if (!def.id || !def.name || !sizes.length || typeof def.render !== "function") {
        console.error("widget needs id, name, sizes and render", def && def.id);
        return;
      }
      const w = { id: String(def.id), name: String(def.name), sizes, on: def.on !== false,
                  needs: def.needs || null, render: def.render,
                  shows: typeof def.shows === "function" ? def.shows : null };
      const i = registry.findIndex((x) => x.id === w.id);
      if (i >= 0) registry[i] = w; else registry.push(w);
      schedule();
    }

    // What a widget reads: data[needs] (a dotted path such as "widgets.battery"
    // works too), or everything when needs is left out.
    function dataFor(w) {
      if (!w.needs) return state;
      let d = state;
      for (const k of w.needs.split(".")) d = d == null ? d : d[k];
      return d == null ? null : d;
    }
    // A widget whose data is missing, or whose shows(state) says no, is left out
    // of the grid.
    function available(w) {
      return (!w.needs || dataFor(w) != null) && (!w.shows || !!w.shows(state));
    }

    function update(data, home) {
      state = data;
      if (api.templates) api.templates.sync(data && data.widgets);
      onHome = home !== false;
      draw();
    }
    function schedule() {
      if (queued) return;
      queued = true;
      Promise.resolve().then(() => { queued = false; draw(); });
    }

    function tileFor(w) {
      let el = tiles[w.id];
      if (!el) {
        el = document.createElement("section");
        el.className = "tile";
        el.dataset.id = w.id;
        tiles[w.id] = el;
      }
      return el;
    }

    function draw() {
      const root = document.getElementById("widgets");
      const grid = api.grid;
      if (!root || !grid) return;
      root.style.display = onHome ? "" : "none";
      if (!onHome) return;
      const kind = grid.kindFor(innerWidth);
      const shown = registry.filter(available);
      grid.showing(shown.map((w) => w.id));
      const items = grid.resolve(grid.load(kind), shown);
      const g = grid.GRIDS[kind];
      const out = grid.place(items, g);
      // the default layout, packed, uses fewer columns: the grid narrows to
      // them so the cards sit in the middle. Edit mode keeps every column.
      const narrowed = kind === "wide" && !root.classList.contains("editing") && grid.isDefault(kind);
      if (narrowed) root.style.setProperty("--cols", Math.max(1, grid.span(out.placed)));
      else root.style.removeProperty("--cols");

      if (pageKind !== kind) {
        pageKind = kind;
        wantedPageIndex = grid.page(kind, undefined, g.pages);
      }

      // swap only the kind: "editing" and the edge marks belong to edit mode, and
      // wiping them on each refresh made the grid jump out and back in
      if (!root.classList.contains(kind)) { root.classList.remove("wide", "narrow"); root.classList.add(kind); }
      let track = root.firstChild;
      if (!track) { track = document.createElement("div"); track.className = "wtrack"; root.appendChild(track); }
      while (track.children.length < out.pages) {
        const p = document.createElement("div");
        p.className = "wpage";
        track.appendChild(p);
      }
      while (track.children.length > out.pages) track.lastChild.remove();
      pageIndex = Math.max(0, Math.min(wantedPageIndex, out.pages - 1));
      track.style.transform = pageIndex ? "translateX(-" + pageIndex * 100 + "%)" : "";
      drawPageDots(root, kind, out.pages);

      const keep = {};
      out.placed.forEach((p) => {
        const w = registry.find((x) => x.id === p.id);
        const el = tileFor(w);
        keep[w.id] = true;
        const [cw, ch] = grid.SIZES[p.size];
        el.style.gridColumn = p.col + 1 + " / span " + cw;
        el.style.gridRow = p.row + 1 + " / span " + ch;
        const page = track.children[p.page];
        if (el.parentNode !== page) page.appendChild(el);
        if (el.dataset.size !== p.size) {       // a new size starts from an empty tile
          el.textContent = "";
          el.dataset.size = p.size;
          el.className = "tile " + p.size;
        }
        try {
          w.render(el, dataFor(w), p.size);
          failed[w.id] = false;
        } catch (e) {
          if (!failed[w.id]) console.error("widget " + w.id + " failed", e);
          failed[w.id] = true;
        }
        if (window.EditMode) window.EditMode.decorate(el);
      });
      Object.keys(tiles).forEach((id) => {
        if (keep[id]) return;
        tiles[id].remove();
        delete tiles[id];
      });
    }

    function drawPageDots(root, kind, count) {
      let dots = document.getElementById("widget-dots");
      if (!dots) {
        dots = document.createElement("nav");
        dots.id = "widget-dots";
        dots.setAttribute("aria-label", "Widget pages");
        root.parentNode.appendChild(dots);
      }
      dots.hidden = kind !== "narrow" || count < 2;
      while (dots.children.length < count) {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "widget-dot";
        button.setAttribute("aria-label", "Page");
        button.addEventListener("click", () => go(Number(button.dataset.page)));
        dots.appendChild(button);
      }
      while (dots.children.length > count) dots.lastChild.remove();
      Array.from(dots.children).forEach((button, i) => {
        button.dataset.page = i;
        button.setAttribute("aria-label", "Page " + (i + 1) + " of " + count);
        button.setAttribute("aria-current", i === pageIndex ? "page" : "false");
      });
    }

    function tileDragHook(id, page) {
      if (window.EditMode) window.EditMode.pageChanged(id, page, pageIndex);
    }

    function go(i) {
      const root = document.getElementById("widgets");
      if (!root || root.classList.contains("wide")) return;
      const count = root.querySelectorAll(".wpage").length;
      pageIndex = Math.max(0, Math.min(Math.round(i), count - 1));
      wantedPageIndex = pageIndex;
      if (api.grid) api.grid.savePage("narrow", pageIndex);
      draw();
    }

    function setupPageNavigation() {
      const root = document.getElementById("widgets");
      if (!root) return;
      root.addEventListener("pointerdown", (event) => {
        if (event.button !== undefined && event.button !== 0) return;
        pointerStart = { x: event.clientX, y: event.clientY, id: event.pointerId,
                         tile: event.target.closest(".tile") };
      });
      root.addEventListener("pointerup", (event) => {
        if (window.EditMode && window.EditMode.pointerUp(event)) {
          pointerStart = null;
          return;
        }
        if (!pointerStart || (pointerStart.id !== undefined && pointerStart.id !== event.pointerId)) return;
        const start = pointerStart;
        pointerStart = null;
        const dx = event.clientX - start.x;
        const dy = event.clientY - start.y;
        const count = root.querySelectorAll(".wpage").length;
        const next = api.grid.gesturePage(pageIndex, dx, dy, count, 40);
        if (next === pageIndex) return;
        if (start.tile) tileDragHook(start.tile.dataset.id, next);
        go(next);
      });
      root.addEventListener("pointercancel", () => { pointerStart = null; });
      root.addEventListener("wheel", (event) => {
        if (root.classList.contains("wide")) return;
        const count = root.querySelectorAll(".wpage").length;
        const next = api.grid.gesturePage(pageIndex, event.deltaX, event.deltaY, count, 25);
        if (next === pageIndex) return;
        event.preventDefault();
        // one trackpad swipe sends many wheel events: turn one page per swipe
        const now = Date.now();
        if (now - wheelAt < 600) { wheelAt = now; return; }
        wheelAt = now;
        go(next);
      }, { passive: false });
    }
    setupPageNavigation();

    // A render function that draws a tile with the widget's name and size, for
    // widgets whose real tile is not written yet.
    function placeholder(name) {
      return (el, data, size) => {
        if (!el.firstChild) {
          const lab = document.createElement("div");
          lab.className = "lab";
          lab.textContent = name;
          const big = document.createElement("div");
          big.className = "ph";
          el.append(lab, big);
        }
        const [c, r] = api.grid.SIZES[size];
        el.lastChild.textContent = size + "  " + c + " x " + r;
      };
    }

    addEventListener("resize", schedule);
    const api = { widget, update, go, tileDragHook, placeholder, widgets: () => registry.slice(), grid: null };
    return api;
  })();
