  // ---------- start ----------
  function onResize() {
    sizeSky();
    babies.forEach((b) => {
      if (!b.ready || b.el.classList.contains("close")) return;
      if (b.el.classList.contains("knocking")) {
        b.el.classList.remove("walking", "faceL", "faceR");
        b.pos = { x: (stripGeo().W - b.pet.offsetWidth) / 2, y: b.standY() };
        b.set(b.pos.x, b.pos.y, 1, 0);
        b.snapMinis();
        return;
      }
      b.el.classList.remove("walking", "faceL", "faceR");
      b.pos = b.spot();
      b.set(b.pos.x, b.pos.y, 1, 0);
      b.snapMinis();      // helpers snap onto the new ground line beside mother
      if (!b.held) b.poke();
    });
    if (page !== "home") placeWrap(document.getElementById("p-" + page), 0);
  }
  addEventListener("resize", onResize);

  // ---------- live updates from the Mac ----------
  function got(text) {
    data = JSON.parse(text);
    lastHeard = Date.now();
    const careSignature = JSON.stringify([data.mood, (data.chats || []).map((c) =>
      [c.c, c.title, c.project, c.mood, c.tool, c.since, c.last, c.agents])]);
    if (window.careDataSignature !== undefined && window.careDataSignature !== careSignature) window.careLastEvent = lastHeard;
    window.careDataSignature = careSignature;
    let hasLocalCharacter = false;
    try { hasLocalCharacter = !!localStorage.getItem("terrarium-character"); } catch (e) {}
    if (data.character && !hasLocalCharacter && setCustom(data.character)) applyKind();
    if (window.SettingsPage) window.SettingsPage.update(data);
    render();
  }

  // On the local network: the Mac's own server, with the key.
  function connectLocal() {
    const es = new EventSource("/events?key=" + encodeURIComponent(key));
    es.onmessage = (e) => got(e.data);
    es.onerror = () => { /* EventSource reconnects by itself */ };
  }

  // On Cloudflare: a WebSocket to the Worker, which the Mac pushes to.
  let wait = 1000;
  function connectWorker() {
    const ws = new WebSocket((location.protocol === "https:" ? "wss://" : "ws://") + location.host + "/live");
    let ping = null;
    ws.onopen = () => {
      wait = 1000;
      ping = setInterval(() => ws.send("ping"), 30000);
    };
    ws.onmessage = (e) => { if (e.data !== "pong") got(e.data); };
    ws.onclose = () => {
      clearInterval(ping);
      setTimeout(connectWorker, wait);
      wait = Math.min(wait * 2, 30000);
    };
  }

  sizeSky();
  render();
  requestAnimationFrame(drawSky);
  if (key) connectLocal(); else connectWorker();
  setInterval(render, 5000);
