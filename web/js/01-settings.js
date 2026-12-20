  const key = new URLSearchParams(location.search).get("key") || "";
  // served by the Mac, the manifest needs the key too
  if (key) document.getElementById("manifest").href = "manifest.webmanifest?key=" + encodeURIComponent(key);
  let data = null;          // last thing the Mac sent
  let lastHeard = 0;        // when we last heard from the Mac
  let lastMood = "";
  let moodSince = Date.now();
  let soundOn = false;
  let audio = null;

  // ---------- settings, kept on this phone only ----------
  const settings = { pet: "pip", style: "pixel", sound: "on", acc: "on", weather: "on", knock: "on",
                     tools: "on", helpers: "on", gauges: "cpu gpu mem heat swap" };
  try { Object.assign(settings, JSON.parse(localStorage.getItem("terrarium-settings") || "{}")); } catch (e) {}
  function saveSettings() {
    try { localStorage.setItem("terrarium-settings", JSON.stringify(settings)); } catch (e) {}
  }

  const captions = {
    sleep: "asleep", idle: "hanging out", working: "working",
    needs: "needs you", done: "done!", failed: "something broke",
  };

  // Colours: the main baby is always the brand colour. Other chats get the
  // same softness and brightness with another hue.
  const HUES = [205, 145, 265, 45, 330, 180];
  // Antigravity's chats are numbered from 100 by the Mac and wear their own
  // brighter colours, whichever pet they get: hues in the gaps between the
  // ones above, so an Antigravity pet never looks like a Claude one.
  const AGY_C = 100, AGY_HUES = [235, 298, 112, 18];
  function isAgy(c) { return c >= AGY_C; }
  function colorFor(c, main) {
    const k = kind();
    if (isAgy(c)) return "hsl(" + AGY_HUES[(c - AGY_C) % AGY_HUES.length] + ", 78%, 66%)";
    if (main) return k.color;
    const near = (h) => Math.min(Math.abs(h - k.hue), 360 - Math.abs(h - k.hue)) < 26;
    const hues = HUES.filter((h) => !near(h));
    return "hsl(" + hues[(c - 1 + hues.length) % hues.length] + ", 63%, 60%)";
  }

  function isNight() { const h = new Date().getHours(); return h >= 23 || h < 7; }
  function lostMac() { return Date.now() - lastHeard > 150000; }  // the Mac sends at least once a minute

  function fmtLeft(seconds) {
    if (seconds <= 0) return "resetting";
    const d = Math.floor(seconds / 86400);
    const h = Math.floor((seconds % 86400) / 3600);
    const m = Math.floor((seconds % 3600) / 60);
    if (d > 0) return "resets in " + d + "d " + h + "h";
    if (h > 0) return "resets in " + h + "h " + m + "m";
    return "resets in " + m + "m";
  }
  function fmtMinutes(seconds) {
    const m = Math.max(0, Math.floor(seconds / 60));
    return m < 60 ? m + "m" : Math.floor(m / 60) + "h " + (m % 60) + "m";
  }
  function hhmm(t) { return new Date(t).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }); }

  // When the session limit will be reached at the pace of the last 90 minutes.
  function forecast(w, hist) {
    const history = hist !== undefined ? hist : (data && data.history);
    if (!w || !w.resets || !history) return null;
    const now = Date.now() / 1000;
    const start = Math.max(now - 90 * 60, w.resets - 5 * 3600);
    const pts = history.filter((h) => h[0] >= start && h[1] != null);
    pts.push([now, w.pct]);
    if (pts.length < 2 || pts[pts.length - 1][0] - pts[0][0] < 20 * 60) return null;
    const rate = (pts[pts.length - 1][1] - pts[0][1]) / (pts[pts.length - 1][0] - pts[0][0]);
    if (rate <= 0 || w.pct >= 100) return null;
    const eta = now + (100 - w.pct) / rate;
    return eta < w.resets ? eta : null;
  }

  // Share of a window gone by now, counting only the chosen days (0 is Sunday).
  // With no days chosen every day counts, so the mark moves evenly.
  function paceShare(start, end, now, days) {
    const even = (now - start) / (end - start);
    if (!days || !days.length || days.length >= 7) return even;
    let total = 0, done = 0;
    for (let t = start; t < end;) {
      const d = new Date(t * 1000);
      const next = Math.min(end, new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1) / 1000);
      if (days.includes(d.getDay())) {
        total += next - t;
        done += Math.max(0, Math.min(next, now) - t);
      }
      t = next;
    }
    return total ? done / total : even;
  }

  // What a usage arc shows for a window (w is usage.five_hour or usage.seven_day;
  // windowSeconds is 5 * 3600 or 7 * 86400; days as in paceShare):
  // pct (0 to 100), pace (share of the window gone, as a percent, or null with no
  // reset time), left (seconds to the reset), tone ("green" at or behind pace,
  // "amber" ahead of it, "red" when full), and eta (when the limit is reached at
  // the current pace, only asked for with withForecast). Null with no window.
  function meterFacts(w, windowSeconds, withForecast, days, hist) {
    if (!w) return null;
    const pct = Math.max(0, Math.min(100, w.pct));
    if (!w.resets) return { pct, pace: null, left: null, tone: pct >= 80 ? "amber" : "green", eta: null };
    const now = Date.now() / 1000;
    const elapsed = 100 * paceShare(w.resets - windowSeconds, w.resets, now, days);
    return {
      pct, left: w.resets - now, pace: Math.max(0, Math.min(100, elapsed)),
      tone: pct >= 100 ? "red" : pct > elapsed + 5 ? "amber" : "green",
      eta: (withForecast && forecast(w, hist)) || null,
    };
  }

  const WEATHER = { clear: "clear", cloudy: "cloudy", fog: "foggy", rain: "rain", drizzle: "drizzle", snow: "snow", storm: "storm" };
  function weatherKind(code) {
    if (code == null) return null;
    if (code <= 1) return "clear";
    if (code <= 3) return "cloudy";
    if (code === 45 || code === 48) return "fog";
    if (code >= 51 && code <= 57) return "drizzle";
    if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) return "rain";
    if ((code >= 71 && code <= 77) || code === 85 || code === 86) return "snow";
    if (code >= 95) return "storm";
    return "cloudy";
  }
  function weatherNow() {
    const w = data && !lostMac() && data.weather;
    return w ? { temp: Math.round(w.temp), kind: weatherKind(w.code), day: w.day, place: w.place || "" } : null;
  }

