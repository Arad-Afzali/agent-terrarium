  // ---------- edit mode for the widget grid ----------
  const EditMode = (function () {
    let active = false;
    let pointer = null;
    let timer = null;
    let toolbar = null;
    let addList = null;

    function gridRoot() { return document.getElementById("widgets"); }
    function kind() { return Terrarium.grid.kindFor(innerWidth); }
    // the widgets the screen can show now (one with no data yet takes no room)
    function definitions() {
      const latest = typeof data === "undefined" ? null : data;
      return Terrarium.widgets().filter((w) => available(w, latest));
    }

    function persist(layout) {
      const k = kind();
      Terrarium.grid.save(k, layout);
      Terrarium.update(typeof data === "undefined" ? null : data, typeof page === "undefined" || page === "home");
      if (window.SettingsPage) window.SettingsPage.refresh();
    }

    function stop() {
      active = false;
      const root = gridRoot();
      if (root) root.classList.remove("editing");
      if (root) Terrarium.update(typeof data === "undefined" ? null : data, typeof page === "undefined" || page === "home");
      if (toolbar) toolbar.remove();
      toolbar = null;
      addList = null;
      document.querySelectorAll(".tile-edit-tools, .drop-ghost").forEach((el) => el.remove());
      if (root) root.classList.remove("edge-left", "edge-right");
      document.querySelectorAll(".tile").forEach((el) => {
        el.classList.remove("wiggle", "tile-dragging");
        el.style.transform = "";
      });
    }

    function start() {
      if (typeof page !== "undefined" && page !== "home") showPage("home");
      if (typeof touch !== "undefined" && touch) {
        clearTimeout(touch.timer);
        touch = null;
      }
      const root = gridRoot();
      if (!root) return;
      active = true;
      root.classList.add("editing");
      root.style.removeProperty("--cols");   // every column, to drop tiles into
      makeToolbar();
      root.querySelectorAll(".tile").forEach(decorate);
    }

    function makeToolbar() {
      if (toolbar) toolbar.remove();
      toolbar = document.createElement("div");
      toolbar.className = "edit-toolbar";
      const add = document.createElement("button");
      add.type = "button";
      add.textContent = "Add widget";
      add.addEventListener("click", () => {
        if (!addList) {
          addList = document.createElement("div");
          addList.className = "edit-add-list";
          addList.hidden = true;
          toolbar.appendChild(addList);
        }
        addList.hidden = !addList.hidden;
        drawAddList();
      });
      const done = document.createElement("button");
      done.type = "button";
      done.textContent = "Done";
      done.addEventListener("click", stop);
      toolbar.append(add, done);
      gridRoot().appendChild(toolbar);
    }

    function available(w, latest) {
      if (!latest) return true;
      if (w.shows && !w.shows(latest)) return false;
      if (!w.needs) return true;
      return w.needs.split(".").reduce((o, key) => o == null ? o : o[key], latest) != null;
    }

    function drawAddList() {
      if (!addList) return;
      addList.textContent = "";
      const k = kind(), layout = Terrarium.grid.load(k);
      const defs = Terrarium.widgets();
      const shownIds = new Set(Array.from(gridRoot().querySelectorAll(".tile")).map((el) => el.dataset.id));
      defs.forEach((w) => {
        const hidden = Object.prototype.hasOwnProperty.call(layout.hidden, w.id) ? layout.hidden[w.id] : !w.on;
        const onGrid = shownIds.has(w.id);
        if (!hidden && onGrid) return;
        const hasData = available(w, typeof data === "undefined" ? null : data);
        const button = document.createElement("button");
        button.type = "button";
        button.textContent = w.name + (!hasData ? " · no data yet" : (!hidden && !onGrid ? " · no room on the screen" : ""));
        button.addEventListener("click", () => {
          const grid = Terrarium.grid.GRIDS[kind()];
          let next = Terrarium.grid.add(Terrarium.grid.load(kind()), w.id, defs, grid);
          const placed = Terrarium.grid.place(Terrarium.grid.resolve(next, defs.filter((d) => available(d, typeof data === "undefined" ? null : data))), grid).placed;
          if (!placed.some((p) => p.id === w.id)) {
            for (const sz of w.sizes) {
              const tried = Terrarium.grid.resize(next, w.id, sz, defs, grid);
              const out = Terrarium.grid.place(Terrarium.grid.resolve(tried, defs.filter((d) => available(d, typeof data === "undefined" ? null : data))), grid).placed;
              if (out.some((p) => p.id === w.id)) { next = tried; break; }
            }
          }
          const fits = Terrarium.grid.place(Terrarium.grid.resolve(next, defs.filter((d) => available(d, typeof data === "undefined" ? null : data))), grid).placed
            .some((p) => p.id === w.id);
          if (!fits) {
            // the screen is full: say so, and change nothing
            button.textContent = w.name + " · no room: remove a widget or make one smaller first";
            return;
          }
          persist(next);
          drawAddList();
        });
        addList.appendChild(button);
      });
      if (!addList.children.length) {
        const empty = document.createElement("p");
        empty.textContent = "All widgets are already shown.";
        addList.appendChild(empty);
      }
    }

    function decorate(tile) {
      if (!active || tile.querySelector(".tile-edit-tools")) return;
      tile.classList.add("wiggle");
      const tools = document.createElement("div");
      tools.className = "tile-edit-tools";
      const def = definitions().find((w) => w.id === tile.dataset.id);
      const hide = document.createElement("button");
      hide.type = "button";
      hide.className = "tile-hide";
      hide.textContent = "−";
      hide.setAttribute("aria-label", "Hide " + (def || {}).name);
      hide.addEventListener("click", (event) => {
        event.stopPropagation();
        const k = kind(), defs = definitions();
        persist(Terrarium.grid.hide(Terrarium.grid.load(k), tile.dataset.id, true, defs, Terrarium.grid.GRIDS[k]));
      });
      tools.appendChild(hide);
      if (!def || def.sizes.length > 1) {
        const resize = document.createElement("button");
        resize.type = "button";
        resize.className = "tile-size";
        resize.textContent = "Size";
        resize.setAttribute("aria-label", "Change size");
        resize.addEventListener("click", (event) => {
          event.stopPropagation();
          const k = kind(), defs = definitions(), w = defs.find((x) => x.id === tile.dataset.id);
          if (!w || w.sizes.length < 2) return;
          const current = Terrarium.grid.load(k).sizes[w.id] || w.sizes[0];
          const i = w.sizes.indexOf(current);
          persist(Terrarium.grid.resize(Terrarium.grid.load(k), w.id, w.sizes[(i + 1) % w.sizes.length],
            defs, Terrarium.grid.GRIDS[k]));
        });
        tools.appendChild(resize);
      }
      tile.appendChild(tools);
    }

    function cellAt(event, tile, offset) {
      const pageEl = tile.parentElement;
      const root = gridRoot();
      const pages = Array.from(root.querySelectorAll(".wpage"));
      const grid = Terrarium.grid.GRIDS[kind()];
      const pageIndex = Math.max(0, pages.indexOf(pageEl));
      const style = getComputedStyle(pageEl);
      const gapX = parseFloat(style.columnGap) || 0, gapY = parseFloat(style.rowGap) || 0;
      // the cells are squares centred in the page: measure the tracks themselves
      const width = parseFloat(style.gridTemplateColumns) || (pageEl.clientWidth - gapX * (grid.cols - 1)) / grid.cols;
      const height = parseFloat(style.gridTemplateRows) || (pageEl.clientHeight - gapY * (grid.rows - 1)) / grid.rows;
      const left = (pageEl.clientWidth - width * grid.cols - gapX * (grid.cols - 1)) / 2;
      const top = (pageEl.clientHeight - height * grid.rows - gapY * (grid.rows - 1)) / 2;
      const rect = pageEl.getBoundingClientRect();
      const x = event.clientX - rect.left - left - offset.x;
      const y = event.clientY - rect.top - top - offset.y;
      return {
        page: pageIndex,
        // the cell nearest the tile's top-left corner
        col: Math.round(x / (width + gapX)),
        row: Math.round(y / (height + gapY)),
      };
    }

    // ---- holding and dragging a tile ----
    // Hold a tile for half a second to start editing; then drag it. While it
    // moves, an outline shows where it will land: on another widget, the two
    // swap. On the phone, let go at the left or right edge to send it to the
    // page before or after.
    const HOLD = 450, EDGE = 32;
    let ghost = null;

    function edgeSide(event) {
      if (kind() !== "narrow") return 0;
      const r = gridRoot().getBoundingClientRect();
      if (event.clientX < r.left + EDGE) return -1;
      if (event.clientX > r.right - EDGE) return 1;
      return 0;
    }

    function showGhost(tile, cell, side) {
      const pageEl = tile.parentElement;
      if (!ghost) { ghost = document.createElement("div"); ghost.className = "drop-ghost"; }
      const root = gridRoot();
      root.classList.toggle("edge-left", side < 0);
      root.classList.toggle("edge-right", side > 0);
      if (side) { ghost.remove(); return; }
      const grid = Terrarium.grid.GRIDS[kind()];
      const [w, h] = Terrarium.grid.SIZES[tile.dataset.size] || [1, 1];
      const col = Math.max(0, Math.min(grid.cols - w, cell.col)), row = Math.max(0, Math.min(grid.rows - h, cell.row));
      ghost.style.gridColumn = col + 1 + " / span " + w;
      ghost.style.gridRow = row + 1 + " / span " + h;
      if (ghost.parentNode !== pageEl) pageEl.appendChild(ghost);
    }

    function clearDrag(tile) {
      if (ghost) ghost.remove();
      const root = gridRoot();
      if (root) root.classList.remove("edge-left", "edge-right");
      if (tile) {
        tile.style.transform = "";
        tile.classList.remove("tile-dragging");
      }
    }

    function pointerDown(event) {
      if (event.button !== undefined && event.button !== 0) return false;
      const tile = event.target.closest && event.target.closest(".tile");
      if (!tile || event.target.closest(".tile-edit-tools") || event.target.closest(".edit-toolbar")) return false;
      clearTimeout(timer);
      const rect = tile.getBoundingClientRect();
      pointer = { tile, id: event.pointerId, x: event.clientX, y: event.clientY,
                  offset: { x: event.clientX - rect.left, y: event.clientY - rect.top },
                  dx: 0, dy: 0, held: false, dragging: false };
      // keep getting this finger's moves even when it leaves the tile or the grid
      try { tile.setPointerCapture(event.pointerId); } catch (e) { /* not a real pointer */ }
      if (!active) {
        timer = setTimeout(() => {
          if (!pointer) return;
          pointer.held = true;
          start();
          if (navigator.vibrate) navigator.vibrate(10);
        }, HOLD);
      }
      return false;
    }

    function pointerMove(event) {
      if (!pointer || (pointer.id !== undefined && pointer.id !== event.pointerId)) return;
      pointer.dx = event.clientX - pointer.x;
      pointer.dy = event.clientY - pointer.y;
      if (!active) {
        // a swipe or a scroll, not a hold
        if (Math.hypot(pointer.dx, pointer.dy) > 10) { clearTimeout(timer); pointer = null; }
        return;
      }
      if (!pointer.dragging && Math.hypot(pointer.dx, pointer.dy) > 6) {
        pointer.dragging = true;
        pointer.tile.classList.add("tile-dragging");
      }
      if (!pointer.dragging) return;
      event.preventDefault();
      pointer.tile.style.transform = "translate(" + pointer.dx + "px," + pointer.dy + "px)";
      showGhost(pointer.tile, cellAt(event, pointer.tile, pointer.offset), edgeSide(event));
    }

    function pointerUp(event) {
      if (!pointer || (pointer.id !== undefined && pointer.id !== event.pointerId)) return false;
      clearTimeout(timer);
      const current = pointer;
      pointer = null;
      if (!active) return false;
      if (current.dragging) {
        const id = current.tile.dataset.id, k = kind(), defs = definitions(), grid = Terrarium.grid.GRIDS[k];
        const side = edgeSide(event);
        const target = cellAt(event, current.tile, current.offset);
        clearDrag(current.tile);
        if (side) {
          const from = Number(document.querySelector('#widget-dots [aria-current="page"]')?.dataset.page) || 0;
          pageChanged(id, Math.max(0, from + side), from);
          Terrarium.go(Math.max(0, from + side));
        } else {
          persist(Terrarium.grid.move(Terrarium.grid.load(k), id, target, defs, grid));
        }
      }
      event.preventDefault();
      event.stopPropagation();
      return current.dragging || current.held || active;
    }

    function pointerCancel(event) {
      if (!pointer || (pointer.id !== undefined && pointer.id !== event.pointerId)) return;
      clearTimeout(timer);
      clearDrag(pointer.tile);
      pointer = null;
    }

    function pageChanged(id, targetPage, fromPage) {
      if (!active) return;
      const k = kind(), defs = definitions(), layout = Terrarium.grid.load(k);
      if (k !== "narrow" || !layout.order.includes(id)) return;
      const at = layout.cells[id] || { page: fromPage, col: 0, row: 0 };
      const cell = { page: Math.max(0, at.page + targetPage - fromPage), col: at.col, row: at.row };
      persist(Terrarium.grid.move(layout, id, cell, defs, Terrarium.grid.GRIDS[k]));
    }

    const root = document.getElementById("widgets");
    if (root) {
      root.addEventListener("pointerdown", pointerDown);
      root.addEventListener("pointermove", pointerMove);
      root.addEventListener("pointercancel", pointerCancel);
    }

    return { get active() { return active; }, start, stop, decorate, pointerDown, pointerUp, pageChanged };
  })();
  window.EditMode = EditMode;
