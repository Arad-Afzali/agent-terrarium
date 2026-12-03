#!/usr/bin/env python3
"""Agent Terrarium: desk pets on a spare phone or tablet that show what your
Claude Code chats are doing, with your usage beside them.

Claude Code calls this script itself, through its status line (usage) and its
hooks (what Claude is doing). The usage also comes from the Claude desktop
app's own web cache, which costs nothing to read. The script saves what it hears in one small file,
and `serve` shows it as a web page on the local network.

Commands:
  statusline        called by Claude Code's status line (reads JSON on stdin)
  hook <what>       called by Claude Code's hooks (reads JSON on stdin)
  run               what launchd runs: pushes to the Worker if one is set,
                    otherwise serves the page on the local network
  serve             serves the page on the local network
  usage             reads the usage the Claude app has cached, once now
  set-worker <url>  sends updates to the Cloudflare push Worker at <url>
  set-access <team-domain> <aud>
                    gives the page Worker your Cloudflare Access login
  set-weather <place> [<latitude> <longitude>]
                    shows that place's weather (off until set); without
                    coordinates it looks the place up by name
  install           adds the status line, hooks and launchd job
  uninstall         takes them all out again
  url               prints the address to open on the phone
  set-birthday MM-DD  the day the pets wear a party hat
  set-character <file or https link>
                    loads your own character (none takes it away)
"""

import base64
import ctypes
import fcntl
import hmac
import json
import os
import secrets
import shlex
import re
import shutil
import socket
import struct
import subprocess
import sys
import time
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, quote, urlparse

HERE = os.path.dirname(os.path.abspath(__file__))
HOME = os.path.expanduser("~")
DATA_DIR = os.path.join(HOME, ".agent-terrarium")
STATE_FILE = os.path.join(DATA_DIR, "state.json")
LOCK_FILE = os.path.join(DATA_DIR, "state.lock")
KEY_FILE = os.path.join(DATA_DIR, "key")
WORKER_FILE = os.path.join(DATA_DIR, "worker.json")
LOG_FILE = os.path.join(DATA_DIR, "log.txt")
# your own character, if you drew one: see "Your own character" in the README
CHARACTER_FILE = os.path.join(DATA_DIR, "character.json")
CHARACTER_MAX = 32000  # bytes
# The installed copy. launchd is not allowed to read ~/Desktop, so the
# server, hooks and status line all run from here.
APP_DIR = os.path.join(DATA_DIR, "app")
SETTINGS = os.path.join(HOME, ".claude", "settings.json")
PLIST_NAME = "com.agentterrarium.agent"
PLIST = os.path.join(HOME, "Library", "LaunchAgents", PLIST_NAME + ".plist")
PORT = 8765

# A session that sent nothing for this long is treated as gone.
SESSION_TIMEOUT = 3 * 60 * 60
# "working" with no news for this long probably means the session crashed.
WORKING_TIMEOUT = 30 * 60
# How long the pet celebrates after Claude finishes.
DONE_SECONDS = 20
# An open chat with nothing for this long dozes off.
DOZE_SECONDS = 30 * 60
# A task this long gets starry eyes when it is done.
LONG_TASK = 10 * 60
# what he holds for a tool: kept at least this long, gone this long after the last tool
TOOL_HOLD = 30
TOOL_SHOWN = 90
# A gap this long ends a stretch of use (for the break knock).
BREAK_GAP = 15 * 60
# Usage history: one point per 10 minutes, for 7 days.
HISTORY_STEP = 10 * 60
HISTORY_KEEP = 7 * 86400
# Weather from Open-Meteo (no key, no phone location), for the place set
# with `set-weather`. Nothing is asked until a place is set.
WEATHER_URL = ("https://api.open-meteo.com/v1/forecast?latitude=%s&longitude=%s"
               "&current=temperature_2m,weather_code,is_day&timezone=auto")
WEATHER_EVERY = 30 * 60
# Finding a place by name, once, when `set-weather` is given no coordinates.
PLACE_URL = "https://geocoding-api.open-meteo.com/v1/search?count=5&language=en&format=json&name=%s"
CONFIG_FILE = os.path.join(DATA_DIR, "config.json")


# ---------- the state file ----------

def empty_state():
    return {"usage": {}, "sessions": {}, "last_event": {}, "updated": 0}


def read_state():
    try:
        with open(STATE_FILE) as f:
            return json.load(f)
    except (OSError, ValueError):
        return empty_state()


def change_state(change):
    """Read the state, let `change` edit it, and save it, all under a lock
    (several hooks can run at the same time)."""
    os.makedirs(DATA_DIR, exist_ok=True)
    with open(LOCK_FILE, "w") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        state = read_state()
        change(state)
        state["updated"] = time.time()
        tmp = STATE_FILE + ".tmp"
        with open(tmp, "w") as f:
            json.dump(state, f)
        os.replace(tmp, STATE_FILE)


def log(text):
    try:
        os.makedirs(DATA_DIR, exist_ok=True)
        with open(LOG_FILE, "a") as f:
            f.write(time.strftime("%Y-%m-%d %H:%M:%S ") + text + "\n")
        # keep the log small
        if os.path.getsize(LOG_FILE) > 200_000:
            with open(LOG_FILE) as f:
                lines = f.readlines()[-500:]
            with open(LOG_FILE, "w") as f:
                f.writelines(lines)
    except OSError:
        pass


def read_stdin_json():
    try:
        return json.loads(sys.stdin.read() or "{}")
    except ValueError:
        return {}


# ---------- status line ----------

def window(limits, name):
    w = limits.get(name)
    if not isinstance(w, dict) or "used_percentage" not in w:
        return None
    return {"pct": float(w["used_percentage"]), "resets": w.get("resets_at")}


def save_usage(state, five, week, now):
    state["usage"] = {"five_hour": five, "seven_day": week, "t": now}
    point = [int(now), round(five["pct"], 1) if five else None, round(week["pct"], 1) if week else None]
    history = [h for h in state.get("history", []) if now - h[0] < HISTORY_KEEP]
    if history and now - history[-1][0] < HISTORY_STEP:
        history[-1] = point
    else:
        history.append(point)
    state["history"] = history


