  // ---------- the sky: stars at night, randomized weather, provider-isolated reset party ----------
  // Pure sky geometry & reset helpers (exported so Node can test them in tests/sky.test.js):
  // stars, shooting stars and the moon stay strictly above the ground line.
  const SkyMath = (function () {
    const CLAUDE_PARTY = ["#e8845c", "#fbbf24", "#ffcdb2", "#5ec4a4", "#fb7185", "#fde047"];
    const AGY_PARTY = ["#688bff", "#5eeeff", "#a872f7", "#c4d7ff", "#e879f9", "#38bdf8"];

    function skyHeight(H, ground) {
      return Math.max(0, (H || 0) - Math.max(0, ground || 0));
    }
    function starY(skyH, r, rand) {
      const maxY = Math.max(0, skyH - (r || 0) - 1);
      return maxY > 0 ? (rand || Math.random)() * maxY : 0;
    }
    function makeStars(W, skyH, rand) {
      const r = rand || Math.random;
      if (W <= 0 || skyH <= 2) return [];
      const out = [];
      for (let i = 0, n = Math.round(W * skyH / 4600); i < n; i++) {
        const size = r() * 1.1 + .3;
        out.push({ x: r() * W, y: starY(skyH, size, r), r: size, p: r() * 6.28, sp: 1.5 + r() * 3 });
      }
      return out;
    }
    function resetPalette(provider) {
      return provider === "agy" ? AGY_PARTY : CLAUDE_PARTY;
    }
    function matchesProvider(provider, c) {
      const agy = (c || 0) >= 100;
      if (provider === "agy") return agy;
      if (provider === "claude") return !agy;
      return true;
    }
    const api = { skyHeight, starY, makeStars, resetPalette, matchesProvider };
    if (typeof module !== "undefined") module.exports = api;
    return api;
  })();

  const sky = typeof document !== "undefined" ? document.getElementById("sky") : null;
  const ctx = sky ? sky.getContext("2d") : null;
  let stars = [], drops = [], splashes = [], clouds = [], confetti = [], sparks = [];
  let bolt = null, flash = 0, nextBolt = 0, shooting = null;
  let lastSkyH = -1, lastWxKind = "";

  function currentSkyH(H) {
    return SkyMath.skyHeight(H, groundEl ? groundEl.offsetHeight : 0);
  }
  function sizeSky() {
    if (!sky || !ctx) return;
    const r = Math.min(devicePixelRatio || 1, 2);
    const W = strip.clientWidth, H = strip.clientHeight;
    const skyH = currentSkyH(H);
    lastSkyH = skyH;
    sky.width = Math.round(W * r);
    sky.height = Math.round(H * r);
    ctx.setTransform(r, 0, 0, r, 0, 0);
    stars = SkyMath.makeStars(W, skyH);
  }

  function makeDrop(W, skyH, kind, fresh) {
    const depth = .55 + Math.random() * .95;
    if (kind === "snow") {
      return {
        x: Math.random() * W,
        y: fresh ? Math.random() * skyH : -4 - Math.random() * 18,
        r: 1.1 + Math.random() * 2.4 * depth,
        vy: (16 + Math.random() * 28) * depth,
        swayAmp: 7 + Math.random() * 18,
        swayFreq: .65 + Math.random() * 1.4,
        p: Math.random() * 6.28,
        a: .32 + Math.random() * .56,
      };
    }
    const storm = kind === "storm";
    return {
      x: Math.random() * (W + 90),
      y: fresh ? Math.random() * skyH : -10 - Math.random() * 40,
      len: (storm ? 13 : 9) + Math.random() * 11 * depth,
      vy: (storm ? 440 : 280) * depth * (.85 + Math.random() * .35),
      vx: (storm ? -155 : -45) * depth * (.85 + Math.random() * .35),
      a: (storm ? .28 : .2) + Math.random() * .38,
      w: depth > 1.15 ? 1.5 : 1,
    };
  }

  function makeLightning(W, skyH) {
    let x = W * (.12 + Math.random() * .76);
    let y = 0;
    const pts = [[x, y]];
    const segs = 5 + Math.floor(Math.random() * 4);
    const branch = [];
    for (let i = 1; i <= segs; i++) {
      x += (Math.random() - .5) * 38;
      y = (skyH * .92 * i) / segs;
      pts.push([x, y]);
      if ((i === 2 || i === 3) && Math.random() < .78) {
        const bx1 = x + (Math.random() < .5 ? -1 : 1) * (14 + Math.random() * 22);
        const by1 = y + 12 + Math.random() * 18;
        const bx2 = bx1 + (Math.random() - .5) * 18;
        const by2 = by1 + 10 + Math.random() * 16;
        branch.push([[x, y], [bx1, by1], [bx2, by2]]);
      }
    }
    return { pts, branch, life: 1 };
  }

  function spawnBurst(cx, cy, colors) {
    const col = colors[Math.floor(Math.random() * colors.length)];
    const n = 10 + Math.floor(Math.random() * 8);
    for (let i = 0; i < n; i++) {
      const a = (Math.PI * 2 * i) / n + (Math.random() - .5) * .35;
      const sp = 28 + Math.random() * 62;
      sparks.push({ x: cx, y: cy, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 1, c: col, r: 1.4 + Math.random() * 1.5 });
    }
  }

  // Provider-isolated 5-hour window reset celebration ("claude" or "agy"):
  // only the resetting provider's agents celebrate, with randomized confetti & firework sparks above them.
  function cheer(provider) {
    if (!strip) return;
    cheerSound();
    const W = strip.clientWidth, H = strip.clientHeight;
    const skyH = Math.max(40, currentSkyH(H));
    const colors = SkyMath.resetPalette(provider);
    const targets = babies.filter((b) => !b.gone && SkyMath.matchesProvider(provider, b.c));
    targets.forEach((b, idx) => {
      const delay = Math.round(idx * 160 + Math.random() * 180);
      setTimeout(() => {
        if (b.gone) return;
        b.el.classList.add("r-celebrate");
        setTimeout(() => b.el.classList.remove("r-celebrate"), 3100);
      }, delay);
    });
    const centers = targets.length
      ? targets.map((b) => petNowX(b) + (b.pet.offsetWidth || 64) / 2)
      : [W * .3, W * .7];
    const pickX = () => {
      const c = centers[Math.floor(Math.random() * centers.length)];
      const spread = Math.max(48, Math.min(110, W * .18));
      return Math.max(6, Math.min(W - 6, c + (Math.random() - .5) * spread * 2));
    };
    const count = 48 + Math.floor(Math.random() * 28);
    for (let i = 0; i < count; i++) {
      confetti.push({
        x: pickX(),
        y: -10 - Math.random() * skyH * .85,
        vx: (Math.random() - .5) * 44,
        vy: 42 + Math.random() * 88,
        sway: 10 + Math.random() * 20,
        p: Math.random() * 6.28,
        a: Math.random() * 6.28,
        va: (Math.random() - .5) * 8,
        shape: Math.floor(Math.random() * 3),
        size: 2.8 + Math.random() * 4.2,
        c: colors[Math.floor(Math.random() * colors.length)],
      });
    }
    centers.forEach((cx, idx) => {
      for (let k = 0; k < 2; k++) {
        setTimeout(() => {
          spawnBurst(
            Math.max(18, Math.min(W - 18, cx + (Math.random() - .5) * 60)),
            skyH * (.18 + Math.random() * .38),
            colors
          );
        }, idx * 220 + k * (420 + Math.random() * 360));
      }
    });
  }

  // A small moon in tonight's real phase crossing the top of the strip between 23:00 and 07:00.
  function moonPhase() {
    const days = (Date.now() - Date.UTC(2000, 0, 6, 18, 14)) / 86400000;
    return (days % 29.530588) / 29.530588;
  }
  let moonAt = null;
  function drawMoon(W, H) {
    const d = new Date();
    const hours = (d.getHours() + 1) % 24 + d.getMinutes() / 60;
    const along = Math.min(1, hours / 8);
    const R = Math.max(7, H * .06);
    const tx = W - R * 2 - (W - R * 4) * along;
    const ty = R * 1.5 + R * Math.sin(Math.PI * along);
    if (!moonAt) moonAt = { x: tx, y: ty };
    moonAt.x += (tx - moonAt.x) * .02;
    moonAt.y += (ty - moonAt.y) * .02;
    const mx = moonAt.x, my = moonAt.y;
    const p = moonPhase();
    const k = Math.cos(2 * Math.PI * p);
    const right = p < .5;
    const a = right ? -Math.PI / 2 : Math.PI / 2;
    ctx.save();
    ctx.fillStyle = "rgba(240,232,200,.07)";
    ctx.beginPath();
    ctx.arc(mx, my, R, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(mx, my, R, a, a + Math.PI);
    ctx.ellipse(mx, my, Math.max(.01, R * Math.abs(k)), R, 0, a + Math.PI, a, k > 0);
    ctx.shadowColor = "rgba(240,232,200,.5)";
    ctx.shadowBlur = R * .7;
    ctx.fillStyle = "rgba(240,232,200,.92)";
    ctx.fill();
    ctx.restore();
  }

  function clearSky() {
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, sky.width, sky.height);
    ctx.restore();
  }

  let lastFrame = 0;
  let skyBlank = false;
  function drawSky(t) {
    requestAnimationFrame(drawSky);
    if (!sky || !ctx) return;
    if (t < lastFrame) lastFrame = t - 40;
    if (t - lastFrame < 33) return;      // ~30 fps for crisp rain, snow & confetti
    const dt = Math.min(.08, (t - lastFrame) / 1000);
    lastFrame = t;
    const W = strip.clientWidth, H = strip.clientHeight;
    const skyH = currentSkyH(H);
    const r = Math.min(devicePixelRatio || 1, 2);
    if (sky.width !== Math.round(W * r) || sky.height !== Math.round(H * r) || lastSkyH !== skyH) sizeSky();
    const onHome = page === "home";
    const night = isNight() && onHome;
    const wx = settings.weather === "on" && onHome ? weatherNow() : null;
    const kind = (wx && wx.kind) || "";
    if (kind !== lastWxKind) {
      lastWxKind = kind;
      drops = []; splashes = []; clouds = []; bolt = null; flash = 0;
    }
    const busy = night || confetti.length || sparks.length || splashes.length || bolt || flash > 0 || (kind && kind !== "clear");
    if (!busy) {
      if (!skyBlank) { clearSky(); skyBlank = true; }
      return;
    }
    skyBlank = false;
    clearSky();

    if (skyH <= 0) return;
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, W, skyH + 3);
    ctx.clip();

    // Night sky: stars, shooting stars and moon stay strictly above the ground line
    if (night) {
      for (const s of stars) {
        s.x -= (s.sp || 2.5) * dt;
        if (s.x < 0) { s.x = W; s.y = SkyMath.starY(skyH, s.r); }
        const a = .3 + .38 * Math.sin(t / 850 + s.p);
        ctx.fillStyle = "rgba(236,232,222," + a.toFixed(2) + ")";
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
        ctx.fill();
      }
      if (!shooting && Math.random() < dt / 36) shooting = { x: W * (.15 + Math.random() * .7), y: Math.random() * skyH * .4, l: 0 };
      if (shooting) {
        shooting.l += dt * 1.2;
        const x = shooting.x + shooting.l * 360, y = shooting.y + shooting.l * 130;
        ctx.strokeStyle = "rgba(242,238,228," + Math.max(0, .6 * (1 - shooting.l)) + ")";
        ctx.lineWidth = 1.3;
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - 46, y - 16); ctx.stroke();
        if (shooting.l > 1) shooting = null;
      }
      drawMoon(W, skyH);
    }

    // Clouds / Fog / Dense Storm Clouds
    if (kind === "cloudy" || kind === "fog" || kind === "storm") {
      const wantClouds = kind === "storm" ? 5 : 4;
      while (clouds.length < wantClouds) {
        clouds.push({
          x: Math.random() * W,
          y: (kind === "fog" ? skyH * .45 : skyH * .08) + Math.random() * skyH * .32,
          w: Math.min(W * (.22 + Math.random() * .2), 80 + Math.random() * 110),
          vx: (kind === "storm" ? 13 : 5) + Math.random() * 7,
          a: kind === "storm" ? .24 : kind === "fog" ? .1 : .13,
        });
      }
      for (const c of clouds) {
        c.x += c.vx * dt;
        if (c.x - c.w > W) { c.x = -c.w; c.y = (kind === "fog" ? skyH * .45 : skyH * .08) + Math.random() * skyH * .32; }
        ctx.fillStyle = kind === "storm" ? "rgba(71,85,105," + c.a + ")" : "rgba(148,163,184," + c.a + ")";
        for (let i = 0; i < 4; i++) {
          ctx.beginPath();
          ctx.ellipse(c.x + (i - 1.5) * c.w * .22, c.y + (i % 2) * 5, c.w * .23, kind === "fog" ? 10 : 16, 0, 0, 6.29);
          ctx.fill();
        }
      }
    }

    // Randomized Rain, Harsh Storm & Snow
    const dens = Math.max(.35, W / 900);
    const want = Math.round(dens * (kind === "storm" ? 95 : kind === "rain" ? 56 : kind === "drizzle" ? 26 : kind === "snow" ? 64 : 0));
    while (drops.length < want) drops.push(makeDrop(W, skyH, kind, true));
    if (drops.length > want) drops.length = want;

    if (kind === "snow") {
      for (const d of drops) {
        d.y += d.vy * dt;
        d.x += Math.sin(t / 1000 * d.swayFreq + d.p) * d.swayAmp * dt;
        if (d.y > skyH) Object.assign(d, makeDrop(W, skyH, "snow", false));
        if (d.x < -6) d.x = W + 4;
        if (d.x > W + 6) d.x = -4;
        ctx.fillStyle = "rgba(241,248,255," + d.a.toFixed(2) + ")";
        ctx.beginPath();
        ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (want) {
      const storm = kind === "storm";
      for (const d of drops) {
        d.x += d.vx * dt;
        d.y += d.vy * dt;
        if (d.y >= skyH) {
          if (Math.random() < (storm ? .45 : .24)) {
            splashes.push({ x: d.x, r: 1, life: 1 });
          }
          Object.assign(d, makeDrop(W, skyH, kind, false));
        }
        ctx.strokeStyle = storm
          ? "rgba(186,214,255," + d.a.toFixed(2) + ")"
          : "rgba(147,197,253," + d.a.toFixed(2) + ")";
        ctx.lineWidth = d.w;
        ctx.beginPath();
        ctx.moveTo(d.x, d.y);
        ctx.lineTo(d.x - d.vx * .032, d.y - d.len);
        ctx.stroke();
      }
    }

    // Ground rain splash ripples
    for (let i = splashes.length - 1; i >= 0; i--) {
      const sp = splashes[i];
      sp.life -= dt * 3.4;
      sp.r += dt * 16;
      if (sp.life <= 0) { splashes.splice(i, 1); continue; }
      ctx.strokeStyle = "rgba(191,219,254," + (sp.life * .44).toFixed(2) + ")";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.ellipse(sp.x, skyH - 1, sp.r, sp.r * .28, 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Harsh Storm: randomized jagged branching lightning + sky flash
    if (kind === "storm") {
      if (t > nextBolt) {
        bolt = makeLightning(W, skyH);
        flash = .26;
        nextBolt = t + 4500 + Math.random() * 9500;
      }
      if (flash > 0) {
        ctx.fillStyle = "rgba(219,234,254," + flash.toFixed(2) + ")";
        ctx.fillRect(0, 0, W, skyH);
        flash = Math.max(0, flash - dt * 1.1);
      }
      if (bolt) {
        bolt.life -= dt * 2.8;
        if (bolt.life <= 0) {
          bolt = null;
        } else {
          const a = Math.min(1, bolt.life * 1.4);
          ctx.save();
          ctx.shadowColor = "#93c5fd";
          ctx.shadowBlur = 14;
          ctx.strokeStyle = "rgba(240,249,255," + a.toFixed(2) + ")";
          ctx.lineWidth = 2.4;
          ctx.lineJoin = "round";
          ctx.beginPath();
          bolt.pts.forEach((pt, idx) => idx === 0 ? ctx.moveTo(pt[0], pt[1]) : ctx.lineTo(pt[0], pt[1]));
          ctx.stroke();
          ctx.lineWidth = 1.3;
          bolt.branch.forEach((b) => {
            ctx.beginPath();
            b.forEach((pt, idx) => idx === 0 ? ctx.moveTo(pt[0], pt[1]) : ctx.lineTo(pt[0], pt[1]));
            ctx.stroke();
          });
          ctx.restore();
        }
      }
    }

    // Randomized multi-shape confetti & firework sparks
    for (let i = confetti.length - 1; i >= 0; i--) {
      const p = confetti[i];
      p.x += (p.vx + Math.sin(t / 480 + p.p) * p.sway) * dt;
      p.y += p.vy * dt;
      p.a += p.va * dt;
      if (p.y > skyH + 8) { confetti.splice(i, 1); continue; }
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.a);
      ctx.fillStyle = p.c;
      if (p.shape === 0) ctx.fillRect(-p.size, -p.size * .42, p.size * 2, p.size * .84);
      else if (p.shape === 1) { ctx.beginPath(); ctx.arc(0, 0, p.size * .55, 0, Math.PI * 2); ctx.fill(); }
      else {
        ctx.beginPath();
        ctx.moveTo(0, -p.size * .8); ctx.lineTo(p.size * .6, 0); ctx.lineTo(0, p.size * .8); ctx.lineTo(-p.size * .6, 0);
        ctx.closePath(); ctx.fill();
      }
      ctx.restore();
    }
    for (let i = sparks.length - 1; i >= 0; i--) {
      const sp = sparks[i];
      sp.x += sp.vx * dt;
      sp.y += sp.vy * dt;
      sp.vy += 42 * dt;
      sp.life -= dt * 1.4;
      if (sp.life <= 0) { sparks.splice(i, 1); continue; }
      ctx.save();
      ctx.globalAlpha = Math.max(0, sp.life);
      ctx.fillStyle = sp.c;
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, sp.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    ctx.restore();
  }
