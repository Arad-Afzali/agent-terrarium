  // ---------- the Mac widget: CPU, GPU, memory and heat, and the swap note ----------
  // The pure part (the swap note, the old-data test) touches no page, so Node
  // can test it: tests/mac.test.js loads this file. The gauges are v1's
  // (makeGauge, makeHeat in 02-render.js) and so are the per-gauge switches.
  const MacMath = (function () {
    const OLD_AFTER = 150000;   // as lostMac(): the Mac sends at least once a minute
    // { text, swapping }: v1's wording, "no swap" when none, "" when unknown
    function swapNote(mac) {
      if (!mac || mac.swap == null) return { text: "", swapping: false };
      if (!(mac.swap > 0)) return { text: "no swap", swapping: false };
      return { text: "swap " + mac.swap + " GB", swapping: !!mac.swapping };
    }
    // "ok", "old" (the Mac's reading is stale, or the Mac is not heard) or
    // "missing" (no reading at all). t is in seconds, now in ms.
    function freshness(mac, now, lost) {
      if (!mac) return "missing";
      if (lost || !mac.t || now - mac.t * 1000 > OLD_AFTER) return "old";
      return "ok";
    }
    // the server runs on a Mac or, sent as host "pc", on Windows
    function label(data) { return data && data.host === "pc" ? "PC" : "Mac"; }
    // Windows gives no GPU or heat reading, so a PC shows CPU and memory only
    function hidden(data, k) { return !!data && data.host === "pc" && (k === "gpu" || k === "heat"); }
    const api = { swapNote, freshness, label, hidden };
    if (typeof module !== "undefined") module.exports = api;
    return api;
  })();

  if (typeof Terrarium !== "undefined") {
    const mac = {};
    function macBuild(el) {
      el.classList.add("w-mac");
      const head = document.createElement("div");
      head.className = "mc-head";
      const lab = document.createElement("span");
      lab.className = "lab"; lab.textContent = "Mac";
      const note = document.createElement("span");
      note.className = "mc-note";
      head.append(lab, note);
      const row = document.createElement("div");
      row.className = "mc-row";
      const g = { cpu: makeGauge("CPU"), gpu: makeGauge("GPU"), mem: makeGauge("Memory"), heat: makeHeat() };
      for (const k in g) { g[k].dataset.g = k; row.appendChild(g[k]); }
      el.append(head, row);
    }
    Terrarium.widget({
      id: "mac",
      name: "Mac",
      sizes: ["m", "s"],
      render(el, data, size) {
        if (!el.firstChild) macBuild(el);
        const m = data && data.mac;
        el.querySelector(".lab").textContent = MacMath.label(data);
        const state = MacMath.freshness(m, Date.now(), lostMac());
        el.dataset.state = state;
        el.dataset.size = size;
        const note = el.querySelector(".mc-note");
        const sw = state === "ok" && gaugeOn("swap") ? MacMath.swapNote(m) : { text: "", swapping: false };
        note.textContent = state === "missing" ? "no data" : state === "old" ? "old data" : (size === "s" ? "" : sw.text);
        note.className = "mc-note" + (sw.swapping ? " swapping" : state !== "ok" ? " old" : "");
        const rows = el.querySelector(".mc-row");
        const small = size === "s";
        const g = {};
        rows.childNodes.forEach((d) => { g[d.dataset.g] = d; });
        for (const k in g) g[k].hidden = !gaugeOn(k) || (small && (k === "gpu" || k === "heat")) || MacMath.hidden(data, k);
        if (!m) {
          for (const k of ["cpu", "gpu", "mem"]) { g[k].show(0); g[k].num.textContent = "-"; }
          g.heat.show(0); g.heat.word.textContent = "-";
          return;
        }
        if (m.cpu != null) g.cpu.show(m.cpu);
        if (m.gpu != null) g.gpu.show(m.gpu);
        if (m.mem != null) g.mem.show(m.mem, ["var(--green)", "var(--amber)", "var(--red)"][m.squeeze || 0]);
        if (m.heat != null) g.heat.show(m.heat);
      },
    });
  }
