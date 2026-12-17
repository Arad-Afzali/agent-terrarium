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
  run               what launchd runs (on Windows, the login entry): pushes
                    to the Worker if one is set, otherwise serves the page on
                    the local network
  serve             serves the page on the local network
  preview [port]    tries this copy's page on the local network (port 8766)
                    beside the installed one: reads the same data, pushes
                    nothing to the Worker and installs nothing
  usage             reads the usage the Claude app has cached, once now
  set-worker <url>  sends updates to the Cloudflare push Worker at <url>
  set-access <team-domain> <aud>
                    gives the page Worker your Cloudflare Access login
  set-weather <place> [<latitude> <longitude>]
                    shows that place's weather (off until set); without
                    coordinates it looks the place up by name
  set-github on|off shows your open pull requests and their checks, read
                    with the GitHub CLI (off until set)
  set-nowplaying on|off
                    shows what is playing in Music or Spotify (off until set)
  set-calendar <url>  shows your calendar from its secret iCal address (off
                    until set; off takes it away). The address stays on this Mac.
  set-calendar-countdown <words>
                    Coming up shows only all-day events whose title starts with
                    one of these words (all: every all-day event)
  install           adds the status line, hooks and launchd job (on Windows,
                    an entry that starts the server at login)
  uninstall         takes them all out again
  agy-hook          called by Antigravity's hooks (installed with the rest)
  url               prints the address to open on the phone
  set-birthday MM-DD  the day the pets wear a party hat
  set-workdays <days> the days the week bar's pace mark moves on, like
                    mon-fri, sun-thu or mon,wed,fri (all: every day)
  set-character <file or https link>
                    loads your own character (none takes it away)
  add-widget <folder>
                    adds and checks one of your own widgets
  remove-widget <id>
                    removes one of your own widgets
  widgets           lists your own widgets
