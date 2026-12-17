  // ---------- touches: tap, double-tap, long-press, drag, swipe ----------
  let touch = null;
  let pendingTap = null;
  function babyAt(target) {
    const w = target.closest && target.closest(".walker");
    return w && w.baby;
  }
  document.addEventListener("pointerdown", (e) => {
    lastTouch = Date.now();
    if (e.target.closest("button")) return;
    const b = page === "home" ? babyAt(e.target) : null;
    touch = { x: e.clientX, y: e.clientY, t: Date.now(), baby: b, moved: false, drag: false, pet: false, timer: null,
              widgets: page === "home" && !!e.target.closest("#widgets.narrow") };
    if (b && !b.el.classList.contains("knocking")) {
      touch.timer = setTimeout(() => startPet(b), 550);
    }
  });
  document.addEventListener("pointermove", (e) => {
    if (!touch) return;
    const dx = e.clientX - touch.x, dy = e.clientY - touch.y;
    if (!touch.moved && Math.hypot(dx, dy) > 12) {
      touch.moved = true;
      clearTimeout(touch.timer);
      const b = touch.baby;
      if (b && !touch.pet && !b.el.classList.contains("knocking")) {
        // pick him up
        touch.drag = true;
        b.held = true;
        b.poke();
        b.el.classList.remove("walking", "faceL", "faceR");
        b.el.classList.add("held");
        if (typeof stopMinis === "function") stopMinis(b);
        const m = new DOMMatrix(getComputedStyle(b.el).transform);
        touch.ox = touch.x - m.e;
        touch.oy = touch.y - m.f;
      }
    }
    if (touch.drag) {
      const b = touch.baby;
      // carried about, but never out of the strip
      b.pos = b.inside({ x: e.clientX - touch.ox, y: e.clientY - touch.oy });
      b.set(b.pos.x, b.pos.y, 1, 0);
    }
  });
  function endTouch(e, cancelled) {
    if (!touch) return;
    const t = touch;
    touch = null;
    clearTimeout(t.timer);
    if (t.drag) {
      const b = t.baby;
      b.held = false;
      b.el.classList.remove("held");
      // let go: he drops to the ground
      b.pos = { x: b.pos.x, y: b.standY() };
      b.set(b.pos.x, b.pos.y, 1, 200, "ease-in");
      b.el.classList.add("plop");
      setTimeout(() => { b.el.classList.remove("plop"); if (typeof settle === "function") settle(); }, 500);
      b.keepMinis();
      b.poke();
      return;
    }
    if (t.pet) { stopPet(t.baby); return; }
    if (cancelled) return;
    const dx = e.clientX - t.x, dy = e.clientY - t.y;
    if (!t.moved) { tapAt(t.baby); return; }
    if (Date.now() - t.t > 900) return;
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.3) {
      // left and right move between pages (over the phone's widgets they turn widget pages)
      if (t.widgets) return;
      const i = PAGES.indexOf(page);
      const j = Math.max(0, Math.min(PAGES.length - 1, i + (dx < 0 ? 1 : -1)));
      showPage(PAGES[j]);
    } else if (dy > 50 && dy > Math.abs(dx) * 1.3 && page !== "home") {
      showPage("home");
    }
  }
  document.addEventListener("pointerup", (e) => endTouch(e, false));
  document.addEventListener("pointercancel", (e) => endTouch(e, true));
  // sound can only start inside a real tap
  document.addEventListener("click", () => unlockSound());

  function tapAt(b) {
    if (knocking) { breakAcked = true; return; }      // a tap says "I'm taking a break"
    if (!b) return;
    if (b.el.classList.contains("knocking")) return;
    if (pendingTap && pendingTap.b === b && Date.now() - pendingTap.t < 320) {
      clearTimeout(pendingTap.timer);
      pendingTap = null;
      b.tapped = "close";            // double-tap: the close-up
      b.poke();
      return;
    }
    if (pendingTap) clearTimeout(pendingTap.timer);
    pendingTap = { b, t: Date.now(), timer: setTimeout(() => {
      pendingTap = null;
      b.tapped = "react";
      b.poke();
    }, 320) };
  }

  function startPet(b) {
    if (!touch || touch.moved) return;
    touch.pet = true;
    b.petting = true;
    b.poke();
    b.el.classList.remove("walking", "faceL", "faceR");
    b.el.classList.add("petting");
    const pet = b.pet;
    b.hearts = setInterval(() => {
      const h = document.createElement("div");
      h.className = "hp";
      h.textContent = "♥";
      h.style.left = 20 + Math.random() * 60 + "%";
      h.style.top = 5 + Math.random() * 20 + "%";
      pet.appendChild(h);
      setTimeout(() => h.remove(), 1400);
    }, 380);
    b.dozeTimer = setTimeout(() => b.el.classList.add("dozing"), 2600);
  }
  function stopPet(b) {
    clearInterval(b.hearts);
    clearTimeout(b.dozeTimer);
    b.petting = false;
    b.el.classList.remove("petting", "dozing");
    b.poke();
  }

