  // ---------- the sky: stars at night, the weather, confetti ----------
  // Pure sky geometry (exported so Node can test it in tests/sky.test.js):
  // stars, shooting stars and the moon stay strictly above the ground line.
  const SkyMath = (function () {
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
      for (let i = 0, n = Math.round(W * skyH / 5000); i < n; i++) {
        const size = r() * 1.1 + .3;
        out.push({ x: r() * W, y: starY(skyH, size, r), r: size, p: r() * 6.28 });
      }
      return out;
    }
    const api = { skyHeight, starY, makeStars };
    if (typeof module !== "undefined" && module.exports) module.exports = api;
    return api;
  })();

  const sky = typeof document !== "undefined" ? document.getElementById("sky") : null;
  const ctx = sky ? sky.getContext("2d") : null;
  let stars = [], drops = [], clouds = [], confetti = [], flash = 0, nextFlash = 0, shooting = null;
  let lastSkyH = -1;
  function currentSkyH(H) {
    return SkyMath.skyHeight(H, groundEl ? groundEl.offsetHeight : 0);
  }
  function sizeSky() {
    const r = Math.min(devicePixelRatio || 1, 2);
    const W = strip.clientWidth, H = strip.clientHeight;
    const skyH = currentSkyH(H);
    lastSkyH = skyH;
    sky.width = Math.round(W * r);
    sky.height = Math.round(H * r);
    ctx.setTransform(r, 0, 0, r, 0, 0);
    stars = SkyMath.makeStars(W, skyH);
  }
  function cheer() {
    cheerSound();
    babies.forEach((b) => { b.el.classList.add("r-jump"); setTimeout(() => b.el.classList.remove("r-jump"), 1300); });
    const colors = [kind().color, "#6fbf73", "#7fb6e8", "#f2c14e", "#c98fd9"];
    for (let i = 0; i < 90; i++) confetti.push({ x: Math.random() * strip.clientWidth, y: -20 - Math.random() * strip.clientHeight * .5,
      vx: (Math.random() - .5) * 40, vy: 80 + Math.random() * 120, a: Math.random() * 6, c: colors[i % colors.length] });
  }
  // A small pixel moon in tonight's real phase. It crosses the top of the
  // screen from right to left between 23:00 and 07:00.
  function moonPhase() {
    const days = (Date.now() - Date.UTC(2000, 0, 6, 18, 14)) / 86400000;
    return (days % 29.530588) / 29.530588;   // 0 new, .5 full
  }
  let moonAt = null;
  function drawMoon(W, H) {
    const d = new Date();
    const hours = (d.getHours() + 1) % 24 + d.getMinutes() / 60;   // 23:00 is 0
    const along = Math.min(1, hours / 8);
    const R = Math.max(7, H * .06);
    // it crosses the top of the strip
    const tx = W - R * 2 - (W - R * 4) * along;
    const ty = R * 1.5 + R * Math.sin(Math.PI * along);
    if (!moonAt) moonAt = { x: tx, y: ty };
    moonAt.x += (tx - moonAt.x) * .02;
    moonAt.y += (ty - moonAt.y) * .02;
    const mx = moonAt.x, my = moonAt.y;
    const p = moonPhase();
    // the lit side is a half disc; the shadow line is half an ellipse that
    // is flat at half moon and round at new and full moon
    const k = Math.cos(2 * Math.PI * p);
    const right = p < .5;              // a growing moon is lit on the right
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
    if (t < lastFrame) lastFrame = t - 40;
    if (t - lastFrame < 40) return;      // about 25 frames a second is plenty
    const dt = Math.min(.1, (t - lastFrame) / 1000);
    lastFrame = t;
    const W = strip.clientWidth, H = strip.clientHeight;
    const skyH = currentSkyH(H);
    const r = Math.min(devicePixelRatio || 1, 2);
    if (sky.width !== Math.round(W * r) || sky.height !== Math.round(H * r) || lastSkyH !== skyH) sizeSky();
    const onHome = page === "home";
    const night = isNight() && onHome;
    const wx = settings.weather === "on" && onHome ? weatherNow() : null;
    const kind = wx && wx.kind;
    const busy = night || confetti.length || (kind && kind !== "clear");
    if (!busy) {                          // nothing to draw: leave the canvas alone
      if (!skyBlank) { clearSky(); skyBlank = true; }
      return;
    }
    skyBlank = false;
    clearSky();

    if (night && skyH > 0) {
      // Clip the night sky above the ground line so stars, shooting stars and
      // the moon never appear underneath the agents' feet.
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, W, skyH);
      ctx.clip();
      // stars drift slowly to the left, so none stays on one spot
      for (const s of stars) {
        s.x -= 3 * dt;
        if (s.x < 0) { s.x = W; s.y = SkyMath.starY(skyH, s.r); }
        const a = (.35 + .3 * Math.sin(t / 900 + s.p));
        ctx.fillStyle = "rgba(232,228,220," + a + ")";
        ctx.fillRect(s.x, s.y, s.r, s.r);
      }
      if (!shooting && Math.random() < dt / 40) shooting = { x: Math.random() * W, y: Math.random() * skyH * .4, l: 0 };
      if (shooting) {
        shooting.l += dt;
        const x = shooting.x + shooting.l * 400, y = shooting.y + shooting.l * 160;
        ctx.strokeStyle = "rgba(232,228,220," + (.5 * (1 - shooting.l)) + ")";
        ctx.lineWidth = 1.2;
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - 50, y - 20); ctx.stroke();
        if (shooting.l > 1) shooting = null;
      }
      drawMoon(W, skyH);
      ctx.restore();
    }

    // the counts are for a whole screen; the strip is a slice of one
    const dens = Math.max(.3, W * H / 967600);
    const want = Math.round(dens * (kind === "rain" || kind === "storm" ? 70 : kind === "drizzle" ? 25 : kind === "snow" ? 55 : 0));
    while (drops.length < want) drops.push({ x: Math.random() * W, y: Math.random() * H, s: .6 + Math.random() * .6, p: Math.random() * 6 });
    if (drops.length > want) drops.length = want;
    if (kind === "snow") {
      ctx.fillStyle = "rgba(235,235,245," + .55 + ")";
      for (const d of drops) {
        d.y += 30 * d.s * dt; d.x += Math.sin(t / 1200 + d.p) * 12 * dt;
        if (d.y > H) { d.y = -4; d.x = Math.random() * W; }
        ctx.fillRect(d.x, d.y, 2.4 * d.s + 1, 2.4 * d.s + 1);
      }
    } else if (want) {
      ctx.strokeStyle = "rgba(140,170,210," + .35 + ")";
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (const d of drops) {
        d.y += 420 * d.s * dt; d.x -= 60 * d.s * dt;
        if (d.y > H) { d.y = -10; d.x = Math.random() * (W + 60); }
        ctx.moveTo(d.x, d.y); ctx.lineTo(d.x + 3, d.y - 14 * d.s);
      }
      ctx.stroke();
    }
    if (kind === "storm") {
      if (t > nextFlash) { flash = .14; nextFlash = t + 15000 + Math.random() * 25000; }
      if (flash > 0) { ctx.fillStyle = "rgba(220,225,255," + flash + ")"; ctx.fillRect(0, 0, W, H); flash -= dt * .5; }
    }
    if (kind === "cloudy" || kind === "fog" || kind === "storm") {
      if (!clouds.length) for (let i = 0; i < 3; i++) clouds.push({ x: Math.random() * W, y: H * (.05 + Math.random() * .3), w: Math.min(W * (.25 + Math.random() * .2), H * (1 + Math.random() * .6)) });
      ctx.fillStyle = kind === "fog" ? "rgba(150,150,160," + .08 + ")" : "rgba(120,120,135," + .12 + ")";
      for (const c of clouds) {
        c.x += 6 * dt;
        if (c.x - c.w > W) c.x = -c.w;
        const y = kind === "fog" ? c.y + H * .4 : c.y;
        for (let i = 0; i < 4; i++) {
          ctx.beginPath();
          ctx.ellipse(c.x + (i - 1.5) * c.w * .22, y + (i % 2) * c.w * .05, c.w * .2, c.w * (kind === "fog" ? .06 : .12), 0, 0, 6.29);
          ctx.fill();
        }
      }
    } else clouds = [];

    if (confetti.length) {
      for (const p of confetti) {
        p.x += p.vx * dt; p.y += p.vy * dt; p.a += dt * 5;
        ctx.fillStyle = p.c;
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.a); ctx.fillRect(-4, -2, 8, 4); ctx.restore();
      }
      confetti = confetti.filter((p) => p.y < H + 20);
    }
  }

