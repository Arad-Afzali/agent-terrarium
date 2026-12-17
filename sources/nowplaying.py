"""What is playing in Music or Spotify on the Mac, via AppleScript.
Off until `set-nowplaying on`. Only asks apps that are already running, so it
never launches Music or Spotify. Not on Windows yet: there it gives None."""

import os
import subprocess
import time

EVERY = 10             # seconds between reads
WHEN_EMPTY = 60        # widget off: look again after this long
WHEN_FAILED = 60       # a failed read: try again after this long
TIMEOUT = 5            # seconds for osascript

APPS = ("Music", "Spotify")
SEP = "\x1f"

SCRIPT = """if application "%s" is running then
  tell application "%s"
    set st to player state as string
    if st is "playing" or st is "paused" then
      set trk to ""
      set art to ""
      try
        set trk to name of current track as string
      end try
      try
        set art to artist of current track as string
      end try
      return st & (ASCII character 31) & trk & (ASCII character 31) & art
    end if
    return st
  end tell
end if
return "stopped\""""


def running_apps(run=None):
    """Which of APPS are currently running, in APPS order."""
    run = run or (lambda cmd: subprocess.run(cmd, capture_output=True, timeout=TIMEOUT))
    res = run(["ps", "-axo", "comm"])
    if res.returncode != 0:
        raise RuntimeError("ps failed (%d)" % res.returncode)
    names = {os.path.basename(line.strip()) for line in res.stdout.decode("utf-8", "replace").splitlines()}
    return [app for app in APPS if app in names]


def parse(text, app, now=None):
    """One app's osascript output -> {playing, state, track, artist, app, t}."""
    parts = text.strip().split(SEP)
    state = (parts[0] or "stopped").strip().lower()
    if state not in ("playing", "paused"):
        state = "stopped"
    track = parts[1].strip() if len(parts) > 1 and parts[1].strip() else None
    artist = parts[2].strip() if len(parts) > 2 and parts[2].strip() else None
    if state == "stopped" or not track:
        return {"playing": False, "state": "stopped", "track": None, "artist": None,
                "app": None, "t": time.time() if now is None else now}
    return {
        "playing": state == "playing",
        "state": state,
        "track": track[:120],
        "artist": artist[:120] if artist else None,
        "app": app,
        "t": time.time() if now is None else now,
    }


def query_app(app, run=None, now=None):
    """Ask one running app via osascript. Raises on error or timeout."""
    run = run or (lambda cmd: subprocess.run(cmd, capture_output=True, timeout=TIMEOUT))
    res = run(["osascript", "-e", SCRIPT % (app, app)])
    if res.returncode != 0:
        err = res.stderr.decode("utf-8", "replace").strip()
        raise RuntimeError("osascript %s failed: %s" % (app, err or res.returncode))
    return parse(res.stdout.decode("utf-8", "replace"), app, now=now)


def read(config, run=None, now=None):
    """Now playing dict, or None when the widget is off."""
    if not config.get("nowplaying") or os.name == "nt":
        return None
    apps = running_apps(run=run)
    paused = None
    for app in apps:
        info = query_app(app, run=run, now=now)
        if info["playing"]:
            return info
        if info["track"] and paused is None:
            paused = info
    if paused is not None:
        return paused
    return {"playing": False, "state": "stopped", "track": None, "artist": None,
            "app": None, "t": time.time() if now is None else now}