def cmd_statusline():
    data = read_stdin_json()
    limits = data.get("rate_limits") or {}
    five = window(limits, "five_hour")
    week = window(limits, "seven_day")

    try:
        def change(state):
            if five or week:
                save_usage(state, five, week, time.time())
            sid = data.get("session_id")
            if sid and sid in state["sessions"]:
                state["sessions"][sid]["t"] = time.time()
        change_state(change)
        log("statusline " + ("usage" if (five or week) else "no usage"))
    except Exception as e:
        log("statusline error: %s" % e)

    # What Claude Code shows in its own status line.
    parts = ["Agent Terrarium"]
    if five:
        parts.append("5h %d%%" % round(five["pct"]))
    if week:
        parts.append("week %d%%" % round(week["pct"]))
    print(" | ".join(parts))


# ---------- hooks ----------

def tool_kind(name):
    """Which prop the pet holds for a tool. Only this word leaves the Mac."""
    name = name or ""
    if name in ("Bash", "BashOutput", "KillShell", "KillBash"):
        return "bash"
    if name in ("Read", "Grep", "Glob", "LS", "NotebookRead"):
        return "read"
    if name in ("Edit", "Write", "MultiEdit", "NotebookEdit"):
        return "edit"
    if name in ("WebFetch", "WebSearch") or "browser" in name.lower() or "chrome" in name.lower():
        return "web"
    return "other"


def free_color(sessions, now):
    """The lowest colour number no open chat has. 0 is the brand colour."""
    used = [x.get("c") for x in sessions.values() if now - x.get("t", 0) < SESSION_TIMEOUT]
    c = 0
    while c in used:
        c += 1
    return c


def count_today(state, i):
    day = time.strftime("%Y-%m-%d")
    days = state.setdefault("days", {})
    days.setdefault(day, [0, 0, 0])[i] += 1
    for old in sorted(days)[:-14]:
        del days[old]


def claude_pid():
    """The Claude Code process that ran this hook: walk up from our parent
    until a process named claude (a shell may sit in between)."""
    pid = os.getppid()
    for _ in range(4):
        try:
            out = subprocess.run(["ps", "-o", "ppid=,comm=", "-p", str(pid)],
                                 capture_output=True, text=True, timeout=2).stdout.split(None, 1)
        except (OSError, subprocess.SubprocessError):
            return None
        if len(out) < 2:
            return None
        if os.path.basename(out[1].strip()) == "claude":
            return pid
        pid = int(out[0])
    return None


def chat_closed(s):
    """True once the chat's own process has ended, e.g. it was archived."""
    pid = s.get("pid")
    if not pid:
        return False
    try:
        os.kill(pid, 0)
    except ProcessLookupError:
        return True
    except OSError:
        pass
    return False


def cmd_hook(what):
    data = read_stdin_json()
    sid = data.get("session_id") or "unknown"
    now = time.time()
    pid = claude_pid() if what != "end" else None

    def change(state):
        sessions = state["sessions"]
        if what == "end":
            sessions.pop(sid, None)
            return
        s = sessions.get(sid)
        if not s or now - s.get("t", 0) > SESSION_TIMEOUT:
            s = {"state": "idle", "c": free_color(sessions, now)}
            sessions[sid] = s
        elif "c" not in s:
            s["c"] = free_color(sessions, now)  # a chat from before colours
        s["t"] = now
        if pid:
            s["pid"] = pid
        if data.get("transcript_path"):
            # helpers keep their own logs in a folder named after the chat
            s["dir"] = os.path.splitext(data["transcript_path"])[0]
        if data.get("cwd"):
            s["project"] = os.path.basename(data["cwd"].rstrip("/"))[:24]

        # a stretch of use, for the break knock
        active = state.get("active") or {}
        if now - active.get("last", 0) > BREAK_GAP:
            active["start"] = now
        active["last"] = now
        state["active"] = active

        if what in ("done", "failed"):
            since = s.get("since")
            s["ended"] = {"name": what, "t": now, "long": bool(since and now - since > LONG_TASK)}
            s["state"] = "idle"
            s["since"] = None
            # helpers sent to the background keep running after the turn ends,
            # so they stay until their own SubagentStop
            state["last_event"] = {"name": what, "t": now}
            if what == "done":
                count_today(state, 2)
        elif what == "working":
            if s.get("state") != "working" or not s.get("since"):
                s["since"] = now
            s["state"] = "working"
            count_today(state, 0)
        elif what == "tool":
            # A tool ran, so any question was answered and Claude is working.
            s["state"] = "working"
            s["since"] = s.get("since") or now
            # What he holds changes at most every TOOL_HOLD seconds, so a mix
            # of commands and reads doesn't flip the hat on and off. The last
            # tool wins once the hold is over.
            kind = tool_kind(data.get("tool_name"))
            showing = s.get("tool") and now - s.get("tool_t", 0) < TOOL_SHOWN
            if kind != s.get("tool") and not (showing and now - s.get("tool_since", 0) < TOOL_HOLD):
                s["tool"] = kind
                s["tool_since"] = now
            s["tool_t"] = now
            count_today(state, 1)
        elif what == "agent_start":
            # A helper that is sent a follow-up starts again with the same id,
            # and its old finished note is still in the chat log. Remember how
            # long the log was now, so only a note written after this counts.
            try:
                start = os.path.getsize(s["dir"] + ".jsonl")
            except (KeyError, OSError):
                start = 0
            s.setdefault("agents", {})[data.get("agent_id") or str(now)] = [now, start]
            s["state"] = "working"
            s["since"] = s.get("since") or now
        elif what == "agent_stop":
            s.setdefault("agents", {}).pop(data.get("agent_id") or "", None)
        elif what == "idle" and data.get("source") in ("compact", "resume"):
            # SessionStart also comes when a long chat compacts its context in
            # the middle of a turn, or is reopened: the chat goes on as it was
            pass
        else:
            s["state"] = what

    try:
        change_state(change)
        aid = data.get("agent_id") or ""
        src = " (%s)" % data["source"] if what == "idle" and data.get("source") else ""
        log("hook %s%s chat %s%s" % (what, src, sid[:8], " helper " + aid[:8] if aid else ""))
    except Exception as e:
        log("hook error: %s" % e)
    # Hooks must stay quiet and never block Claude Code.
    sys.exit(0)


