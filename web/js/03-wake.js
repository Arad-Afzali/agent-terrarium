  // ---------- keep the screen on ----------
  // Holds one Screen Wake Lock sentinel and re-acquires it when dropped or when
  // the page returns to view. Falls back to an in-viewport silent audio+video
  // loop when Wake Lock is missing (plain http:// on local Wi-Fi, older iOS) or
  // refused, and runs it alongside Wake Lock on iOS/iPadOS Home Screen apps
  // where standalone Wake Lock can resolve without preventing auto-lock.
  // The pure controller is exported so Node can test it (tests/wake.test.js).
  (function (root, factory) {
    const api = factory();
    if (typeof module !== "undefined" && module.exports) module.exports = api;
    else root.WakeKeeper = api;
  })(typeof globalThis !== "undefined" ? globalThis : this, function () {
    // 6s 1fps 16x16 black Constrained Baseline H.264 + 44.1kHz mono silent AAC MP4.
    // Includes a silent audio track so WebKit's display-sleep heuristic treats it
    // as active media playback once unmuted on a user gesture.
    const VIDEO_SRC = "data:video/mp4;base64," +
      "AAAAIGZ0eXBpc29tAAACAGlzb21pc28yYXZjMW1wNDEAAAl3bW9vdgAAAGxtdmhkAAAAAAAAAAAAAAAA" +
      "AAAD6AAAF3AAAQAAAQAAAAAAAAAAAAAAAAEAAAAAAAAAAAAAAAAAAAABAAAAAAAAAAAAAAAAAABAAAAA" +
      "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAwAAAk10cmFrAAAAXHRraGQAAAADAAAAAAAAAAAAAAAB" +
      "AAAAAAAAF3AAAAAAAAAAAAAAAAAAAAAAAAEAAAAAAAAAAAAAAAAAAAABAAAAAAAAAAAAAAAAAABAAAAA" +
      "ABAAAAAQAAAAAAAkZWR0cwAAABxlbHN0AAAAAAAAAAEAABdwAAAAAAABAAAAAAHFbWRpYQAAACBtZGhk" +
      "AAAAAAAAAAAAAAAAAABAAAABgABVxAAAAAAALWhkbHIAAAAAAAAAAHZpZGUAAAAAAAAAAAAAAABWaWRl" +
      "b0hhbmRsZXIAAAABcG1pbmYAAAAUdm1oZAAAAAEAAAAAAAAAAAAAACRkaW5mAAAAHGRyZWYAAAAAAAAA" +
      "AQAAAAx1cmwgAAAAAQAAATBzdGJsAAAAuHN0c2QAAAAAAAAAAQAAAKhhdmMxAAAAAAAAAAEAAAAAAAAA" +
      "AAAAAAAAAAAAABAAEABIAAAASAAAAAAAAAABDExhdmMgbGlieDI2NAAAAAAAAAAAAAAAAAAAAAAAAAAA" +
      "GP//AAAALmF2Y0MBQsAe/+EAFWdCwB7d7ARAAAADAEAAAAMAg8WL4AEABmjOAZRMgAAAABBwYXNwAAAA" +
      "AQAAAAEAAAAUYnRydAAAAAAAAACAAAAAAAAAABhzdHRzAAAAAAAAAAEAAAAGAABAAAAAABxzdHNjAAAA" +
      "AAAAAAEAAAABAAAAAQAAAAEAAAAUc3RzegAAAAAAAAAQAAAABgAAAChzdGNvAAAAAAAAAAYAAAm8AAAK" +
      "fAAACzgAAAv0AAAMsAAADWwAAAZ5dHJhawAAAFx0a2hkAAAAAwAAAAAAAAAAAAAAAgAAAAAAABdwAAAA" +
      "AAAAAAAAAAABAQAAAAABAAAAAAAAAAAAAAAAAAAAAQAAAAAAAAAAAAAAAAAAQAAAAAAAAAAAAAAAAAAA" +
      "JGVkdHMAAAAcZWxzdAAAAAAAAAABAAAXcAAABAAAAQAAAAAF8W1kaWEAAAAgbWRoZAAAAAAAAAAAAAAA" +
      "AAAArEQABA2YVcQAAAAAAC1oZGxyAAAAAAAAAABzb3VuAAAAAAAAAAAAAAAAU291bmRIYW5kbGVyAAAA" +
      "BZxtaW5mAAAAEHNtaGQAAAAAAAAAAAAAACRkaW5mAAAAHGRyZWYAAAAAAAAAAQAAAAx1cmwgAAAAAQAA" +
      "BWBzdGJsAAAAfnN0c2QAAAAAAAAAAQAAAG5tcDRhAAAAAAAAAAEAAAAAAAAAAAABABAAAAAArEQAAAAA" +
      "ADZlc2RzAAAAAAOAgIAlAAIABICAgBdAFQAAAAAAH0AAAAWSBYCAgAUSCFblAAaAgIABAgAAABRidHJ0" +
      "AAAAAAAAH0AAAAWSAAAAIHN0dHMAAAAAAAAAAgAAAQMAAAQAAAAAAQAAAZgAAAA0c3RzYwAAAAAAAAAD" +
      "AAAAAQAAAAEAAAABAAAAAgAAACwAAAABAAAAAwAAACsAAAABAAAEJHN0c3oAAAAAAAAAAAAAAQQAAAAV" +
      "AAAABAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAE" +
      "AAAABAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAE" +
      "AAAABAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAE" +
      "AAAABAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAE" +
      "AAAABAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAE" +
      "AAAABAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAE" +
      "AAAABAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAE" +
      "AAAABAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAE" +
      "AAAABAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAE" +
      "AAAABAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAE" +
      "AAAABAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAE" +
      "AAAABAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAE" +
      "AAAABAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAE" +
      "AAAABAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAE" +
      "AAAABAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAE" +
      "AAAABAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAE" +
      "AAAABAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAE" +
      "AAAAFQAAAAQAAAAEAAAABAAAACxzdGNvAAAAAAAAAAcAAAmnAAAJzAAACowAAAtIAAAMBAAADMAAAA18" +
      "AAAAGnNncGQBAAAAcm9sbAAAAAIAAAAB//8AAAAcc2JncAAAAAByb2xsAAAAAQAAAQQAAAABAAAAPXVk" +
      "dGEAAAA1bWV0YQAAAAAAAAAhaGRscgAAAAAAAAAAbWRpcmFwcGwAAAAAAAAAAAAAAAAIaWxzdAAAAAhm" +
      "cmVlAAAEmm1kYXTeAgBMYXZjNjIuMjguMTAwAAIwQA4AAAAMZYiEBXOcmKAAISOAARggBwEYIAcBGCAH" +
      "ARggBwEYIAcBGCAHARggBwEYIAcBGCAHARggBwEYIAcBGCAHARggBwEYIAcBGCAHARggBwEYIAcBGCAH" +
      "ARggBwEYIAcBGCAHARggBwEYIAcBGCAHARggBwEYIAcBGCAHARggBwEYIAcBGCAHARggBwEYIAcBGCAH" +
      "ARggBwEYIAcBGCAHARggBwEYIAcBGCAHARggBwEYIAcBGCAHARggBwEYIAcAAAAMZYiCAeznJigACO/g" +
      "ARggBwEYIAcBGCAHARggBwEYIAcBGCAHARggBwEYIAcBGCAHARggBwEYIAcBGCAHARggBwEYIAcBGCAH" +
      "ARggBwEYIAcBGCAHARggBwEYIAcBGCAHARggBwEYIAcBGCAHARggBwEYIAcBGCAHARggBwEYIAcBGCAH" +
      "ARggBwEYIAcBGCAHARggBwEYIAcBGCAHARggBwEYIAcBGCAHARggBwEYIAcBGCAHARggBwAAAAxliIQH" +
      "s5yYoAAjv4ABGCAHARggBwEYIAcBGCAHARggBwEYIAcBGCAHARggBwEYIAcBGCAHARggBwEYIAcBGCAH" +
      "ARggBwEYIAcBGCAHARggBwEYIAcBGCAHARggBwEYIAcBGCAHARggBwEYIAcBGCAHARggBwEYIAcBGCAH" +
      "ARggBwEYIAcBGCAHARggBwEYIAcBGCAHARggBwEYIAcBGCAHARggBwEYIAcBGCAHARggBwEYIAcBGCAH" +
      "AAAADGWIggHs5yYoAAjv4AEYIAcBGCAHARggBwEYIAcBGCAHARggBwEYIAcBGCAHARggBwEYIAcBGCAH" +
      "ARggBwEYIAcBGCAHARggBwEYIAcBGCAHARggBwEYIAcBGCAHARggBwEYIAcBGCAHARggBwEYIAcBGCAH" +
      "ARggBwEYIAcBGCAHARggBwEYIAcBGCAHARggBwEYIAcBGCAHARggBwEYIAcBGCAHARggBwEYIAcBGCAH" +
      "ARggBwEYIAcAAAAMZYiEB7OcmKAAI7+AARggBwEYIAcBGCAHARggBwEYIAcBGCAHARggBwEYIAcBGCAH" +
      "ARggBwEYIAcBGCAHARggBwEYIAcBGCAHARggBwEYIAcBGCAHARggBwEYIAcBGCAHARggBwEYIAcBGCAH" +
      "ARggBwEYIAcBGCAHARggBwEYIAcBGCAHARggBwEYIAcBGCAHARggBwEYIAcBGCAHARggBwEYIAcBGCAH" +
      "ARggBwEYIAcBGCAHARggBwAAAAxliIIB7OcmKAAI7+ABGCAHARggBwEYIAcBGCAHARggBwEYIAcBGCAH" +
      "ARggBwEYIAcBGCAHARggBwEYIAcBGCAHARggBwEYIAcBGCAHARggBwEYIAcBGCAHARggBwEYIAcBGCAH" +
      "ARggBwEYIAcBGCAHARggBwEYIAcBGCAHARggBwEYIAcBGCAHARggBwEYIAcBGCAHARggBwEYIAcBGCAH" +
      "ARggBwEYIAfeAgBMYXZjNjIuMjguMTAwAAIwQA4BGCAHARggBwEYIAc=";

    function create(env) {
      const cfg = env || {};
      const isVisible = cfg.isVisible || (() => true);
      const requestLock = cfg.requestLock || null;
      const startFallback = cfg.startFallback || (() => Promise.resolve(false));
      const stopFallback = cfg.stopFallback || (() => {});
      const isFallbackActive = cfg.isFallbackActive || null;
      const isFallbackAudible = cfg.isFallbackAudible || null;
      const reinforce = !!cfg.reinforce;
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

      function needsAudioUpgrade(fromGesture) {
        return !!(fromGesture && isFallbackAudible && !isFallbackAudible());
      }

      function disableFallback() {
        fallbackOn = false;
        fallbackPending = false;
        try { stopFallback(); } catch (e) {}
      }

      function enableFallback(fromGesture) {
        if ((!reinforce && hasLock()) || !isVisible()) return Promise.resolve(false);
        if (!reinforce && !hadGesture) return Promise.resolve(false);
        const upgrade = needsAudioUpgrade(fromGesture);
        if (!upgrade && (fallbackRunning() || fallbackPending)) return Promise.resolve(true);
        fallbackPending = true;
        let res;
        try {
          // Call synchronously so media play() keeps the user gesture token on iOS.
          res = startFallback(!!fromGesture);
        } catch (e) {
          fallbackPending = false;
          if (!fallbackRunning()) fallbackOn = false;
          return Promise.resolve(false);
        }
        return Promise.resolve(res).then((ok) => {
          fallbackPending = false;
          if ((!reinforce && hasLock()) || !isVisible()) {
            disableFallback();
            return false;
          }
          fallbackOn = ok !== false;
          return fallbackOn;
        }, () => {
          fallbackPending = false;
          if (!fallbackRunning()) fallbackOn = false;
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
        if (reinforce && (!fallbackRunning() || needsAudioUpgrade(fromGesture))) {
          // On iOS/iPadOS standalone Home Screen apps, Wake Lock can resolve
          // without preventing auto-lock, so keep the video active alongside it.
          enableFallback(fromGesture);
        }
        if (hasLock()) {
          if (!reinforce && (fallbackOn || fallbackRunning())) disableFallback();
          return Promise.resolve(true);
        }
        if (!requestLock) return enableFallback(fromGesture);
        if (pending) return pending;

        // If Wake Lock already failed on a gesture, start fallback synchronously
        // inside this gesture so strict autoplay policies accept it; if Wake Lock
        // succeeds right after, fallback is stopped immediately (unless reinforce).
        if (fromGesture && lockFailedOnGesture && (!fallbackRunning() || needsAudioUpgrade(true))) {
          enableFallback(true);
        }

        let req;
        try {
          req = requestLock();
        } catch (e) {
          if (fromGesture) lockFailedOnGesture = true;
          return enableFallback(fromGesture);
        }

        pending = Promise.resolve(req).then((s) => {
          pending = null;
          if (!s || s.released) return enableFallback(false);
          if (!isVisible()) {
            try { if (typeof s.release === "function") Promise.resolve(s.release()).catch(() => {}); } catch (e) {}
            return false;
          }
          sentinel = s;
          acquiredAt = now();
          lockFailedOnGesture = false;
          if (!reinforce) disableFallback();
          if (typeof s.addEventListener === "function") {
            s.addEventListener("release", () => {
              if (sentinel !== s) return;
              sentinel = null;
              if (!isVisible()) return;
              if (now() - acquiredAt < 1000) rapidReleases += 1;
              else rapidReleases = 0;
              if (rapidReleases >= 2) {
                enableFallback(false);
                return;
              }
              ensure(false);
            }, { once: true });
          }
          return true;
        }, () => {
          pending = null;
          if (fromGesture) lockFailedOnGesture = true;
          return enableFallback(false);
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
        if (reinforce && !fallbackRunning()) enableFallback(false);
        if (hasLock()) {
          if (!reinforce && (fallbackOn || fallbackRunning())) disableFallback();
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
        state: () => ({ locked: hasLock(), fallback: fallbackRunning(), hadGesture, reinforce }),
      };
    }

    function isAppleStandalone(nav, mm) {
      const n = nav || (typeof navigator !== "undefined" ? navigator : {});
      const ua = n.userAgent || "";
      const appleTouch = /iPad|iPhone|iPod/.test(ua) ||
        ((/Macintosh/.test(ua) || n.platform === "MacIntel") && (n.maxTouchPoints || 0) > 1);
      const match = mm || (typeof matchMedia === "function" ? matchMedia : null);
      const standalone = n.standalone === true ||
        !!(match && match("(display-mode: standalone)").matches);
      return appleTouch && standalone;
    }

    return { VIDEO_SRC, create, isAppleStandalone };
  });

  if (typeof module === "undefined" || !module.exports) {
    let video = null;
    let stopping = false;
    let audioUnlocked = false;
    const reinforce = WakeKeeper.isAppleStandalone();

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
      // Stay inside the viewport with non-zero opacity: WebKit skips off-screen
      // or opacity:0 videos when deciding whether to keep the display awake.
      video.style.cssText = "position:fixed;left:0;top:0;width:1px;height:1px;opacity:0.01;pointer-events:none;";
      // Wrap before `ended` so iOS does not drop its display-sleep assertion at the loop edge.
      video.addEventListener("timeupdate", () => {
        if (!stopping && video.duration > 1 && video.currentTime > video.duration - 1.2) {
          video.currentTime = 0;
        }
      });
      video.addEventListener("ended", () => {
        if (!stopping && (reinforce || !wake.state().locked) && document.visibilityState === "visible") {
          video.currentTime = 0;
          const p = video.play();
          if (p && typeof p.catch === "function") p.catch(() => {});
        }
      });
      document.body.appendChild(video);
      return video;
    }

    function playVideo(v, muted) {
      v.muted = muted;
      if (muted) v.setAttribute("muted", "");
      else { v.removeAttribute("muted"); v.volume = 1; }
      const p = v.play();
      if (p && typeof p.then === "function") return p.then(() => true);
      return Promise.resolve(!v.paused);
    }

    const hasWakeLock = !!(navigator.wakeLock && typeof navigator.wakeLock.request === "function");
    const wake = WakeKeeper.create({
      isVisible: () => document.visibilityState === "visible",
      requestLock: hasWakeLock ? () => navigator.wakeLock.request("screen") : null,
      reinforce,
      startFallback: (fromGesture) => {
        stopping = false;
        const v = ensureVideo();
        const tryUnmuted = !!(fromGesture || audioUnlocked);
        if (!tryUnmuted) return playVideo(v, true).catch(() => false);
        return playVideo(v, false).then((ok) => {
          if (ok) { audioUnlocked = true; return true; }
          return playVideo(v, true).catch(() => false);
        }, () => {
          if (!fromGesture) audioUnlocked = false;
          return playVideo(v, true).catch(() => false);
        });
      },
      stopFallback: () => {
        if (!video) return;
        stopping = true;
        try { video.pause(); } catch (e) {}
      },
      isFallbackActive: () => !!(video && !video.paused && !video.ended),
      isFallbackAudible: () => !!(video && !video.paused && !video.ended && !video.muted),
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
    for (const ev of ["touchend", "click", "keydown"]) {
      document.addEventListener(ev, () => wake.onGesture(), { passive: true });
    }
    wake.start();
  }
