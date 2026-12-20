  // ---------- widget: Agents ----------
  // One row per chat: its pet's colour and face, its title, what it is doing and
  // for how long. The pure part (order, truncation, the words) sits first so Node
  // can test it: tests/agents.test.js loads this file.
  const AgentsMath = (function () {
    const RANK = { needs: 0, working: 1, done: 2, failed: 2 };   // everything else (idle, sleep) is 3
    const GROUP = { needs: "needs you", working: "working", done: "done", failed: "done", idle: "idle", sleep: "idle" };
    const GROUP_ORDER = ["needs you", "working", "done", "idle"];
    const TOOLS = { bash: "Running commands", read: "Reading", edit: "Writing", web: "On the web" };
    const SHORT_TOOLS = { bash: "Commands", read: "Reading", edit: "Writing", web: "Web" };
    const MAX_LINES = { l: 5, m: 4 };   // rows (l) or 2x2 chips (m), counting the "+N more" slot
    const rank = (c) => (c.mood in RANK ? RANK[c.mood] : 3);

    // needs you, then working, done, idle; the same kind keep their colour order
    function order(chats) {
      return (chats || []).slice().sort((a, b) => rank(a) - rank(b) || (a.c || 0) - (b.c || 0));
    }

    // 14 -> "14 min", 75 -> "1h 15m"; seconds in
    function span(seconds) {
      const m = Math.max(0, Math.floor(seconds / 60));
      return m < 60 ? m + " min" : Math.floor(m / 60) + "h " + (m % 60) + "m";
    }
    // 14 -> "14m", 75 -> "1h 15m"; compact units for medium chips
    function shortSpan(seconds) {
      const m = Math.max(0, Math.floor(seconds / 60));
      if (m < 60) return m + "m";
      const h = Math.floor(m / 60), r = m % 60;
      return r ? h + "h " + r + "m" : h + "h";
    }

    // The words under a title and how to colour them. now in seconds.
    function describe(chat, now, bare) {
      const mins = (t) => (t ? " · " + span(now - t) : "");
      let text, tone = "";
      if (chat.mood === "needs") text = "Needs you" + mins(chat.since);
      else if (chat.mood === "working") text = (TOOLS[chat.tool] || "Working") + mins(chat.since);
      else if (chat.mood === "done" || chat.mood === "failed") {
        text = chat.mood === "failed" ? "Something broke" : "Done";
        tone = chat.mood === "failed" ? "bad" : "good";
      } else text = "Idle" + mins(chat.last);
      if (!bare && chat.agents && (chat.mood === "working" || chat.mood === "needs")) {
        text += " · " + chat.agents + (chat.agents > 1 ? " helpers" : " helper");
      }
      return { text, tone };
    }

    // Compact chip subtitle for medium 2x2 cells: "Writing · 7m +2".
    function describeShort(chat, now) {
      const mins = (t) => (t ? " · " + shortSpan(now - t) : "");
      let text, tone = "";
      if (chat.mood === "needs") text = "Needs you" + mins(chat.since);
      else if (chat.mood === "working") {
        text = (SHORT_TOOLS[chat.tool] || "Working") + mins(chat.since);
        tone = "active";
      } else if (chat.mood === "done" || chat.mood === "failed") {
        text = chat.mood === "failed" ? "Failed" : "Done";
        tone = chat.mood === "failed" ? "bad" : "good";
      } else text = "Idle" + mins(chat.last);
      if (chat.agents && (chat.mood === "working" || chat.mood === "needs")) {
        text += " +" + chat.agents;
      }
      return { text, tone };
    }

    // Coloured summary parts for the medium tile's header.
    function summary(counts, chats) {
      const n = { needs: 0, working: 0, done: 0, idle: 0 };
      if (counts && Object.keys(counts).length) {
        Object.keys(counts).forEach((m) => {
          const k = m === "failed" ? "done" : m === "sleep" ? "idle" : (m in n ? m : "idle");
          n[k] += counts[m];
        });
      } else {
        (chats || []).forEach((c) => {
          const m = c.mood;
          const k = m === "failed" ? "done" : m === "sleep" ? "idle" : (m in n ? m : "idle");
          n[k]++;
        });
      }
      const parts = [];
      if (n.needs) parts.push({ text: n.needs + " needs", tone: "needs" });
      if (n.working) parts.push({ text: n.working + " active", tone: "active" });
      if (n.done) parts.push({ text: n.done + " done", tone: "good" });
      if (n.idle) parts.push({ text: n.idle + " idle", tone: "muted" });
      return parts;
    }

    // "1 working · 1 done · 2 idle" for what the rows do not show. counts is
    // open chats by mood, shown the chats already drawn as rows.
    function moreLine(counts, shown) {
      const left = {};
      Object.keys(counts || {}).forEach((m) => { left[GROUP[m] || "idle"] = (left[GROUP[m] || "idle"] || 0) + counts[m]; });
      (shown || []).forEach((c) => { const g = GROUP[c.mood] || "idle"; if (left[g]) left[g]--; });
      return GROUP_ORDER.filter((g) => left[g] > 0).map((g) => left[g] + " " + g).join(" · ");
    }

    // "done 15:18 · ran 23 min". hhmm turns seconds into a clock time.
    function recentLine(r, hhmm) {
      return "done " + hhmm(r.t) + (r.ran != null ? " · ran " + span(r.ran) : "");
    }

    // What the tile draws. chats: what the Mac sent, counts: open chats by mood
    // (or null from an older Mac), recent: the Mac's recently done list, size
    // "l" or "m". Returns { open, mode: "empty" | "one" | "list", rows, more, recent }.
    // more is null or { n, text, hidden } (hidden: the chats beyond the rows that are known).
    function layout(chats, counts, recent, size) {
      const sorted = order(chats);
      let open = counts ? Object.keys(counts).reduce((a, k) => a + counts[k], 0) : 0;
      open = Math.max(open, sorted.length);
      const big = size !== "m";
      const rec = (recent || []).slice(0, 3);
      if (!open) return { open, mode: "empty", rows: [], more: null, recent: rec.slice(0, big ? 3 : 2) };
      if (open === 1) return { open, mode: "one", rows: sorted.slice(0, 1), more: null, recent: big ? rec.slice(0, 2) : [] };
      const max = MAX_LINES[size] || MAX_LINES.l;
      let rows = sorted, more = null;
      if (open > max) {
        rows = sorted.slice(0, max - 1);
        more = { n: open - rows.length, text: moreLine(counts || {}, rows), hidden: sorted.slice(rows.length) };
        if (!more.text) more.text = "";
      }
      const lines = rows.length + (more ? 1 : 0);
      return { open, mode: "list", rows, more, recent: big ? rec.slice(0, Math.max(0, 4 - lines)) : [] };
    }

    const api = { order, span, shortSpan, describe, describeShort, summary, moreLine, recentLine, layout };
    if (typeof module !== "undefined") module.exports = api;
    return api;
  })();

  if (typeof Terrarium !== "undefined") {
    (function () {
      const describe = AgentsMath.describe;
      const ag = { last: null, sig: "" };   // the last render's arguments, and what is drawn now

      function node(cls, parent, tag) {
        const e = document.createElement(tag || "div");
        if (cls) e.className = cls;
        if (parent) parent.appendChild(e);
        return e;
      }

      // the baby of this chat, if it has one on the strip
      function babyOf(c) {
        return babies.find((b) => !b.gone && b.chat && b.chat.c === c);
      }
      function colorOf(c) {
        const b = babyOf(c);
        return (b && b.el.style.getPropertyValue("--c")) || colorFor(c, c === 0);
      }
      // the chat's name, with Antigravity's mark in front of its chats
      function nameOf(chat) {
        return (isAgy(chat.c) ? "✦ " : "") + (chat.title || chat.project || "a chat");
      }
      function avatar(parent, c) {
        const av = node("ag-av", parent);
        av.appendChild(babyIcon(colorOf(c), isAgy(c)));
        return av;
      }

      // a tap on a row: its pet waves
      function wave(c) {
        const b = babyOf(c);
        if (!b || b.gone || b.held || knockBusy) return;
        b.tapped = "wave";
        b.poke();
      }
      // a tap on a pet: its row glows for a moment
      function glow(c) {
        if (!ag.root || !ag.root.isConnected) return;
        const row = ag.root.querySelector('[data-c="' + c + '"]');
        if (!row) return;
        row.classList.remove("glow");
        void row.offsetWidth;
        row.classList.add("glow");
        setTimeout(() => row.classList.remove("glow"), 1300);
      }
      let down = null;
      document.addEventListener("pointerdown", (e) => { down = { x: e.clientX, y: e.clientY, b: babyAt(e.target) }; }, true);
      document.addEventListener("pointerup", (e) => {
        const d = down;
        down = null;
        if (!d || !d.b || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 10) return;
        if (babyAt(e.target) === d.b && d.b.chat) glow(d.b.chat.c);
      }, true);

      function row(parent, chat, now, compact) {
        const info = compact ? AgentsMath.describeShort(chat, now) : describe(chat, now);
        const r = node("ag-row " + (chat.mood === "needs" ? "needs" : ""), parent);
        if (chat.mood === "needs" && window.TerrariumScreen && window.TerrariumScreen.oledCare && CareMath.calmFill(chat, Date.now())) r.classList.add("care-calm");
        r.dataset.c = chat.c;
        avatar(r, chat.c);
        const box = node("ag-txt", r);
        node("ag-name", box, "b").textContent = nameOf(chat);
        node("ag-what" + (info.tone ? " " + info.tone : ""), box, "span").textContent = info.text;
        r.addEventListener("click", () => wave(chat.c));
        return r;
      }

      function card(parent, chat, now) {
        const r = node("ag-card" + (chat.mood === "needs" ? " needs" : ""), parent);
        if (window.TerrariumScreen && window.TerrariumScreen.oledCare && CareMath.calmFill(chat, Date.now())) r.classList.add("care-calm");
        const info = describe(chat, now, true);   // the helpers get their own tag
        r.dataset.c = chat.c;
        const top = node("ag-top", r);
        avatar(top, chat.c);
        const box = node("ag-txt", top);
        node("ag-name", box, "b").textContent = nameOf(chat);
        node("ag-what " + info.tone, box, "span").textContent = info.text;
        const tags = node("ag-tags", r);
        if (isAgy(chat.c)) node("ag-tag", tags, "span").textContent = "Antigravity";
        if (chat.agents) node("ag-tag", tags, "span").textContent = chat.agents + (chat.agents > 1 ? " helpers" : " helper");
        if (chat.project) node("ag-tag", tags, "span").textContent = chat.project;
        if (chat.since && (chat.mood === "working" || chat.mood === "needs")) {
          node("ag-tag", tags, "span").textContent = "started " + hhmm(chat.since * 1000);
        }
        if (!tags.firstChild) tags.remove();
        r.addEventListener("click", () => wave(chat.c));
      }

      function recentRows(parent, list) {
        if (!list.length) return;
        node("lab ag-sub", parent).textContent = "Recently done";
        list.forEach((x) => {
          const r = node("ag-row dim", parent);
          avatar(r, x.c || 0);
          const box = node("ag-txt", r);
          node("ag-name", box, "b").textContent = nameOf(x);
          node("ag-what", box, "span").textContent = AgentsMath.recentLine(x, (t) => hhmm(t * 1000));
        });
      }

      function render(el, state, size) {
        ag.last = [el, state, size];
        ag.root = el;
        const lost = lostMac();
        const data0 = state && state.chats ? state : null;
        const agents = (data0 && data0.agents) || {};
        // the Mac stopped: the numbers are from when it was last heard
        const now = (lost && lastHeard ? lastHeard : Date.now()) / 1000;
        const lay = AgentsMath.layout(data0 ? data0.chats : [], agents.counts || null, agents.recent || [], size);
        const note = !data0 ? "waiting for the Mac"
          : lost ? "the Mac is asleep or offline · as of " + hhmm(now * 1000) : "";

        const compact = size === "m";
        const sumParts = compact ? AgentsMath.summary(agents.counts || null, data0 ? data0.chats : []) : null;

        // draw again only when something shows differently
        const sig = JSON.stringify([size, lost, note, lay, sumParts,
          lay.rows.map((c) => (compact ? AgentsMath.describeShort(c, now) : describe(c, now)).text), babies.length]);
        if (sig === ag.sig && el.firstChild) return;
        ag.sig = sig;

        el.textContent = "";
        el.classList.add("w-agents");
        el.classList.toggle("ag-old", lost || !data0);
        const head = node("ag-head", el);
        node("lab", head).textContent = "Agents";
        const countEl = node("ag-count", head, "span");
        if (compact) {
          if (!sumParts.length) {
            countEl.textContent = "all quiet";
          } else {
            sumParts.forEach((p, i) => {
              if (i) countEl.appendChild(document.createTextNode(" · "));
              const sp = node("ag-sum-" + p.tone, countEl, "span");
              sp.textContent = p.text;
            });
          }
        } else {
          countEl.textContent = lay.open ? lay.open + " open" : "none open";
        }
        const body = node("ag-body", el);

        if (lay.mode === "empty") {
          if (compact) {
            const q = node("ag-quiet-box", body);
            node("ag-quiet-title", q).textContent = "All quiet. The pets are napping.";
            if (lay.recent.length) {
              node("ag-quiet-last", q).textContent = "Last: " + nameOf(lay.recent[0]);
            }
          } else {
            node("ag-quiet", body).textContent = "All quiet. The pets are napping.";
            recentRows(body, lay.recent);
          }
        } else if (lay.mode === "one") {
          card(body, lay.rows[0], now);
          recentRows(body, lay.recent);
        } else {
          if (compact) {
            body.classList.add("ag-grid");
            body.dataset.cells = String(lay.rows.length + (lay.more ? 1 : 0));
          }
          lay.rows.forEach((c) => row(body, c, now, compact));
          if (lay.more) {
            const m = node("ag-row more", body);
            const dots = node("ag-dots", m);
            const dotCount = compact ? Math.min(3, Math.max(2, lay.more.hidden.length || 2)) : 3;
            const hid = lay.more.hidden.slice(0, dotCount);
            for (let i = 0; i < dotCount; i++) {
              const d = node("", dots, "i");
              d.style.background = hid[i] ? colorOf(hid[i].c) : "var(--w-grey)";
            }
            const box = node("ag-txt", m);
            node("ag-name", box, "b").textContent = "+" + lay.more.n + " more";
            node("ag-what", box, "span").textContent = lay.more.text;
          }
          recentRows(body, lay.recent);
        }
        if (note) node("ag-note", el).textContent = note;
      }

      // minutes tick over without the Mac sending anything
      setInterval(() => { if (ag.last && ag.last[0].isConnected) render.apply(null, ag.last); }, 20000);

      Terrarium.widget({
        id: "agents",
        name: "Agents",
        sizes: ["l", "m"],
        render,
      });
    })();
  }