"""

import base64
import hashlib
import hmac
import json
import math
import os
import secrets
import shlex
import re
import signal
import select
import shutil
import socket
import struct
import subprocess
import sys
import time
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, quote, urlparse, urlsplit

WINDOWS = os.name == "nt"
if WINDOWS:
    import msvcrt
else:
    import fcntl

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
# On Windows the server starts at login from this entry, and keeps its pid here
RUN_KEY = r"Software\Microsoft\Windows\CurrentVersion\Run"
RUN_NAME = "Agent Terrarium"
PID_FILE = os.path.join(DATA_DIR, "server.pid")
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
# The page shows at most this many chats.
CHATS_SHOWN = 6
# Chats that ended in this many hours are listed as recently done, at most RECENT_SHOWN.
RECENT_HOURS = 12
RECENT_SHOWN = 3
# A gap this long ends a stretch of use (for the break knock).
BREAK_GAP = 15 * 60
# Usage history: one point per 10 minutes, for 7 days.
HISTORY_STEP = 10 * 60
HISTORY_KEEP = 7 * 86400
# Finding a place by name, once, when `set-weather` is given no coordinates.
PLACE_URL = "https://geocoding-api.open-meteo.com/v1/search?count=5&language=en&format=json&name=%s"
CONFIG_FILE = os.path.join(DATA_DIR, "config.json")
SETTINGS_BODY_MAX = 8192
PLACE_QUERY_MAX = 100
WIDGET_MAX_OUTPUT = 16 * 1024
WIDGET_TIMEOUT = 10
WIDGET_TONES = {"green", "amber", "red", "blue", "purple", "grey"}
WIDGET_ID = re.compile(r"^[a-z0-9][a-z0-9_-]{0,39}$")
WIDGET_TEMPLATES = {"stat", "gauge", "list", "text"}


# ---------- the state file ----------

def empty_state():
    return {"usage": {}, "sessions": {}, "last_event": {}, "updated": 0}


def read_state():
    try:
        with open(os.path.join(DATA_DIR, "state.json"), encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return empty_state()


def change_state(change):
    """Read the state, let `change` edit it, and save it, all under a lock
    (several hooks can run at the same time)."""
    os.makedirs(DATA_DIR, exist_ok=True)
    with open(os.path.join(DATA_DIR, "state.lock"), "w") as lock:
        if WINDOWS:
            # locks the file's first byte; LK_LOCK gives up after 10 tries a second apart
            msvcrt.locking(lock.fileno(), msvcrt.LK_LOCK, 1)
        else:
            fcntl.flock(lock, fcntl.LOCK_EX)
        state = read_state()
        change(state)
        state["updated"] = time.time()
        tmp = os.path.join(DATA_DIR, "state.json.tmp")
        with open(tmp, "w", encoding="utf-8") as f:
            json.dump(state, f)
        replace_file(tmp, os.path.join(DATA_DIR, "state.json"))


def replace_file(tmp, path):
    """os.replace, tried again for a moment while someone reads `path`: on
    Windows a file that is open can't be replaced (the server reads the state
    file all the time)."""
    for attempt in range(20):
        try:
            os.replace(tmp, path)
            return
        except PermissionError:
            if attempt == 19:
                raise
            time.sleep(0.05)


def log(text):
    try:
        os.makedirs(DATA_DIR, exist_ok=True)
        log_file = os.path.join(DATA_DIR, "log.txt")
        with open(log_file, "a", encoding="utf-8") as f:
            f.write(time.strftime("%Y-%m-%d %H:%M:%S ") + text + "\n")
        # keep the log small
        if os.path.getsize(log_file) > 200_000:
            with open(log_file, encoding="utf-8") as f:
                lines = f.readlines()[-500:]
            with open(log_file, "w", encoding="utf-8") as f:
                f.writelines(lines)
    except OSError:
        pass


def read_stdin_json():
    try:
        # Claude Code sends UTF-8; Windows would read it as cp1252
        stdin = getattr(sys.stdin, "buffer", None)
        return json.loads((stdin.read().decode("utf-8", "replace") if stdin else sys.stdin.read()) or "{}")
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
    # Claude Code's names, then Antigravity's
    if name in ("Bash", "BashOutput", "KillShell", "KillBash", "PowerShell", "run_command", "command_status",
                "send_command_input"):
        return "bash"
    if name in ("Read", "Grep", "Glob", "LS", "NotebookRead", "read_file", "view_file", "grep_search",
                "list_dir", "find_by_name", "view_file_outline", "view_code_item"):
        return "read"
    if name in ("Edit", "Write", "MultiEdit", "NotebookEdit", "write_file", "edit_file", "write_to_file",
                "replace_file_content", "multi_replace_file_content"):
        return "edit"
    if (name in ("WebFetch", "WebSearch", "search_web", "read_url_content") or
            "browser" in name.lower() or "chrome" in name.lower()):
        return "web"
    return "other"


AGY_C = 100   # Antigravity chats are numbered from here, so the page gives them their own colours


def free_color(sessions, now, agent=None):
    """The lowest colour number no open chat has. 0 is the brand colour;
    Antigravity chats count from AGY_C."""
    used = [x.get("c") for x in sessions.values() if now - x.get("t", 0) < SESSION_TIMEOUT]
    c = AGY_C if agent == "agy" else 0
    while c in used:
        c += 1
    return c


def _win_parents():
    """Every process on Windows: {pid: (parent pid, program name)}."""
    import ctypes
    from ctypes import wintypes

    class Entry(ctypes.Structure):
        _fields_ = [("dwSize", wintypes.DWORD), ("cntUsage", wintypes.DWORD),
                    ("th32ProcessID", wintypes.DWORD), ("th32DefaultHeapID", ctypes.c_void_p),
                    ("th32ModuleID", wintypes.DWORD), ("cntThreads", wintypes.DWORD),
                    ("th32ParentProcessID", wintypes.DWORD), ("pcPriClassBase", ctypes.c_long),
                    ("dwFlags", wintypes.DWORD), ("szExeFile", ctypes.c_wchar * 260)]

    k32 = ctypes.WinDLL("kernel32", use_last_error=True)
    k32.CreateToolhelp32Snapshot.restype = wintypes.HANDLE
    snap = k32.CreateToolhelp32Snapshot(2, 0)   # 2 = processes
    if snap in (None, wintypes.HANDLE(-1).value):
        return {}
    found = {}
    try:
        e = Entry()
        e.dwSize = ctypes.sizeof(Entry)
        ok = k32.Process32FirstW(wintypes.HANDLE(snap), ctypes.byref(e))
        while ok:
            found[e.th32ProcessID] = (e.th32ParentProcessID, e.szExeFile)
            ok = k32.Process32NextW(wintypes.HANDLE(snap), ctypes.byref(e))
    finally:
        k32.CloseHandle(wintypes.HANDLE(snap))
    return found


def _win_alive(pid):
    """True while a Windows process runs. One we may not look at counts as running."""
    import ctypes
    from ctypes import wintypes
    k32 = ctypes.WinDLL("kernel32", use_last_error=True)
    k32.OpenProcess.restype = wintypes.HANDLE
    handle = k32.OpenProcess(0x1000, False, pid)   # PROCESS_QUERY_LIMITED_INFORMATION
    if not handle:
        return ctypes.get_last_error() == 5        # access denied: it is there
    try:
        code = wintypes.DWORD()
        if not k32.GetExitCodeProcess(wintypes.HANDLE(handle), ctypes.byref(code)):
            return True
        return code.value == 259                   # STILL_ACTIVE
    finally:
        k32.CloseHandle(wintypes.HANDLE(handle))


def _win_started(pid):
    """When a Windows process started (a FILETIME number), or None. With its
    pid it names the process: Windows hands a pid on once it is free."""
    import ctypes
    from ctypes import wintypes
    k32 = ctypes.WinDLL("kernel32", use_last_error=True)
    k32.OpenProcess.restype = wintypes.HANDLE
    handle = k32.OpenProcess(0x1000, False, pid)   # PROCESS_QUERY_LIMITED_INFORMATION
    if not handle:
        return None
    try:
        times = [wintypes.FILETIME() for _ in range(4)]
        if not k32.GetProcessTimes(wintypes.HANDLE(handle), *[ctypes.byref(t) for t in times]):
            return None
        return (times[0].dwHighDateTime << 32) | times[0].dwLowDateTime
    finally:
        k32.CloseHandle(wintypes.HANDLE(handle))


def _win_popen_in_job(args, kill_on_close=False, **kwargs):
    """Popen on Windows with the process and everything it starts in a new
    job, so they can all be ended at once, even helpers whose parent has
    gone (taskkill /T can't find those). It starts suspended and runs only
    once it is in the job. With kill_on_close they all end when the job's
    handle closes, which happens at the latest when this process ends.
    Returns (proc, job); end them with _win_end_job, or just close the job."""
    import ctypes
    from ctypes import wintypes

    class Limits(ctypes.Structure):                # JOBOBJECT_EXTENDED_LIMIT_INFORMATION
        _fields_ = [("user_time", ctypes.c_int64 * 2), ("flags", wintypes.DWORD),
                    ("working_set", ctypes.c_size_t * 2), ("processes", wintypes.DWORD),
                    ("affinity", ctypes.c_size_t), ("priority", wintypes.DWORD),
                    ("scheduling", wintypes.DWORD), ("io", ctypes.c_uint64 * 6),
                    ("memory", ctypes.c_size_t * 4)]

    k32 = ctypes.WinDLL("kernel32", use_last_error=True)
    k32.CreateJobObjectW.restype = wintypes.HANDLE
    k32.OpenProcess.restype = wintypes.HANDLE
    job = k32.CreateJobObjectW(None, None)
    if job and kill_on_close:
        limits = Limits(flags=0x2000)              # JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE
        k32.SetInformationJobObject(wintypes.HANDLE(job), 9, ctypes.byref(limits), ctypes.sizeof(limits))
    flags = kwargs.pop("creationflags", 0) | 0x4  # CREATE_SUSPENDED
    try:
        proc = subprocess.Popen(args, creationflags=flags, **kwargs)
    except OSError:
        if job:
            k32.CloseHandle(wintypes.HANDLE(job))
        raise
    # PROCESS_SUSPEND_RESUME | PROCESS_SET_QUOTA | PROCESS_TERMINATE
    handle = k32.OpenProcess(0x0800 | 0x0100 | 0x0001, False, proc.pid)
    if not handle:                                 # it would stay suspended for ever
        proc.kill()
        proc.wait()
        _win_end_job(job, close_only=True)
        raise OSError("could not start %s" % args[0])
    if job:
        k32.AssignProcessToJobObject(wintypes.HANDLE(job), wintypes.HANDLE(handle))
    ctypes.WinDLL("ntdll").NtResumeProcess(wintypes.HANDLE(handle))
    k32.CloseHandle(wintypes.HANDLE(handle))
    return proc, job


def _win_end_job(job, close_only=False):
    """Ends every process in a job from _win_popen_in_job (unless close_only)
    and lets go of it."""
    import ctypes
    from ctypes import wintypes
    if not job:
        return
    k32 = ctypes.WinDLL("kernel32", use_last_error=True)
    if not close_only:
        k32.TerminateJobObject(wintypes.HANDLE(job), 1)
    k32.CloseHandle(wintypes.HANDLE(job))


def claude_pid():
    """The Claude Code process that ran this hook: walk up from our parent
    until a process named claude (a shell may sit in between)."""
    pid = os.getppid()
    if WINDOWS:
        try:
            tree = _win_parents()
        except OSError:
            return None
        for _ in range(4):
            if pid not in tree:
                return None
            parent, name = tree[pid]
            if name.lower() in ("claude.exe", "claude"):
                return pid
            pid = parent
        return None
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


def ancestor_pids(limit=12):
    """Ancestor pids of this process, closest first."""
    pids = []
    pid = os.getppid()
    while pid > 1 and len(pids) < limit and pid not in pids:
        pids.append(pid)
        if len(pids) >= limit:
            break
        try:
            out = subprocess.run(["ps", "-o", "ppid=", "-p", str(pid)],
                                 capture_output=True, text=True, timeout=2).stdout.strip()
            pid = int(out)
        except (OSError, ValueError, subprocess.SubprocessError):
            break
    return pids


def claude_parent(sessions, pids):
    """The sid of the Claude chat whose pid comes first in pids, or None."""
    if not sessions or not pids:
        return None
    by_pid = {}
    for sid, s in sessions.items():
        if isinstance(s, dict) and not s.get("agent") and s.get("pid"):
            prev = by_pid.get(s["pid"])
            if prev is None or s.get("t", 0) > sessions[prev].get("t", 0):
                by_pid[s["pid"]] = sid
    for pid in pids:
        if pid in by_pid:
            return by_pid[pid]
    return None


def claude_chat_for_agy(sessions, environ, pids_fn):
    """Find the Claude chat that started this agy run: env sid, then CLAUDE_PID,
    falling back to pids_fn() only when neither matched."""
    if not sessions:
        return None
    sid = environ.get("CLAUDE_CODE_SESSION_ID")
    if sid:
        s = sessions.get(sid)
        if isinstance(s, dict) and not s.get("agent"):
            return sid
    raw_pid = environ.get("CLAUDE_PID")
    if raw_pid:
        try:
            cpid = int(raw_pid)
        except (TypeError, ValueError):
            cpid = None
        if cpid:
            found = claude_parent(sessions, [cpid])
            if found:
                return found
    return claude_parent(sessions, pids_fn())


def agy_pid(pids, stop_pid=None):
    """Nearest ancestor named agy (below stop_pid), or the hook's parent pid."""
    for pid in pids:
        if pid == stop_pid:
            break
        try:
            out = subprocess.run(["ps", "-o", "comm=", "-p", str(pid)],
                                 capture_output=True, text=True, timeout=2).stdout.strip()
        except (OSError, subprocess.SubprocessError):
            break
        if os.path.basename(out) == "agy":
            return pid
    return os.getppid()


def chat_closed(s):
    """True once the chat's own process has ended, e.g. it was archived."""
    pid = s.get("pid")
    if not pid:
        return False
    if WINDOWS:
        # never os.kill here: on Windows it ends the process
        return not _win_alive(pid)
    try:
        os.kill(pid, 0)
    except ProcessLookupError:
        return True
    except OSError:
        pass
    return False


def keep_recent(state, s, now):
    """A chat that just ended is kept for the page's list of recently done chats."""
    ended = s.get("ended") or {}
    if not ended.get("t"):
        return  # it never finished a turn, so nothing was done
    try:
        title = chat_title(s)
    except Exception:
        title = ""
    keep = [r for r in state.get("recent") or [] if now - r.get("t", 0) < RECENT_HOURS * 3600]
    keep.append({"title": title, "project": s.get("project", ""), "c": s.get("c", 0),
                 "t": int(ended["t"]), "ran": ended.get("ran")})
    if s.get("agent"):
        keep[-1]["agent"] = s["agent"]
    state["recent"] = keep[-10:]


def recent_chats(state, now, closed=()):
    """The last RECENT_SHOWN chats that ended in the past RECENT_HOURS hours, newest
    first: [{"title", "project", "c", "t" (when it ended), "ran" (seconds it ran)}].
    They come from the chats kept when SessionEnd was seen, plus `closed`, chats
    whose end was never seen (their process died). Pure: no files are read."""
    out = []
    for r in list(state.get("recent") or []) + list(closed):
        t = r.get("t") or 0
        if not t or now - t >= RECENT_HOURS * 3600 or t > now + 60:
            continue
        ran = r.get("ran")
        out.append({"title": str(r.get("title") or "")[:60], "project": str(r.get("project") or "")[:24],
                    "c": int(r.get("c") or 0), "t": int(t),
                    "ran": int(ran) if isinstance(ran, (int, float)) and ran >= 0 else None})
        if r.get("agent") == "agy":
            out[-1]["agent"] = "agy"
    out.sort(key=lambda r: -r["t"])
    return out[:RECENT_SHOWN]


def mood_counts(moods):
    """Open chats by mood (only the moods that occur), for the page's +N more."""
    counts = {}
    for m in moods:
        counts[m] = counts.get(m, 0) + 1
    return counts


def cmd_hook(what, data=None, sid=None, agent=None, title=None, reply_json=False):
    """One hook event for one chat. Claude Code's hooks call it straight;
    Antigravity's come through cmd_agy_hook, which passes agent="agy"."""
    if data is None:
        data = read_stdin_json()
    sid = sid or data.get("session_id") or "unknown"
    now = time.time()
    pid = claude_pid() if what != "end" and not agent and not reply_json else None

    def change(state):
        sessions = state["sessions"]
        if what == "end":
            gone = sessions.pop(sid, None)
            if gone:
                keep_recent(state, gone, now)
            return
        s = sessions.get(sid)
        if not s or now - s.get("t", 0) > SESSION_TIMEOUT:
            s = {"state": "idle", "c": free_color(sessions, now, agent)}
            if agent:
                s["agent"] = agent
            sessions[sid] = s
        elif "c" not in s:
            s["c"] = free_color(sessions, now, agent)  # a chat from before colours
        s["t"] = now
        if title and not s.get("title"):
            s["title"] = title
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
            s["ended"] = {"name": what, "t": now, "long": bool(since and now - since > LONG_TASK),
                          "ran": int(now - since) if since else None}
            s["state"] = "idle"
            s["since"] = None
            # helpers sent to the background keep running after the turn ends,
            # so they stay until their own SubagentStop
            state["last_event"] = {"name": what, "t": now}
        elif what == "working":
            if s.get("state") != "working" or not s.get("since"):
                s["since"] = now
            s["state"] = "working"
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
        elif what == "agent_start":
            # A helper that is sent a follow-up starts again with the same id,
            # and its old finished note is still in the chat log. Remember how
            # long the log was now, so only a note written after this counts.
            try:
                start = os.path.getsize(s["dir"] + ".jsonl")
            except (KeyError, OSError):
                start = 0
            aid = data.get("agent_id") or str(now)
            s.setdefault("agents", {})[aid] = [now, start]
            if data.get("agy_pid"):
                s.setdefault("agy_pids", {})[aid] = data["agy_pid"]
            s["state"] = "working"
            s["since"] = s.get("since") or now
        elif what == "agent_stop":
            aid = data.get("agent_id") or ""
            s.setdefault("agents", {}).pop(aid, None)
            if "agy_pids" in s:
                s["agy_pids"].pop(aid, None)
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
        log("hook %s%s chat %s%s" % (what, src, sid[:12], " helper " + aid[:8] if aid else ""))
    except Exception as e:
        log("hook error: %s" % e)
    # Hooks must stay quiet and never block Claude Code or Antigravity. An
    # Antigravity hook answers with JSON: an empty object leaves the choice to it.
    if agent or reply_json:
        print("{}")
    sys.exit(0)


def agy_title(text):
    """A chat's name from its first message: the first line, cut short."""
    line = next((l.strip() for l in str(text or "").splitlines() if l.strip()), "")
    return " ".join(line.split())[:60]


def agy_event(data):
    """What one Antigravity hook event means: (what, sid, helper id or None, title),
    or None for an event that changes nothing. Pure, so tests can call it.
    A helper (subagent) has its own conversation under its parent's root; it
    shows as a helper of the parent's pet, as Claude's do."""
    event = data.get("hookEventName") or ""
    conv = str(data.get("conversationId") or "")
    root = str(data.get("rootConversationId") or conv)
    if not conv:
        return None
    sid = "agy-" + root
    helper = conv if conv != root else None
    first = event == "PreInvocation" and not data.get("invocationNum")
    if helper:
        if event == "Stop" and not data.get("continuationActive"):
            return ("agent_stop", sid, helper, None)
        if event == "SessionStart" or first:
            return ("agent_start", sid, helper, None)
        if event in ("PreToolUse", "PostToolUse"):
            return ("tool", sid, helper, None)
        return None
    if event == "SessionStart":
        return ("idle", sid, None, None)
    if event == "PreInvocation":
        return ("working", sid, None, agy_title(data.get("lastUserInput")) if first else None)
    if event in ("PreToolUse", "PostToolUse"):
        return ("tool", sid, None, None)
    if event == "Stop":
        if data.get("continuationActive"):
            return None   # it goes straight on with more work
        return ("failed" if data.get("terminationReason") == "ERROR" else "done", sid, None, None)
    return None


def cmd_agy_hook():
    """Antigravity's hooks (~/.gemini/config/hooks.json) all call this one
    command; the event's name comes in its JSON."""
    data = read_stdin_json()
    if not isinstance(data, dict):
        data = {}
    try:
        ev = agy_event(data)
    except Exception as e:
        log("agy hook error: %s" % e)
        ev = None
    if not ev:
        print("{}")
        sys.exit(0)
        return
    what, sid, helper, title = ev
    sessions = read_state().get("sessions") or {}
    pids = []

    def walk():
        pids.extend(ancestor_pids())
        return pids

    parent = claude_chat_for_agy(sessions, os.environ, walk)
    if parent:
        # agy was started from a Claude chat; show it as that chat's helper
        event = data.get("hookEventName") or ""
        first = event == "PreInvocation" and not data.get("invocationNum")
        if not helper and (event == "SessionStart" or first):
            pid = agy_pid(pids, sessions[parent].get("pid")) if pids else os.getppid()
            cmd_hook("agent_start", {"agent_id": sid, "agy_pid": pid}, sid=parent, reply_json=True)
        elif not helper and event == "Stop" and not data.get("continuationActive"):
            cmd_hook("agent_stop", {"agent_id": sid}, sid=parent, reply_json=True)
        else:
            print("{}")
            sys.exit(0)
        return
    paths = data.get("workspacePaths") or []
    cwd = paths[0] if paths and isinstance(paths[0], str) else data.get("cwd")
    tool = (data.get("toolCall") or {}).get("name") if isinstance(data.get("toolCall"), dict) else None
    cmd_hook(what, {"cwd": cwd, "tool_name": tool, "agent_id": helper}, sid=sid, agent="agy", title=title)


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
            with open(os.path.join(s["dir"], "subagents", "agent-%s.meta.json" % aid), encoding="utf-8") as f:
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


def agy_helper_gone(pid):
    """Why an agy helper is gone, or None if its process is still alive."""
    if not pid:
        return None
    try:
        os.kill(pid, 0)
    except ProcessLookupError:
        return "agy ended"
    except OSError:
        pass
    return None


def live_helpers(s, now):
    """Start times of the chat's helpers that are still working."""
    alive = []
    agy_pids = s.get("agy_pids") or {}
    for aid, v in (s.get("agents") or {}).items():
        t, start = v if isinstance(v, list) else (v, 0)  # older entries: no start
        if now - t >= WORKING_TIMEOUT:
            why = "30 min old"
        elif aid in agy_pids:
            why = agy_helper_gone(agy_pids[aid])
        else:
            why = helper_gone(s, aid, t, start, now)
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
        with open(CONFIG_FILE, encoding="utf-8") as f:
            config = json.load(f)
            return config if isinstance(config, dict) else {}
    except (OSError, ValueError):
        return {}


def read_character():
    """Your own character from ~/.agent-terrarium/character.json, or None.
    Only plain fields go out; the page checks the drawing again before using it."""
    try:
        if os.path.getsize(CHARACTER_FILE) > CHARACTER_MAX:
            return None
        with open(CHARACTER_FILE, encoding="utf-8") as f:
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


# chat log path -> (bytes already read, latest title)
chat_titles = {}


def chat_title(s):
    """The chat's name, as the app shows it in the sidebar. The app writes a
    custom-title line into the chat log whenever the name is set; the last one
    wins. Only the part of the log added since last time is read. An
    Antigravity chat keeps the name it was given from its first message."""
    if s.get("agent"):
        return s.get("title") or ""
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
    lost = []  # chats gone without a SessionEnd, for the recently done list
    for s in state.get("sessions", {}).values():
        gone = now - s.get("t", 0) > SESSION_TIMEOUT or chat_closed(s)
        if gone and (s.get("ended") or {}).get("t") and now - s["ended"]["t"] < RECENT_HOURS * 3600:
            lost.append({"title": chat_title(s), "project": s.get("project", ""), "c": s.get("c", 0),
                         "t": s["ended"]["t"], "ran": s["ended"].get("ran"), "agent": s.get("agent")})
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
            "t": s.get("t", 0),
        })
        if s.get("agent") == "agy":
            chats[-1]["agent"] = "agy"
    # Only CHATS_SHOWN reach the page. Keep the ones that matter (needs you,
    # working, just done, then the most recent), so a busy chat is never
    # dropped for an old sleeping one; then colour order, so pets keep places.
    rank = {"needs": 0, "working": 1, "done": 2, "failed": 2}
    chats.sort(key=lambda x: (rank.get(x["mood"], 3), -x["t"]))
    counts = mood_counts(moods)  # every open chat, not only the ones sent
    chats = chats[:CHATS_SHOWN]
    for x in chats:
        del x["t"]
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

    antigravity = state.get("antigravity")
    if isinstance(antigravity, dict) and (antigravity.get("five_hour") or antigravity.get("seven_day")):
        antigravity = dict(antigravity)
        for name in ("five_hour", "seven_day"):
            w = antigravity.get(name)
            if isinstance(w, dict) and w.get("resets") and w["resets"] < now:
                antigravity[name] = {"pct": 0, "resets": None}
    else:
        antigravity = None

    cfg = read_config()

    weather = state.get("weather")
    if weather and now - weather.get("t", 0) > 3 * 3600:
        weather = None

    air = state.get("air")
    if not cfg.get("weather") or (air and now - air.get("t", 0) > 3 * 3600):
        air = None

    calendar = state.get("calendar")
    if calendar and now - calendar.get("t", 0) > 12 * 3600:
        calendar = None
    if not cfg.get("calendar"):
        calendar = None

    mac = state.get("mac")
    if mac and now - mac.get("t", 0) < 10 * 60:
        mac = {"cpu": mac["cpu"], "gpu": mac["gpu"], "heat": mac["heat"],
               "mem": mac.get("mem"), "squeeze": mac.get("squeeze"),
               "swap": mac.get("swap"), "swapping": mac.get("swapping"),
               "t": mac["t"]}
    else:
        mac = None

    battery = state.get("battery")
    if battery and now - battery.get("t", 0) > 10 * 60:
        battery = None  # an old reading is worse than none

    disk = state.get("disk")
    if disk and now - disk.get("t", 0) > 30 * 60:
        disk = None

    nowplaying = state.get("nowplaying")
    if not cfg.get("nowplaying") or (nowplaying and now - nowplaying.get("t", 0) > 60):
        nowplaying = None

    own_widgets = {}
    values = state.get("widgets") or {}
    for config, _ in widget_configs():
        own_widgets[config["id"]] = {
            "name": config["name"], "template": config["template"],
            "sizes": config["sizes"], "data": values.get(config["id"]),
        }

    return {"mood": mood, "sessions": busy, "usage": usage, "antigravity": antigravity,
            "now": now, "mac": mac, "host": "pc" if WINDOWS else "mac", "battery": battery,
            "air": air, "nowplaying": nowplaying, "disk": disk,
            "chats": chats, "agents": {"recent": recent_chats(state, now, lost), "counts": counts},
            "history": state.get("history", []), "weather": weather, "calendar": calendar,
            "widgets": own_widgets,
            "active": state.get("active"), "birthday": cfg.get("birthday"),
            "workdays": cfg.get("workdays"),
            "character": read_character(), "prs": github_prs(state, now),
            "config": config_view()}


