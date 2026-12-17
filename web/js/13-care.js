  // Screen care timing and orbit. Times are passed in so the clock can be sped up in tests.
  (function (root, factory) {
    const api = factory();
    if (typeof module !== "undefined" && module.exports) module.exports = api;
    else root.CareMath = api;
  })(typeof globalThis !== "undefined" ? globalThis : this, function () {
    const MINUTE = 60000;
    const changed = new Map();

    function state(now, input) {
      const lastEvent = input.lastEvent == null ? now : input.lastEvent;
      const lastHeard = input.lastHeard || 0;
      if (input.touchAt && now - input.touchAt < 3000) return "awake";
      if (now - lastHeard >= 10 * MINUTE) return "black";
      // a touch or an event wakes everything for a while, not just a moment
      const woke = Math.max(lastEvent, input.touchAt || 0);
      if (now - woke < 5 * MINUTE) return "awake";
      if (input.oledCare && (input.night || (input.noWorkingSince != null && now - input.noWorkingSince >= 30 * MINUTE))) return "dark";
      if (input.night) return "night";
      if (now - lastEvent >= 10 * MINUTE) return "dim";
      return "awake";
    }

    function offset(now) {
      const a = now / 3600000 * Math.PI * 2;
      return { x: 2 * Math.cos(a), y: 2 * Math.sin(a) };
    }

    function calmFill(chat, now) {
      const key = String(chat.c);
      const signature = JSON.stringify(chat);
      const old = changed.get(key);
      if (!old || old.signature !== signature) changed.set(key, { signature, at: now });
      return now - changed.get(key).at >= 3 * MINUTE;
    }

    return { state, offset, calmFill };
  });

  if (typeof module === "undefined" || !module.exports) {
    const oledDefault = matchMedia("(max-width: 700px) and (hover: none)").matches;
    const stored = localStorage.getItem("terrarium-oled");
    let enabled = stored === null ? oledDefault : stored === "on";
    let nightHours = [23, 7];
    try {
      const savedHours = JSON.parse(localStorage.getItem("terrarium-night-hours") || "null");
      if (Array.isArray(savedHours) && savedHours.length === 2 && savedHours.every((n) => Number.isInteger(n) && n >= 0 && n <= 23)) nightHours = savedHours;
    } catch (e) {}
    const screen = {
      get oledCare() { return enabled; },
      set oledCare(value) {
        enabled = !!value;
        localStorage.setItem("terrarium-oled", enabled ? "on" : "off");
      },
      get nightHours() { return nightHours.slice(); },
      set nightHours(value) {
        if (Array.isArray(value) && value.length === 2 && value.every((n) => Number.isInteger(n) && n >= 0 && n <= 23)) {
          nightHours = value.slice();
          localStorage.setItem("terrarium-night-hours", JSON.stringify(nightHours));
        }
      },
      setOledCare(value) { this.oledCare = value; },
      isNight(date) {
        const hour = (date || new Date()).getHours();
        const [start, end] = nightHours;
        return start < end ? hour >= start && hour < end : hour >= start || hour < end;
      },
    };
    window.TerrariumScreen = screen;
    let touchAt = 0;
    addEventListener("pointerdown", () => { touchAt = Date.now(); });

    const clock = document.createElement("div");
    clock.id = "care-clock";
    document.body.appendChild(clock);
    const startedAt = Date.now();
    const firstNoWorking = startedAt;
    let noWorkingSince = firstNoWorking;
    let lastChatSignature = "";
    const paint = (now) => {
      const chats = (data && data.chats) || [];
      const signature = JSON.stringify(chats.map((c) => [c.c, c.title, c.project, c.mood, c.tool, c.since, c.last, c.agents]));
      if (signature !== lastChatSignature) {
        if (lastChatSignature) window.careLastEvent = now;
        lastChatSignature = signature;
      }
      const working = chats.some((c) => c.mood === "working");
      if (working) noWorkingSince = null;
      else if (noWorkingSince == null) noWorkingSince = now;

      const mode = CareMath.state(now, { lastEvent: window.careLastEvent || moodSince,
        lastHeard: lastHeard || startedAt, touchAt, noWorkingSince,
        night: screen.isNight(new Date(now)), oledCare: screen.oledCare });
      document.body.classList.toggle("care-dark", mode === "dark");
      document.body.classList.toggle("care-black", mode === "black");
      document.body.classList.toggle("care-dim", mode === "dim");
      document.body.classList.toggle("care-night", mode === "night");
      document.body.classList.toggle("oled-care", screen.oledCare);
      clock.textContent = new Date(now).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
      const p = CareMath.offset(now);
      // whole pixels only: a fraction blurs and shimmers the text on sharp screens
      document.documentElement.style.setProperty("--care-x", Math.round(p.x) + "px");
      document.documentElement.style.setProperty("--care-y", Math.round(p.y) + "px");
    };
    window.TerrariumScreen.refresh = () => paint(Date.now());
    setInterval(() => paint(Date.now()), 1000);
    window.careLastEvent = Date.now();
  }
