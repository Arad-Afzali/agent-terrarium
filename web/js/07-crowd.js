  // One baby per open chat; with none, the main baby sleeps.
  // a baby only for a chat that is doing something: working, waiting for you,
  // just finished, or idle for under 5 minutes. The chats page lists them all.
  const IDLE_SHOWN = 5 * 60;
  function onScreen(chat) {
    if (chat.mood === "sleep") return false;
    if (chat.mood === "idle") return !!chat.last && Date.now() / 1000 - chat.last < IDLE_SHOWN;
    return true;
  }

  // Every baby checks he isn't standing on another one's name tag; if he is and
  // has a better place, he moves. Called when the crowd changes, and now and then.
  let settleTimer = null, lastCount = 0;
  function settle() {
    if (knockBusy || page !== "home") return;
    if (typeof rebalancePets === "function") rebalancePets();
  }
  setInterval(settle, 15000);   // a new name tag can be wider than the last
  function updateBabies(chats) {
    const shown = chats ? chats.filter(onScreen) : [];
    const list = shown.length ? shown : [null];
    while (babies.length < list.length) {
      const b = new Baby(babies.length === 0);
      babies.push(b);
      b.life();
    }
    // a chat that went quiet: its own baby walks off, the others stay as they are
    const keep = new Set(list.map((chat) => chat && chat.c));
    for (let i = babies.length - 1; i > 0 && babies.length > list.length; i--) {
      if (!keep.has(babies[i].c)) babies.splice(i, 1)[0].remove();
    }
    while (babies.length > list.length) babies.pop().remove();
    if (list.length !== lastCount) {
      lastCount = list.length;
      clearTimeout(settleTimer);
      settleTimer = setTimeout(settle, 1700);   // once the new one has walked in
    }
    // each chat keeps the baby it already had; new chats take the free ones
    const pairs = babies.map((b) => list.find((chat) => chat && b.chat && chat.c === b.chat.c));
    const free = list.filter((chat) => !pairs.includes(chat));
    pairs.forEach((chat, i) => { if (chat === undefined) pairs[i] = free.shift(); });
    pairs.forEach((chat, i) => {
      const b = babies[i];
      const c = chat ? chat.c : 0;
      b.chat = chat;
      if (b.c !== c) { b.c = c; b.setColor(); }
      const mood = chat ? chat.mood : (lostMac() || !data ? "sleep" : data.mood === "idle" ? "idle" : "sleep");
      if (mood !== b.mood) {
        if (mood === "needs") knockSound();
        if (mood === "done") boop();
        b.mood = mood;
        b.poke();
      }
      const cls = "pet " + kindClass(isAgy(c)) + " " + looksFor(b, chat);
      if (b.pet.className !== cls) b.pet.className = cls;
      b.el.querySelector(".bubble").textContent = mood === "done" ? "✓" : mood === "failed" ? "?" : "!";
      b.el.querySelector(".caption").textContent = tagFor(b, chat);
      b.setMinis(settings.helpers === "on" && chat && (chat.mood === "working" || chat.mood === "needs") ? chat.agents || 0 : 0, chat ? chat.agy_agents || 0 : 0);
      b.syncMiniLooks();
    });
  }


  // For checking only, nothing in the page calls it (run strayPets() in the
  // console): the babies (and what they wear and hold), name tags, speech marks and helpers that are not
  // inside the strip, [] when all is well. One walking in or out, or in the close-up, is skipped.
  function strayPets() {
    const g = stripGeo(), at = strip.getBoundingClientRect();
    const ox = at.left + strip.clientLeft, oy = at.top + strip.clientTop;
    const out = [];
    const test = (what, el) => {
      const r = el.getBoundingClientRect();
      const sides = StripMath.outside({ x0: r.left - ox, y0: r.top - oy, x1: r.right - ox, y1: r.bottom - oy }, g.W, g.H, 1);
      if (sides.length) out.push(what + ": " + sides.join(", "));
    };
    babies.forEach((b, i) => {
      if (b.gone || b.el.classList.contains("away") || b.el.classList.contains("close")) return;
      test("pet " + i, b.pet);
      test("art " + i, b.pet.querySelector(".baby"));    // with his hat, what he holds, his arms
      b.el.querySelectorAll(".zzz").forEach((x) => { if (+getComputedStyle(x).opacity > .1) test("zzz " + i, x); });
      test("tag " + i, b.el.querySelector(".caption"));
      b.el.querySelectorAll(".bubble, .heart, .hp").forEach((x) => { if (+getComputedStyle(x).opacity > .1) test("mark " + i, x); });
      b.minis.querySelectorAll(".mini:not(.bye):not(.away)").forEach((m, j) => test("helper " + i + "." + j, m));
    });
    return out;
  }

  // ---------- name tags never cover each other ----------
  // The pets may brush past each other, but their tags slide aside (and get
  // narrower when there is no room for all of them at full width).
  const TAG_GAP = 6;
  function layoutTags() {
    const g = stripGeo(), box = strip.getBoundingClientRect(), x0 = box.left + strip.clientLeft;
    const shown = babies.filter((b) => !b.gone && !b.el.classList.contains("away") && !b.el.classList.contains("close"));
    const max = parseFloat(getComputedStyle(strip).getPropertyValue("--tag-max")) || 120;
    const width = StripMath.tagWidth(shown.length, g.W - 2 * g.m, TAG_GAP, max) + "px";
    const items = shown.map((b) => {
      const cap = b.el.querySelector(".caption");
      if (cap.style.maxWidth !== width) cap.style.maxWidth = width;
      const r = b.pet.getBoundingClientRect();
      return { cap, c: r.left + r.width / 2 - x0, w: cap.offsetWidth };
    });
    const shift = StripMath.spreadTags(items, g.m, g.W - g.m, TAG_GAP);
    items.forEach((it, i) => { it.cap.style.translate = Math.round(shift[i]) + "px 0"; });
  }
  setInterval(layoutTags, 80);