def github_prs(state, now):
    """The pull requests for the page: only while GitHub is on and the read is fresh."""
    prs = state.get("prs")
    if read_config().get("github") and prs and now - prs.get("t", 0) < 30 * 60:
        return prs
    return None


def github_config():
    """What the page's settings show about GitHub: on or off, and why it is hidden."""
    from sources import prs
    on = bool(read_config().get("github"))
    return {"on": on, "reason": prs.reason() if on else None}


def config_view():
    """The Mac's settings the page may see. The calendar address never goes out:
    only whether it is connected, when it was last read and the last error."""
    import sources.calendar as cal
    config = read_config()
    connected = bool((config.get("calendar") or {}).get("url"))
    weather = config.get("weather")
    if not isinstance(weather, dict):
        weather = None
    return {
        "place": {"name": weather.get("name")} if weather else None,
        "calendar": {"connected": connected, "read": cal.STATUS["read"] if connected else None,
                     "error": cal.STATUS["error"] if connected else None},
        "calendar_countdown": config.get("calendar_countdown", []),
        "github": github_config(),
        "nowplaying": {"on": bool(config.get("nowplaying"))},
        "workdays": config.get("workdays"),
        "birthday": config.get("birthday"),
    }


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
    with open(os.path.join(HERE, "index.html"), encoding="utf-8") as f:
        m = re.search(r'sizes="%sx%s" href="data:image/png;base64,([^"]+)"' % (size, size), f.read())
    return base64.b64decode(m.group(1)) if m else None


