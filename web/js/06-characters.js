  // ---------- the characters ----------
  // Each is drawn on the same grid as the first one (see the svg viewBox):
  // eyes centred at (5.5, 4) and (10.5, 4), head top near y 1, feet at y 10,
  // so hats, props, the scarf and the close-up fit every one of them.
  const R = (x, y, w, h, cls, fill, extra) =>
    '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '"' +
    (cls ? ' class="' + cls + '"' : "") + (fill ? ' fill="' + fill + '"' : "") + (extra || "") + "/>";
  const METAL = "#b9c4d3", HUB = "#7d8899", DARK = "#2b2e35", SCREEN = "#0f1720", PINK = "#f29bb0";
  // the knock and the wave look for arms; a character without them gets
  // invisible ones in the right place
  const NO_ARMS = R(0, 4, 2, 2, "armL", null, ' opacity="0"') + R(14, 4, 2, 2, "armR", null, ' opacity="0"');
  const ROBOT_EYES = [[4.8, 2.8, 1.4, 2.4], [9.8, 2.8, 1.4, 2.4]];
  const KINDS = {
    pip: {
      name: "Pip", color: "#c3b1f5", hue: 258, robot: true, eyes: ROBOT_EYES,
      art: '<g class="legA">' + R(2.6, 7.8, 3.2, 2.2, "", DARK, ' rx="1"') + R(3.7, 8.5, 1, .8, "", HUB) + "</g>" +
        '<g class="legB">' + R(10.2, 7.8, 3.2, 2.2, "", DARK, ' rx="1"') + R(11.3, 8.5, 1, .8, "", HUB) + "</g>" +
        R(4, 1, 8, 1, "body") + R(3, 2, 10, 1, "body") + R(2, 3, 12, 4.4, "body") + R(3, 7.4, 10, .6, "body") +
        R(3.2, 2.4, 9.6, 4.6, "", SCREEN, ' rx=".5"') + R(3.8, 6.1, .8, .4, "", PINK) + R(11.4, 6.1, .8, .4, "", PINK) +
        // the lift in front: it pops up to wave
        '<g class="armL lift">' + R(4, 6.6, .9, 1.6, "", METAL) + R(11.1, 6.6, .9, 1.6, "", METAL) + R(3, 7.6, 10, .8, "", METAL, ' rx=".3"') + "</g>" +
        R(14, 4, 2, 2, "armR", null, ' opacity="0"'),
    },
    pocket: {
      name: "Pocket bot", color: "#86b8f0", hue: 213, robot: true, eyes: ROBOT_EYES,
      art: R(7.6, -1.2, .8, 2.4, "", METAL) + R(7.1, -2.4, 1.8, 1.4, "bulb", null, ' rx=".3"') +
        '<g class="legA">' + R(4.6, 7.6, 1.6, 2, "", METAL) + R(4, 9.4, 2.8, .6, "", HUB) + "</g>" +
        '<g class="legB">' + R(9.8, 7.6, 1.6, 2, "", METAL) + R(9.2, 9.4, 2.8, .6, "", HUB) + "</g>" +
        R(3, 1, 10, 1, "body") + R(2, 2, 12, 5.4, "body") + R(3, 7.4, 10, .8, "body") +
        R(3.2, 2.2, 9.6, 4.8, "", SCREEN, ' rx=".4"') + NO_ARMS,
    },
    trundle: {
      name: "Trundle", color: "#8ee0c0", hue: 157, robot: true, eyes: ROBOT_EYES,
      art: R(7.4, 6.6, 1.2, 1.2, "", METAL) +
        R(3, 7.4, 10, .6, "body") + R(2, 8, 12, 1, "body") + R(5, 8.1, 6, .6, "body2") +
        R(5.4, 8.2, .4, .4, "", "#7be08a") + R(6.2, 8.2, .4, .4, "", "#f5ce5a") +
        R(1, 8.8, 14, 1.5, "", DARK, ' rx=".6"') +
        '<g class="tA" fill="' + HUB + '">' + [2, 4.5, 7, 9.5, 12].map((x) => R(x, 9.9, 1, .4)).join("") + "</g>" +
        '<g class="tB" fill="' + HUB + '">' + [3.25, 5.75, 8.25, 10.75, 13.25].map((x) => R(x, 9.9, 1, .4)).join("") + "</g>" +
        R(2.3, 9.1, 1.6, .8, "", HUB, ' rx=".3"') + R(12.1, 9.1, 1.6, .8, "", HUB, ' rx=".3"') +
        R(3.5, .8, 9, .8, "body") + R(3, 1.6, 10, 4.8, "body") + R(3.5, 6.4, 9, .5, "body2") +
        R(3.7, 1.8, 8.6, 4.4, "", SCREEN, ' rx=".4"') + NO_ARMS,
    },
    loaf: {
      name: "Loaf", color: "#6fd3e0", hue: 187, eyes: [[5, 3, 1, 2], [10, 3, 1, 2]],
      art: '<g class="tail">' + R(14, 4.6, 1, 3, "body2") + R(15, 2.4, 1, 3, "body2") + R(14.6, 1.8, 1, .8, "body2") + "</g>" +
        R(4, 8, 2, 2, "body2 legA") + R(10, 8, 2, 2, "body2 legB") +
        R(3, -1, 1, 1, "body") + R(3, 0, 2, 1, "body") + R(12, -1, 1, 1, "body") + R(11, 0, 2, 1, "body") +
        R(3, 1, 10, 1, "body") + R(2, 2, 12, 6, "body") + R(3, 8, 10, .4, "body") +
        R(3.4, .1, .8, .8, "", PINK) + R(11.8, .1, .8, .8, "", PINK) + R(7.6, 4.7, .8, .5, "", PINK) +
        R(.4, 5, 1.8, .3, "", "#e8e4dc", ' opacity=".55"') + R(13.8, 5, 1.8, .3, "", "#e8e4dc", ' opacity=".55"') + NO_ARMS,
    },
  };
  // the new ones are built from stacked pieces: an outline on each piece would
  // draw lines across the body, so Outline leaves them as they are
  const pieces = (art) => art.replaceAll('class="body', 'class="piece body');
  Object.values(KINDS).forEach((k) => { k.art = pieces(k.art); });
  const DEFAULT_KIND = "pip";
  function kindKey() { return KINDS[settings.pet] ? settings.pet : DEFAULT_KIND; }
  function kind(k) { return KINDS[k || settings.pet] || KINDS[DEFAULT_KIND]; }
  function kindClass() {
    const k = kind();
    return "k-" + kindKey() + (k.robot ? " robot" : "") + (k.arms ? " arms" : "");
  }

  // ---------- your own character ----------
  // The Mac sends it from ~/.agent-terrarium/character.json (see the README). The
  // drawing is checked here: only shapes and plain attributes get through, so
  // a file can't put a script or a link into the page.
  const SHAPES = ["g", "rect", "path", "circle", "ellipse", "polygon"];
  const ATTRS = ["x", "y", "width", "height", "rx", "ry", "cx", "cy", "r", "d", "points",
                 "fill", "opacity", "class", "transform"];
  function cleanArt(art) {
    const doc = new DOMParser().parseFromString('<svg xmlns="http://www.w3.org/2000/svg">' + art + "</svg>", "image/svg+xml");
    if (doc.querySelector("parsererror")) return "";
    const esc = (v) => v.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
    const ok = (name, v) =>
      name === "class" ? /^[\w -]*$/.test(v) :
      name === "fill" ? /^(#[0-9a-f]{3,8}|none|currentColor|[a-z]+)$/i.test(v) :
      name === "transform" ? /^[a-z0-9\s(),.-]*$/i.test(v) :
      name === "d" || name === "points" ? /^[a-z0-9\s,.-]*$/i.test(v) :
      /^-?[0-9.]+$/.test(v);
    const walk = (el) => {
      let out = "";
      for (const c of el.children) {
        const tag = c.localName;
        if (!SHAPES.includes(tag)) continue;
        let a = "";
        for (const at of c.attributes) if (ATTRS.includes(at.name) && ok(at.name, at.value)) a += " " + at.name + '="' + esc(at.value) + '"';
        out += "<" + tag + a + ">" + walk(c) + "</" + tag + ">";
      }
      return out;
    };
    return walk(doc.documentElement);
  }
  function hueOf(hex) {
    const m = /^#([0-9a-f]{6})$/i.exec(hex || "");
    if (!m) return 0;
    const [r, g, b] = [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16) / 255);
    const max = Math.max(r, g, b), d = max - Math.min(r, g, b);
    if (!d) return 0;
    const h = max === r ? (g - b) / d : max === g ? 2 + (b - r) / d : 4 + (r - g) / d;
    return Math.round((h * 60 + 360) % 360);
  }
  // two eyes of four plain numbers each; they go into SVG markup, so nothing else gets in
  function cleanEyes(eyes) {
    const ok = Array.isArray(eyes) && eyes.length === 2 && eyes.every((e) =>
      Array.isArray(e) && e.length === 4 && e.every((n) => typeof n === "number" && Number.isFinite(n)));
    return ok ? eyes.map((e) => e.slice()) : [[5, 3, 1, 2], [10, 3, 1, 2]];
  }
  let customText = null;
  function setCustom(c) {
    const text = c ? JSON.stringify(c) : "";
    if (text === customText) return false;
    customText = text;
    try { if (text) localStorage.setItem("terrarium-character", text); else localStorage.removeItem("terrarium-character"); } catch (e) {}
    const art = c && cleanArt(c.art);
    if (art) {
      const color = /^#[0-9a-f]{6}$/i.test(c.color || "") ? c.color : "#e8c468";
      KINDS.custom = {
        name: c.name, color, hue: hueOf(color), robot: !!c.robot, arms: !!c.arms || art.includes("armL"), solid: !!c.solid,
        eyes: cleanEyes(c.eyes),
        art: (c.solid ? art : pieces(art)) +
          (art.includes("armL") ? "" : NO_ARMS),
      };
    } else delete KINDS.custom;
    return true;
  }
  // Sunglasses geometry centred directly on the character's two eyes.
  function sunLayout(eyes) {
    const [lx, ly, lw, lh] = eyes[0], [rx, ry, rw, rh] = eyes[1];
    const lcx = lx + lw / 2, lcy = ly + lh / 2;
    const rcx = rx + rw / 2, rcy = ry + rh / 2;
    const cy = (lcy + rcy) / 2;
    const span = Math.abs(rcx - lcx);
    const lensW = Math.min(Math.max(Math.max(lw, rw) + 1.8, 3.2), Math.max(1.6, span - 1.4));
    const lensH = Math.max(Math.max(lh, rh) + .4, 2.7);
    const left = lcx <= rcx ? lcx : rcx;
    const right = lcx <= rcx ? rcx : lcx;
    const lx0 = left - lensW / 2, rx0 = right - lensW / 2, y0 = cy - lensH / 2;
    const bx = lx0 + lensW, bw = Math.max(.2, rx0 - bx);
    const gw = +(lensW * .28).toFixed(2);
    return {
      L: { x: +lx0.toFixed(2), y: +y0.toFixed(2), width: +lensW.toFixed(2), height: +lensH.toFixed(2) },
      R: { x: +rx0.toFixed(2), y: +y0.toFixed(2), width: +lensW.toFixed(2), height: +lensH.toFixed(2) },
      B: { x: +bx.toFixed(2), y: +(y0 + lensH * .24).toFixed(2), width: +bw.toFixed(2), height: .45 },
      GL: { x: +(lx0 + .4).toFixed(2), y: +(y0 + .35).toFixed(2), width: gw, height: .32 },
      GR: { x: +(rx0 + .4).toFixed(2), y: +(y0 + .35).toFixed(2), width: gw, height: .32 },
    };
  }
  function setRect(el, attrs) {
    if (!el) return;
    el.setAttribute("x", attrs.x);
    el.setAttribute("y", attrs.y);
    el.setAttribute("width", attrs.width);
    el.setAttribute("height", attrs.height);
  }
  // put the chosen character into a baby
  function setArt(root) {
    const k = kind();
    root.querySelector(".art").innerHTML = k.art;
    ["L", "R"].forEach((side, i) => {
      const [x, y, w, h] = k.eyes[i];
      const e = root.querySelector(".eye" + side + " .eye"), sh = root.querySelector(".eye" + side + " .shine");
      e.setAttribute("x", x); e.setAttribute("y", y); e.setAttribute("width", w); e.setAttribute("height", h);
      if (k.robot) e.setAttribute("rx", ".35"); else e.removeAttribute("rx");
      sh.setAttribute("x", x + .15); sh.setAttribute("y", y + .2);
    });
    const sun = sunLayout(k.eyes);
    setRect(root.querySelector(".sunL"), sun.L);
    setRect(root.querySelector(".sunR"), sun.R);
    setRect(root.querySelector(".sunB"), sun.B);
    setRect(root.querySelector(".sunGL"), sun.GL);
    setRect(root.querySelector(".sunGR"), sun.GR);
  }
  // a small one: helpers and the Agents widget
  function eyeRects(k) {
    return k.eyes.map(([x, y, w, h]) => R(x, y, w, h, "eye", null,
      ' style="fill:' + (k.robot ? "#8ff0ff" : "#000") + '"' + (k.robot ? ' rx=".35"' : ""))).join("");
  }
  const MINI_UMBRELLA = '<g class="prop p-umbrella">' +
    R(14.6, -.6, .5, 5.2, "", "#cfcac2") +
    R(9.6, -1.6, 10, 1, "", "#7f6fd0") +
    R(11, -2.4, 7.2, .8, "", "#7f6fd0") +
    R(14.6, -3, .5, .6, "", "#cfcac2") +
    "</g>";
  function miniSvg() {
    const k = kind();
    return '<svg viewBox="-1 -3 18 14"><g class="m">' + k.art + eyeRects(k) + MINI_UMBRELLA + "</g></svg>";
  }
  // the last character the Mac sent, so it shows before the Mac answers
  try { const t = localStorage.getItem("terrarium-character"); if (t) setCustom(JSON.parse(t)); } catch (e) {}
  document.documentElement.style.setProperty("--accent", kind().color);
  // a new character chosen: redraw every baby and helper now
  function applyKind() {
    // buttons, the session line and the like take the character's colour
    document.documentElement.style.setProperty("--accent", kind().color);
    babies.forEach((b) => {
      setArt(b.pet);
      applyStyle(b.el);
      b.setColor();
      b.minis.querySelectorAll(".mini").forEach((m) => {
        const delay = m.querySelector(".m").style.animationDelay;
        m.innerHTML = miniSvg();
        m.querySelector(".m").style.animationDelay = delay;
        applyStyle(m);
        if (typeof syncMiniClass === "function") syncMiniClass(m);
      });
    });
  }

  function applyStyle(root) {
    // soft corners need an attribute, not CSS, to work everywhere
    // only a character drawn as one block gets them; the others are built
    // from stacked pieces, which rounded corners would split apart
    const round = settings.style === "soft" && !!kind().solid;
    root.querySelectorAll(".body").forEach((r) => {
      if (round) r.setAttribute("rx", ".45"); else r.removeAttribute("rx");
    });
  }