# ---------- what the page shows ----------

HELPER_QUIET = 11 * 60  # longer than any one tool call can run


# chat log path -> (mtime, size, helper ids with a finished note, tool results)
chat_scans = {}
# (helper id, start time) -> (tool call id, ran in the foreground)
helper_meta = {}
# helpers already logged as gone
logged_gone = set()


def chat_log_ends(s):
    """What the end of the chat's own log says about its helpers. A background
    helper that ends leaves a <task-notification> with its id there; a
    foreground one leaves the result of the call that started it. Read again
    only when the log has changed. Both come back as id -> where in the log
    it was last seen, so a note from an earlier run of the same helper can
    be told apart from a new one."""
    path = s["dir"] + ".jsonl"
    try:
        st = os.stat(path)
    except OSError:
        return {}, {}
    old = chat_scans.get(path)
    if old and old[0] == st.st_mtime and old[1] == st.st_size:
        return old[2], old[3]
    first = max(0, st.st_size - 400_000)
    with open(path, "rb") as f:
        f.seek(first)
        tail = f.read()
    ended = {m.group(1).decode(): first + m.start() for m in re.finditer(rb"<task-id>(\w+)</task-id>", tail)}
    results = {m.group(1).decode(): first + m.start() for m in re.finditer(rb'"tool_use_id":"(toolu_\w+)"', tail)}
    chat_scans[path] = (st.st_mtime, st.st_size, ended, results)
    return ended, results


def read_helper_meta(s, aid, t):
    if (aid, t) not in helper_meta:
        try:
            with open(os.path.join(s["dir"], "subagents", "agent-%s.meta.json" % aid)) as f:
                meta = json.load(f)
            helper_meta[(aid, t)] = (meta.get("toolUseId"), meta.get("requestShape") == "foreground")
        except (OSError, ValueError):
            return None, False  # not written yet; try again next time
    return helper_meta[(aid, t)]


def helper_gone(s, aid, t, start, now):
    """Why a helper is no longer working, or None if it still is. SubagentStop
    can go missing (a helper stopped by hand never sends one), so look at the
    logs too."""
    if not s.get("dir"):
        return None
    ended, results = chat_log_ends(s)
    if ended.get(aid, -1) >= start:
        return "finished note"
    call, foreground = read_helper_meta(s, aid, t)
    if foreground and results.get(call, -1) >= start:
        return "result came back"
    path = os.path.join(s["dir"], "subagents", "agent-%s.jsonl" % aid)
    try:
        size = os.path.getsize(path)
        quiet = now - os.path.getmtime(path)
        with open(path, "rb") as f:
            f.seek(max(0, size - 1500))
            last = f.read().rstrip().splitlines()[-1]
    except (OSError, IndexError):
        return None
    if b"[Request interrupted" in last:
        return "interrupted"
    if quiet > HELPER_QUIET:
        return "quiet for 11 min"
    return None


def live_helpers(s, now):
    """Start times of the chat's helpers that are still working."""
    alive = []
    for aid, v in (s.get("agents") or {}).items():
        t, start = v if isinstance(v, list) else (v, 0)  # older entries: no start
        why = "30 min old" if now - t >= WORKING_TIMEOUT else helper_gone(s, aid, t, start, now)
        if not why:
            alive.append(t)
        elif (aid, t) not in logged_gone:
            logged_gone.add((aid, t))
            log("helper %s gone: %s" % (aid[:8], why))
    return alive


def chat_mood(s, now):
    age = now - s.get("t", 0)
    mood = s.get("state", "idle")
    if mood == "working" and age > WORKING_TIMEOUT:
        mood = "idle"
    ended = s.get("ended") or {}
    if mood == "idle" and now - ended.get("t", 0) < DONE_SECONDS:
        mood = ended.get("name", "done")
    elif mood == "idle" and age > DOZE_SECONDS:
        mood = "sleep"
    return mood


def read_config():
    try:
        with open(CONFIG_FILE) as f:
            return json.load(f)
    except (OSError, ValueError):
        return {}


def read_character():
    """Your own character from ~/.agent-terrarium/character.json, or None.
    Only plain fields go out; the page checks the drawing again before using it."""
    try:
        if os.path.getsize(CHARACTER_FILE) > CHARACTER_MAX:
            return None
        with open(CHARACTER_FILE) as f:
            c = json.load(f)
    except (OSError, ValueError):
        return None
    return clean_character(c)


def clean_character(c):
    """The plain fields of a character, or None if it has no drawing."""
    if not isinstance(c, dict) or not isinstance(c.get("art"), str) or not c["art"].strip():
        return None
    out = {"name": str(c.get("name") or "Mine")[:24], "art": c["art"]}
    if isinstance(c.get("color"), str):
        out["color"] = c["color"][:9]
    eyes = c.get("eyes")
    if (isinstance(eyes, list) and len(eyes) == 2 and all(
            isinstance(e, list) and len(e) == 4 and all(isinstance(n, (int, float)) for n in e) for e in eyes)):
        out["eyes"] = eyes
    for flag in ("robot", "arms", "solid"):
        if c.get(flag) is True:
            out[flag] = True
    return out


def streak(days):
    """Days in a row with at least one prompt, up to today (or yesterday)."""
    n = 0
    t = time.time()
    if not (days.get(time.strftime("%Y-%m-%d", time.localtime(t))) or [0])[0]:
        t -= 86400
    while (days.get(time.strftime("%Y-%m-%d", time.localtime(t))) or [0])[0]:
        n += 1
        t -= 86400
    return n