def page_csp(page, connect=""):
    """The Content Security Policy for the page: only its own inline script (by
    hash) runs, styles are inline only, and nothing loads from anywhere else."""
    hashes = " ".join("'sha256-%s'" % base64.b64encode(hashlib.sha256(s.encode("utf-8")).digest()).decode()
                      for s in re.findall(r"<script>(.*?)</script>", page, re.S))
    return ("default-src 'none'; script-src %s; style-src 'unsafe-inline'; img-src 'self' data:; "
            "media-src data:; connect-src 'self'%s; manifest-src 'self'; base-uri 'none'; form-action 'none'; "
            "frame-ancestors 'none'" % (hashes, connect))


SAFE_HEADERS = (("X-Content-Type-Options", "nosniff"), ("Referrer-Policy", "no-referrer"))


class Handler(BaseHTTPRequestHandler):
    def send_error(self, code, message=None, explain=None):
        super().send_error(code, message, explain)
        if WINDOWS and self.command == "POST":
            # Windows resets a connection closed with unread bytes, and the
            # browser may lose this answer: read what was sent first, briefly
            try:
                self.connection.settimeout(0.2)
                for _ in range(16):
                    if not self.connection.recv(65536):
                        break
            except OSError:
                pass

    def key_ok(self, query):
        given = (query.get("key") or [""])[0]
        return hmac.compare_digest(given.encode("utf-8"), self.server.key.encode("utf-8"))

    def same_origin(self):
        site = self.headers.get("Sec-Fetch-Site")
        if site and site != "same-origin":
            return False
        origin = self.headers.get("Origin")
        if origin:
            expected = "http://" + self.headers.get("Host", "")
            return hmac.compare_digest(origin.encode("utf-8"), expected.encode("utf-8"))
        return site == "same-origin"

    def do_GET(self):
        url = urlparse(self.path)
        query = parse_qs(url.query)
        if not self.key_ok(query):
            self.send_error(404)
            return
        if url.path == "/":
            with open(os.path.join(HERE, "index.html"), encoding="utf-8") as f:
                page = f.read()
            self.send_bytes(page.encode("utf-8"), "text/html; charset=utf-8",
                            (("Content-Security-Policy", page_csp(page)),))
        elif url.path == "/state":
            self.send_json(view())
        elif url.path == "/manifest.webmanifest":
            self.send_json(manifest(self.server.key), "application/manifest+json")
        elif re.fullmatch(r"/icon-(192|512)\.png", url.path) and page_icon(url.path[6:9]):
            self.send_bytes(page_icon(url.path[6:9]), "image/png")
        elif url.path == "/events":
            self.send_events()
        elif url.path == "/place":
            if not self.same_origin():
                self.send_error(403)
                return
            name = (query.get("q") or [""])[0]
            if not isinstance(name, str) or not name.strip() or len(name) > PLACE_QUERY_MAX:
                self.send_error(400)
                return
            try:
                found = find_place(name)
            except Exception:
                self.send_error(502)
                return
            self.send_json([{
                "name": p.get("name", ""),
                "admin1": p.get("admin1", ""),
                "country": p.get("country", ""),
                "latitude": p.get("latitude"),
                "longitude": p.get("longitude"),
            } for p in found[:5]])
        else:
            self.send_error(404)

    def do_POST(self):
        url = urlparse(self.path)
        query = parse_qs(url.query)
        if not self.key_ok(query):
            self.send_error(404)
            return
        if url.path != "/settings":
            self.send_error(404)
            return
        if not self.same_origin():
            self.send_error(403)
            return
        if self.headers.get_content_type() != "application/json":
            self.send_error(415)
            return
        try:
            length = int(self.headers.get("Content-Length", ""))
        except ValueError:
            self.send_error(411)
            return
        if length < 0:
            self.send_error(400)
            return
        if length > SETTINGS_BODY_MAX:
            self.send_error(413)
            return
        try:
            payload = json.loads(self.rfile.read(length))
            if not isinstance(payload, dict) or set(payload) != {"key", "value"}:
                raise ValueError("invalid setting")
            apply_setting(payload["key"], payload["value"])
        except (ValueError, TypeError):
            self.send_error(400)
            return
        self.send_json({"ok": True})

    def send_bytes(self, body, kind, extra=()):
        self.send_response(200)
        self.send_header("Content-Type", kind)
        self.send_header("Cache-Control", "no-store")
        for name, value in SAFE_HEADERS + tuple(extra):
            self.send_header(name, value)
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


