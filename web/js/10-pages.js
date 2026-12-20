  // ---------- pages ----------
  const PAGES = ["home", "settings"];
  let page = "home";
  let lastTouch = Date.now();
  let dotsTimer = null;
  let underTimer = null;
  function showPage(p) {
    if (p === page) return;
    const from = page;
    page = p;
    clearTimeout(underTimer);
    document.querySelectorAll(".page").forEach((s) => {
      s.classList.toggle("on", s.id === "p-" + p);
      s.classList.toggle("under", from !== "home" && p !== "home" && s.id === "p-" + from);
    });
    underTimer = setTimeout(() => {
      document.querySelectorAll(".page.under").forEach((s) => s.classList.remove("under"));
    }, 400);
    if (p === "settings" && window.SettingsPage) window.SettingsPage.refresh();
    render();
    if (p !== "home") {
      const sec = document.getElementById("p-" + p);
      sec.scrollTop = 0;
      placeWrap(sec, 0);
    }
    const dots = document.getElementById("dots");
    const i = PAGES.indexOf(p);
    dots.querySelectorAll("i").forEach((d, j) => d.classList.toggle("on", j === i));
    dots.classList.toggle("on", i >= 0);
    clearTimeout(dotsTimer);
    dotsTimer = setTimeout(() => dots.classList.remove("on"), 2500);
    if (from === "home" || p === "home") babies.forEach((b) => b.poke());
  }

  // a page's text drifts too, inside the safe area
  function placeWrap(section, ms) {
    const wrap = section.querySelector(".wrap");
    const g = geo(), s = g.safe;
    const zone = { x0: s.l, x1: g.W - s.r, y0: s.t, y1: g.H - s.b - 24 };
    wrap.style.maxWidth = zone.x1 - zone.x0 - 2 * g.m + "px";
    const p = spotIn(zone, wrap.offsetWidth, wrap.offsetHeight, g.m, 0);
    // too tall for the screen (settings on a phone): it scrolls instead of drifting up and down
    const tall = wrap.offsetHeight > zone.y1 - zone.y0 - 2 * g.m;
    section.classList.toggle("tall", tall);
    if (tall) p.y = zone.y0 + g.m;
    wrap.style.transition = ms ? "transform " + ms + "ms ease-in-out" : "none";
    wrap.style.transform = "translate(" + p.x + "px," + p.y + "px)";
  }
  setInterval(() => {
    if (page !== "home") placeWrap(document.getElementById("p-" + page), DRIFT_MS);
  }, DRIFT_EVERY);
  setInterval(() => {
    // back home after a minute and a half without a touch
    if (page !== "home" && Date.now() - lastTouch > 90000) showPage("home");
  }, 5000);

  function babyIcon(color, agy) {
    const s = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    const html = miniSvg(!!agy, color);
    s.setAttribute("viewBox", html.match(/viewBox="([^"]+)"/)[1]);
    s.innerHTML = html.replace(/^<svg[^>]*>|<\/svg>$/g, "");
    s.style.setProperty("--c", color);
    return s;
  }

  function svgEl(tag, attrs, text) {
    const e = document.createElementNS("http://www.w3.org/2000/svg", tag);
    for (const k in attrs) e.setAttribute(k, attrs[k]);
    if (text != null) e.textContent = text;
    return e;
  }