# chat log path -> (bytes already read, latest title)
chat_titles = {}


def chat_title(s):
    """The chat's name, as the app shows it in the sidebar. The app writes a
    custom-title line into the chat log whenever the name is set; the last one
    wins. Only the part of the log added since last time is read."""
    path = s.get("dir", "") + ".jsonl"
    try:
        size = os.path.getsize(path)
    except OSError:
        return ""
    done, title = chat_titles.get(path, (0, ""))
    if size < done:
        done, title = 0, ""  # the log was rewritten
    if size > done:
        with open(path, "rb") as f:
            f.seek(done)
            new = f.read()
        end = new.rfind(b"\n") + 1  # leave a half-written line for next time
        found = re.findall(rb'"customTitle":"((?:[^"\\]|\\.)*)"', new[:end])
        if found:
            try:
                title = json.loads(b'"' + found[-1] + b'"')
            except ValueError:
                pass
        done += end
        chat_titles[path] = (done, title)
    return " ".join(title.split())[:60]


def view():
    state = read_state()
    now = time.time()
    moods = []
    chats = []
    for s in state.get("sessions", {}).values():
        if now - s.get("t", 0) > SESSION_TIMEOUT:
            continue
        if "c" not in s:
            continue  # a chat from before colours; it shows up on its next hook
        if chat_closed(s):
            continue  # its chat was closed, even if no SessionEnd came
        mood = chat_mood(s, now)
        agents = live_helpers(s, now)
        if agents and mood not in ("working", "needs"):
            mood = "working"  # the turn ended but its helpers are still busy
        moods.append(mood)
        chats.append({
            "c": s.get("c", 0),
            "mood": mood,
            "project": s.get("project", ""),
            "title": chat_title(s),
            "tool": s.get("tool") if mood == "working" and now - s.get("tool_t", 0) < TOOL_SHOWN else None,
            "since": (s.get("since") or min(agents or [now])) if mood in ("working", "needs") else None,
            "agents": len(agents) if mood in ("working", "needs") else 0,
            "long": bool((s.get("ended") or {}).get("long")) if mood == "done" else False,
            "last": int(s.get("t", 0)) if mood == "idle" else None,  # the page hides chats idle for long
        })
    chats.sort(key=lambda x: x["c"])

    # count only the sessions doing what the pets show, not every chat
    # that is still open somewhere
    busy = 0
    if "needs" in moods:
        mood = "needs"
    elif "working" in moods:
        mood = "working"
    elif chats:
        mood = "idle"
    else:
        mood = "sleep"

    last = state.get("last_event") or {}
    if mood == "idle" and now - last.get("t", 0) < DONE_SECONDS:
        mood = last.get("name", "done")
    if mood in ("needs", "working"):
        busy = moods.count(mood)

    usage = state.get("usage") or {}
    for name in ("five_hour", "seven_day"):
        w = usage.get(name)
        # once a window has reset, it starts again from zero
        if w and w.get("resets") and w["resets"] < now:
            usage[name] = {"pct": 0, "resets": None}

    days = state.get("days") or {}
    week = []
    for i in range(6, -1, -1):
        day = time.strftime("%Y-%m-%d", time.localtime(now - i * 86400))
        week.append([day[5:]] + (days.get(day) or [0, 0, 0]))
    weather = state.get("weather")
    if weather and now - weather.get("t", 0) > 3 * 3600:
        weather = None

    mac = state.get("mac")
    if mac and now - mac.get("t", 0) < 60:
        mac = {"cpu": mac["cpu"], "gpu": mac["gpu"], "heat": mac["heat"],
               "mem": mac.get("mem"), "squeeze": mac.get("squeeze"),
               "swap": mac.get("swap"), "swapping": mac.get("swapping")}
    else:
        mac = None

    return {"mood": mood, "sessions": busy, "usage": usage, "now": now, "mac": mac,
            "chats": chats[:6], "week": week, "streak": streak(days),
            "history": state.get("history", []), "weather": weather,
            "active": state.get("active"), "birthday": read_config().get("birthday"),
            "character": read_character()}


# ---------- web server ----------

def read_key():
    with open(KEY_FILE) as f:
        return f.read().strip()


# The home-screen app's default name and icons, as the Worker serves them
# (worker/index.js); here every link carries the key.
def manifest(key):
    q = "?key=" + quote(key)
    return {"name": "Agent Terrarium", "short_name": "Terrarium", "start_url": "/" + q, "scope": "/",
            "display": "standalone", "background_color": "#000000", "theme_color": "#000000",
            "icons": [{"src": "/icon-%d.png%s" % (n, q), "sizes": "%dx%d" % (n, n), "type": "image/png"}
                      for n in (192, 512)]}


def page_icon(size):
    # the icons are the ones inside the page, so there is one copy of each
    with open(os.path.join(HERE, "index.html")) as f:
        m = re.search(r'sizes="%sx%s" href="data:image/png;base64,([^"]+)"' % (size, size), f.read())
    return base64.b64decode(m.group(1)) if m else None


class Handler(BaseHTTPRequestHandler):
    def key_ok(self, query):
        given = (query.get("key") or [""])[0]
        return hmac.compare_digest(given, self.server.key)

    def do_GET(self):
        url = urlparse(self.path)
        query = parse_qs(url.query)
        if not self.key_ok(query):
            self.send_error(404)
            return
        if url.path == "/":
            self.send_file(os.path.join(HERE, "index.html"), "text/html; charset=utf-8")
        elif url.path == "/state":
            self.send_json(view())
        elif url.path == "/manifest.webmanifest":
            self.send_json(manifest(self.server.key), "application/manifest+json")
        elif re.fullmatch(r"/icon-(192|512)\.png", url.path) and page_icon(url.path[6:9]):
            self.send_bytes(page_icon(url.path[6:9]), "image/png")
        elif url.path == "/events":
            self.send_events()
        else:
            self.send_error(404)

    def send_file(self, path, kind):
        with open(path, "rb") as f:
            self.send_bytes(f.read(), kind)

    def send_bytes(self, body, kind):
        self.send_response(200)
        self.send_header("Content-Type", kind)
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def send_json(self, data, kind="application/json"):
        self.send_bytes(json.dumps(data).encode(), kind)

    def send_events(self):
        # Server-sent events: the page keeps this open and gets every change.
        self.send_response(200)
        self.send_header("Content-Type", "text/event-stream")
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        last_sent = None
        last_time = 0
        try:
            while True:
                data = view()
                data_no_time = dict(data, now=0)
                if data_no_time != last_sent or time.time() - last_time > 15:
                    self.wfile.write(("data: " + json.dumps(data) + "\n\n").encode())
                    self.wfile.flush()
                    last_sent = data_no_time
                    last_time = time.time()
                time.sleep(0.5)
        except (BrokenPipeError, ConnectionResetError):
            pass

    def log_message(self, *args):
        pass  # no access log


