  // ---------- render: the Mac's latest news onto the page ----------
  let lastFive = null;
  let lastAgyFive = null;
  function render() {
    const now = Date.now();
    const lost = lostMac();
    const mood = data && !lost ? data.mood : "sleep";
    const usage = (data && data.usage) || {};

    if (mood !== lastMood) {
      lastMood = mood;
      moodSince = now;
      if (mood === "needs" && page !== "home") showPage("home");
    }

    // a 5-hour window reset celebrates only the provider whose window reset
    const five = usage.five_hour;
    const agyFive = data && data.antigravity && data.antigravity.five_hour;
    const claudeReset = five && lastFive != null && lastFive >= 15 && five.pct < lastFive - 10;
    const agyReset = agyFive && lastAgyFive != null && lastAgyFive >= 15 && agyFive.pct < lastAgyFive - 10;
    if (claudeReset) cheer("claude");
    if (agyReset) cheer("agy");
    if (five) lastFive = five.pct;
    if (agyFive) lastAgyFive = agyFive.pct;

    const wxStrip = settings.weather === "on" && page === "home" ? weatherNow() : null;
    if (strip) {
      strip.classList.toggle("wx-snow", !!(wxStrip && wxStrip.kind === "snow"));
      strip.classList.toggle("wx-storm", !!(wxStrip && wxStrip.kind === "storm"));
    }

    updateBabies(lost ? [] : (data && data.chats) || null);

    Terrarium.update(data, page === "home");
  }

  function isMorning(d) {
    const h = (d || new Date()).getHours();
    return h >= 7 && h < 12;
  }
  function isRainy(wx) {
    return !!(wx && (wx.kind === "rain" || wx.kind === "storm" || wx.kind === "drizzle"));
  }
  function isRainyWeather() {
    return isRainy(settings.weather === "on" ? weatherNow() : null);
  }

  // What a baby looks like right now, from its chat.
  function looksFor(b, chat) {
    const mood = b.mood;
    // an Antigravity pet worries only about Antigravity's limits, a Claude pet only about Claude's
    const agy = !!(chat && isAgy(chat.c));
    const usage = (data && (agy ? data.antigravity : data.usage)) || {};
    const five = usage.five_hour, week = usage.seven_day;
    const cls = [mood];
    let x = null;
    if (mood !== "sleep") {
      if ((five && five.pct >= 100) || (week && week.pct >= 100)) x = "sad";
      else if (five && (five.pct >= 95 || (!agy && five.pct >= 80 && forecast(five)))) x = "nervous";
      else if (mood === "working") x = "focus";
      if (mood === "done" && chat && chat.long) x = "star";
    }
    if (x) cls.push("x-" + x);

    const tool = settings.tools === "on" && mood === "working" && chat && chat.tool;
    const d = new Date();
    const wx = settings.weather === "on" ? weatherNow() : null;
    const acc = settings.acc === "on";
    const bday = data && data.birthday;
    const isBday = bday && bday === String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
    let hat = null;
    if (acc && isBday) hat = "party";
    else if (tool === "bash") hat = "hardhat";
    else if (acc && isNight()) hat = "nightcap";
    if (hat) cls.push("h-" + hat);
    // Umbrella is held in the free left hand while working tools stay in the right hand
    if (isRainy(wx)) cls.push("p-umbrella");
    if (wx && wx.kind === "storm") cls.push("storm-wind");
    if (tool === "read" || tool === "edit" || tool === "web") cls.push("p-" + tool);
    // Clear-sky sunglasses in the morning only (07:00–12:00)
    if (acc && wx && wx.day === 1 && wx.kind === "clear" && isMorning(d)) cls.push("a-sun");
    const winter = d.getMonth() === 11 || d.getMonth() <= 1;
    if (acc && (winter || (wx && wx.temp < 8))) cls.push("a-scarf");
    return cls.join(" ");
  }

  // The words on a baby's name tag: the chat's name, else its project, else how it is.
  function tagFor(b, chat) {
    const mark = chat && isAgy(chat.c) ? "✦ " : "";
    if (chat && chat.title) return mark + shortName(chat.title);
    if (chat && chat.project) return mark + chat.project;
    return mark + (captions[b.mood] || b.mood);
  }

  // ---------- the Mac's load and heat (the gauges the Mac widget will draw) ----------
  function addSvg(parent, tag, attrs) {
    return parent.appendChild(svgEl(tag, attrs));
  }
  function loadColor(p) { return p >= 85 ? "var(--red)" : p >= 60 ? "var(--amber)" : "var(--green)"; }

  // a three-quarter ring, open at the bottom, filled as far as the percent
  function makeGauge(name) {
    const box = document.createElement("div");
    box.className = "dial";
    const svg = addSvg(box, "svg", { viewBox: "0 0 100 100" });
    const arc = "M21.7 78.3 A40 40 0 1 1 78.3 78.3";
    addSvg(svg, "path", { d: arc, class: "back" });
    box.bar = addSvg(svg, "path", { d: arc, class: "bar", pathLength: 100, "stroke-dasharray": "0 100" });
    box.num = addSvg(svg, "text", { x: 50, y: 58, "text-anchor": "middle", class: "num" });
    addSvg(svg, "text", { x: 50, y: 88, "text-anchor": "middle", class: "unit" }).textContent = "%";
    box.appendChild(document.createTextNode(name));
    // color: by percent, or a colour given (memory goes by macOS's pressure)
    box.show = (p, color) => {
      box.num.textContent = p;
      box.bar.setAttribute("stroke-dasharray", Math.max(0.5, p) + " 100");
      box.bar.style.stroke = color || loadColor(p);
    };
    return box;
  }

  // no degrees, only a level from macOS (0 to 3), so the same ring as CPU
  // and GPU cut into four steps that light up one by one, the word inside
  function makeHeat() {
    const box = document.createElement("div");
    box.className = "dial";
    const svg = addSvg(box, "svg", { viewBox: "0 0 100 100" });
    // the 270-degree ring from 135 deg (bottom left) clockwise, with small gaps
    const segs = [];
    for (let i = 0; i < 4; i++) {
      const a0 = (135 + i * 67.5 + 3) * Math.PI / 180, a1 = (135 + (i + 1) * 67.5 - 3) * Math.PI / 180;
      const pt = (a) => (50 + 40 * Math.cos(a)).toFixed(2) + " " + (50 + 40 * Math.sin(a)).toFixed(2);
      segs.push(addSvg(svg, "path", { d: "M" + pt(a0) + " A40 40 0 0 1 " + pt(a1), class: "seg" }));
    }
    box.word = addSvg(svg, "text", { x: 50, y: 56, "text-anchor": "middle", class: "word" });
    box.appendChild(document.createTextNode("heat"));
    box.show = (level) => {
      const lv = Math.max(0, Math.min(3, level));
      const color = lv >= 2 ? "var(--red)" : lv === 1 ? "var(--amber)" : "var(--green)";
      segs.forEach((g, i) => {
        g.style.stroke = i <= lv ? color : "";
        g.classList.toggle("on", i <= lv);
      });
      box.word.textContent = ["cool", "warm", "hot", "very hot"][lv];
      box.word.style.fill = color;
      box.word.style.fontSize = lv === 3 ? "13px" : "";
      box.className = "dial" + (lv >= 2 ? " hot" : "");
    };
    return box;
  }

  function gaugeOn(g) { return settings.gauges.split(" ").includes(g); }

  // the chat's name, cut to its first few words when it is long
  function shortName(title) {
    const words = title.split(" ");
    let out = "";
    for (const w of words.slice(0, 3)) {
      if (out && (out + " " + w).length > 22) break;
      out = out ? out + " " + w : w.slice(0, 22);
    }
    return out.length < title.length ? out + "…" : out;
  }

