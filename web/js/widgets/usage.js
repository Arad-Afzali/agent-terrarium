  // ---------- widgets: Claude and Antigravity usage ----------
  // Two open arcs (week outside, session inside) with pace marks and a legend.
  // When the session limit would come before its reset, the centre label shows
  // the forecast time and the dial title carries the full sentence. The pure
  // maths sits first so Node can test it: tests/usage.test.js loads this file.
  (function () {
    const START = 135, SWEEP = 270;   // the arc opens at the bottom: degrees from 3 o'clock, clockwise
    const OLD_AFTER = 5 * 60;         // seconds before "usage as of" shows

    const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

    // Dash pattern that fills `pct` percent of an open arc of radius r.
    function arcDash(pct, r) {
      const full = 2 * Math.PI * r;
      return { fill: full * SWEEP / 360 * clamp(pct, 0, 100) / 100, track: full * SWEEP / 360, full };
    }

    // The pace mark: a short line across the arc at `pace` percent, centred on (cx, cy).
    function paceMark(pace, cx, cy, r, half) {
      const a = (START + SWEEP * clamp(pace, 0, 100) / 100) * Math.PI / 180;
      const at = (d) => [cx + d * Math.cos(a), cy + d * Math.sin(a)];
      const p1 = at(r - half), p2 = at(r + half);
      return { x1: p1[0], y1: p1[1], x2: p2[0], y2: p2[1] };
    }

    // What the tile says about the age of its numbers. `usage` is the Mac's usage
    // block, `lost` is whether the Mac is gone, `now` is in seconds.
    // kind: "lost" (Mac gone), "none" (no usage yet), "old" (older than a few
    // minutes), "fresh". t is when the usage was read, in seconds, or null.
    function freshness(usage, lost, now) {
      const t = usage && usage.t ? usage.t : null;
      const has = !!(usage && (usage.five_hour || usage.seven_day));
      if (lost) return { kind: "lost", t };
      if (!has) return { kind: "none", t };
      if (t && now - t > OLD_AFTER) return { kind: "old", t };
      return { kind: "fresh", t };
    }

    // The forecast sentence, or null unless the limit comes before the reset.
    // eta and resets are in seconds; fmt turns milliseconds into a clock time.
    function forecastLine(eta, resets, fmt) {
      if (!eta || !resets || eta >= resets) return null;
      const early = Math.max(1, Math.round((resets - eta) / 60));
      const gap = early < 60 ? early + " min" : Math.floor(early / 60) + "h " + (early % 60) + "m";
      return "At this pace the session runs out around " + fmt(eta * 1000) + ", " + gap + " before it resets.";
    }

    // Whether the Claude tile shows. On a PC it waits for usage: Windows' desktop
    // app gives none, only Claude Code in a terminal does, so it may never fill.
    function shown(state) {
      if (!state || state.host !== "pc") return true;
      const usage = state.usage;
      return !!(usage && (usage.five_hour || usage.seven_day));
    }

    const api = { arcDash, paceMark, freshness, forecastLine, shown, OLD_AFTER };
    if (typeof module !== "undefined") module.exports = api;
    if (typeof Terrarium === "undefined") return;

    const NS = "http://www.w3.org/2000/svg";
    function svg(tag, attrs, parent) {
      const e = document.createElementNS(NS, tag);
      for (const k in attrs) e.setAttribute(k, attrs[k]);
      if (parent) parent.appendChild(e);
      return e;
    }
    function div(cls, parent, tag) {
      const e = document.createElement(tag || "div");
      if (cls) e.className = cls;
      if (parent) parent.appendChild(e);
      return e;
    }

    const RINGS = {   // radius per ring in the 210 box
      week: { r: 92, color: "var(--w-blue)" },
      session: { r: 68, color: "var(--w-green)" },
    };
    const TONE = { green: "var(--w-green)", amber: "var(--w-amber)", red: "var(--w-red)" };

    function build(el, title) {
      el.classList.add("w-usage");
      const ui = {};
      ui.lab = div("lab", el); ui.lab.textContent = title;
      ui.body = div("u-body", el);
      ui.dial = div("u-dial", ui.body);
      const s = svg("svg", { viewBox: "0 0 210 210", role: "img" }, ui.dial);
      ui.svg = s;
      ui.ring = {};
      ["week", "session"].forEach((k) => {
        const r = RINGS[k].r, d = arcDash(100, r);
        const base = { cx: 105, cy: 105, r, fill: "none", "stroke-width": 18, "stroke-linecap": "round",
                       transform: "rotate(" + START + " 105 105)" };
        const back = svg("circle", Object.assign({ class: "u-back " + k, "stroke-dasharray": d.track + " " + d.full }, base), s);
        const bar = svg("circle", Object.assign({ class: "u-bar " + k, "stroke-dasharray": "0 " + d.full }, base), s);
        const tick = svg("line", { class: "u-tick", "stroke-width": 3, "stroke-linecap": "round" }, s);
        ui.ring[k] = { back, bar, tick, r };
      });
      ui.center = div("u-center", ui.dial);
      ui.big = div("u-big", ui.center);
      ui.word = div("u-word", ui.center); ui.word.textContent = "session";
      ui.side = div("u-side", ui.body);
      ui.legend = div("u-legend", ui.side);
      ["session", "week"].forEach((k) => {
        const item = div("u-item", ui.legend);
        const head = div("u-head", item);
        ui[k + "Dot"] = div("u-dot", head, "i");
        ui[k + "Head"] = div("", head, "span");
        ui[k + "Reset"] = div("u-reset", item);
      });
      ui.note = div("u-note", el);
      return ui;
    }

    function drawRing(ui, k, facts, color) {
      const ring = ui.ring[k];
      if (!ring) return;
      const d = arcDash(facts ? facts.pct : 0, ring.r);
      ring.bar.setAttribute("stroke-dasharray", (facts ? Math.max(0.5, d.fill) : 0) + " " + d.full);
      ring.bar.style.stroke = color;
      ring.back.style.stroke = color;
      if (facts && facts.pace != null) {
        const m = paceMark(facts.pace, 105, 105, ring.r, 9);
        for (const a in m) ring.tick.setAttribute(a, m[a].toFixed(1));
        ring.tick.style.display = "";
      } else ring.tick.style.display = "none";
    }

    function registerUsage(opts) {
      Terrarium.widget({
        id: opts.id,
        name: opts.name,
        sizes: ["l", "m"],
        needs: opts.needs || null,
        shows: opts.shows || null,
        render(el, raw, size) {
          if (!el._u || el._u.lab.parentNode !== el) el._u = build(el, opts.name);
          el.classList.add("w-usage");
          const ui = el._u;
          const unpacked = opts.unpack(raw);
          const usage = unpacked.usage || {};
          const lost = lostMac();
          const nowS = Date.now() / 1000;
          const fresh = freshness(usage, lost, nowS);
          const five = meterFacts(usage.five_hour, 5 * 3600, true, null, unpacked.history);
          const week = meterFacts(usage.seven_day, 7 * 86400, false, unpacked.workdays);
          const big = size === "l";

          el.classList.toggle("u-old", fresh.kind === "lost" || fresh.kind === "none");
          ui.side.classList.toggle("u-medium", !big);
          ui.ring.week.back.style.display = ui.ring.week.bar.style.display = big ? "" : "none";
          if (!big) ui.ring.week.tick.style.display = "none";
          ui.svg.setAttribute("aria-label", five ? opts.name + " session " + Math.round(five.pct) + " percent" : "No usage");

          const sColor = five ? TONE[five.tone] : "var(--w-green)";
          const wColor = week && week.tone === "red" ? "var(--w-red)" : "var(--w-blue)";
          drawRing(ui, "session", five, sColor);
          if (big) drawRing(ui, "week", week, wColor);

          ui.big.textContent = five ? Math.round(five.pct) + "%" : "--";
          ui.sessionDot.style.background = sColor;
          ui.weekDot.style.background = wColor;
          ui.sessionHead.textContent = "Session " + (five ? Math.round(five.pct) + "%" : "--");
          ui.weekHead.textContent = "Week " + (week ? Math.round(week.pct) + "%" : "--");
          ui.sessionReset.textContent = five && five.left != null ? fmtLeft(five.left) : " ";
          ui.weekReset.textContent = week && week.left != null ? fmtLeft(week.left) : " ";

          const line = fresh.kind === "lost" || !five ? null : forecastLine(five.eta, usage.five_hour.resets, hhmm);
          ui.word.textContent = line ? "runs out\n" + hhmm(five.eta * 1000) : "session";
          ui.word.classList.toggle("u-warn", !!line);
          if (line) ui.dial.setAttribute("title", line);
          else ui.dial.removeAttribute("title");

          let note = "";
          if (fresh.kind === "lost") {
            note = (lastHeard ? "the Mac is asleep or offline" : "waiting for the Mac") +
                   (fresh.t ? " · usage as of " + hhmm(fresh.t * 1000) : "");
          } else if (fresh.kind === "none") note = opts.emptyNote;
          else if (fresh.kind === "old") note = "usage as of " + hhmm(fresh.t * 1000);
          ui.note.textContent = note;
          ui.note.style.display = note ? "" : "none";
        },
      });
    }

    registerUsage({
      id: "usage",
      name: "Claude",
      emptyNote: "no usage yet · send Claude a message",
      shows: shown,
      unpack(state) {
        return {
          usage: state && state.usage,
          history: (state && state.history) || [],
          workdays: state && state.workdays,
        };
      },
    });

    registerUsage({
      id: "antigravity",
      name: "Antigravity",
      needs: "antigravity",
      emptyNote: "no usage yet",
      unpack(ag) {
        return {
          usage: ag,
          history: (ag && ag.history) || [],
          workdays: (typeof data !== "undefined" && data && data.workdays) || null,
        };
      },
    });
  })();