def cmd_serve():
    server = ThreadingHTTPServer(("0.0.0.0", PORT), Handler)
    server.daemon_threads = True
    server.key = read_key()
    log("server started on port %d" % PORT)
    server.serve_forever()


# ---------- pushing to the Cloudflare Worker ----------

# Send at least this often, so the page knows the Mac is still there.
HEARTBEAT = 60


def read_worker():
    try:
        with open(WORKER_FILE) as f:
            return json.load(f)
    except (OSError, ValueError):
        return None


def push(worker, data):
    req = urllib.request.Request(
        worker["url"].rstrip("/") + "/push",
        data=json.dumps(data).encode(),
        headers={"Authorization": "Bearer " + worker["token"], "Content-Type": "application/json",
                 "User-Agent": "agent-terrarium"},
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=10) as res:
        res.read()


def cmd_push_loop(worker):
    log("pushing to " + worker["url"])
    last_sent = None
    last_time = 0
    last_error = 0
    while True:
        data = view()
        data_no_time = dict(data, now=0)
        if data_no_time != last_sent or time.time() - last_time > HEARTBEAT:
            try:
                push(worker, data)
                last_sent = data_no_time
                last_time = time.time()
            except Exception as e:
                # try again next second, but don't fill the log
                if time.time() - last_error > 300:
                    log("push failed: %s" % e)
                    last_error = time.time()
        time.sleep(1)


# ---------- usage from the Claude app ----------
# The Claude desktop app asks claude.ai for the usage whenever it shows or
# refreshes its usage bar, and its web cache keeps the answer on disk. Reading
# that file costs nothing: no message, no token, no request. Each cache file
# starts with a small header holding the address it came from, then the body,
# compressed with zstd. Idea from Codenotch, which reads the same file.

APP_CACHE = os.path.expanduser("~/Library/Application Support/Claude/Cache/Cache_Data")
ENTRY_MAGIC = 0xfcfb6d1ba7725c30
ZSTD_MAGIC = b"\x28\xb5\x2f\xfd"
USAGE_KEY = re.compile(r"claude\.ai/api/organizations/[0-9a-f-]+/usage(\?|$)")
MAX_ENTRY = 512 * 1024
APP_USAGE_EVERY = 30  # seconds between looks at the cache


def find_zstd():
    for path in ["/opt/homebrew/bin/zstd", "/usr/local/bin/zstd", shutil.which("zstd")]:
        if path and os.path.exists(path):
            return path
    return None


def app_cache_files(newer_than):
    """Cache files changed after `newer_than`, newest first."""
    found = []
    try:
        entries = os.scandir(APP_CACHE)
    except OSError:
        return []
    with entries:
        for e in entries:
            if not e.name.endswith("_0"):
                continue
            try:
                st = e.stat()
            except OSError:
                continue
            if st.st_mtime > newer_than and 24 < st.st_size <= MAX_ENTRY:
                found.append((st.st_mtime, e.path))
    found.sort(reverse=True)
    return found[:400]


def read_app_usage(path, zstd):
    """The usage answer in one cache file, or None if the file holds something else."""
    with open(path, "rb") as f:
        head = f.read(24 + 8192)
        if len(head) < 24 or struct.unpack("<Q", head[:8])[0] != ENTRY_MAGIC:
            return None
        key_len = struct.unpack("<I", head[12:16])[0]
        key = head[24:24 + key_len].decode("utf-8", "replace")
        if not USAGE_KEY.search(key):
            return None
        f.seek(24 + key_len)
        body = f.read(MAX_ENTRY)
    if body[:4] != ZSTD_MAGIC:
        return None
    # zstd stops after the body; what follows it in the file is the headers
    res = subprocess.run([zstd, "-dcq"], input=body, capture_output=True, timeout=10)
    text = res.stdout.decode("utf-8", "replace")
    return json.loads(text[:text.rfind("}") + 1])


def app_window(data, name):
    w = data.get(name)
    if not isinstance(w, dict) or w.get("utilization") is None:
        return None
    resets = None
    if w.get("resets_at"):
        from datetime import datetime
        resets = datetime.fromisoformat(w["resets_at"]).timestamp()
    return {"pct": float(w["utilization"]), "resets": resets}


def check_app_usage(newer_than=0):
    """Saves the newest usage the app has cached. Returns its time, or None."""
    zstd = find_zstd()
    if not zstd:
        log("app usage: zstd not found (brew install zstd)")
        return None
    for mtime, path in app_cache_files(newer_than):
        try:
            data = read_app_usage(path, zstd)
        except (OSError, ValueError, subprocess.SubprocessError):
            continue
        if not data:
            continue
        five = app_window(data, "five_hour")
        week = app_window(data, "seven_day")
        if not (five or week):
            continue

        def change(state):
            # a newer reading from the status line wins
            if mtime > ((state.get("usage") or {}).get("t") or 0):
                save_usage(state, five, week, mtime)
        change_state(change)
        log("app usage: %s%% session, %s%% week" % (five and five["pct"], week and week["pct"]))
        return mtime
    return None


