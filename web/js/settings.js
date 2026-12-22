  // ---------- Settings: payload shapes can be checked without a browser ----------
  const SettingsMath = (function () {
    const KEYS = ["weather", "calendar", "calendar_countdown", "github", "nowplaying", "workdays", "birthday"];

    function buildPayload(key, value) {
      if (!KEYS.includes(key)) return null;
      if (key === "weather" && value !== null &&
          (!value || typeof value.name !== "string" || !value.name.trim() ||
           !Number.isFinite(value.lat) || !Number.isFinite(value.lon))) return null;
      if (key === "calendar" && value !== null && (typeof value !== "string" || !value.trim())) return null;
      if (key === "calendar_countdown" && value !== null &&
          (!Array.isArray(value) || value.length > 20 ||
           value.some((word) => typeof word !== "string" || !word.trim() || word.length > 32))) return null;
      if ((key === "github" || key === "nowplaying") && typeof value !== "boolean") return null;
      if (key === "workdays" && value !== null &&
          (!Array.isArray(value) || value.length > 7 ||
           value.some((day) => !Number.isInteger(day) || day < 0 || day > 6) ||
           new Set(value).size !== value.length)) return null;
      if (key === "birthday" && value !== null && (typeof value !== "string" || !/^\d{2}-\d{2}$/.test(value))) return null;
      return { key, value };
    }

    const COORD_LABEL = /^-?\d+(?:\.\d+)?\s*,\s*-?\d+(?:\.\d+)?$/;

    function isCoordLabel(name) {
      return typeof name === "string" && COORD_LABEL.test(name.trim());
    }

    function shouldSyncLocation(currentName, cached, lat, lon) {
      if (!Number.isFinite(lat) || !Number.isFinite(lon)) return false;
      const cur = typeof currentName === "string" ? currentName.trim() : "";
      if (!cur || isCoordLabel(cur)) return true;
      if (!cached || typeof cached !== "object") return true;
      if (!Number.isFinite(cached.lat) || !Number.isFinite(cached.lon)) return true;
      if (Math.abs(cached.lat - lat) > 0.02 || Math.abs(cached.lon - lon) > 0.02) return true;
      return cached.name !== cur;
    }

    async function canAutoLocate(perms) {
      if (!perms || typeof perms.query !== "function") return false;
      try {
        const res = await perms.query({ name: "geolocation" });
        return !!(res && res.state === "granted");
      } catch (e) { return false; }
    }

    return { buildPayload, isCoordLabel, shouldSyncLocation, canAutoLocate };
  })();
  if (typeof module !== "undefined" && module.exports) module.exports = SettingsMath;

  if (typeof document !== "undefined" && typeof Terrarium !== "undefined") {
    (function () {
      const root = document.getElementById("settings-root");
      const pageKey = new URLSearchParams(location.search).get("key") || "";
      const fields = {};
      let latest = null;
      let searchTimer = null;
      const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

      function node(tag, cls, text) {
        const el = document.createElement(tag);
        if (cls) el.className = cls;
        if (text != null) el.textContent = text;
        return el;
      }
      function button(text, action, cls) {
        const el = node("button", cls || "", text);
        el.type = "button";
        el.addEventListener("click", action);
        return el;
      }
      function panel(title, intro) {
        const el = node("section", "setting-section");
        el.appendChild(node("h2", "", title));
        if (intro) el.appendChild(node("p", "setting-intro", intro));
        root.appendChild(el);
        return el;
      }
      function row(parent, title, detail) {
        const el = node("div", "setting-row");
        const text = node("div", "setting-copy");
        text.appendChild(node("strong", "", title));
        if (detail) text.appendChild(node("small", "", detail));
        el.appendChild(text);
        parent.appendChild(el);
        return el;
      }
      function status(parent, id) {
        const el = node("p", "setting-status");
        el.id = id;
        parent.appendChild(el);
        fields[id] = el;
        return el;
      }
      function field(parent, labelText, id, type, value, attrs) {
        const label = node("label", "setting-field", labelText);
        const input = node("input");
        input.type = type || "text";
        input.id = id;
        if (value != null) input.value = value;
        Object.keys(attrs || {}).forEach((key) => { input.setAttribute(key, attrs[key]); });
        label.appendChild(input);
        parent.appendChild(label);
        fields[id] = input;
        return input;
      }
      function choice(parent, labelText, values, onChange) {
        const box = node("div", "setting-choices");
        box.setAttribute("aria-label", labelText);
        values.forEach((v) => box.appendChild(button(v.label, () => onChange(v.value), "setting-choice")));
        parent.appendChild(box);
        return box;
      }
      function setChoice(box, selected) {
        Array.from(box.children).forEach((el, i) => {
          el.classList.toggle("on", box._values[i].value === selected);
        });
      }
      function choiceGroup(parent, labelText, values, onChange) {
        const box = choice(parent, labelText, values, onChange);
        box._values = values;
        return box;
      }
      function saveDevice(key, value) {
        settings[key] = value;
        saveSettings();
        if (key === "pet") applyKind();
        render();
      }
      function address(path) {
        return path + (pageKey ? (path.includes("?") ? "&" : "?") + "key=" + encodeURIComponent(pageKey) : "");
      }
      async function sendSetting(key, value) {
        const payload = SettingsMath.buildPayload(key, value);
        if (!payload) throw new Error("That setting value is not valid.");
        const response = await fetch(address("/settings"), {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        if (!response.ok) throw new Error((await response.text()) || "The setting could not be saved.");
        return response;
      }
      function setStatus(id, text, error) {
        const el = fields[id];
        if (!el) return;
        el.textContent = text || "";
        el.classList.toggle("error", !!error);
      }
      function saveClick(id, key, readValue, done) {
        return async () => {
          setStatus(id, "Saving…");
          try {
            await sendSetting(key, readValue());
            if (done) done();
            setStatus(id, "Saved.");
          } catch (e) {
            setStatus(id, e.message || "Could not save this setting.", true);
          }
        };
      }

      root.appendChild(node("h1", "settings-title", "Settings"));
      root.appendChild(node("p", "setting-intro", "Swipe right or down to go back."));

      const widgets = panel("Widgets", "Add or remove widgets and pick their size here. To move them, hold any widget on the home screen (or tap Move widgets), then drag it: dropped on another widget, the two swap places.");
      const widgetList = node("div", "setting-widget-list");
      widgets.appendChild(widgetList);
      const widgetActions = node("div", "setting-actions");
      widgetActions.append(
        button("Move widgets", () => window.EditMode.start(), "setting-action"),
        button("Reset layout", () => {
          const kind = Terrarium.grid.kindFor(innerWidth);
          Terrarium.grid.reset(kind);
          Terrarium.grid.savePage(kind, 0);
          Terrarium.update(latest, page === "home");
          drawWidgets();
        }, "setting-action"),
      );
      widgets.appendChild(widgetActions);

      const place = panel("Place", "Used for weather, sun and moon, and air. Search for a place or send a rounded position once.");
      const placeRow = row(place, "Search places");
      const placeSearch = field(placeRow, "Place name", "place-query", "search", "", { maxlength: "100", autocomplete: "off" });
      const findPlace = button("Search", () => searchPlaces(), "setting-action");
      placeRow.appendChild(findPlace);
      const resultList = node("div", "setting-results");
      place.appendChild(resultList);
      const placeActions = node("div", "setting-actions");
      const locationButton = button("Use this device's location once", locateOnce, "setting-action");
      placeActions.append(
        locationButton,
        button("No place", saveClick("place-status", "weather", () => null, () => {
          resultList.textContent = "";
          try { localStorage.removeItem(LAST_LOC_KEY); } catch (e) {}
        }), "setting-action"),
      );
      place.appendChild(placeActions);
      status(place, "place-status");

      const calendar = panel("Calendar", "The secret address is write-only. It is never shown after saving.");
      const calrow = row(calendar, "Calendar address");
      const calInput = field(calrow, "Paste secret iCal address", "calendar-address", "url", "", { maxlength: "2048", autocomplete: "off" });
      calInput.autocomplete = "off";
      const calActions = node("div", "setting-actions");
      calActions.append(
        button("Connect", saveClick("calendar-status", "calendar", () => calInput.value.trim(), () => { calInput.value = ""; }), "setting-action"),
        button("Remove", saveClick("calendar-status", "calendar", () => null, () => { calInput.value = ""; }), "setting-action"),
      );
      calendar.append(calActions);
      status(calendar, "calendar-status");
      const calCountdown = row(calendar, "Countdown words", "Limit Coming up to all-day events whose titles start with these words; leave blank for all.");
      const calWords = field(calCountdown, "Comma-separated words", "calendar-countdown", "text", "", { maxlength: "660" });
      calCountdown.appendChild(button("Save words", saveClick("calendar-words-status", "calendar_countdown", () => {
        const words = calWords.value.split(",").map((s) => s.trim()).filter(Boolean);
        return words.length ? words : null;
      }), "setting-action"));
      status(calendar, "calendar-words-status");

      const github = panel("GitHub", "Pull requests are read on the Mac with the GitHub CLI.");
      const ghrow = row(github, "Pull requests");
      const ghchoice = choiceGroup(ghrow, "Pull requests", [{ label: "On", value: true }, { label: "Off", value: false }],
        (value) => saveClick("github-status", "github", () => value)());
      status(github, "github-status");
      status(github, "github-reason");

      const usage = panel("Usage", "Choose the days counted for the week's pace mark. With none selected, every day counts.");
      const workdaysRow = row(usage, "Workdays");
      const workdays = node("div", "setting-checks");
      const dayChecks = DAYS.map((name, day) => {
        const label = node("label", "setting-check", name);
        const input = node("input");
        input.type = "checkbox";
        input.dataset.day = day;
        label.prepend(input);
        workdays.appendChild(label);
        return input;
      });
      workdaysRow.appendChild(workdays);
      workdaysRow.appendChild(button("Save days", saveClick("workdays-status", "workdays", () => {
        const selected = dayChecks.filter((c) => c.checked).map((c) => Number(c.dataset.day));
        return selected.length ? selected : null;
      }), "setting-action"));
      status(usage, "workdays-status");

      const breaks = panel("Break");
      const knockRow = row(breaks, "Break reminder");
      const knockChoice = choiceGroup(knockRow, "Break reminder", [{ label: "On", value: "on" }, { label: "Off", value: "off" }],
        (value) => saveDevice("knock", value));
      const breakMins = field(row(breaks, "Minutes of work before a reminder"), "Minutes", "break-minutes", "number", "50",
        { min: "1", max: "240", step: "1" });
      breakMins.addEventListener("change", () => {
        const n = Math.max(1, Math.min(240, Number(breakMins.value) || 50));
        breakMins.value = n;
        try { localStorage.setItem("terrarium-break-minutes", String(n)); } catch (e) {}
        render();
      });

      const character = panel("Character");
      const charChoices = row(character, "Your character", "Claude chats appear as Pip-C (grounded) and Antigravity chats as Lumi-A (levitating).");
      const charGroup = choiceGroup(charChoices, "Character", [
        { label: "Pip-C & Lumi-A", value: "pip" },
        { label: "Custom", value: "custom" },
      ], (value) => {
        if (value === "custom" && !localStorage.getItem("terrarium-character")) return;
        saveDevice("pet", value);
      });
      const customRow = row(character, "Load your own character", "Choose a JSON file with a non-empty art drawing (maximum 32 KB). It stays on this device.");
      field(customRow, "Character JSON file", "character-file", "file", "", { accept: "application/json,.json" });
      status(character, "character-status");

      const pets = panel("Pets");
      const toggles = [
        ["acc", "Hats and accessories"], ["weather", "Weather in the pets' world"],
        ["tools", "What the pet holds for each tool"], ["helpers", "Helpers for sub-agents"],
      ];
      const petGroups = {};
      toggles.forEach(([key, title]) => {
        const r = row(pets, title);
        petGroups[key] = choiceGroup(r, title, [{ label: "On", value: "on" }, { label: "Off", value: "off" }],
          (value) => saveDevice(key, value));
      });
      const birthday = field(row(pets, "Birthday", "The pets wear a party hat on this date."), "Month and day", "birthday", "text", "",
        { placeholder: "MM-DD", maxlength: "5", pattern: "\\d{2}-\\d{2}" });
      birthday.addEventListener("change", saveClick("birthday-status", "birthday", () => birthday.value.trim() || null));
      status(pets, "birthday-status");

      const sound = panel("Sound", "Sound is always quiet during night hours.");
      const soundRow = row(sound, "Sound");
      const soundGroup = choiceGroup(soundRow, "Sound", [{ label: "On", value: "on" }, { label: "Quiet", value: "quiet" }],
        (value) => saveDevice("sound", value));
      soundRow.appendChild(button("Test", () => {
        unlockSound();
        boop(true);
        setTimeout(() => knockSound(true), 500);
      }, "setting-action"));

      const gauges = panel("Mac gauges");
      const gaugeRow = row(gauges, "Show gauges");
      const gaugeChecks = {};
      [["cpu", "CPU"], ["gpu", "GPU"], ["mem", "Memory"], ["heat", "Heat"], ["swap", "Swap"]].forEach(([key, name]) => {
        const label = node("label", "setting-check", name);
        const input = node("input");
        input.type = "checkbox";
        input.addEventListener("change", () => {
          const list = settings.gauges.split(" ").filter(Boolean).filter((v) => v !== key);
          if (input.checked) list.push(key);
          settings.gauges = list.join(" ");
          saveSettings();
          render();
        });
        label.prepend(input);
        gaugeChecks[key] = input;
        gaugeRow.appendChild(label);
      });
      // on its own, not in the gauges list: screens that saved the list before
      // there were fans would never show them
      const fansLabel = node("label", "setting-check", "Fans"), fansCheck = node("input");
      fansCheck.type = "checkbox";
      fansCheck.addEventListener("change", () => saveDevice("fans", fansCheck.checked ? "on" : "off"));
      fansLabel.prepend(fansCheck);
      gaugeRow.appendChild(fansLabel);

      const extras = panel("Extras");
      const sayingRow = row(extras, "Your sayings", "One line per saying; these join the built-in daily sayings.");
      const sayings = node("textarea", "setting-textarea");
      sayings.id = "own-sayings";
      sayings.rows = 4;
      sayingRow.appendChild(sayings);
      sayingRow.appendChild(button("Save sayings", () => {
        const lines = sayings.value.split("\n").map((s) => s.trim()).filter(Boolean).slice(0, 100);
        try { localStorage.setItem("terrarium-sayings", JSON.stringify(lines)); setStatus("extras-status", "Saved."); }
        catch (e) { setStatus("extras-status", "Could not save sayings.", true); }
      }, "setting-action"));
      const worldRow = row(extras, "World clock place", "Use an IANA time-zone name, such as Europe/Paris.");
      const world = field(worldRow, "Time zone", "world-zone", "text", "", { maxlength: "80", placeholder: "America/New_York" });
      worldRow.appendChild(button("Save place", () => {
        if (!WorldClockMath.validZone(world.value)) { setStatus("extras-status", "Enter a valid time zone.", true); return; }
        localStorage.setItem("terrarium-world", JSON.stringify({ zone: world.value.trim() }));
        setStatus("extras-status", "Saved.");
      }, "setting-action"));
      const countdownRow = row(extras, "Countdown", "A name and date for the Countdown widget.");
      const countdownName = field(countdownRow, "Name", "countdown-name", "text", "", { maxlength: "80" });
      const countdownDate = field(countdownRow, "Date", "countdown-date", "date", "");
      countdownRow.appendChild(button("Save countdown", () => {
        if (!CountdownMath.parseDay(countdownDate.value)) { setStatus("extras-status", "Choose a valid date.", true); return; }
        localStorage.setItem("terrarium-countdown", JSON.stringify({ title: countdownName.value.trim(), date: countdownDate.value }));
        setStatus("extras-status", "Saved.");
      }, "setting-action"));
      const focusMins = field(row(extras, "Focus timer minutes"), "Minutes", "focus-minutes", "number", "25",
        { min: "1", max: "240", step: "1" });
      focusMins.addEventListener("change", () => {
        const n = Math.max(1, Math.min(240, Number(focusMins.value) || 25));
        focusMins.value = n;
        localStorage.setItem("terrarium-focus-minutes", String(n));
      });
      status(extras, "extras-status");

      const screen = panel("Screen", "OLED care is on by default on phones and off by default on tablets.");
      const oledRow = row(screen, "OLED care");
      const oledChoice = choiceGroup(oledRow, "OLED care", [{ label: "On", value: true }, { label: "Off", value: false }],
        (value) => { TerrariumScreen.oledCare = value; TerrariumScreen.refresh(); });
      const nightRow = row(screen, "Night hours", "Dim the screen during these local hours.");
      const nightStart = field(nightRow, "Start", "night-start", "number", "23", { min: "0", max: "23" });
      const nightEnd = field(nightRow, "End", "night-end", "number", "7", { min: "0", max: "23" });
      nightRow.appendChild(button("Save hours", () => {
        const start = Number(nightStart.value), end = Number(nightEnd.value);
        if (![start, end].every((n) => Number.isInteger(n) && n >= 0 && n <= 23)) {
          setStatus("screen-status", "Hours must be whole numbers from 0 to 23.", true);
          return;
        }
        TerrariumScreen.nightHours = [start, end];
        TerrariumScreen.refresh();
        setStatus("screen-status", "Saved.");
      }, "setting-action"));
      status(screen, "screen-status");

      const about = panel("About");
      status(about, "about-version");
      status(about, "about-source");
      status(about, "about-last-word");

      async function searchPlaces() {
        const query = placeSearch.value.trim();
        resultList.textContent = "";
        if (!query || query.length > 100) { setStatus("place-status", "Enter a place name (up to 100 characters).", true); return; }
        setStatus("place-status", "Searching…");
        try {
          const response = await fetch(address("/place?q=" + encodeURIComponent(query)));
          if (!response.ok) throw new Error((await response.text()) || "Place search failed.");
          const found = await response.json();
          if (!Array.isArray(found) || !found.length) { setStatus("place-status", "No places found."); return; }
          found.slice(0, 5).forEach((p) => {
            const label = [p.name, p.admin1, p.country].filter(Boolean).join(", ");
            resultList.appendChild(button(label, () => selectPlace(p), "setting-result"));
          });
          setStatus("place-status", found.length + " matches. Choose one.");
        } catch (e) { setStatus("place-status", e.message || "Place search failed.", true); }
      }
      placeSearch.addEventListener("input", () => {
        clearTimeout(searchTimer);
        if (placeSearch.value.trim()) searchTimer = setTimeout(searchPlaces, 350);
      });
      placeSearch.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); searchPlaces(); } });
      async function selectPlace(p) {
        const payload = { name: p.name, lat: Number(Number(p.latitude).toFixed(2)), lon: Number(Number(p.longitude).toFixed(2)) };
        try {
          await sendSetting("weather", payload);
          resultList.textContent = "";
          setStatus("place-status", "Using " + [p.name, p.admin1, p.country].filter(Boolean).join(", ") + ".");
        } catch (e) { setStatus("place-status", e.message || "Could not save this place.", true); }
      }
      const LAST_LOC_KEY = "terrarium-last-loc";
      let autoLocationChecked = false;

      function readLastLoc() {
        try {
          const v = JSON.parse(localStorage.getItem(LAST_LOC_KEY) || "null");
          return v && typeof v === "object" ? v : null;
        } catch (e) { return null; }
      }
      function saveLastLoc(loc) {
        try { localStorage.setItem(LAST_LOC_KEY, JSON.stringify(loc)); } catch (e) {}
      }
      function canGeolocate() {
        const secure = location.protocol === "https:" || location.hostname === "localhost" || location.hostname === "127.0.0.1";
        return !!(secure && navigator.geolocation);
      }
      async function resolvePlaceName(lat, lon) {
        const fallback = lat.toFixed(2) + ", " + lon.toFixed(2);
        try {
          const response = await fetch(address("/place?lat=" + encodeURIComponent(lat.toFixed(2)) +
            "&lon=" + encodeURIComponent(lon.toFixed(2))));
          if (response.ok) {
            const found = await response.json();
            if (found && typeof found.name === "string" && found.name.trim()) return found.name.trim();
          }
        } catch (e) {}
        return fallback;
      }
      async function syncLocationOnOpen(currentName) {
        if (autoLocationChecked || !canGeolocate()) return;
        autoLocationChecked = true;
        if (!(await SettingsMath.canAutoLocate(navigator.permissions))) return;
        navigator.geolocation.getCurrentPosition(async (position) => {
          const lat = Number(position.coords.latitude.toFixed(2));
          const lon = Number(position.coords.longitude.toFixed(2));
          if (!SettingsMath.shouldSyncLocation(currentName, readLastLoc(), lat, lon)) return;
          try {
            const name = await resolvePlaceName(lat, lon);
            await sendSetting("weather", { name, lat, lon });
            saveLastLoc({ lat, lon, name });
          } catch (e) {}
        }, () => {}, { maximumAge: 600000, timeout: 15000, enableHighAccuracy: false });
      }
      function locateOnce() {
        const secure = location.protocol === "https:" || location.hostname === "localhost" || location.hostname === "127.0.0.1";
        if (!secure) { setStatus("place-status", "This works only over HTTPS or localhost. Search for a place instead.", true); return; }
        if (!navigator.geolocation) { setStatus("place-status", "Location is not available in this browser.", true); return; }
        locationButton.disabled = true;
        setStatus("place-status", "Waiting for permission…");
        navigator.geolocation.getCurrentPosition(async (position) => {
          const lat = Number(position.coords.latitude.toFixed(2)), lon = Number(position.coords.longitude.toFixed(2));
          try {
            setStatus("place-status", "Finding city name…");
            const name = await resolvePlaceName(lat, lon);
            await sendSetting("weather", { name, lat, lon });
            saveLastLoc({ lat, lon, name });
            setStatus("place-status", "Saved " + name + ".");
          } catch (e) { setStatus("place-status", e.message || "Could not save this location.", true); }
          finally { locationButton.disabled = false; }
        }, (e) => {
          setStatus("place-status", e.message || "Could not read this device's location.", true);
          locationButton.disabled = false;
        }, { maximumAge: 0, timeout: 15000 });
      }

      const SIZE_NAMES = { s: "Small", m: "Medium", l: "Large" };
      function drawWidgets() {
        const grid = Terrarium.grid, kind = grid.kindFor(innerWidth), g = grid.GRIDS[kind];
        const layout = grid.load(kind), definitions = Terrarium.widgets();
        const hasData = (w) => !w.needs || !latest || w.needs.split(".").reduce((o, k) => o == null ? o : o[k], latest) != null;
        const shownDefs = definitions.filter(hasData);
        const placed = grid.place(grid.resolve(layout, shownDefs), g).placed;
        const where = {};
        placed.forEach((p) => { where[p.id] = p; });
        const onScreen = placed.map((p) => definitions.find((w) => w.id === p.id))
          .sort((a, b) => { const x = where[a.id], y = where[b.id]; return x.page - y.page || x.row - y.row || x.col - y.col; });
        const off = definitions.filter((w) => !where[w.id]);

        function save(next) {
          grid.save(kind, next);
          Terrarium.update(latest, page === "home");
          drawWidgets();
        }
        async function macSetting(w, on) {
          if (w.id !== "prs" && w.id !== "nowplaying") return;
          try { await sendSetting(w.id === "prs" ? "github" : "nowplaying", on); }
          catch (e) { setStatus("widget-status", e.message || "Could not save Mac setting.", true); }
        }
        function add(w) {
          let next = grid.add(grid.load(kind), w.id, definitions, g);
          const fits = (l) => grid.place(grid.resolve(l, shownDefs.concat(hasData(w) ? [] : [w])), g).placed.some((p) => p.id === w.id);
          if (!fits(next)) {
            for (const size of w.sizes) {
              const tried = grid.resize(next, w.id, size, definitions, g);
              if (fits(tried)) { next = tried; break; }
            }
          }
          if (!fits(next)) {
            setStatus("widget-status", "No room for " + w.name + ". Remove a widget or make one smaller first.", true);
            return;
          }
          save(next);
          setStatus("widget-status", w.name + " added.");
          macSetting(w, true);
        }

        widgetList.textContent = "";
        widgetList.appendChild(node("h3", "setting-widget-head", "On the home screen"));
        if (!onScreen.length) widgetList.appendChild(node("p", "setting-intro", "None yet."));
        onScreen.forEach((w) => {
          const item = node("div", "setting-widget");
          item.appendChild(node("span", "setting-widget-name", w.name));
          if (w.sizes.length > 1) {
            const sizes = node("div", "setting-sizes");
            sizes.setAttribute("role", "group");
            sizes.setAttribute("aria-label", w.name + " size");
            ["s", "m", "l"].filter((size) => w.sizes.includes(size)).forEach((size) => {
              const b = button(SIZE_NAMES[size] || size, () => {
                const next = grid.resize(grid.load(kind), w.id, size, definitions, g);
                if ((next.sizes[w.id] || w.sizes[0]) !== size) {
                  setStatus("widget-status", "No room to make " + w.name + " " + SIZE_NAMES[size].toLowerCase() + ".", true);
                  return;
                }
                save(next);
              }, "setting-size-option");
              b.setAttribute("aria-pressed", String(where[w.id].size === size));
              sizes.appendChild(b);
            });
            item.appendChild(sizes);
          }
          item.appendChild(button("Remove", () => {
            save(grid.hide(grid.load(kind), w.id, true, definitions, g));
            macSetting(w, false);
          }, "setting-remove"));
          widgetList.appendChild(item);
        });

        widgetList.appendChild(node("h3", "setting-widget-head", "Not shown"));
        if (!off.length) widgetList.appendChild(node("p", "setting-intro", "Every widget is on the home screen."));
        off.forEach((w) => {
          const item = node("div", "setting-widget");
          item.appendChild(node("span", "setting-widget-name", w.name));
          if (!hasData(w)) item.appendChild(node("small", "setting-unavailable", "no data from the Mac yet"));
          item.appendChild(button("Add", () => add(w), "setting-add"));
          widgetList.appendChild(item);
        });
      }
      status(widgets, "widget-status");

      function refresh() {
        const conf = latest && latest.config || {};
        const placeName = conf.place && conf.place.name;
        setStatus("place-status", placeName ? "Current place: " + placeName : "No place is set.");
        const cal = conf.calendar || {};
        const read = cal.read ? " · last read " + (typeof cal.read === "number" ?
          new Date(cal.read * (cal.read < 1e12 ? 1000 : 1)).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : cal.read) : "";
        setStatus("calendar-status", cal.error ? "Error: " + cal.error : cal.connected ? "Connected" + read : "Not connected.");
        calWords.value = Array.isArray(conf.calendar_countdown) ? conf.calendar_countdown.join(", ") : "";
        ghchoice.children[0].classList.toggle("on", !!(conf.github && conf.github.on));
        ghchoice.children[1].classList.toggle("on", !(conf.github && conf.github.on));
        setStatus("github-reason", conf.github && conf.github.reason ? conf.github.reason : "GitHub CLI is " + (conf.github && conf.github.on ? "enabled." : "off."));
        dayChecks.forEach((c) => { c.checked = Array.isArray(conf.workdays) && conf.workdays.includes(Number(c.dataset.day)); });
        birthday.value = conf.birthday || "";
        setStatus("birthday-status", conf.birthday ? "Birthday saved on the Mac." : "No birthday set.");
        setChoice(knockChoice, settings.knock);
        setChoice(charGroup, kindKey());
        Object.keys(petGroups).forEach((key) => setChoice(petGroups[key], settings[key]));
        setChoice(soundGroup, settings.sound);
        Object.keys(gaugeChecks).forEach((key) => { gaugeChecks[key].checked = settings.gauges.split(" ").includes(key); });
        fansCheck.checked = settings.fans !== "off";
        const screenApi = window.TerrariumScreen;
        setChoice(oledChoice, screenApi.oledCare);
        nightStart.value = screenApi.nightHours[0];
        nightEnd.value = screenApi.nightHours[1];
        breakMins.value = Number(localStorage.getItem("terrarium-break-minutes")) || 50;
        focusMins.value = Number(localStorage.getItem("terrarium-focus-minutes")) || 25;
        sayings.value = JSON.parse(localStorage.getItem("terrarium-sayings") || "[]").join("\n");
        const worldConfig = WorldClockMath.readConfig();
        world.value = worldConfig.zone;
        const cd = CountdownMath.readSaved();
        countdownName.value = cd && cd.title || "";
        countdownDate.value = cd && cd.date || "";
        charGroup.children[1].hidden = !localStorage.getItem("terrarium-character");
        drawWidgets();
      }
      function update(data) {
        latest = data;
        const mood = data && data.mood ? String(data.mood) : "not available";
        fields["about-last-word"].textContent = "Mac's last word: " + mood + ".";
        if (data && data.config && !autoLocationChecked) {
          syncLocationOnOpen(data.config.place && data.config.place.name);
        }
        if (page === "settings") refresh();
      }
      fields["about-version"].textContent = "Version: v2";
      fields["about-source"].textContent = "Weather by Open-Meteo (CC BY 4.0); place names from OpenStreetMap (ODbL). Mac settings are sent to this page's origin.";
      fields["about-last-word"].textContent = "Mac's last word: waiting for data.";
      window.SettingsPage = { refresh, update };

      fields["character-file"].addEventListener("change", async (event) => {
        const file = event.target.files && event.target.files[0];
        if (!file) return;
        try {
          if (file.size > 32000) throw new Error("That file is too big (over 32 KB).");
          const value = JSON.parse(await file.text());
          if (!value || typeof value !== "object" || typeof value.art !== "string" || !value.art.trim()) {
            throw new Error('That is not a character file: it needs an "art" drawing.');
          }
          if (!cleanArt(value.art)) throw new Error("That character has no supported drawing shapes.");
          const clean = {
            name: String(value.name || "Mine").slice(0, 24), art: value.art,
            ...(typeof value.color === "string" ? { color: value.color.slice(0, 9) } : {}),
            ...(Array.isArray(value.eyes) && value.eyes.length === 2 &&
              value.eyes.every((eye) => Array.isArray(eye) && eye.length === 4 && eye.every((n) => typeof n === "number")) ?
              { eyes: value.eyes } : {}),
            ...(["robot", "arms", "solid"].reduce((o, k) => { if (value[k] === true) o[k] = true; return o; }, {})),
          };
          localStorage.setItem("terrarium-character", JSON.stringify(clean));
          setCustom(clean);
          saveDevice("pet", "custom");
          setStatus("character-status", "Loaded " + clean.name + " on this device.");
          refresh();
        } catch (e) {
          setStatus("character-status", e.message || "Could not read that character file.", true);
        }
      });
      window.addEventListener("resize", drawWidgets);
      setTimeout(refresh, 0);
    })();
  }
