  // ---------- one baby ----------
  const babies = [];          // babies[0] is the main one
  const loadedAt = Date.now(); // babies there at page load just appear; later ones walk in
  class Baby {
    constructor(main) {
      this.main = main;
      this.el = tpl.content.firstElementChild.cloneNode(true);
      this.pet = this.el.querySelector(".pet");
      this.el.baby = this;
      this.el.classList.add("away");   // not in the strip until life() puts him there
      this.c = 0;
      this.mood = "sleep";
      this.chat = null;
      this.pos = { x: 0, y: 0 };
      this.ready = false;
      this.wantMinis = 0;
      this.v = 0;             // goes up whenever he should stop what he is doing
      this.tv = 0;
      this.wakeUp = null;
      this.tapped = null;
      this.greeted = false;
      this.lastReaction = "";
      this.gone = false;
      this.held = false;
      this.petting = false;
      babiesEl.appendChild(this.el);
      // his helpers walk on their own layer, right after him, not inside him
      this.minis = document.createElement("div");
      this.minis.className = "minis";
      babiesEl.appendChild(this.minis);
      this.setColor();
    }
    setColor() {
      const agy = isAgy(this.c);
      const c = colorFor(this.c, this.main);
      this.el.style.setProperty("--c", c);
      this.minis.style.setProperty("--c", c);
      setArt(this.pet, agy, c);
      this.minis.querySelectorAll(".mini").forEach(drawMini);
    }
    poke() { this.v++; if (this.wakeUp) this.wakeUp(); }
    nap(ms) {
      return new Promise((done) => {
        if (this.v !== this.tv) return done();   // something changed: no more waiting
        const finish = () => {
          clearTimeout(t);
          if (this.wakeUp === finish) this.wakeUp = null;
          done();
        };
        const t = setTimeout(finish, ms);
        this.wakeUp = finish;
      });
    }
    waitMove(ms, interruptible) {
      return new Promise((done) => {
        if (ms <= 0 || reducedMotion()) return done();
        if (interruptible && this.v !== this.tv) return done();
        let ended = false;
        const finish = () => {
          if (ended) return;
          ended = true;
          clearTimeout(t);
          this.el.removeEventListener("transitionend", onEnd);
          if (interruptible && this.wakeUp === finish) this.wakeUp = null;
          done();
        };
        const onEnd = (e) => {
          if (e.target === this.el && e.propertyName === "transform") finish();
        };
        this.el.addEventListener("transitionend", onEnd);
        const t = setTimeout(finish, ms + 60);
        if (interruptible) this.wakeUp = finish;
      });
    }
    size() {
      const cap = this.el.querySelector(".caption");
      return { w: this.el.offsetWidth, h: Math.max(this.el.offsetHeight, cap.offsetTop + cap.offsetHeight), pw: this.pet.offsetWidth };
    }
    // how far the caption sticks out past the pet on each side
    extra() { return Math.max(0, (this.el.querySelector(".caption").offsetWidth - this.pet.offsetWidth) / 2); }
    // his pet and his caption at p, a little padded
    parts(p, pad = 6) {
      const pw = this.pet.offsetWidth, ph = this.pet.offsetHeight, cap = this.el.querySelector(".caption");
      const cw = cap.offsetWidth;
      return [
        { x0: p.x - pad, x1: p.x + pw + pad, y0: p.y - pad, y1: p.y + ph + pad },
        { x0: p.x + pw / 2 - cw / 2 - pad, x1: p.x + pw / 2 + cw / 2 + pad, y0: p.y + cap.offsetTop - pad, y1: p.y + cap.offsetTop + cap.offsetHeight + pad },
      ];
    }
    // the room he takes standing at p, caption included
    box(p) {
      const s = this.size(), e = this.extra();
      return { x0: p.x - e, x1: p.x + s.w + e, y0: p.y, y1: p.y + s.h, cx: p.x + s.w / 2, cy: p.y + s.h / 2 };
    }
    // the top of him standing on the ground, with his feet on its line
    standY() { const g = stripGeo(); return StripMath.standY(g.H, g.ground, this.pet.offsetHeight); }
    // p moved the least that keeps him inside the strip (layoutTags() keeps
    // name tags inside on its own), and between the top and the ground
    inside(p) {
      const g = stripGeo(), w = this.pet.offsetWidth;
      const x = StripMath.fit(p.x, w, g.m, g.W - g.m);
      return { x, y: Math.min(this.standY(), Math.max(g.m, p.y)) };
    }
    // his dedicated zone on the strip, disjoint from every other pet and its helpers
    zone() {
      const map = computeZones(this.ready ? null : this);
      return map.get(this) || { zoneLo: 8, zoneHi: stripGeo().W - 8, minX: 8, maxX: Math.max(8, stripGeo().W - 72), helperGap: 5 };
    }
    // a spot along the ground strictly inside his own territory
    spot() {
      const z = this.zone(), y = this.standY();
      return { x: z.minX + Math.random() * Math.max(0, z.maxX - z.minX), y };
    }
    // whether he is currently outside his dedicated territory
    needsMove() {
      if (!this.ready) return false;
      const z = this.zone();
      return this.pos.x < z.minX - 0.5 || this.pos.x > z.maxX + 0.5;
    }
    set(x, y, s, ms, ease) {
      this.el.style.transition = ms ? "transform " + ms + "ms " + ease : "none";
      this.el.style.transform = "translate(" + x + "px," + y + "px) scale(" + s + ")";
    }
    async walkTo(p, pxPerSecond, legs) {
      if (this.v !== this.tv) return;
      p = this.inside(p);
      const start = petNow(this);
      const dist = Math.hypot(p.x - start.x, p.y - start.y);
      if (dist < 2 || reducedMotion()) {
        this.el.classList.remove("walking", "faceL", "faceR");
        this.pos = { x: p.x, y: p.y };
        this.set(p.x, p.y, 1, 0);
        settleMinis(this);
        return;
      }
      const ms = dist / pxPerSecond * 1000;
      const v = this.v;
      if (legs !== false) {
        this.el.classList.toggle("faceL", p.x < start.x - 1);
        this.el.classList.toggle("faceR", p.x > start.x + 1);
        this.el.classList.add("walking");
      } else {
        this.el.classList.remove("walking", "faceL", "faceR");
      }
      this.pos = { x: p.x, y: p.y };
      this.set(p.x, p.y, 1, ms, "linear");
      settleMinis(this);   // only a helper standing where he is going steps aside
      await this.waitMove(ms, true);
      if (v !== this.v || this.v !== this.tv) {
        // stopped halfway: he stays where he is (if not held)
        if (!this.held) {
          const cur = petNow(this);
          this.set(cur.x, cur.y, 1, 0);
          this.pos = { x: cur.x, y: cur.y };
        }
        settleMinis(this);
      } else {
        this.set(p.x, p.y, 1, 0);
      }
      this.el.classList.remove("walking", "faceL", "faceR");
    }
    async lookAround() {
      if (this.v !== this.tv) return;
      this.el.classList.add(Math.random() < .5 ? "faceL" : "faceR");
      await this.nap(1200);
      this.el.classList.remove("faceL", "faceR");
    }

    // a little show; want names one (a tap leaves the pick to him; no tap-jump or close-up)
    async react(want) {
      const kinds = this.mood === "sleep" ? ["wake"] : ["wave", "love", "spin", "giggle"];
      let k = kinds[Math.floor(Math.random() * kinds.length)];
      if (k === this.lastReaction && kinds.length > 1) k = kinds[(kinds.indexOf(k) + 1) % kinds.length];
      if (kinds.includes(want)) k = want;
      this.lastReaction = k;
      this.el.classList.add("r-" + k);
      await pause(1600);
      this.el.classList.remove("r-" + k);
    }

    // Break time: he comes to the middle of the strip and knocks on the glass,
    // with no words. A tap tells him you are taking a break, and he stretches
    // with you.
    async knock() {
      knockBusy = true;
      knocking = this;
      breakAcked = false;
      this.tv = this.v;
      const el = this.el, pw = this.pet.offsetWidth;
      el.classList.add("knocking");
      const midX = (stripGeo().W - pw) / 2;
      this.pos = { x: midX, y: this.standY() };
      babies.forEach((o) => { if (o !== this && !o.gone && !o.held) { o.resettle = true; o.poke(); } });
      this.pos = { x: petNowX(this), y: this.standY() };
      await this.walkTo({ x: midX, y: this.standY() }, speed() * 1.5);
      await pause(500);
      for (let round = 0; round < 6 && !breakAcked && !this.gone; round++) {
        for (let i = 0; i < 3 && !breakAcked && !this.gone; i++) {
          el.classList.add("knockhit");
          const r = el.querySelector(".armR").getBoundingClientRect();
          ring(r.left + r.width / 2, r.top + r.height / 2, pw * .6);
          if (i === 0) knockSound();
          await pause(170);
          el.classList.remove("knockhit");
          await pause(200);
        }
        for (let t = 0; t < 40 && !breakAcked && !this.gone; t++) await pause(100);
      }
      if (breakAcked && !this.gone) {
        el.classList.add("stretch");
        await pause(2500);
        el.classList.remove("stretch");
        lastAck = Date.now();
        try { localStorage.setItem("terrarium-break", String(lastAck)); } catch (e) {}
      } else if (!this.gone) {
        snoozeUntil = Date.now() + 10 * 60000;
      }
      knocking = null;
      this.tv = this.v;
      if (!this.gone) await this.walkTo(this.spot(), speed());
      el.classList.remove("knocking");
      knockBusy = false;
    }

    async tick() {
      this.tv = this.v;
      if (this.held || this.petting) { await this.nap(1000); return; }
      if (this.tapped) { const k = this.tapped; this.tapped = null; await this.react(k); return; }
      if (this.resettle) {
        this.resettle = false;
        if (this.needsMove()) { await this.walkTo(this.spot(), speed()); return; }
      }
      const mood = this.mood;
      const night = isNight();
      if (mood !== "needs") this.greeted = false;

      if (this.main && breakDue()) { await this.knock(); return; }
      if (mood === "needs") {
        if (!this.greeted && !night && !knockBusy && page === "home") { this.greeted = true; await this.react("wave"); return; }
        await this.nap(1000);
        return;
      }
      if (mood === "done" || mood === "failed") { await this.nap(1000); return; }
      if (mood === "sleep") {
        // asleep he hardly moves, but never stays on the same pixels
        const p = this.spot();
        await this.walkTo({ x: this.pos.x + (p.x - this.pos.x) * .25, y: this.pos.y + (p.y - this.pos.y) * .25 }, 3, false);
        await this.nap(20000);
        return;
      }
      if (mood === "working") {
        await this.walkTo(this.spot(), speed() * 1.2);
        await this.nap(2500 + Math.random() * 4500);
        return;
      }
      // hanging out
      await this.walkTo(this.spot(), night ? speed() / 3 : speed());
      if (Math.random() < .6) await this.lookAround();
      await this.nap((night ? 20000 : 4000) + Math.random() * 12000);
    }
    async life() {
      await pause(30);   // his caption is written just after he is made: measure with it
      this.pos = this.spot();
      this.ready = true;
      rebalancePets();
      if (Date.now() - loadedAt < 3000 || this.gone || reducedMotion()) {
        this.set(this.pos.x, this.pos.y, 1, 0);
        this.el.classList.remove("away", "walking", "faceL", "faceR");
        if (!this.gone && this.wantMinis > 0) this.setMinis(this.wantMinis, this.wantAgy);
        if (typeof layoutTags === "function") layoutTags();
      } else {
        // a new chat's baby walks in from the nearest side of the strip (off its
        // edge, where the strip's overflow hides him, until he is in)
        const g = stripGeo(), w = this.pet.offsetWidth, to = this.pos;
        const x = StripMath.edgeX(to.x, w, g.W, 20);
        this.set(x, to.y, 1, 0);
        this.el.getBoundingClientRect();
        const ms = Math.abs(to.x - x) / (speed() * 1.3) * 1000;
        this.el.classList.add("away", "walking", to.x < x ? "faceL" : "faceR");
        this.set(to.x, to.y, 1, ms, "linear");
        if (this.wantMinis > 0) this.setMinis(this.wantMinis, this.wantAgy);
        await this.waitMove(ms, false);
        if (this.gone) return;
        this.set(to.x, to.y, 1, 0);
        this.el.classList.remove("away", "walking", "faceL", "faceR");
        if (typeof layoutTags === "function") layoutTags();
      }
      while (!this.gone) {
        try { await this.tick(); } catch (e) { await pause(1000); }
      }
    }
    // his helpers, one for every subagent; each walks around his part of the strip by itself.
    // `agy` of the `n` are Antigravity runs that a Claude chat started
    setMinis(n, agy = 0) {
      const box = this.minis;
      this.wantMinis = n;
      this.wantAgy = agy;
      if (!this.ready && n > 0) return 0;
      const live = (kind) => Array.from(box.querySelectorAll(".mini:not(.bye)")).filter((m) => kind == null || m.agy === kind);
      let added = false, removed = false, maxLeave = 0;
      const add = (kind) => {
        const m = document.createElement("div");
        m.className = "mini";
        const i = live().length;
        m.baby = this;
        m.agy = kind;
        drawMini(m);
        m.pace = .8 + Math.random() * .5;    // each walks at its own speed
        m.placed = false;
        m.entering = true;
        m.querySelector(".m").style.animationDelay = (i * .17) + "s";
        syncMiniClass(m);
        box.appendChild(m);
        added = true;
      };
      const drop = (m) => {
        m.classList.add("bye", "away");
        m.classList.remove("working");
        m.entering = false;
        maxLeave = Math.max(maxLeave, miniLeaves(m));
        removed = true;
      };
      [[false, n - Math.min(agy, n)], [true, Math.min(agy, n)]].forEach(([kind, want]) => {
        live(kind).slice(want).reverse().forEach(drop);
        for (let k = live(kind).length; k < want; k++) add(kind);
      });
      if (added || removed) {
        rebalancePets();
        settleMinis(this);
      }
      return maxLeave;
    }
    syncMiniLooks() {
      this.minis.querySelectorAll(".mini").forEach((m) => syncMiniClass(m));
    }
    snapMinis() {
      if (!this.ready) return;
      settleMinis(this, true);
    }
    keepMinis() {
      if (!this.ready) return;
      settleMinis(this);
    }
    // a closed chat's baby walks off the nearest side of the strip
    async remove() {
      this.gone = true;
      if (this.petting && typeof stopPet === "function") stopPet(this);
      this.held = false;
      this.el.classList.remove("held", "plop", "knockhit", "stretch",
        "r-spin", "r-wave", "r-love", "r-giggle", "r-wake", "r-celebrate");
      const leaveMax = this.setMinis(0);
      rebalancePets();
      this.poke();
      await pause(60);   // let his current walk stop first
      const g = stripGeo(), w = this.pet.offsetWidth;
      const cur = petNow(this);
      const x = StripMath.edgeX(cur.x, w, g.W, 20);
      const ms = reducedMotion() ? 0 : Math.abs(x - cur.x) / (speed() * 1.5) * 1000;
      this.set(cur.x, cur.y, 1, 0);
      this.el.getBoundingClientRect();
      this.el.classList.remove("faceL", "faceR", "walking");
      this.el.classList.add("away", x < cur.x ? "faceL" : "faceR");
      if (ms > 0) this.el.classList.add("walking");
      this.set(x, cur.y, 1, ms, "linear");
      await this.waitMove(ms, false);
      this.el.classList.remove("walking");
      this.el.remove();
      const removeMinis = () => {
        if (!this.minis.isConnected) return;
        if (!this.minis.querySelector(".mini")) { this.minis.remove(); return; }
        const t = setInterval(() => {
          if (!this.minis.isConnected || !this.minis.querySelector(".mini")) {
            clearInterval(t);
            this.minis.remove();
          }
        }, 250);
        setTimeout(() => { clearInterval(t); this.minis.remove(); }, 15000);
      };
      setTimeout(removeMinis, Math.max(0, leaveMax - ms) + 300);
    }
  }
  function reducedMotion() {
    return typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
  }
  function petNow(b) {
    try {
      const m = new DOMMatrix(getComputedStyle(b.el).transform);
      if (Number.isFinite(m.e) && Number.isFinite(m.f)) return { x: m.e, y: m.f };
    } catch (e) {}
    return b.pos ? { x: b.pos.x, y: b.pos.y } : { x: 0, y: 0 };
  }
  function petNowX(b) { return petNow(b).x; }
  function computeZones(joining) {
    const g = stripGeo();
    // every pet counts, placed or not, so the first ones on screen already
    // leave room for those still arriving
    const peers = babies.filter((o) => !o.gone && !o.el.classList.contains("close"));
    // Stable left-to-right order: by current position once placed, by creation index for a brand-new pet.
    const ordered = peers.slice().sort((a, b) => {
      if (!a.ready && !b.ready) return babies.indexOf(a) - babies.indexOf(b);
      if (!a.ready) return 1;
      if (!b.ready) return -1;
      const ax = a.held ? a.pos.x : petNowX(a);
      const bx = b.held ? b.pos.x : petNowX(b);
      return ax - bx || babies.indexOf(a) - babies.indexOf(b);
    });
    const specs = ordered.map((o) => {
      const pw = o.pet.offsetWidth || 44;
      const helpers = Math.max(o.wantMinis || 0, o.minis.querySelectorAll(".mini:not(.bye)").length);
      const pad = o.extra();
      return { pw, helpers, padL: pad, padR: pad };
    });
    const petGap = (specs[0] && specs[0].pw >= 60) ? 14 : 8;
    const helperGap = (specs[0] && specs[0].pw >= 60) ? 6 : 4;
    // a big crowd of helpers gets smaller, so all of them fit
    const full = parseFloat(getComputedStyle(strip).getPropertyValue("--mini")) || 28;
    const scale = StripMath.helperScale(g.W - 2 * g.m, specs.reduce((a, o) => a + o.pw + petGap, 0),
      specs.reduce((a, o) => a + o.helpers, 0), full, helperGap, .6);
    babiesEl.style.setProperty("--mini-scale", scale);
    specs.forEach((o) => { o.mw = Math.ceil(full * scale); });
    const zones = StripMath.petZones(specs, g.m, g.W - g.m, petGap, helperGap);
    const map = new Map();
    ordered.forEach((o, i) => map.set(o, zones[i]));
    return map;
  }
  // Nudge any pet (including needs/done/idle) whose position is outside its updated zone.
  function rebalancePets() {
    if (knockBusy) return;
    const map = computeZones(null);
    map.forEach((z, b) => {
      if (b.held || !b.ready) return;
      if (b.pos.x < z.minX - 0.5 || b.pos.x > z.maxX + 0.5) {
        b.resettle = true;
        b.poke();
      }
      settleMinis(b);   // his part of the strip may have changed
    });
  }
  // an Antigravity helper looks like Antigravity's, also beside a Claude pet
  function miniIsAgy(m) { return !!(m.baby && (m.agy || isAgy(m.baby.c))); }
  function drawMini(m) {
    const b = m.baby, prev = m.querySelector(".m"), delay = prev ? prev.style.animationDelay : "";
    m.innerHTML = miniSvg(miniIsAgy(m), m.agy && !isAgy(b.c) ? AGY_COLORS[0] : colorFor(b.c, b.main));
    if (delay) m.querySelector(".m").style.animationDelay = delay;
    syncMiniClass(m);
  }
  function syncMiniClass(m) {
    const keep = [];
    if (m.classList.contains("walking")) keep.push("walking");
    if (m.classList.contains("faceL")) keep.push("faceL");
    if (m.classList.contains("away")) keep.push("away");
    if (m.classList.contains("bye")) keep.push("bye");
    else keep.push("working");
    if (typeof isRainyWeather === "function" && isRainyWeather()) keep.push("p-umbrella");
    const cls = "mini " + kindClass(miniIsAgy(m)) + (keep.length ? " " + keep.join(" ") : "");
    if (m.className !== cls) m.className = cls;
  }
  // where a helper is on the screen right now, even halfway through a walk
  function miniAt(m) {
    const t = new DOMMatrix(getComputedStyle(m).transform);
    return { x: t.e, y: t.f };
  }
  function miniRunSpeed(m) {
    return speed() * 1.45 * (m.pace || 1);
  }
  function stopMini(m) {
    clearTimeout(m.stopTimer);
    m.stopTimer = null;
    if (m._onEnd) {
      m.removeEventListener("transitionend", m._onEnd);
      m._onEnd = null;
    }
    const now = miniAt(m);
    m.moving = false;
    m.classList.remove("walking");
    m.style.transition = "opacity .6s";
    m.style.transform = "translate(" + now.x + "px," + now.y + "px)";
    return now;
  }
  function moveMini(m, x, y, ms, onDone) {
    clearTimeout(m.stopTimer);
    m.stopTimer = null;
    if (m._onEnd) {
      m.removeEventListener("transitionend", m._onEnd);
      m._onEnd = null;
    }
    const now = miniAt(m);
    const dist = Math.hypot(x - now.x, y - now.y);
    const dur = reducedMotion() ? 0 : Math.max(0, ms || 0);
    if (Math.abs(x - now.x) > 1) m.classList.toggle("faceL", x < now.x);
    if (dur <= 0 || dist < 1) {
      m.moving = false;
      m.classList.remove("walking");
      m.style.transition = "opacity .6s";
      m.style.transform = "translate(" + x + "px," + y + "px)";
      if (onDone) onDone();
      return;
    }
    m.moving = true;
    m.classList.add("walking");
    m.style.transition = "opacity .6s, transform " + (dur / 1000).toFixed(3) + "s linear";
    m.style.transform = "translate(" + x + "px," + y + "px)";
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      clearTimeout(m.stopTimer);
      m.stopTimer = null;
      if (m._onEnd) {
        m.removeEventListener("transitionend", m._onEnd);
        m._onEnd = null;
      }
      m.moving = false;
      m.classList.remove("walking");
      m.style.transition = "opacity .6s";
      m.style.transform = "translate(" + x + "px," + y + "px)";
      if (onDone) onDone();
    };
    m._onEnd = (e) => {
      if (e.target === m && e.propertyName === "transform") finish();
    };
    m.addEventListener("transitionend", m._onEnd);
    m.stopTimer = setTimeout(finish, dur + 60);
  }
  function miniIn(m, x, y) {
    const g = stripGeo();
    return { x: StripMath.fit(x, m.offsetWidth, 4, g.W - 4), y: StripMath.fit(y, m.offsetHeight, 4, g.H - 4) };
  }
  function miniY(m, oy, ph, jitter) {
    return oy + ph * 13 / 15 - m.offsetHeight * 13 / 14 + jitter;
  }
  // The room `b`'s helpers have: his part of the strip, without himself (where
  // he is heading) and, when they fit beside it, his name tag.
  function miniRoom(b, list) {
    const g = stripGeo(), z = b.zone();
    const pw = b.pet.offsetWidth || 44, mw = list[0].offsetWidth || 26;
    const ox = b.pos.x + b.pet.offsetLeft;
    const cap = b.el.querySelector(".caption");
    const gap = z.helperGap || 4;
    const zoneLo = Math.max(4, z.zoneLo), zoneHi = Math.min(g.W - 4, z.zoneHi);
    const tag = StripMath.parentPalette(ox, pw, cap ? cap.offsetWidth : 0, g.m, g.W - g.m, 0);
    const fits = (r) => Math.max(0, Math.floor((r + gap) / (mw + gap)));
    const wide = fits(tag.x0 - gap - zoneLo) + fits(zoneHi - tag.x1 - gap) >= list.length;
    const body = wide ? tag : { x0: ox, x1: ox + pw };
    // no room on either side: they stand in front of him, never hidden behind
    b.minis.classList.toggle("front", Math.max(body.x0 - zoneLo, zoneHi - body.x1) - gap < mw);
    return { mw, zoneLo, zoneHi, gap, body };
  }
  // the height helpers stand at beside `b`
  function miniGround(b, m) { return miniY(m, b.standY() + b.pet.offsetTop, b.pet.offsetHeight || 44, 0); }
  function liveMinis(b) { return Array.from(b.minis.querySelectorAll(".mini:not(.bye)")); }
  // the next walk of its own, after a rest
  function restMini(m) {
    clearTimeout(m.next);
    if (!m.isConnected || m.classList.contains("bye")) return;
    m.entering = false;
    m.classList.remove("away");
    m.next = setTimeout(() => wander(m), 1200 + Math.random() * 5000);
  }
  // Every helper of `b` that stands (or is heading) where it shouldn't moves to
  // a free place; the others carry on with what they do. New ones run in from
  // the nearest side of the strip. `snap` puts them there at once.
  function settleMinis(b, snap) {
    const list = liveMinis(b);
    if (!list.length || !b.ready) return;
    const g = stripGeo(), room = miniRoom(b, list);
    const xs = StripMath.helperSettle({ ...room, xs: list.map((m) => (m.placed ? m.x : null)) });
    list.forEach((m, i) => {
      const at = miniIn(m, xs[i], miniGround(b, m));
      const same = m.placed && Math.abs(at.x - m.x) < 1 && Math.abs(at.y - m.y) < 1;
      if (same && !snap) return;
      clearTimeout(m.next);
      const isNew = !m.placed;
      m.placed = true;
      m.x = at.x;
      m.y = at.y;
      if (snap || reducedMotion()) {
        moveMini(m, at.x, at.y, 0, () => restMini(m));
        return;
      }
      if (isNew) {
        const startX = StripMath.edgeX(at.x, room.mw, g.W, 20);
        m.entering = true;
        m.classList.add("away");
        m.style.transition = "none";
        m.style.transform = "translate(" + startX + "px," + at.y + "px)";
        m.getBoundingClientRect();
      }
      const now = miniAt(m);
      const ms = Math.max(200, Math.hypot(at.x - now.x, at.y - now.y) / miniRunSpeed(m) * 1000);
      moveMini(m, at.x, at.y, ms, () => restMini(m));
    });
  }
  // A helper's own walk: anywhere free in its pet's part of the strip, whatever
  // the pet does. When the place is full, it trades places with another one.
  function wander(m) {
    clearTimeout(m.next);
    const b = m.baby;
    if (!m.isConnected || m.classList.contains("bye") || m.moving || reducedMotion()) return;
    if (!b || b.gone || !b.ready) return;
    const list = liveMinis(b), room = miniRoom(b, list);
    const others = list.filter((o) => o !== m && o.placed);
    const walk = (o, x) => {
      const at = miniIn(o, x, miniGround(b, o)), now = miniAt(o);
      clearTimeout(o.next);
      o.x = at.x;
      o.y = at.y;
      const ms = Math.max(220, Math.hypot(at.x - now.x, at.y - now.y) / (speed() * .6 * (o.pace || 1)) * 1000);
      moveMini(o, at.x, at.y, ms, () => restMini(o));
    };
    const x = StripMath.helperRoam({ ...room, x: m.x, others: others.map((o) => o.x) });
    if (x != null) { walk(m, x); return; }
    const free = others.filter((o) => !o.moving && !o.entering);
    if (!free.length) { restMini(m); return; }
    const o = free[Math.floor(Math.random() * free.length)], mine = m.x;
    walk(m, o.x);
    walk(o, mine);
  }
  // a finished helper runs off the nearest side of the strip, then is removed
  function miniLeaves(m) {
    clearTimeout(m.next);
    const now = stopMini(m);
    const W = strip.clientWidth, w = m.offsetWidth || 26;
    const to = StripMath.edgeX(now.x, w, W, 20);
    if (reducedMotion()) {
      m.remove();
      return 0;
    }
    m.getBoundingClientRect();
    const ms = Math.max(250, Math.abs(to - now.x) / miniRunSpeed(m) * 1000);
    moveMini(m, to, now.y, ms, () => m.remove());
    return ms;
  }