def app_usage_loop():
    last = 0
    while True:
        try:
            last = check_app_usage(last) or last
        except Exception as e:
            log("app usage error: %s" % e)
        time.sleep(APP_USAGE_EVERY)


def weather_loop():
    """The set place's weather every 30 minutes. Only the Mac asks, with fixed coordinates."""
    while True:
        place = read_config().get("weather")
        if not place:
            time.sleep(60)  # not set: check again later, in case it is
            continue
        try:
            url = WEATHER_URL % (float(place["lat"]), float(place["lon"]))
            req = urllib.request.Request(url, headers={"User-Agent": "agent-terrarium"})
            with urllib.request.urlopen(req, timeout=15) as res:
                cur = json.loads(res.read())["current"]
            weather = {"temp": cur["temperature_2m"], "code": cur["weather_code"],
                       "day": cur["is_day"], "place": place["name"], "t": time.time()}

            def change(state):
                state["weather"] = weather
            change_state(change)
            time.sleep(WEATHER_EVERY)
        except Exception as e:
            log("weather failed: %s" % e)
            time.sleep(5 * 60)


# ---------- the Mac's CPU, GPU and heat ----------
# All three come from macOS without admin rights: CPU time from the kernel's
# counters, GPU use from the graphics driver (ioreg), and the heat level that
# macOS itself uses to slow things down (0 normal, 1 warm, 2 hot, 3+ very hot).

MAC_EVERY = 15  # seconds


def cpu_ticks(libc, host):
    ticks = (ctypes.c_uint * 4)()   # user, system, idle, nice
    count = ctypes.c_uint(4)
    libc.host_statistics(host, 3, ticks, ctypes.byref(count))   # 3 = CPU load
    return list(ticks)


def gpu_percent():
    out = subprocess.run(["ioreg", "-r", "-d", "1", "-c", "IOAccelerator"],
                         capture_output=True, timeout=5).stdout
    m = re.search(rb'"Device Utilization %"=(\d+)', out)
    return int(m.group(1)) if m else None


def sysctl_int(libc, name):
    v = ctypes.c_int()
    n = ctypes.c_size_t(ctypes.sizeof(v))
    if libc.sysctlbyname(name, ctypes.byref(v), ctypes.byref(n), None, 0) != 0:
        return None
    return v.value


def memory(libc):
    """Memory in use (percent) and how hard macOS is squeezing it: 0 fine,
    1 warning, 2 critical. Both are macOS's own numbers: the percent is 100
    minus the free percentage `memory_pressure` prints (cached files and
    memory it can squeeze count as free, so it reads lower than Activity
    Monitor's Memory Used), and the level is its memory pressure."""
    free = sysctl_int(libc, b"kern.memorystatus_level")
    level = sysctl_int(libc, b"kern.memorystatus_vm_pressure_level")
    if free is None:
        return None, None
    return round((100 - free) / 5) * 5, {1: 0, 2: 1, 4: 2}.get(level, 0)


class SwapUsage(ctypes.Structure):
    _fields_ = [("total", ctypes.c_uint64), ("avail", ctypes.c_uint64), ("used", ctypes.c_uint64),
                ("pagesize", ctypes.c_uint32), ("encrypted", ctypes.c_uint32)]


def swap_used(libc):
    """Swap on disk, in GB."""
    v = SwapUsage()
    n = ctypes.c_size_t(ctypes.sizeof(v))
    if libc.sysctlbyname(b"vm.swapusage", ctypes.byref(v), ctypes.byref(n), None, 0) != 0:
        return None
    return round(v.used / 2 ** 30, 1)


def swap_moves():
    """Pages macOS has moved to and from swap since it started."""
    out = subprocess.run(["vm_stat"], capture_output=True, timeout=5).stdout
    found = re.findall(rb"Swap(?:ins|outs):\s+(\d+)", out)
    return sum(int(x) for x in found) if len(found) == 2 else None


# Pages moved to or from swap in one MAC_EVERY that count as swapping now:
# 1000 pages of 16 KB is about 1 MB a second. A big swap that sits still costs
# nothing; only this traffic slows the Mac down.
SWAPPING = 1000


def mac_loop():
    libc = ctypes.CDLL("/usr/lib/libSystem.B.dylib")
    host = libc.mach_host_self()
    token = ctypes.c_int()
    libc.notify_register_check(b"com.apple.system.thermalpressurelevel", ctypes.byref(token))
    last = cpu_ticks(libc, host)
    moves = swap_moves()
    while True:
        time.sleep(MAC_EVERY)
        try:
            ticks = cpu_ticks(libc, host)
            busy = sum(ticks[i] - last[i] for i in (0, 1, 3))
            total = busy + ticks[2] - last[2]
            last = ticks
            heat = ctypes.c_uint64()
            libc.notify_get_state(token, ctypes.byref(heat))
            gpu = gpu_percent()
            mem, squeeze = memory(libc)
            now_moves = swap_moves()
            swapping = bool(moves is not None and now_moves is not None and now_moves - moves >= SWAPPING)
            moves = now_moves
            # rounded to 5%, so the page only updates when something really moves
            mac = {"cpu": round(100 * busy / total / 5) * 5 if total else 0,
                   "gpu": None if gpu is None else round(gpu / 5) * 5,
                   "heat": min(int(heat.value), 3), "mem": mem, "squeeze": squeeze,
                   "swap": swap_used(libc), "swapping": swapping, "t": time.time()}

            def change(state):
                state["mac"] = mac
            change_state(change)
        except Exception as e:
            log("mac reading failed: %s" % e)


def cmd_run():
    import threading
    threading.Thread(target=app_usage_loop, daemon=True).start()
    threading.Thread(target=mac_loop, daemon=True).start()
    threading.Thread(target=weather_loop, daemon=True).start()
    worker = read_worker()
    if worker:
        cmd_push_loop(worker)
    else:
        cmd_serve()


