  // ---------- keep the screen on ----------
  // Holds one Screen Wake Lock sentinel and re-acquires it when dropped or when
  // the page returns to view. Falls back to a hidden muted looping video when
  // Wake Lock is missing (plain http:// on local Wi-Fi, older iOS) or refused.
  // The pure controller is exported so Node can test it (tests/wake.test.js).
  (function (root, factory) {
    const api = factory();
    if (typeof module !== "undefined" && module.exports) module.exports = api;
    else root.WakeKeeper = api;
  })(typeof globalThis !== "undefined" ? globalThis : this, function () {
    // 10s 1fps 16x16 Constrained Baseline H.264 MP4 (10 IDR frames, no audio).
    const VIDEO_SRC = "data:video/mp4;base64," +
      "AAAAIGZ0eXBpc29tAAACAGlzb21pc28yYXZjMW1wNDEAAAKMbW9vdgAAAGxtdmhkAAAAAAAAAAAAAAAA" +
      "AAAD6AAAJxAAAQAAAQAAAAAAAAAAAAAAAAEAAAAAAAAAAAAAAAAAAAABAAAAAAAAAAAAAAAAAABAAAAA" +
      "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAgAAAhh0cmFrAAAAXHRraGQAAAADAAAAAAAAAAAAAAAB" +
      "AAAAAAAAJxAAAAAAAAAAAAAAAAAAAAAAAAEAAAAAAAAAAAAAAAAAAAABAAAAAAAAAAAAAAAAAABAAAAA" +
      "ABAAAAAQAAAAAAG0bWRpYQAAACBtZGhkAAAAAAAAAAAAAAAAAAAD6AAAJxBVxAAAAAAALWhkbHIAAAAA" +
      "AAAAAHZpZGUAAAAAAAAAAAAAAABWaWRlb0hhbmRsZXIAAAABX21pbmYAAAAUdm1oZAAAAAEAAAAAAAAA" +
      "AAAAACRkaW5mAAAAHGRyZWYAAAAAAAAAAQAAAAx1cmwgAAAAAQAAAR9zdGJsAAAAg3N0c2QAAAAAAAAA" +
      "AQAAAHNhdmMxAAAAAAAAAAEAAAAAAAAAAAAAAAAAAAAAABAAEABIAAAASAAAAAAAAAABAAAAAAAAAAAA" +
      "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAGP//AAAAHWF2Y0MBQsAe/+EABmdCwB708gEABGjOOIAAAAAY" +
      "c3R0cwAAAAAAAAABAAAACgAAA+gAAAA4c3RzcwAAAAAAAAAKAAAAAQAAAAIAAAADAAAABAAAAAUAAAAG" +
      "AAAABwAAAAgAAAAJAAAACgAAABxzdHNjAAAAAAAAAAEAAAABAAAACgAAAAEAAAAUc3RzegAAAAAAAAAJ" +
      "AAAACgAAABRzdGNvAAAAAAAAAAEAAAK0AAAAYm1kYXQAAAAFZbhAk8AAAAAFZbggJPAAAAAFZbhAk8AA" +
      "AAAFZbggJPAAAAAFZbhAk8AAAAAFZbggJPAAAAAFZbhAk8AAAAAFZbggJPAAAAAFZbhAk8AAAAAFZbgg" +
      "JPA=";

    function create(env) {
      const cfg = env || {};
      const isVisible = cfg.isVisible || (() => true);
      const requestLock = cfg.requestLock || null;
      const startFallback = cfg.startFallback || (() => Promise.resolve(false));
      const stopFallback = cfg.stopFallback || (() => {});
      const isFallbackActive = cfg.isFallbackActive || null;
      const now = cfg.now || Date.now;
      const setTimer = cfg.setInterval || null;
      const clearTimer = cfg.clearInterval || null;
      const checkMs = cfg.checkMs == null ? 30000 : cfg.checkMs;

      let sentinel = null;
      let pending = null;
      let fallbackOn = false;
      let fallbackPending = false;
      let hadGesture = false;
      let lockFailedOnGesture = false;
      let acquiredAt = 0;
      let rapidReleases = 0;
      let timer = null;

      function hasLock() {
        if (sentinel && sentinel.released) sentinel = null;
        return !!sentinel;
      }

      function fallbackRunning() {
        return isFallbackActive ? !!isFallbackActive() : fallbackOn;
      }

      function disableFallback() {
        fallbackOn = false;
        fallbackPending = false;
        try { stopFallback(); } catch (e) {}
      }

      function enableFallback() {
        if (hasLock() || !isVisible() || !hadGesture) return Promise.resolve(false);
        if (fallbackRunning() || fallbackPending) return Promise.resolve(true);
        fallbackPending = true;
        let res;
        try {
          // Call synchronously so media play() keeps the user gesture token on iOS.
          res = startFallback();
        } catch (e) {
          fallbackPending = false;
          fallbackOn = false;
          return Promise.resolve(false);
        }
        return Promise.resolve(res).then((ok) => {
          fallbackPending = false;
          if (hasLock() || !isVisible()) {
            disableFallback();
            return false;
          }
          fallbackOn = ok !== false;
          return fallbackOn;
        }, () => {
          fallbackPending = false;
          fallbackOn = false;
          return false;
        });
      }

      function ensure(fromGesture) {
        if (fromGesture) {
          hadGesture = true;
          rapidReleases = 0;
        }
        if (!isVisible()) {
          disableFallback();
          return Promise.resolve(false);
        }
        if (hasLock()) {
          if (fallbackOn || fallbackRunning()) disableFallback();
          return Promise.resolve(true);
        }
        if (!requestLock) return enableFallback();
        if (pending) return pending;

        // If Wake Lock already failed on a gesture, start fallback synchronously
        // inside this gesture so strict autoplay policies accept it; if Wake Lock
        // succeeds right after, fallback is stopped immediately.
        if (fromGesture && lockFailedOnGesture && !fallbackRunning()) {
          enableFallback();
        }

        let req;
        try {
          req = requestLock();
        } catch (e) {
          if (fromGesture) lockFailedOnGesture = true;
          return enableFallback();
        }

        pending = Promise.resolve(req).then((s) => {
          pending = null;
          if (!s || s.released) return enableFallback();
          if (!isVisible()) {
            try { if (typeof s.release === "function") Promise.resolve(s.release()).catch(() => {}); } catch (e) {}
            return false;
          }
          sentinel = s;
          acquiredAt = now();
          lockFailedOnGesture = false;
          disableFallback();
          if (typeof s.addEventListener === "function") {
            s.addEventListener("release", () => {
              if (sentinel !== s) return;
              sentinel = null;
              if (!isVisible()) return;
              if (now() - acquiredAt < 1000) rapidReleases += 1;
              else rapidReleases = 0;
              if (rapidReleases >= 2) {
                enableFallback();
                return;
              }
              ensure(false);
            }, { once: true });
          }
          return true;
        }, () => {
          pending = null;
          if (fromGesture) lockFailedOnGesture = true;
          return enableFallback();
        });
        return pending;
      }

      function onVisibilityChange() {
        if (!isVisible()) {
          disableFallback();
          return Promise.resolve(false);
        }
        rapidReleases = 0;
        return ensure(false);
      }

      function check() {
        if (!isVisible()) return Promise.resolve(false);
        if (hasLock()) {
          if (fallbackOn || fallbackRunning()) disableFallback();
          return Promise.resolve(true);
        }
        if (rapidReleases >= 2 && fallbackRunning()) return Promise.resolve(true);
        return ensure(false);
      }

      function start() {
        if (!timer && setTimer && checkMs > 0) {
          timer = setTimer(() => { check(); }, checkMs);
        }
        return ensure(false);
      }

      function stop() {
        if (timer && clearTimer) {
          clearTimer(timer);
          timer = null;
        }
        disableFallback();
        if (sentinel && !sentinel.released && typeof sentinel.release === "function") {
          const s = sentinel;
          sentinel = null;
          try { Promise.resolve(s.release()).catch(() => {}); } catch (e) {}
        } else {
          sentinel = null;
        }
      }

      return {
        ensure,
        onGesture: () => ensure(true),
        onVisibilityChange,
        check,
        start,
        stop,
        state: () => ({ locked: hasLock(), fallback: fallbackRunning(), hadGesture }),
      };
    }

    return { VIDEO_SRC, create };
  });

  if (typeof module === "undefined" || !module.exports) {
    let video = null;
    let stopping = false;

    function ensureVideo() {
      if (video) return video;
      video = document.createElement("video");
      video.src = WakeKeeper.VIDEO_SRC;
      video.loop = true;
      video.muted = true;
      video.playsInline = true;
      video.preload = "auto";
      video.controls = false;
      video.tabIndex = -1;
      video.disablePictureInPicture = true;
      video.disableRemotePlayback = true;
      video.setAttribute("loop", "");
      video.setAttribute("muted", "");
      video.setAttribute("playsinline", "");
      video.setAttribute("webkit-playsinline", "");
      video.setAttribute("aria-hidden", "true");
      video.setAttribute("tabindex", "-1");
      video.setAttribute("disablepictureinpicture", "");
      video.setAttribute("disableremoteplayback", "");
      video.style.cssText = "position:fixed;left:-10px;top:-10px;width:1px;height:1px;opacity:0;pointer-events:none;";
      video.addEventListener("ended", () => {
        if (!stopping && !wake.state().locked && document.visibilityState === "visible") {
          video.currentTime = 0;
          const p = video.play();
          if (p && typeof p.catch === "function") p.catch(() => {});
        }
      });
      document.body.appendChild(video);
      return video;
    }

    const hasWakeLock = !!(navigator.wakeLock && typeof navigator.wakeLock.request === "function");
    const wake = WakeKeeper.create({
      isVisible: () => document.visibilityState === "visible",
      requestLock: hasWakeLock ? () => navigator.wakeLock.request("screen") : null,
      startFallback: () => {
        stopping = false;
        const v = ensureVideo();
        v.muted = true;
        const p = v.play();
        if (p && typeof p.then === "function") return p.then(() => true);
        return !v.paused;
      },
      stopFallback: () => {
        if (!video) return;
        stopping = true;
        try { video.pause(); } catch (e) {}
      },
      isFallbackActive: () => !!(video && !video.paused && !video.ended),
      setInterval: (fn, ms) => setInterval(fn, ms),
      clearInterval: (id) => clearInterval(id),
      checkMs: 30000,
    });

    window.keepAwake = () => wake.onGesture();

    document.addEventListener("visibilitychange", () => wake.onVisibilityChange());
    window.addEventListener("pageshow", () => wake.ensure(false));
    window.addEventListener("focus", () => wake.ensure(false));
    document.addEventListener("fullscreenchange", () => wake.ensure(false));
    document.addEventListener("webkitfullscreenchange", () => wake.ensure(false));
    for (const ev of ["pointerdown", "touchend", "click"]) {
      document.addEventListener(ev, () => wake.onGesture(), { passive: true });
    }
    wake.start();
  }
