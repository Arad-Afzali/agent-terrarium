  // ---------- the 1B Chibi Vinyl characters (Claude Pip-C & Antigravity Lumi-A) ----------
  // ViewBox "-6 -22 132 150": ground line sits at exactly 13/15 down (-22 + 130 = y 108),
  // matching StripMath.standY() so Claude's boot soles rest directly on #ground while
  // Antigravity levitates cleanly above its glowing hover shadow on y 108.
  const VINYL_EYES = [[44.2, 40.4, 7.6, 10.2], [68.2, 40.4, 7.6, 10.2]];
  const ROBOT_EYES = VINYL_EYES;
  let uidSeq = 0;

  function parseColorHsl(color) {
    const hm = /^hsl\(\s*([0-9.]+)\s*,\s*([0-9.]+)%\s*,\s*([0-9.]+)%\s*\)$/i.exec(color || "");
    if (hm) return { h: +hm[1], s: +hm[2], l: +hm[3] };
    const m = /^#([0-9a-f]{6})$/i.exec(color || "");
    if (!m) return { h: 18, s: 75, l: 64 };
    const [r, g, b] = [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16) / 255);
    const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
    const l = (max + min) / 2;
    let h = 0, s = 0;
    if (d) {
      s = d / (1 - Math.abs(2 * l - 1));
      h = max === r ? ((g - b) / d + (g < b ? 6 : 0)) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
      h *= 60;
    }
    return { h: Math.round(h), s: Math.round(s * 100), l: Math.round(l * 100) };
  }
  const hslStr = (h, s, l) =>
    "hsl(" + ((Math.round(h) % 360) + 360) % 360 + ", " + Math.max(0, Math.min(100, Math.round(s))) + "%, " + Math.max(4, Math.min(97, Math.round(l))) + "%)";

  function vinylPalette(color, agy) {
    const c = parseColorHsl(color || (agy ? "#688bff" : "#e8845c"));
    const hi = hslStr(c.h, Math.min(96, c.s + 14), Math.min(89, c.l + 22));
    const main = color || hslStr(c.h, c.s, c.l);
    const lo = hslStr(c.h, Math.min(88, c.s + 4), Math.max(24, c.l - 28));
    if (agy) {
      const glowH = c.h >= 210 && c.h <= 255 ? 186 : c.h >= 260 && c.h <= 325 ? 292 : c.h;
      const glow = hslStr(glowH, 96, 68);
      const eye = hslStr(glowH, 95, 95);
      return { hi, main, lo, eye, glow, cheek: "#f472b6" };
    }
    const glow = hslStr(c.h >= 0 && c.h <= 35 ? 42 : c.h, 94, 62);
    const eye = hslStr(c.h >= 0 && c.h <= 45 ? 40 : c.h, 92, 95);
    return { hi, main, lo, eye, glow, cheek: "#ff8896" };
  }

  function umbrellaParts(agy) {
    const ax = agy ? 22 : 23;
    const ay = agy ? 71 : 75;
    const by = -72;
    const col = agy ? "#38bdf8" : "#8b7cf6";
    const dark = agy ? "#0284c7" : "#6d5ce0";
    const hi = agy ? "#bae6fd" : "#d8ccff";
    const back =
      '<g transform="translate(' + ax + "," + ay + ') rotate(18)">' +
        '<g class="umb-sway">' +
          '<line x1="0" y1="3" x2="0" y2="' + (by - 21) + '" stroke="#d4dce6" stroke-width="2.6" stroke-linecap="round"/>' +
          '<rect x="-2.2" y="' + (by + 1) + '" width="4.4" height="3.2" rx="1.2" fill="#94a3b8"/>' +
          '<path d="M -42 ' + by + " A 42 17.5 0 0 1 42 " + by +
            " Q 31.5 " + (by - 5) + ", 21 " + by +
            " Q 10.5 " + (by - 5) + ", 0 " + by +
            " Q -10.5 " + (by - 5) + ", -21 " + by +
            " Q -31.5 " + (by - 5) + ", -42 " + by + ' Z" fill="' + col + '" stroke="' + dark + '" stroke-width="1" stroke-linejoin="round"/>' +
          '<path d="M 0 ' + (by - 17.5) + " Q -13.5 " + (by - 11.5) + ", -21 " + by + '" fill="none" stroke="' + dark + '" stroke-width="1.1" opacity=".55"/>' +
          '<path d="M 0 ' + (by - 17.5) + " Q 13.5 " + (by - 11.5) + ", 21 " + by + '" fill="none" stroke="' + dark + '" stroke-width="1.1" opacity=".55"/>' +
          '<line x1="0" y1="' + (by - 17.5) + '" x2="0" y2="' + by + '" stroke="' + dark + '" stroke-width="1" opacity=".45"/>' +
          '<path d="M -29 ' + (by - 6) + " A 35 13.5 0 0 1 -3 " + (by - 15) + '" fill="none" stroke="' + hi + '" stroke-width="2.2" stroke-linecap="round" opacity=".82"/>' +
          '<circle cx="0" cy="' + (by - 18) + '" r="2.2" fill="#e2e8f0"/>' +
        "</g>" +
      "</g>";
    const grip =
      '<g transform="translate(' + ax + "," + ay + ') rotate(18)">' +
        '<g class="umb-sway">' +
          '<line x1="0" y1="2" x2="0" y2="8.5" stroke="#94a3b8" stroke-width="2.7" stroke-linecap="round"/>' +
          '<path d="M 0 8 C 0 13.5, 6.5 13.5, 6.5 9.2" fill="none" stroke="#cbd5e1" stroke-width="2.6" stroke-linecap="round"/>' +
        "</g>" +
      "</g>";
    return { back, grip };
  }

  function buildVinylDefs(uid, p, agy) {
    return (
      '<radialGradient id="' + uid + '-h" cx="35%" cy="22%" r="76%">' +
        '<stop offset="0%" stop-color="' + p.hi + '"/>' +
        '<stop offset="50%" stop-color="' + p.main + '"/>' +
        '<stop offset="100%" stop-color="' + p.lo + '"/>' +
      "</radialGradient>" +
      '<radialGradient id="' + uid + '-t" cx="38%" cy="24%" r="74%">' +
        '<stop offset="0%" stop-color="' + p.main + '"/>' +
        '<stop offset="100%" stop-color="' + p.lo + '"/>' +
      "</radialGradient>" +
      '<radialGradient id="' + uid + '-eg" cx="50%" cy="50%" r="50%">' +
        '<stop offset="0%" stop-color="' + p.glow + '" stop-opacity="' + (agy ? ".54" : ".48") + '"/>' +
        '<stop offset="100%" stop-color="' + p.glow + '" stop-opacity="0"/>' +
      "</radialGradient>" +
      (agy
        ? '<radialGradient id="' + uid + '-sh" cx="50%" cy="50%" r="50%">' +
            '<stop offset="0%" stop-color="' + p.glow + '" stop-opacity=".62"/>' +
            '<stop offset="100%" stop-color="' + p.glow + '" stop-opacity="0"/>' +
          "</radialGradient>"
        : "")
    );
  }

  function buildClaudeArt(uid, p) {
    return (
      '<g class="legA">' +
        '<rect x="39" y="92" width="15" height="16" rx="7" fill="' + p.lo + '"/>' +
        '<ellipse cx="44.5" cy="102" rx="4" ry="2" fill="' + p.hi + '" opacity=".28"/>' +
      "</g>" +
      '<g class="legB">' +
        '<rect x="66" y="92" width="15" height="16" rx="7" fill="' + p.lo + '"/>' +
        '<ellipse cx="71.5" cy="102" rx="4" ry="2" fill="' + p.hi + '" opacity=".28"/>' +
      "</g>" +
      '<g class="armL"><rect class="armL-shape" x="22" y="69" width="13.5" height="22" rx="6.8" fill="url(#' + uid + '-h)"/></g>' +
      '<g class="armR"><rect class="armR-shape" x="84.5" y="69" width="13.5" height="22" rx="6.8" fill="url(#' + uid + '-h)"/></g>' +
      '<g class="torso">' +
        '<rect x="36" y="67" width="48" height="30" rx="14" fill="url(#' + uid + '-t)"/>' +
        '<ellipse cx="60" cy="82" rx="12" ry="6.5" fill="' + p.hi + '" opacity=".24"/>' +
      "</g>" +
      '<ellipse cx="60" cy="68" rx="22" ry="4.8" fill="#000" opacity=".34"/>' +
      '<g class="head">' +
        '<rect x="22" y="20" width="76" height="51" rx="25" fill="url(#' + uid + '-h)"/>' +
        '<ellipse cx="48" cy="28" rx="17" ry="4.5" fill="#fff" opacity=".3"/>' +
        '<rect x="30" y="31" width="60" height="31" rx="15" fill="#080b13" stroke="rgba(255,255,255,.16)" stroke-width="1.2"/>' +
        '<path d="M38 36 Q60 32 82 36" fill="none" stroke="#fff" stroke-width="1.9" stroke-linecap="round" opacity=".2"/>' +
        '<ellipse class="cheek" cx="39" cy="53" rx="4" ry="2" fill="' + p.cheek + '" opacity=".48"/>' +
        '<ellipse class="cheek" cx="81" cy="53" rx="4" ry="2" fill="' + p.cheek + '" opacity=".48"/>' +
      "</g>"
    );
  }

  function buildAgyArt(uid, p) {
    return (
      '<path class="agy-star" d="M60 4 L62 9.2 L67.2 11.2 L62 13.2 L60 18.4 L58 13.2 L52.8 11.2 L58 9.2 Z" fill="' + p.glow + '"/>' +
      '<g class="thruster">' +
        '<path d="M51 90 L60 101 L69 90 Z" fill="' + p.glow + '" opacity=".65"/>' +
        '<path d="M55 90 L60 96.5 L65 90 Z" fill="#fff" opacity=".88"/>' +
      "</g>" +
      '<g class="armL"><rect class="armL-shape" x="20" y="66" width="11.5" height="19" rx="5.8" fill="url(#' + uid + '-h)"/></g>' +
      '<g class="armR"><rect class="armR-shape" x="88.5" y="66" width="11.5" height="19" rx="5.8" fill="url(#' + uid + '-h)"/></g>' +
      '<path d="M40 64 L80 64 C79 81, 70 91, 60 91 C50 91, 41 81, 40 64 Z" fill="url(#' + uid + '-t)"/>' +
      '<ellipse cx="60" cy="65" rx="22" ry="4.2" fill="none" stroke="' + p.glow + '" stroke-width="2.2" opacity=".86"/>' +
      '<g class="head">' +
        '<rect x="23" y="18" width="74" height="48" rx="24" fill="url(#' + uid + '-h)"/>' +
        '<ellipse cx="48" cy="25" rx="16" ry="4.2" fill="#fff" opacity=".32"/>' +
        '<rect x="31" y="28" width="58" height="29" rx="14.5" fill="#060a16" stroke="' + p.glow + '" stroke-opacity=".46" stroke-width="1.2"/>' +
        '<path d="M39 32.5 Q60 29 81 32.5" fill="none" stroke="#fff" stroke-width="1.8" stroke-linecap="round" opacity=".22"/>' +
      "</g>"
    );
  }

  function buildFloorShadow(uid, p, agy) {
    if (agy) {
      return (
        '<ellipse class="agy-shadow" cx="60" cy="108" rx="25" ry="4.2" fill="url(#' + uid + '-sh)"/>' +
        '<ellipse class="agy-shadow" cx="60" cy="108" rx="14" ry="2.2" fill="none" stroke="' + p.glow + '" stroke-width="1.1" opacity=".52"/>'
      );
    }
    return '<ellipse class="ground-shadow" cx="60" cy="108" rx="28" ry="3.8" fill="#000" opacity=".65"/>';
  }

  const KINDS = {
    pip: {
      name: "Pip-C & Lumi-A",
      color: "#e8845c",
      agyColor: "#688bff",
      hue: 18,
      vinyl: true,
      arms: true,
      eyes: VINYL_EYES,
    },
  };
  const DEFAULT_KIND = "pip";
  function kindKey() { return KINDS[settings.pet] ? settings.pet : DEFAULT_KIND; }
  function kind(k) { return KINDS[k || settings.pet] || KINDS[DEFAULT_KIND]; }
  function isCustomActive() { return kindKey() === "custom" && !!KINDS.custom; }
  function kindClass(agy) {
    if (isCustomActive()) {
      const k = KINDS.custom;
      return "k-custom" + (k.robot ? " robot" : "") + (k.arms ? " arms" : "") + (agy ? " agy" : "");
    }
    return "k-vinyl arms " + (agy ? "agy" : "claude");
  }

  // ---------- your own character (optional ~/.agent-terrarium/character.json) ----------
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
        art: art + (art.includes("armL") ? "" : '<rect x="0" y="4" width="2" height="2" class="armL" opacity="0"/><rect x="14" y="4" width="2" height="2" class="armR" opacity="0"/>'),
      };
    } else delete KINDS.custom;
    return true;
  }

  // Sunglasses geometry centred directly on the character's two eyes (works for both 1B 120-unit and legacy 16-unit custom art).
  function sunLayout(eyes) {
    const [lx, ly, lw, lh] = eyes[0], [rx, ry, rw, rh] = eyes[1];
    const lcx = lx + lw / 2, lcy = ly + lh / 2;
    const rcx = rx + rw / 2, rcy = ry + rh / 2;
    const cy = (lcy + rcy) / 2;
    const span = Math.abs(rcx - lcx);
    const s = span > 12 ? span / 6 : 1;
    const lensW = Math.min(Math.max(Math.max(lw, rw) + (s > 1 ? 2.6 : 1.8) * s, 3.2 * s), Math.max(1.6 * s, span - 1.4 * s));
    const lensH = Math.max(Math.max(lh, rh) + (s > 1 ? .85 : .4) * s, 2.7 * s);
    const left = lcx <= rcx ? lcx : rcx;
    const right = lcx <= rcx ? rcx : lcx;
    const lx0 = left - lensW / 2, rx0 = right - lensW / 2, y0 = cy - lensH / 2;
    const bx = lx0 + lensW, bw = Math.max(.2 * s, rx0 - bx);
    const gw = +(lensW * .28).toFixed(2);
    return {
      L: { x: +lx0.toFixed(2), y: +y0.toFixed(2), width: +lensW.toFixed(2), height: +lensH.toFixed(2) },
      R: { x: +rx0.toFixed(2), y: +y0.toFixed(2), width: +lensW.toFixed(2), height: +lensH.toFixed(2) },
      B: { x: +bx.toFixed(2), y: +(y0 + lensH * .24).toFixed(2), width: +bw.toFixed(2), height: +(.45 * s).toFixed(2) },
      GL: { x: +(lx0 + .4 * s).toFixed(2), y: +(y0 + .35 * s).toFixed(2), width: gw, height: +(.32 * s).toFixed(2) },
      GR: { x: +(rx0 + .4 * s).toFixed(2), y: +(y0 + .35 * s).toFixed(2), width: gw, height: +(.32 * s).toFixed(2) },
    };
  }
  function setRect(el, attrs) {
    if (!el) return;
    el.setAttribute("x", attrs.x);
    el.setAttribute("y", attrs.y);
    el.setAttribute("width", attrs.width);
    el.setAttribute("height", attrs.height);
  }

  // Put the 1B Chibi Vinyl character (or optional custom character) into a pet DOM root.
  function setArt(root, agy, color) {
    const svg = root.querySelector("svg");
    const defs = root.querySelector(".art-defs");
    const shadow = root.querySelector(".floor-shadow");
    const artEl = root.querySelector(".art");
    const umbBack = root.querySelector(".p-umbrella-back");
    const umbGrip = root.querySelector(".p-umbrella-grip");
    if (!root._uid) root._uid = "v" + (++uidSeq);
    const uid = root._uid;

    if (isCustomActive()) {
      const k = KINDS.custom;
      svg.setAttribute("viewBox", "-1 -3 18 15");
      if (defs) defs.innerHTML = "";
      if (shadow) shadow.innerHTML = "";
      if (umbBack) umbBack.innerHTML = "";
      if (umbGrip) umbGrip.innerHTML = "";
      artEl.innerHTML = k.art;
      ["L", "R"].forEach((side, i) => {
        const [x, y, w, h] = k.eyes[i];
        const e = root.querySelector(".eye" + side + " .eye");
        e.setAttribute("x", x); e.setAttribute("y", y); e.setAttribute("width", w); e.setAttribute("height", h);
        if (k.robot) e.setAttribute("rx", ".35"); else e.removeAttribute("rx");
      });
      const sun = sunLayout(k.eyes);
      setRect(root.querySelector(".sunL"), sun.L);
      setRect(root.querySelector(".sunR"), sun.R);
      setRect(root.querySelector(".sunB"), sun.B);
      setRect(root.querySelector(".sunGL"), sun.GL);
      setRect(root.querySelector(".sunGR"), sun.GR);
      return;
    }

    const p = vinylPalette(color || (agy ? KINDS.pip.agyColor : KINDS.pip.color), !!agy);
    svg.setAttribute("viewBox", "-6 -22 132 150");
    if (defs) defs.innerHTML = buildVinylDefs(uid, p, !!agy);
    if (shadow) shadow.innerHTML = buildFloorShadow(uid, p, !!agy);
    const umb = umbrellaParts(!!agy);
    if (umbBack) umbBack.innerHTML = umb.back;
    if (umbGrip) umbGrip.innerHTML = umb.grip;
    artEl.innerHTML = agy ? buildAgyArt(uid, p) : buildClaudeArt(uid, p);

    root.style.setProperty("--eye", p.eye);
    root.style.setProperty("--eye-glow", p.glow);
    root.style.setProperty("--c-hi", p.hi);
    root.style.setProperty("--c-lo", p.lo);

    ["L", "R"].forEach((side, i) => {
      const [x, y, w, h] = VINYL_EYES[i];
      const e = root.querySelector(".eye" + side + " .eye");
      const gl = root.querySelector(".eye" + side + " .eye-glow");
      if (e) {
        e.setAttribute("x", x); e.setAttribute("y", y); e.setAttribute("width", w); e.setAttribute("height", h);
        e.setAttribute("rx", "3.8");
      }
      if (gl) gl.setAttribute("fill", "url(#" + uid + "-eg)");
    });
    const sun = sunLayout(VINYL_EYES);
    setRect(root.querySelector(".sunL"), sun.L);
    setRect(root.querySelector(".sunR"), sun.R);
    setRect(root.querySelector(".sunB"), sun.B);
    setRect(root.querySelector(".sunGL"), sun.GL);
    setRect(root.querySelector(".sunGR"), sun.GR);
    const sunL = root.querySelector(".sunL"), sunR = root.querySelector(".sunR");
    if (sunL) sunL.setAttribute("rx", "5.5");
    if (sunR) sunR.setAttribute("rx", "5.5");
  }

  // Mini helpers and Agents widget icons:
  // - Claude helper: head + grounded boots ONLY (no body), standing flush on y = 46.
  // - Antigravity helper: floating mini head + tiny glowing thruster over y = 46 shadow.
  // - Both carry a centered behind-head mini rain umbrella when raining.
  function miniSvg(agy, color) {
    if (isCustomActive()) {
      const k = KINDS.custom;
      const eyes = k.eyes.map(([x, y, w, h]) =>
        '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" class="eye" fill="' + (k.robot ? "#8ff0ff" : "#000") + '"/>').join("");
      return '<svg viewBox="-1 -3 18 14"><g class="m">' + k.art + eyes + "</g></svg>";
    }
    const uid = "m" + (++uidSeq);
    const p = vinylPalette(color || (agy ? KINDS.pip.agyColor : KINDS.pip.color), !!agy);
    const umbCol = agy ? "#38bdf8" : "#8b7cf6";
    const umbDark = agy ? "#0284c7" : "#6d5ce0";
    const umb =
      '<g class="prop p-umbrella" transform="translate(10, 32) rotate(16)">' +
        '<line x1="0" y1="-2" x2="0" y2="-39" stroke="#d4dce6" stroke-width="1.8" stroke-linecap="round"/>' +
        '<path d="M -20 -29 A 20 8.5 0 0 1 20 -29 Q 15 -31.5, 10 -29 Q 5 -31.5, 0 -29 Q -5 -31.5, -10 -29 Q -15 -31.5, -20 -29 Z" fill="' + umbCol + '" stroke="' + umbDark + '" stroke-width=".7"/>' +
        '<circle cx="0" cy="-37.8" r="1.2" fill="#e2e8f0"/>' +
      "</g>";
    const defs =
      '<defs><radialGradient id="' + uid + '-h" cx="35%" cy="22%" r="76%">' +
        '<stop offset="0%" stop-color="' + p.hi + '"/>' +
        '<stop offset="52%" stop-color="' + p.main + '"/>' +
        '<stop offset="100%" stop-color="' + p.lo + '"/>' +
      "</radialGradient></defs>";
    if (agy) {
      return (
        '<svg viewBox="-2 -8 52 58">' + defs +
          '<ellipse class="m-shadow" cx="24" cy="46" rx="9.5" ry="2.1" fill="' + p.glow + '" opacity=".45"/>' +
          '<g class="m">' + umb +
            '<path class="thruster" d="M19 35 L24 41.5 L29 35 Z" fill="' + p.glow + '" opacity=".75"/>' +
            '<rect x="8" y="14" width="32" height="22" rx="11" fill="url(#' + uid + '-h)"/>' +
            '<ellipse cx="19" cy="18" rx="7" ry="2" fill="#fff" opacity=".3"/>' +
            '<rect x="12" y="18.5" width="24" height="13" rx="6.5" fill="#060a16" stroke="' + p.glow + '" stroke-opacity=".42" stroke-width=".9"/>' +
            '<circle cx="19.2" cy="25" r="2.2" fill="' + p.glow + '"/>' +
            '<circle cx="28.8" cy="25" r="2.2" fill="' + p.glow + '"/>' +
          "</g></svg>"
      );
    }
    return (
      '<svg viewBox="-2 -8 52 58">' + defs +
        '<ellipse cx="24" cy="46" rx="12" ry="2.4" fill="#000" opacity=".58"/>' +
        '<g class="m">' + umb +
          '<rect class="legA" x="13.5" y="38.5" width="7.5" height="7.5" rx="3.7" fill="' + p.lo + '"/>' +
          '<rect class="legB" x="27" y="38.5" width="7.5" height="7.5" rx="3.7" fill="' + p.lo + '"/>' +
          '<rect x="7" y="18" width="34" height="23" rx="11.5" fill="url(#' + uid + '-h)"/>' +
          '<ellipse cx="19" cy="22" rx="7.5" ry="2.2" fill="#fff" opacity=".28"/>' +
          '<rect x="11.5" y="22.5" width="25" height="14" rx="7" fill="#080b13"/>' +
          '<circle cx="19" cy="29.5" r="2.3" fill="' + p.eye + '"/>' +
          '<circle cx="29" cy="29.5" r="2.3" fill="' + p.eye + '"/>' +
        "</g></svg>"
    );
  }

  // the last custom character the Mac sent, so it shows before the Mac answers
  try { const t = localStorage.getItem("terrarium-character"); if (t) setCustom(JSON.parse(t)); } catch (e) {}
  document.documentElement.style.setProperty("--accent", kind().color);

  // redraw every baby and helper (e.g. after switching between default 1B and custom)
  function applyKind() {
    document.documentElement.style.setProperty("--accent", kind().color);
    babies.forEach((b) => {
      b.setColor();
      b.minis.querySelectorAll(".mini").forEach((m) => {
        const delay = m.querySelector(".m").style.animationDelay;
        const agy = isAgy(b.c);
        const col = colorFor(b.c, b.main);
        m.innerHTML = miniSvg(agy, col);
        m.querySelector(".m").style.animationDelay = delay;
        if (typeof syncMiniClass === "function") syncMiniClass(m);
      });
    });
  }

  function applyStyle() {}