def cmd_set_worker(url):
    os.makedirs(DATA_DIR, exist_ok=True)
    token = secrets.token_urlsafe(32)
    # give the Worker the same token (wrangler reads it from stdin)
    subprocess.run(["wrangler", "secret", "put", "PUSH_TOKEN", "-c", "push.toml"], input=token.encode(),
                   cwd=os.path.join(HERE, "worker"), check=True)
    with open(WORKER_FILE, "w") as f:
        json.dump({"url": url, "token": token}, f)
    os.chmod(WORKER_FILE, 0o600)
    print("Saved. Run install again so the Mac starts pushing.")


def cmd_set_access(team, aud):
    """The page Worker lets in only people who passed this Access app's login.
    Both values are kept as Worker secrets, not in the code."""
    team = team.replace("https://", "").strip("/")
    for name, value in (("ACCESS_TEAM_DOMAIN", team), ("ACCESS_AUD", aud)):
        subprocess.run(["wrangler", "secret", "put", name], input=value.encode(),
                       cwd=os.path.join(HERE, "worker"), check=True)
    print("Saved on the page Worker.")


def find_place(name):
    """Up to five places with that name, biggest first, from Open-Meteo's place search."""
    req = urllib.request.Request(PLACE_URL % quote(name), headers={"User-Agent": "agent-terrarium"})
    with urllib.request.urlopen(req, timeout=15) as res:
        found = json.loads(res.read()).get("results") or []
    return found


def place_label(p):
    return ", ".join(x for x in (p.get("name"), p.get("admin1"), p.get("country")) if x)


