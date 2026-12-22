  // ---------- the Mac widget: CPU, GPU, memory, heat, fans and the swap note ----------
  // The pure part (the swap note, the old-data test, large Option A colours and
  // geometry) touches no page, so Node can test it: tests/mac.test.js loads this
  // file. Small and medium use v1's gauges (makeGauge, makeHeat in 02-render.js);
  // large uses Design A1 (CPU left arc, GPU right arc, Memory inner ring, 4-pill
  // Heat arc along the bottom gap). Every size has the fans in the bottom corners.
  const MacMath = (function () {
    const OLD_AFTER = 150000;   // as lostMac(): the Mac sends at least once a minute
    const HEAT_WORDS = ["cool", "warm", "hot", "very hot"];
    const HEAT_COLORS = ["var(--w-green)", "var(--w-amber)", "#eb8a4d", "var(--w-red)"];
    const SQUEEZE_WORDS = ["calm", "tight", "squeezed"];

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
    function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
    function polar(cx, cy, r, deg) {
      const a = deg * Math.PI / 180;
      return [cx + r * Math.cos(a), cy + r * Math.sin(a)];
    }
    function arcPath(cx, cy, r, d0, d1) {
      const p0 = polar(cx, cy, r, d0), p1 = polar(cx, cy, r, d1);
      const large = Math.abs(d1 - d0) > 180 ? 1 : 0;
      const sweep = d1 >= d0 ? 1 : 0;
      return "M" + p0[0].toFixed(2) + " " + p0[1].toFixed(2) +
        " A" + r + " " + r + " 0 " + large + " " + sweep + " " +
        p1[0].toFixed(2) + " " + p1[1].toFixed(2);
    }
    // Option A colours and labels for the large tile (M2 Pro thresholds:
    // CPU 70/85%, GPU 75/90%, neutral white idle numbers below 35%,
    // macOS memory pressure for Memory, progressive 4-step Heat ramp).
    function largeStyle(mac) {
      const cpu = mac && mac.cpu != null ? clamp(Math.round(mac.cpu), 0, 100) : null;
      const gpu = mac && mac.gpu != null ? clamp(Math.round(mac.gpu), 0, 100) : null;
      const mem = mac && mac.mem != null ? clamp(Math.round(mac.mem), 0, 100) : null;
      const squeeze = mac && mac.squeeze != null ? clamp(Math.round(mac.squeeze), 0, 2) : 0;
      const heat = mac && mac.heat != null ? clamp(Math.round(mac.heat), 0, 3) : null;

      const cpuArc = cpu != null && cpu >= 85 ? "var(--w-red)" : cpu != null && cpu >= 70 ? "var(--w-amber)" : "var(--w-green)";
      const cpuNum = cpu == null ? "var(--w-text)" : cpu >= 85 ? "var(--w-red)" : cpu >= 70 ? "var(--w-amber)" : cpu >= 35 ? "var(--w-green)" : "var(--w-text)";
      const gpuArc = gpu != null && gpu >= 90 ? "var(--w-red)" : gpu != null && gpu >= 75 ? "var(--w-amber)" : "var(--w-purple)";
      const gpuNum = gpu == null ? "var(--w-text)" : gpu >= 90 ? "var(--w-red)" : gpu >= 75 ? "var(--w-amber)" : gpu >= 35 ? "var(--w-purple)" : "var(--w-text)";
      const memArc = squeeze >= 2 ? "var(--w-red)" : squeeze === 1 ? "var(--w-amber)" : "var(--w-blue)";
      const memNum = squeeze >= 2 ? "var(--w-red)" : squeeze === 1 ? "var(--w-amber)" : "var(--w-text)";

      return {
        cpu, gpu, mem, squeeze, heat,
        cpuArc, cpuNum, gpuArc, gpuNum, memArc, memNum,
        memSub: squeeze ? SQUEEZE_WORDS[squeeze] + " mem" : "memory",
        memSubColor: squeeze ? memArc : "var(--w-muted)",
        memSubBold: squeeze > 0,
        heatWord: heat == null ? "-" : HEAT_WORDS[heat],
        heatWordColor: heat == null ? "var(--w-muted)" : HEAT_COLORS[heat],
        heatPulse: heat != null && heat >= 2,
        heatSteps: HEAT_COLORS,
      };
    }

    // One fan's look from its [speed now, top speed]: the number, how far its
    // ring is filled, its colour (amber from about two thirds of the top speed,
    // red near it) and how fast it turns on screen. That is far slower than the
    // real one, so it stays calm: a turn in 4 seconds when slow, 2 a second at most.
    function fanStyle(fan) {
      const rpm = Math.max(0, fan[0]), share = clamp(rpm / fan[1], 0, 1);
      return {
        text: rpm ? rpm.toLocaleString("en-US") : "off",
        fill: 100 * share,
        color: share >= .88 ? "var(--w-red)" : share >= .66 ? "var(--w-amber)" : "var(--w-lblue)",
        loud: share >= .66,
        turns: rpm ? .25 + 1.75 * Math.pow(Math.max(0, share - .34) / .66, 1.4) : 0,
      };
    }

    const api = { swapNote, freshness, polar, arcPath, largeStyle, fanStyle };
    if (typeof module !== "undefined") module.exports = api;
    return api;
  })();

  if (typeof Terrarium !== "undefined") {
    const CX = 105, CY = 105, R = 92, RI = 68, WING_SW = 16.5, MEM_SW = 15.5;
    const CPU_START = 140, CPU_SPAN = 110, GPU_START = 40, GPU_SPAN = 110;
    const MEM_FULL = 2 * Math.PI * RI, MEM_TRACK = MEM_FULL * 270 / 360;

    function addTick(parent, r0, r1, deg, stroke, sw) {
      const p0 = MacMath.polar(CX, CY, r0, deg), p1 = MacMath.polar(CX, CY, r1, deg);
      return addSvg(parent, "line", {
        x1: p0[0].toFixed(1), y1: p0[1].toFixed(1),
        x2: p1[0].toFixed(1), y2: p1[1].toFixed(1),
        stroke, "stroke-width": sw, "stroke-linecap": "round",
      });
    }

    function buildLarge() {
      const wrap = document.createElement("div");
      wrap.className = "mc-large";

      const shoulders = document.createElement("div");
      shoulders.className = "mc-shoulders";
      const shCpu = document.createElement("div");
      shCpu.className = "mc-sh";
      const shCpuLab = document.createElement("span");
      shCpuLab.className = "mc-sh-lab"; shCpuLab.textContent = "CPU";
      const shCpuNum = document.createElement("span");
      shCpuNum.className = "mc-sh-num"; shCpuNum.textContent = "--";
      shCpu.append(shCpuLab, shCpuNum);

      const shGpu = document.createElement("div");
      shGpu.className = "mc-sh";
      const shGpuNum = document.createElement("span");
      shGpuNum.className = "mc-sh-num"; shGpuNum.textContent = "--";
      const shGpuLab = document.createElement("span");
      shGpuLab.className = "mc-sh-lab"; shGpuLab.textContent = "GPU";
      shGpu.append(shGpuNum, shGpuLab);
      shoulders.append(shCpu, shGpu);

      const dial = document.createElement("div");
      dial.className = "mc-dial";
      const svg = addSvg(dial, "svg", { viewBox: "-6 -2 222 214", role: "img" });

      const cpuGroup = addSvg(svg, "g", { class: "mc-g-cpu" });
      const cpuD = MacMath.arcPath(CX, CY, R, CPU_START, CPU_START + CPU_SPAN);
      const cpuBack = addSvg(cpuGroup, "path", {
        d: cpuD, fill: "none", "stroke-width": WING_SW, "stroke-linecap": "round", class: "mc-back",
      });
      const cpuBar = addSvg(cpuGroup, "path", {
        d: cpuD, fill: "none", "stroke-width": WING_SW, "stroke-linecap": "round",
        pathLength: 100, "stroke-dasharray": "0 100", class: "mc-bar",
      });
      const cpuMid = CPU_START + CPU_SPAN * 0.5;
      addTick(cpuGroup, R - WING_SW / 2 - 0.5, R + WING_SW / 2 + 0.5, cpuMid, "rgba(0,0,0,0.68)", 2.4);
      addTick(cpuGroup, R + 9.5, R + 12.5, CPU_START + CPU_SPAN * 0.25, "rgba(241,236,227,0.24)", 1.5);
      addTick(cpuGroup, R + 9.5, R + 14.5, cpuMid, "rgba(241,236,227,0.50)", 1.8);
      addTick(cpuGroup, R + 9.5, R + 12.5, CPU_START + CPU_SPAN * 0.75, "rgba(241,236,227,0.24)", 1.5);

      const gpuGroup = addSvg(svg, "g", { class: "mc-g-gpu" });
      const gpuD = MacMath.arcPath(CX, CY, R, GPU_START, GPU_START - GPU_SPAN);
      const gpuBack = addSvg(gpuGroup, "path", {
        d: gpuD, fill: "none", "stroke-width": WING_SW, "stroke-linecap": "round", class: "mc-back",
      });
      const gpuBar = addSvg(gpuGroup, "path", {
        d: gpuD, fill: "none", "stroke-width": WING_SW, "stroke-linecap": "round",
        pathLength: 100, "stroke-dasharray": "0 100", class: "mc-bar",
      });
      const gpuMid = GPU_START - GPU_SPAN * 0.5;
      addTick(gpuGroup, R - WING_SW / 2 - 0.5, R + WING_SW / 2 + 0.5, gpuMid, "rgba(0,0,0,0.68)", 2.4);
      addTick(gpuGroup, R + 9.5, R + 12.5, GPU_START - GPU_SPAN * 0.25, "rgba(241,236,227,0.24)", 1.5);
      addTick(gpuGroup, R + 9.5, R + 14.5, gpuMid, "rgba(241,236,227,0.50)", 1.8);
      addTick(gpuGroup, R + 9.5, R + 12.5, GPU_START - GPU_SPAN * 0.75, "rgba(241,236,227,0.24)", 1.5);

      const memGroup = addSvg(svg, "g", { class: "mc-g-mem" });
      const memBase = {
        cx: CX, cy: CY, r: RI, fill: "none", "stroke-width": MEM_SW,
        "stroke-linecap": "round", transform: "rotate(135 " + CX + " " + CY + ")",
      };
      const memBack = addSvg(memGroup, "circle", Object.assign({
        class: "mc-back", "stroke-dasharray": MEM_TRACK.toFixed(2) + " " + MEM_FULL.toFixed(2),
      }, memBase));
      const memBar = addSvg(memGroup, "circle", Object.assign({
        class: "mc-bar", "stroke-dasharray": "0 " + MEM_FULL.toFixed(2),
      }, memBase));
      addTick(memGroup, RI - MEM_SW / 2 - 0.5, RI + MEM_SW / 2 + 0.5, 270, "rgba(0,0,0,0.68)", 2.2);

      const heatGroup = addSvg(svg, "g", { class: "mc-g-heat" });
      const degLeft = 121, degRight = 59, gapDeg = 10.5;
      const segSpan = ((degLeft - degRight) - gapDeg * 3) / 4;
      const heatSegs = [0, 1, 2, 3].map((i) => {
        const a0 = degLeft - i * (segSpan + gapDeg), a1 = a0 - segSpan;
        return addSvg(heatGroup, "path", {
          d: MacMath.arcPath(CX, CY, R, a1, a0),
          fill: "none", stroke: "#26282e", "stroke-width": 9, "stroke-linecap": "round", class: "mc-hseg",
        });
      });
      const heatWord = addSvg(heatGroup, "text", {
        x: CX, y: 174, "text-anchor": "middle", class: "mc-hword",
      });
      heatWord.textContent = "-";

      const center = document.createElement("div");
      center.className = "mc-center";
      const big = document.createElement("div");
      big.className = "mc-big"; big.textContent = "--";
      const sub = document.createElement("div");
      sub.className = "mc-sub"; sub.textContent = "memory";
      center.append(big, sub);

      dial.append(center);
      wrap.append(shoulders, dial);
      return {
        wrap, svg,
        shCpu, shCpuNum, shGpu, shGpuNum,
        cpuGroup, cpuBack, cpuBar,
        gpuGroup, gpuBack, gpuBar,
        memGroup, memBack, memBar, center, big, sub,
        heatGroup, heatSegs, heatWord,
      };
    }

    const BLADE = "M20 18.2C15.5 15.5 14.2 8.6 17.8 5.4C21.6 2.2 28 5.2 27 10.4C26.3 14 22.6 15.4 21.6 18.8Z";
    function makeFan(side) {
      const el = document.createElement("div");
      el.className = "mc-fan " + side;
      el.setAttribute("role", "img");
      const pic = document.createElement("span");
      pic.className = "mc-fan-pic";
      const arc = "M7.3 32.7A18 18 0 1 1 32.7 32.7";
      const ring = addSvg(pic, "svg", { viewBox: "0 0 40 40" });
      addSvg(ring, "path", { d: arc, class: "rim back" });
      const bar = addSvg(ring, "path", { d: arc, class: "rim", pathLength: 100, "stroke-dasharray": "0 100" });
      // the blades are a picture of their own: turning a whole element is
      // cheap for an old phone, turning a part of a drawing is not
      const blades = addSvg(pic, "svg", { viewBox: "0 0 40 40", class: "blades" });
      for (const a of [0, 120, 240]) addSvg(blades, "path", { d: BLADE, transform: "rotate(" + a + " 20 20)" });
      addSvg(blades, "circle", { cx: 20, cy: 20, r: 3.4 });
      const num = document.createElement("b"), unit = document.createElement("i");
      unit.textContent = "rpm";
      el.append(pic, num, unit);
      let spin = null, turns = 0;
      el.show = (fan, still) => {
        const s = MacMath.fanStyle(fan);
        num.textContent = s.text;
        num.classList.toggle("loud", s.loud);
        unit.style.visibility = s.turns ? "" : "hidden";
        el.style.setProperty("--fc", s.turns ? s.color : "var(--w-grey)");
        bar.style.display = s.turns ? "" : "none";
        bar.setAttribute("stroke-dasharray", s.fill.toFixed(1) + " 100");
        el.setAttribute("aria-label", "Fan " + s.text + (s.turns ? " rpm" : ""));
        if (still || !s.turns || reducedMotion()) { if (spin) spin.pause(); return; }
        if (!spin) {
          spin = blades.animate([{ transform: "rotate(0deg)" }, { transform: "rotate(360deg)" }], { duration: 1000, iterations: Infinity });
          spin.playbackRate = s.turns;
        } else if (s.turns !== turns) spin.updatePlaybackRate(s.turns);   // changes speed without a jump
        turns = s.turns;
        if (spin.playState !== "running") spin.play();
      };
      return el;
    }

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
      const large = buildLarge();
      el._mcLarge = large;
      el._mcFans = [makeFan("L"), makeFan("R")];
      el.append(head, row, large.wrap, ...el._mcFans);
    }

    function renderLarge(ui, m) {
      const s = MacMath.largeStyle(m);
      const showCpu = gaugeOn("cpu"), showGpu = gaugeOn("gpu"),
            showMem = gaugeOn("mem"), showHeat = gaugeOn("heat");

      ui.shCpu.style.visibility = showCpu ? "" : "hidden";
      ui.shGpu.style.visibility = showGpu ? "" : "hidden";
      ui.cpuGroup.style.display = showCpu ? "" : "none";
      ui.gpuGroup.style.display = showGpu ? "" : "none";
      ui.memGroup.style.display = showMem ? "" : "none";
      ui.center.style.display = showMem ? "" : "none";
      ui.heatGroup.style.display = showHeat ? "" : "none";

      ui.shCpuNum.textContent = s.cpu != null ? s.cpu + "%" : "--";
      ui.shCpuNum.style.color = s.cpuNum;
      ui.cpuBack.style.stroke = s.cpuArc;
      ui.cpuBar.style.stroke = s.cpuArc;
      ui.cpuBar.style.display = s.cpu != null && s.cpu > 0 ? "" : "none";
      ui.cpuBar.setAttribute("stroke-dasharray", (s.cpu != null && s.cpu > 0 ? Math.max(1.5, s.cpu) : 0) + " 100");

      ui.shGpuNum.textContent = s.gpu != null ? s.gpu + "%" : "--";
      ui.shGpuNum.style.color = s.gpuNum;
      ui.gpuBack.style.stroke = s.gpuArc;
      ui.gpuBar.style.stroke = s.gpuArc;
      ui.gpuBar.style.display = s.gpu != null && s.gpu > 0 ? "" : "none";
      ui.gpuBar.setAttribute("stroke-dasharray", (s.gpu != null && s.gpu > 0 ? Math.max(1.5, s.gpu) : 0) + " 100");

      ui.big.textContent = s.mem != null ? s.mem + "%" : "--";
      ui.big.style.color = s.memNum;
      ui.sub.textContent = s.memSub;
      ui.sub.style.color = s.memSubColor;
      ui.sub.style.fontWeight = s.memSubBold ? "600" : "";
      ui.memBack.style.stroke = s.memArc;
      ui.memBar.style.stroke = s.memArc;
      const memFill = s.mem != null && s.mem > 0 ? Math.max(0.8, MEM_TRACK * s.mem / 100) : 0;
      ui.memBar.style.display = memFill > 0 ? "" : "none";
      ui.memBar.setAttribute("stroke-dasharray", memFill.toFixed(2) + " " + MEM_FULL.toFixed(2));

      ui.heatSegs.forEach((seg, i) => {
        const on = s.heat != null && i <= s.heat;
        seg.style.stroke = on ? s.heatSteps[i] : "#26282e";
        seg.classList.toggle("mc-pulse", on && s.heatPulse);
      });
      ui.heatWord.textContent = s.heatWord;
      ui.heatWord.style.fill = s.heatWordColor;

      const labelParts = [];
      if (showCpu && s.cpu != null) labelParts.push("CPU " + s.cpu + "%");
      if (showGpu && s.gpu != null) labelParts.push("GPU " + s.gpu + "%");
      if (showMem && s.mem != null) labelParts.push("Memory " + s.mem + "%");
      if (showHeat && s.heat != null) labelParts.push("Heat " + s.heatWord);
      ui.svg.setAttribute("aria-label", labelParts.length ? "Mac " + labelParts.join(", ") : "Mac no data");
    }

    Terrarium.widget({
      id: "mac",
      name: "Mac",
      sizes: ["m", "l", "s"],
      render(el, data, size) {
        if (!el._mcLarge || el._mcLarge.wrap.parentNode !== el) { el.textContent = ""; macBuild(el); }
        const m = data && data.mac;
        const state = MacMath.freshness(m, Date.now(), lostMac());
        el.dataset.state = state;
        el.dataset.size = size;
        const note = el.querySelector(".mc-note");
        const sw = state === "ok" && gaugeOn("swap") ? MacMath.swapNote(m) : { text: "", swapping: false };
        note.textContent = state === "missing" ? "no data" : state === "old" ? "old data" : (size === "s" ? "" : sw.text);
        note.className = "mc-note" + (sw.swapping ? " swapping" : state !== "ok" ? " old" : "");
        const fans = settings.fans !== "off" && m && m.fans || [];
        el.classList.toggle("has-fans", fans.length > 0);
        el._mcFans.forEach((f, i) => {
          f.hidden = !fans[i];
          if (fans[i]) f.show(fans[i], state !== "ok");
        });
        if (size === "l") {
          renderLarge(el._mcLarge, m);
          return;
        }
        const rows = el.querySelector(".mc-row");
        const small = size === "s";
        const g = {};
        rows.childNodes.forEach((d) => { g[d.dataset.g] = d; });
        for (const k in g) g[k].hidden = !gaugeOn(k) || (small && (k === "gpu" || k === "heat"));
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