class Server(ThreadingHTTPServer):
    # Windows lets a second server that asks for address reuse share the
    # port without an error, and the two would split the requests
    allow_reuse_address = not WINDOWS


def cmd_serve(port=PORT):
    server = Server(("0.0.0.0", port), Handler)
    server.daemon_threads = True
    server.key = read_key()
    log("server started on port %d" % port)
    server.serve_forever()


def cmd_preview(port=8766):
    """This copy's page beside the installed one, for trying a branch before it
    is installed. Chats and usage come from the installed copy's hooks, through
    the same state file; this copy only adds its own sources' readings."""
    import threading
    for name in SOURCES:
        threading.Thread(target=source_loop, args=(name,), daemon=True).start()
    threading.Thread(target=own_widgets_loop, daemon=True).start()
    print("Preview on Wi-Fi:  http://%s:%d/?key=%s" % (local_ip(), port, read_key()))
    print("Ctrl-C stops it.")
    cmd_serve(port)


# ---------- pushing to the Cloudflare Worker ----------

# Send at least this often, so the page knows the Mac is still there and
# settings queued in the Durable Object reach the Mac promptly.
HEARTBEAT = 15


def read_worker():
    try:
        with open(WORKER_FILE, encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return None


def push(worker, data, settings_ack=()):
    body = dict(data)
    body["_settings_ack"] = list(settings_ack)
    req = urllib.request.Request(
        worker["url"].rstrip("/") + "/push",
        data=json.dumps(body).encode(),
        headers={"Authorization": "Bearer " + worker["token"], "Content-Type": "application/json",
                 "User-Agent": "agent-terrarium"},
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=10) as res:
        return json.loads(res.read() or b"{}")


def cmd_push_loop(worker):
    log("pushing to " + worker["url"])
    last_sent = None
    last_time = 0
    last_error = 0
    settings_ack = []
    while True:
        data = view()
        data_no_time = dict(data, now=0)
        if data_no_time != last_sent or time.time() - last_time > HEARTBEAT:
            try:
                answer = push(worker, data, settings_ack)
                settings_ack = []
                for setting in answer.get("settings", []):
                    if not isinstance(setting, dict) or not isinstance(setting.get("id"), str):
                        continue
                    try:
                        apply_setting(setting.get("key"), setting.get("value"))
                    except (TypeError, ValueError):
                        log("queued setting refused: %s" % str(setting.get("key"))[:40])
                    settings_ack.append(setting["id"])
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


# ---------- sources: what the Mac reads for the page ----------
# Each module in sources/ has EVERY (seconds between reads) and read(config),
# which returns a dict, or None when there is nothing to show. Its result is
# saved in the state under the module's name ("weather", "mac"). A source may
# also have start() (called once first), START_AFTER (seconds to wait before
# the first read), WHEN_EMPTY (seconds to wait after None) and WHEN_FAILED
# (seconds to wait after an error); both default to EVERY.

SOURCES = ("weather", "mac", "battery", "calendar", "prs", "air", "nowplaying", "disk", "antigravity")


def source_step(name, mod):
    """One read of one source. Returns how many seconds to wait before the next."""
    try:
        result = mod.read(read_config())
        if result is None:
            return getattr(mod, "WHEN_EMPTY", mod.EVERY)

        def change(state):
            state[name] = result
        change_state(change)
        return mod.EVERY
    except Exception as e:
        log("%s failed: %s" % (name, e))
        return getattr(mod, "WHEN_FAILED", mod.EVERY)


def wall_sleep(seconds, step=20):
    """Waits until `seconds` of wall-clock time have passed. time.sleep stops
    counting while the Mac sleeps, so a 30-minute wait begun at night would
    still have minutes to run after waking, with the page showing nothing."""
    end = time.time() + seconds
    while True:
        left = end - time.time()
        if left <= 0:
            return
        time.sleep(min(step, left))


def source_loop(name):
    import importlib
    mod = importlib.import_module("sources." + name)
    if hasattr(mod, "start"):
        mod.start()
    wall_sleep(getattr(mod, "START_AFTER", 0))
    while True:
        wall_sleep(source_step(name, mod))


# ---------- your own widgets ----------

class WidgetError(ValueError):
    pass


def widget_dir():
    return os.path.join(DATA_DIR, "widgets")


def validate_widget_config(raw):
    if not isinstance(raw, dict):
        raise WidgetError("widget.json must be an object")
    wid = raw.get("id")
    if not isinstance(wid, str) or not WIDGET_ID.fullmatch(wid):
        raise WidgetError("id must use lowercase letters, numbers, - or _")
    name = raw.get("name")
    if not isinstance(name, str) or not name.strip() or len(name) > 80:
        raise WidgetError("name must be 1 to 80 characters")
    template = raw.get("template")
    if not isinstance(template, str) or template not in WIDGET_TEMPLATES:
        raise WidgetError("template must be stat, gauge, list or text")
    sizes = raw.get("sizes")
    if (not isinstance(sizes, list) or not sizes or
            any(size not in ("s", "m", "l") for size in sizes) or len(set(sizes)) != len(sizes)):
        raise WidgetError("sizes must be a non-empty list of unique s, m or l values")
    every = raw.get("every")
    if isinstance(every, bool) or not isinstance(every, int) or every < 30:
        raise WidgetError("every must be at least 30 seconds")
    command = raw.get("command")
    if (not isinstance(command, list) or not command or
            any(not isinstance(arg, str) or not arg or len(arg) > 4096 for arg in command)):
        raise WidgetError("command must be a list of non-empty argument strings")
    if sum(len(arg) for arg in command) > 8192:
        raise WidgetError("command is too long")
    return {"id": wid, "name": name, "template": raw["template"], "sizes": sizes[:],
            "every": every, "command": command[:]}


def read_widget_config(folder):
    path = os.path.join(folder, "widget.json")
    try:
        if os.path.getsize(path) > WIDGET_MAX_OUTPUT:
            raise WidgetError("widget.json is too large")
        with open(path, encoding="utf-8") as f:
            raw = json.load(f)
    except WidgetError:
        raise
    except (OSError, UnicodeError, ValueError):
        raise WidgetError("widget.json is missing or invalid JSON")
    config = validate_widget_config(raw)
    if os.path.basename(os.path.abspath(folder)) != config["id"]:
        raise WidgetError("folder name must match widget id")
    return config


def widget_configs(log_invalid=False):
    folder = widget_dir()
    try:
        entries = sorted(os.scandir(folder), key=lambda entry: entry.name)
    except OSError:
        return []
    configs = []
    for entry in entries:
        if not entry.is_dir(follow_symlinks=False):
            continue
        try:
            configs.append((read_widget_config(entry.path), entry.path))
        except WidgetError as e:
            if log_invalid:
                log("own widget %s: %s" % (entry.name, e))
    return configs


def _widget_text(source, key, result, required=False, limit=None):
    if key not in source:
        if required:
            raise WidgetError("missing " + key)
        return
    value = source[key]
    if not isinstance(value, str) or (limit is not None and len(value) > limit):
        raise WidgetError("invalid " + key)
    result[key] = value


def _widget_tone(source, result):
    if "tone" not in source:
        return
    tone = source["tone"]
    if not isinstance(tone, str):
        raise WidgetError("invalid tone")
    if tone in WIDGET_TONES:
        result["tone"] = tone


def validate_widget_data(template, raw):
    if not isinstance(raw, dict):
        raise WidgetError("output must be a JSON object")
    result = {}
    if template == "stat":
        value = raw.get("value")
        if isinstance(value, bool) or not isinstance(value, (str, int, float)):
            raise WidgetError("stat value must be text or a number")
        if isinstance(value, float) and not math.isfinite(value):
            raise WidgetError("stat value must be finite")
        result["value"] = value
        _widget_text(raw, "label", result, required=True)
        for key in ("unit", "sub"):
            _widget_text(raw, key, result)
        _widget_tone(raw, result)
    elif template == "gauge":
        value = raw.get("value")
        if (isinstance(value, bool) or not isinstance(value, (int, float)) or
                not 0 <= value <= 100 or not math.isfinite(value)):
            raise WidgetError("gauge value must be a number from 0 to 100")
        result["value"] = value
        _widget_text(raw, "label", result, required=True)
        for key in ("text", "sub"):
            _widget_text(raw, key, result)
        _widget_tone(raw, result)
    elif template == "list":
        _widget_text(raw, "label", result, required=True)
        items = raw.get("items")
        if not isinstance(items, list) or len(items) > 8:
            raise WidgetError("list items must be an array of at most 8 rows")
        result["items"] = []
        for item in items:
            if not isinstance(item, dict):
                raise WidgetError("list row must be an object")
            row = {}
            _widget_text(item, "title", row, required=True)
            for key in ("sub", "right"):
                _widget_text(item, key, row)
            _widget_tone(item, row)
            result["items"].append(row)
        _widget_text(raw, "footer", result)
    elif template == "text":
        _widget_text(raw, "label", result, required=True)
        _widget_text(raw, "title", result, required=True)
        lines = raw.get("lines")
        if not isinstance(lines, list) or not lines or len(lines) > 6 or any(not isinstance(line, str) for line in lines):
            raise WidgetError("text lines must be an array of 1 to 6 strings")
        result["lines"] = lines[:]
    else:
        raise WidgetError("unknown template")
    return result


def _widget_output_windows(command, folder):
    """run_widget_command's reading on Windows, where select() takes no pipes:
    a thread reads, and the command and all it started are ended on a timeout."""
    import threading
    if command and command[0] == "/usr/bin/python3":
        command = [sys.executable] + command[1:]   # so widgets written for the Mac run here too
    try:
        proc, job = _win_popen_in_job(command, cwd=folder, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE,
                                      stderr=subprocess.DEVNULL, creationflags=subprocess.CREATE_NO_WINDOW)
    except OSError:
        raise WidgetError("could not start command")
    output = bytearray()

    def read():
        while len(output) <= WIDGET_MAX_OUTPUT:
            chunk = proc.stdout.read1(4096)
            if not chunk:
                break
            output.extend(chunk)

    deadline = time.monotonic() + WIDGET_TIMEOUT
    reader = threading.Thread(target=read, daemon=True)
    reader.start()
    try:
        reader.join(WIDGET_TIMEOUT)
        if len(output) > WIDGET_MAX_OUTPUT:
            raise WidgetError("output exceeds 16 KB")
        if reader.is_alive():
            raise WidgetError("command timed out")
        try:
            status = proc.wait(timeout=max(0, deadline - time.monotonic()))
        except subprocess.TimeoutExpired:
            raise WidgetError("command timed out")
        if status:
            raise WidgetError("command exited with an error")
    except WidgetError:
        _win_end_job(job)
        job = None
        proc.kill()
        proc.wait()
        reader.join(1)
        raise
    finally:
        _win_end_job(job, close_only=True)
        if not reader.is_alive():
            proc.stdout.close()
    return output


def run_widget_command(config, folder):
    if WINDOWS:
        output = _widget_output_windows(list(config["command"]), folder)
        try:
            raw = json.loads(output.decode("utf-8"))
        except (UnicodeError, ValueError):
            raise WidgetError("output is not valid JSON")
        return validate_widget_data(config["template"], raw)
    try:
        proc = subprocess.Popen(config["command"], cwd=folder, stdout=subprocess.PIPE,
                                stderr=subprocess.DEVNULL, start_new_session=True)
    except OSError:
        raise WidgetError("could not start command")
    output = bytearray()
    deadline = time.monotonic() + WIDGET_TIMEOUT
    try:
        fd = proc.stdout.fileno()
        os.set_blocking(fd, False)
        while True:
            remaining = deadline - time.monotonic()
            if remaining <= 0:
                raise WidgetError("command timed out")
            ready, _, _ = select.select([fd], [], [], min(remaining, 0.1))
            if ready:
                chunk = os.read(fd, min(4096, WIDGET_MAX_OUTPUT + 1 - len(output)))
                if not chunk:
                    break
                output.extend(chunk)
                if len(output) > WIDGET_MAX_OUTPUT:
                    raise WidgetError("output exceeds 16 KB")
        try:
            status = proc.wait(timeout=max(0, deadline - time.monotonic()))
        except subprocess.TimeoutExpired:
            raise WidgetError("command timed out")
        if status:
            raise WidgetError("command exited with an error")
    except WidgetError:
        try:
            os.killpg(proc.pid, signal.SIGKILL)
        except OSError:
            proc.kill()
        proc.wait()
        raise
    finally:
        proc.stdout.close()
    try:
        raw = json.loads(output.decode("utf-8"))
    except (UnicodeError, ValueError):
        raise WidgetError("output is not valid JSON")
    return validate_widget_data(config["template"], raw)


def widget_step(config, folder):
    try:
        result = run_widget_command(config, folder)
    except WidgetError as e:
        log("own widget %s failed: %s" % (config["id"], e))
        result = None

    def change(state):
        values = state.setdefault("widgets", {})
        if result is None:
            values.pop(config["id"], None)
        else:
            values[config["id"]] = result
    change_state(change)
    return result


def own_widget_loop(config, folder):
    while os.path.isdir(folder):
        try:
            config = read_widget_config(folder)
        except WidgetError as e:
            log("own widget %s: %s" % (config["id"], e))
            return
        widget_step(config, folder)
        # wall-clock time: the monotonic clock stops while the Mac sleeps
        next_read = time.time() + config["every"]
        while os.path.isdir(folder) and time.time() < next_read:
            time.sleep(min(1, max(0, next_read - time.time())))


def own_widgets_loop():
    import threading
    active = {}
    while True:
        active = {wid: thread for wid, thread in active.items() if thread.is_alive()}
        for config, folder in widget_configs():
            if config["id"] not in active:
                thread = threading.Thread(target=own_widget_loop, args=(config, folder), daemon=True)
                active[config["id"]] = thread
                thread.start()
        time.sleep(1)


def cmd_add_widget(folder):
    try:
        config = read_widget_config(os.path.abspath(folder))
    except WidgetError as e:
        sys.exit("Cannot add widget: " + str(e))
    target_root = widget_dir()
    target = os.path.join(target_root, config["id"])
    if os.path.exists(target):
        sys.exit("A widget with that id is already installed.")
    os.makedirs(target_root, exist_ok=True)
    shutil.copytree(os.path.abspath(folder), target)
    result = widget_step(config, target)
    print("Added %s." % config["name"])
    if result is None:
        print("No data; see ~/.agent-terrarium/log.txt.")
    else:
        print(json.dumps(result, ensure_ascii=False))


def cmd_remove_widget(wid):
    if not isinstance(wid, str) or not WIDGET_ID.fullmatch(wid):
        sys.exit("Invalid widget id.")
    target = os.path.join(widget_dir(), wid)
    if not os.path.isdir(target):
        sys.exit("No such widget.")
    shutil.rmtree(target)

    def change(state):
        state.setdefault("widgets", {}).pop(wid, None)
    change_state(change)
    print("Removed %s." % wid)


def cmd_widgets():
    configs = widget_configs(log_invalid=True)
    if not configs:
        print("No own widgets added.")
        return
    for config, _ in configs:
        print("%s (%s; %s)" % (config["id"], config["name"], config["template"]))


def cmd_run(child=False):
    if WINDOWS and not child:
        keep_running()
        return
    import threading
    if not WINDOWS:   # the desktop app's cache is read on the Mac only
        threading.Thread(target=app_usage_loop, daemon=True).start()
    for name in SOURCES:
        threading.Thread(target=source_loop, args=(name,), daemon=True).start()
    widget_configs(log_invalid=True)
    threading.Thread(target=own_widgets_loop, daemon=True).start()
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
    with open(WORKER_FILE, "w", encoding="utf-8") as f:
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
    if not isinstance(name, str) or not name.strip() or len(name) > PLACE_QUERY_MAX:
        raise ValueError("invalid place search")
    req = urllib.request.Request(PLACE_URL % quote(name.strip()), headers={"User-Agent": "agent-terrarium"})
    with urllib.request.urlopen(req, timeout=15) as res:
        found = json.loads(res.read()).get("results") or []
    return found[:5] if isinstance(found, list) else []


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
    with open(CHARACTER_FILE, "w", encoding="utf-8") as f:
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
    apply_setting("weather", {"name": name, "lat": float(lat), "lon": float(lon)})
    print("Saved. The weather shows within a minute.")


def save_config(config):
    if not isinstance(config, dict):
        raise TypeError("config must be an object")
    os.makedirs(DATA_DIR, exist_ok=True)
    with open(CONFIG_FILE, "w", encoding="utf-8") as f:
        json.dump(config, f)
    os.chmod(CONFIG_FILE, 0o600)   # it may hold the calendar's secret address


SETTINGS_LOCK = __import__("threading").Lock()   # the page, the Worker and the CLI may write at once


def apply_setting(key, value):
    """Validate and save one Mac setting shared by the CLI and the page."""
    with SETTINGS_LOCK:
        return _apply_setting(key, value)


def _apply_setting(key, value):
    config = read_config()
    if key == "weather":
        if value is not None:
            if not isinstance(value, dict) or set(value) != {"name", "lat", "lon"}:
                raise ValueError("invalid weather place")
            name, lat, lon = value["name"], value["lat"], value["lon"]
            if (not isinstance(name, str) or not name.strip() or len(name) > 100 or
                    isinstance(lat, bool) or not isinstance(lat, (int, float)) or
                    isinstance(lon, bool) or not isinstance(lon, (int, float)) or
                    not (-90 <= lat <= 90) or not (-180 <= lon <= 180)):
                raise ValueError("invalid weather place")
            value = {"name": name.strip(), "lat": float(lat), "lon": float(lon)}
        if value is None:
            config.pop(key, None)
        else:
            config[key] = value
    elif key == "calendar":
        if value in (None, "off"):
            config.pop(key, None)
        elif (not isinstance(value, str) or len(value) > 2048 or
              urlsplit(value).scheme.lower() not in ("http", "https", "webcal") or
              not urlsplit(value).netloc):
            raise ValueError("invalid calendar address")
        else:
            config[key] = {"url": value}
    elif key == "calendar_countdown":
        if value is None:
            config.pop(key, None)
        elif (not isinstance(value, list) or len(value) > 20 or
              any(not isinstance(word, str) or not word.strip() or len(word) > 32 for word in value)):
            raise ValueError("invalid calendar countdown words")
        else:
            config[key] = [word.strip() for word in value]
    elif key in ("github", "nowplaying"):
        if not isinstance(value, bool):
            raise ValueError("setting must be on or off")
        config[key] = value
    elif key == "workdays":
        if value is None:
            config.pop(key, None)
        elif (not isinstance(value, list) or len(value) > 7 or
              any(type(day) is not int or day < 0 or day > 6 for day in value) or
              len(set(value)) != len(value)):
            raise ValueError("invalid workdays")
        else:
            config[key] = sorted(value)
    elif key == "birthday":
        if value is None:
            config.pop(key, None)
        elif not isinstance(value, str) or not re.fullmatch(r"\d{2}-\d{2}", value):
            raise ValueError("birthday must be MM-DD")
        else:
            try:
                time.strptime("2000-" + value, "%Y-%m-%d")
            except ValueError:
                raise ValueError("birthday must be a real date")
            config[key] = value
    else:
        raise ValueError("unknown setting")
    save_config(config)
    return config


def cmd_set_calendar(url):
    if url == "off":
        apply_setting("calendar", None)
        print("The calendar is off.")
        return
    try:
        apply_setting("calendar", url)
    except ValueError:
        sys.exit("That is not a web link. Use the secret iCal address from your calendar's settings.")
    print("Saved. The calendar shows within a minute.")


def cmd_set_calendar_countdown(text):
    words = [w for w in text.replace(",", " ").split() if w]
    if not words or words == ["all"]:
        apply_setting("calendar_countdown", None)
        print("Coming up shows every all-day event.")
    else:
        apply_setting("calendar_countdown", words)
        print("Coming up shows all-day events starting with: %s." % ", ".join(words))


def cmd_set_github(value):
    apply_setting("github", value == "on")
    print("Saved. Your pull requests show within a few minutes." if value == "on" else "Saved. Pull requests are off.")


def cmd_set_nowplaying(value):
    apply_setting("nowplaying", value == "on")
    print("Saved. What is playing shows within a minute." if value == "on" else "Saved. Now playing is off.")


DAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"]


def parse_workdays(text):
    """mon-fri, sun-thu, mon,wed,fri or all -> day numbers, 0 for Sunday.
    A range may go round the weekend (fri-mon). None if it can't be read."""
    days = set()
    for part in text.lower().replace(" ", "").split(","):
        ends = [x[:3] for x in part.split("-")]
        if not 1 <= len(ends) <= 2 or any(x not in DAYS for x in ends):
            return None
        a, b = DAYS.index(ends[0]), DAYS.index(ends[-1])
        days.update((a + i) % 7 for i in range((b - a) % 7 + 1))
    return sorted(days)


def cmd_set_workdays(text):
    if text.lower() == "all":
        apply_setting("workdays", None)
    else:
        days = parse_workdays(text)
        if not days:
            print("Days not understood. Try mon-fri, sun-thu, mon,wed,fri or all.")
            return
        apply_setting("workdays", days)
    config = read_config()
    print("Saved. The week's pace mark moves on %s." % (
        ", ".join(DAYS[d].title() for d in config["workdays"]) if "workdays" in config else "every day"))


def cmd_set_birthday(value):
    apply_setting("birthday", value)
    print("Saved.")


# ---------- install and uninstall ----------

def ours(command):
    return "agent_terrarium.py" in (command or "")


PYTHON = "/usr/bin/python3" if os.path.exists("/usr/bin/python3") else sys.executable
if WINDOWS:
    # python.exe for hooks and the status line (they answer on stdout), pythonw.exe
    # for the server, which then runs with no window
    PYTHON = re.sub(r"pythonw(?=[\d.]*\.exe$)", "python", sys.executable, flags=re.I)
    PYTHONW = re.sub(r"python(?=[\d.]*\.exe$)", "pythonw", PYTHON, flags=re.I)
    if not os.path.exists(PYTHONW):
        PYTHONW = PYTHON


def _short_path(path):
    """Windows' 8.3 name for a path that exists (C:/PROGRA~1/...), or None."""
    import ctypes
    buf = ctypes.create_unicode_buffer(1024)
    n = ctypes.windll.kernel32.GetShortPathNameW(path, buf, len(buf))
    return buf.value if 0 < n < len(buf) else None


def win_path(path):
    """A path that Git Bash, cmd and PowerShell all read the same way: forward
    slashes, and no space where Windows has a short name, else in quotes."""
    if " " in path:
        short = _short_path(path)
        if short and " " not in short:
            path = short
    path = path.replace("\\", "/")
    return '"%s"' % path if " " in path else path


def command_for(*args):
    if WINDOWS:
        return " ".join([win_path(PYTHON), win_path(os.path.join(APP_DIR, "agent_terrarium.py"))] + list(args))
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


# Antigravity's hooks: one user-wide file, shared by its CLI, app and IDE. Ours
# sit under their own name in it, so other hooks there are left as they are.
AGY_DIR = os.path.join(HOME, ".gemini")
AGY_HOOKS = os.path.join(AGY_DIR, "config", "hooks.json")
AGY_NAME = "agent-terrarium"
AGY_EVENTS = ("SessionStart", "PreInvocation", "Stop")   # plain lists of handlers
AGY_TOOL_EVENTS = ("PreToolUse", "PostToolUse")          # handlers under a matcher


def agy_hooks_entry():
    handler = {"type": "command", "command": command_for("agy-hook"), "timeout": 5}
    entry = {e: [dict(handler)] for e in AGY_EVENTS}
    for e in AGY_TOOL_EVENTS:
        entry[e] = [{"matcher": ".*", "hooks": [dict(handler)]}]
    return entry


def read_agy_hooks():
    try:
        with open(AGY_HOOKS, encoding="utf-8") as f:
            hooks = json.load(f)
    except FileNotFoundError:
        return {}
    if not isinstance(hooks, dict):
        raise ValueError("%s is not a JSON object" % AGY_HOOKS)
    return hooks


def write_agy_hooks(hooks):
    os.makedirs(os.path.dirname(AGY_HOOKS), exist_ok=True)
    tmp = AGY_HOOKS + ".agent-terrarium.tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(hooks, f, indent=2)
        f.write("\n")
    os.replace(tmp, AGY_HOOKS)


def install_agy_hooks():
    """Adds ours to Antigravity's hooks, when Antigravity is on this Mac. A file
    we cannot read is left alone, never overwritten."""
    if not os.path.isdir(AGY_DIR):
        return "Antigravity not found; its pets are off."
    try:
        hooks = read_agy_hooks()
    except (OSError, ValueError) as e:
        return "Antigravity hooks left alone (%s)." % e
    if os.path.exists(AGY_HOOKS):
        shutil.copy(AGY_HOOKS, os.path.join(DATA_DIR, "agy-hooks.backup.json"))
    hooks[AGY_NAME] = agy_hooks_entry()
    write_agy_hooks(hooks)
    return "Antigravity hooks updated (%s)." % AGY_HOOKS


def uninstall_agy_hooks():
    try:
        hooks = read_agy_hooks()
    except (OSError, ValueError):
        return
    if AGY_NAME in hooks:
        del hooks[AGY_NAME]
        write_agy_hooks(hooks)
        print("Agent Terrarium taken out of Antigravity's hooks.")


def load_settings():
    with open(SETTINGS, encoding="utf-8") as f:
        return json.load(f)


def save_settings(settings):
    tmp = SETTINGS + ".agent-terrarium.tmp"
    with open(tmp, "w", encoding="utf-8") as f:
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
    shutil.copytree(os.path.join(HERE, "sources"), os.path.join(APP_DIR, "sources"), dirs_exist_ok=True,
                    ignore=shutil.ignore_patterns("__pycache__"))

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
    print(install_agy_hooks())

    if WINDOWS:
        install_windows_startup()
        print("Server started. It starts again at every login (Task Manager, Startup apps: %s)." % RUN_NAME)
        cmd_url()
        return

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
    uninstall_agy_hooks()
    if WINDOWS:
        uninstall_windows_startup()
        print("Server stopped. Your data is still in %s (delete it if you want)." % DATA_DIR)
        return
    subprocess.run(["launchctl", "bootout", "gui/%d/%s" % (os.getuid(), PLIST_NAME)], stderr=subprocess.DEVNULL)
    if os.path.exists(PLIST):
        os.remove(PLIST)
    print("Server stopped. Your data is still in %s (delete it if you want)." % DATA_DIR)


# ---------- starting at login on Windows ----------
# launchd's place on Windows: a value under the user's Run key starts
# `run` at login, with no admin rights and no window. There `run` is a small
# keeper that starts the server and starts it again if it stops, as launchd's
# KeepAlive does.

def _winreg():
    import winreg
    return winreg


def install_windows_startup():
    reg = _winreg()
    value = '"%s" "%s" run' % (PYTHONW, os.path.join(APP_DIR, "agent_terrarium.py"))
    with reg.OpenKey(reg.HKEY_CURRENT_USER, RUN_KEY, 0, reg.KEY_SET_VALUE) as key:
        reg.SetValueEx(key, RUN_NAME, 0, reg.REG_SZ, value)
    stop_windows_server()
    start_windows_server()


def uninstall_windows_startup():
    reg = _winreg()
    try:
        with reg.OpenKey(reg.HKEY_CURRENT_USER, RUN_KEY, 0, reg.KEY_SET_VALUE) as key:
            reg.DeleteValue(key, RUN_NAME)
    except FileNotFoundError:
        pass
    stop_windows_server()


def start_windows_server():
    """Starts the keeper now, apart from this window, so closing it leaves the server running."""
    args = [PYTHONW, os.path.join(APP_DIR, "agent_terrarium.py"), "run"]
    flags = subprocess.DETACHED_PROCESS | subprocess.CREATE_NEW_PROCESS_GROUP
    os.makedirs(DATA_DIR, exist_ok=True)
    quiet = dict(stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, close_fds=True,
                 cwd=DATA_DIR)   # not the clone folder, which Windows would keep in use
    try:
        subprocess.Popen(args, creationflags=flags | subprocess.CREATE_BREAKAWAY_FROM_JOB, **quiet)
    except OSError:
        subprocess.Popen(args, creationflags=flags, **quiet)   # a terminal that allows no breakaway


def stop_windows_server():
    """Stops the keeper and its server, if the saved pid is still our keeper:
    the same pid, started at the same time."""
    try:
        with open(PID_FILE) as f:
            pid, started = (int(n) for n in f.read().split())
    except (OSError, ValueError):
        pid = started = None
    if pid and _win_started(pid) == started:
        subprocess.run(["taskkill", "/PID", str(pid), "/T", "/F"], stdout=subprocess.DEVNULL,
                       stderr=subprocess.DEVNULL, creationflags=subprocess.CREATE_NO_WINDOW)
    try:
        os.remove(PID_FILE)
    except OSError:
        pass


def keep_running():
    """What `run` is on Windows: starts the server and, if it stops, starts it again after 10 s."""
    os.makedirs(DATA_DIR, exist_ok=True)
    with open(PID_FILE, "w") as f:
        f.write("%d %s" % (os.getpid(), _win_started(os.getpid())))
    script = os.path.abspath(__file__)
    while True:
        with open(os.path.join(DATA_DIR, "server-errors.txt"), "ab") as errors:
            # in a job that ends with this keeper, so no server is left behind
            child, job = _win_popen_in_job([PYTHONW, script, "run", "--child"], kill_on_close=True,
                                           cwd=DATA_DIR, stdin=subprocess.DEVNULL,
                                           stdout=subprocess.DEVNULL, stderr=errors,
                                           creationflags=subprocess.CREATE_NO_WINDOW)
            code = child.wait()
            _win_end_job(job)
        log("server stopped (exit %s); starting it again in 10 s" % code)
        time.sleep(10)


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
    elif args[0] == "agy-hook":
        cmd_agy_hook()
    elif args[0] == "run":
        cmd_run(child="--child" in args[1:])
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
    elif args[0] == "set-github" and len(args) == 2 and args[1] in ("on", "off"):
        cmd_set_github(args[1])
    elif args[0] == "set-nowplaying" and len(args) == 2 and args[1] in ("on", "off"):
        cmd_set_nowplaying(args[1])
    elif args[0] == "set-calendar" and len(args) == 2:
        cmd_set_calendar(args[1])
    elif args[0] == "set-calendar-countdown" and len(args) > 1:
        cmd_set_calendar_countdown(" ".join(args[1:]))
    elif args[0] == "serve":
        cmd_serve()
    elif args[0] == "preview":
        cmd_preview(int(args[1]) if len(args) > 1 and args[1].isdigit() else 8766)
    elif args[0] == "install":
        cmd_install()
    elif args[0] == "uninstall":
        cmd_uninstall()
    elif args[0] == "url":
        cmd_url()
    elif args[0] == "set-character" and len(args) > 1:
        cmd_set_character(args[1])
    elif args[0] == "set-birthday" and len(args) > 1:
        cmd_set_birthday(args[1])
    elif args[0] == "set-workdays" and len(args) > 1:
        cmd_set_workdays(" ".join(args[1:]))
    elif args[0] == "add-widget" and len(args) == 2:
        cmd_add_widget(args[1])
    elif args[0] == "remove-widget" and len(args) == 2:
        cmd_remove_widget(args[1])
    elif args[0] == "widgets" and len(args) == 1:
        cmd_widgets()
    else:
        print(__doc__)


if __name__ == "__main__":
    main()