def cmd_set_character(source):
    """Loads a character from a file or an https link. The one there before is
    kept as character.backup.json. `none` takes it away."""
    backup = os.path.join(DATA_DIR, "character.backup.json")
    if source == "none":
        if os.path.exists(CHARACTER_FILE):
            os.replace(CHARACTER_FILE, backup)
            print("Taken away (kept as %s)." % backup)
        else:
            print("There was no character to take away.")
        return
    try:
        if source.startswith("https://"):
            req = urllib.request.Request(source, headers={"User-Agent": "agent-terrarium"})
            with urllib.request.urlopen(req, timeout=15) as res:
                text = res.read(CHARACTER_MAX + 1)
        elif "://" in source:
            sys.exit("Only https links, or a file on this Mac.")
        else:
            with open(os.path.expanduser(source), "rb") as f:
                text = f.read(CHARACTER_MAX + 1)
    except (OSError, ValueError) as e:
        sys.exit("Could not read %s (%s)." % (source, e))
    if len(text) > CHARACTER_MAX:
        sys.exit("That file is too big (over %d KB)." % (CHARACTER_MAX // 1000))
    try:
        character = clean_character(json.loads(text))
    except ValueError:
        sys.exit("That is not a character file: it is not valid JSON.")
    if not character:
        sys.exit("That is not a character file: it needs an \"art\" drawing. See \"Your own character\" in the README.")
    os.makedirs(DATA_DIR, exist_ok=True)
    if os.path.exists(CHARACTER_FILE):
        shutil.copyfile(CHARACTER_FILE, backup)
    with open(CHARACTER_FILE, "w") as f:
        json.dump(character, f, indent=2)
    print("Saved %s. Pick it in Looks and sound; it shows within a few seconds." % character["name"])


def cmd_set_weather_by_name(name):
    try:
        found = find_place(name)
    except Exception as e:
        sys.exit("Could not look the place up (%s). Give its coordinates instead:\n"
                 "  set-weather %s <latitude> <longitude>" % (e, shlex.quote(name)))
    if not found:
        sys.exit("No place called %s found. Check the spelling, or give its coordinates:\n"
                 "  set-weather %s <latitude> <longitude>" % (name, shlex.quote(name)))
    pick = found[0]
    if len(found) > 1 and sys.stdin.isatty():
        for i, p in enumerate(found, 1):
            print("  %d. %s" % (i, place_label(p)))
        try:
            answer = input("Which one? [1] ").strip()
        except EOFError:
            answer = ""
        except KeyboardInterrupt:
            sys.exit("\nNothing saved.")
        if answer.isdigit() and 1 <= int(answer) <= len(found):
            pick = found[int(answer) - 1]
    print("Using %s (%.2f, %.2f)." % (place_label(pick), pick["latitude"], pick["longitude"]))
    cmd_set_weather(pick["name"], pick["latitude"], pick["longitude"])


def is_number(text):
    try:
        float(text)
        return True
    except ValueError:
        return False


def cmd_set_weather(name, lat, lon):
    config = read_config()
    config["weather"] = {"name": name, "lat": float(lat), "lon": float(lon)}
    os.makedirs(DATA_DIR, exist_ok=True)
    with open(CONFIG_FILE, "w") as f:
        json.dump(config, f)
    print("Saved. The weather shows within a minute.")


# ---------- install and uninstall ----------

def ours(command):
    return "agent_terrarium.py" in (command or "")


PYTHON = "/usr/bin/python3" if os.path.exists("/usr/bin/python3") else sys.executable


def command_for(*args):
    return " ".join(shlex.quote(a) for a in [PYTHON, os.path.join(APP_DIR, "agent_terrarium.py")] + list(args))


# hook event -> (matcher, what the pet does with it)
HOOKS = [
    ("SessionStart", "", "idle"),
    ("UserPromptSubmit", "", "working"),
    ("PostToolUse", "", "tool"),
    ("PermissionRequest", "", "needs"),
    ("Elicitation", "", "needs"),
    ("Notification", "permission_prompt|elicitation_dialog", "needs"),
    ("Stop", "", "done"),
    ("StopFailure", "", "failed"),
    ("SessionEnd", "", "end"),
    ("SubagentStart", "", "agent_start"),
    ("SubagentStop", "", "agent_stop"),
]


def load_settings():
    with open(SETTINGS) as f:
        return json.load(f)


def save_settings(settings):
    tmp = SETTINGS + ".agent-terrarium.tmp"
    with open(tmp, "w") as f:
        json.dump(settings, f, indent=2)
        f.write("\n")
    os.replace(tmp, SETTINGS)


def remove_ours(settings):
    hooks = settings.get("hooks", {})
    for event in list(hooks):
        groups = []
        for group in hooks[event]:
            group["hooks"] = [h for h in group.get("hooks", []) if not ours(h.get("command"))]
            if group["hooks"]:
                groups.append(group)
        if groups:
            hooks[event] = groups
        else:
            del hooks[event]
    if ours((settings.get("statusLine") or {}).get("command")):
        del settings["statusLine"]


def cmd_install():
    os.makedirs(DATA_DIR, exist_ok=True)
    if not os.path.exists(KEY_FILE):
        with open(KEY_FILE, "w") as f:
            f.write(secrets.token_urlsafe(12))
        os.chmod(KEY_FILE, 0o600)

    settings = load_settings()
    status = settings.get("statusLine")
    if status and not ours(status.get("command")):
        print("You already have a status line of your own. Not replacing it; stopping.")
        sys.exit(1)

    os.makedirs(APP_DIR, exist_ok=True)
    for name in ("agent_terrarium.py", "index.html"):
        shutil.copy(os.path.join(HERE, name), os.path.join(APP_DIR, name))

    backup = os.path.join(DATA_DIR, "settings.backup-%d.json" % int(time.time()))
    shutil.copy(SETTINGS, backup)
    # keep only the last few backups, one is made on every install
    old = sorted(f for f in os.listdir(DATA_DIR) if re.fullmatch(r"settings\.backup-\d+\.json", f))
    for f in old[:-5]:
        os.remove(os.path.join(DATA_DIR, f))

    remove_ours(settings)
    settings["statusLine"] = {"type": "command", "command": command_for("statusline")}
    hooks = settings.setdefault("hooks", {})
    for event, matcher, what in HOOKS:
        group = {"hooks": [{"type": "command", "command": command_for("hook", what), "timeout": 5}]}
        if matcher:
            group["matcher"] = matcher
        hooks.setdefault(event, []).append(group)
    save_settings(settings)
    print("Claude Code settings updated (backup: %s)" % backup)

    plist = """<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>%s</string>
  <key>ProgramArguments</key>
  <array>
    <string>%s</string>
    <string>%s</string>
    <string>run</string>
  </array>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>StandardErrorPath</key><string>%s</string>
</dict>
</plist>
""" % (PLIST_NAME, PYTHON, os.path.join(APP_DIR, "agent_terrarium.py"), os.path.join(DATA_DIR, "server-errors.txt"))
    subprocess.run(["launchctl", "bootout", "gui/%d/%s" % (os.getuid(), PLIST_NAME)], stderr=subprocess.DEVNULL)
    with open(PLIST, "w") as f:
        f.write(plist)
    # launchd needs a moment after bootout before it takes the job again
    for attempt in range(10):
        r = subprocess.run(["launchctl", "bootstrap", "gui/%d" % os.getuid(), PLIST], stderr=subprocess.DEVNULL)
        if r.returncode == 0:
            break
        time.sleep(1)
    else:
        sys.exit("Could not start the server; see `launchctl print gui/%d/%s`" % (os.getuid(), PLIST_NAME))
    print("Server started.")
    cmd_url()


def cmd_uninstall():
    settings = load_settings()
    remove_ours(settings)
    save_settings(settings)
    print("Agent Terrarium taken out of Claude Code settings.")
    subprocess.run(["launchctl", "bootout", "gui/%d/%s" % (os.getuid(), PLIST_NAME)], stderr=subprocess.DEVNULL)
    if os.path.exists(PLIST):
        os.remove(PLIST)
    print("Server stopped. Your data is still in %s (delete it if you want)." % DATA_DIR)


def local_ip():
    s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        s.connect(("192.168.0.1", 1))  # no packet is sent, this only picks the interface
        return s.getsockname()[0]
    except OSError:
        return "127.0.0.1"
    finally:
        s.close()


def cmd_url():
    worker = read_worker()
    if worker:
        # the Mac then only pushes to Cloudflare, so the Wi-Fi addresses are not served
        print("Anywhere (Cloudflare login):  " + worker["url"].replace("agent-terrarium-push.", "agent-terrarium."))
        return
    key = read_key()
    print("On Wi-Fi:  http://%s:%d/?key=%s" % (local_ip(), PORT, key))
    print("Over USB (Android, after `adb reverse tcp:%d tcp:%d`):  http://localhost:%d/?key=%s" % (PORT, PORT, PORT, key))


def main():
    args = sys.argv[1:]
    if not args:
        print(__doc__)
        return
    if args[0] == "statusline":
        cmd_statusline()
    elif args[0] == "hook" and len(args) > 1:
        cmd_hook(args[1])
    elif args[0] == "run":
        cmd_run()
    elif args[0] == "usage":
        print("usage updated" if check_app_usage() else "no usage found, see ~/.agent-terrarium/log.txt")
    elif args[0] == "set-worker" and len(args) > 1:
        cmd_set_worker(args[1])
    elif args[0] == "set-access" and len(args) > 2:
        cmd_set_access(args[1], args[2])
    elif args[0] == "set-weather" and len(args) == 4 and is_number(args[2]) and is_number(args[3]):
        cmd_set_weather(args[1], args[2], args[3])
    elif args[0] == "set-weather" and len(args) > 1:
        cmd_set_weather_by_name(" ".join(args[1:]))
    elif args[0] == "serve":
        cmd_serve()
    elif args[0] == "install":
        cmd_install()
    elif args[0] == "uninstall":
        cmd_uninstall()
    elif args[0] == "url":
        cmd_url()
    elif args[0] == "set-character" and len(args) > 1:
        cmd_set_character(args[1])
    elif args[0] == "set-birthday" and len(args) > 1:
        config = read_config()
        config["birthday"] = args[1]  # MM-DD
        with open(CONFIG_FILE, "w") as f:
            json.dump(config, f)
        print("Saved.")
    else:
        print(__doc__)


if __name__ == "__main__":
    main()
