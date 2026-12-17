"""Antigravity quota usage for the Gemini model pool, read through `agy usage --json`.
Only the Gemini 5-hour and weekly buckets are read; Claude and GPT buckets inside
Antigravity are ignored. `agy usage` checks account quota metadata and spends
zero tokens."""

from datetime import datetime
import json
import math
import os
import re
import shutil
import subprocess
import time

EVERY = 60
WHEN_EMPTY = 5 * 60
WHEN_FAILED = 5 * 60
TIMEOUT = 15
HISTORY_STEP = 10 * 60
HISTORY_KEEP = 7 * 86400

PATHS = (os.path.expanduser("~/.local/bin"), "/opt/homebrew/bin", "/usr/local/bin", "/usr/bin")
_history = []


def find_agy():
    """The agy CLI: in the usual user and Homebrew bin folders, or on PATH."""
    for folder in PATHS:
        candidate = os.path.join(folder, "agy")
        if os.path.isfile(candidate) and os.access(candidate, os.X_OK):
            return candidate
    return shutil.which("agy")


def run_agy(agy):
    """(exit code, stdout, stderr) of `agy usage --json`."""
    env = dict(os.environ, HOME=os.path.expanduser("~"), NO_COLOR="1")
    p = subprocess.run([agy, "usage", "--json"], capture_output=True, timeout=TIMEOUT, env=env)
    return p.returncode, p.stdout.decode("utf-8", "replace"), p.stderr.decode("utf-8", "replace")


def signed_out(text):
    t = (text or "").lower()
    return ("login" in t or "sign in" in t or "not authenticated" in t or
            "unauthenticated" in t or "auth" in t)


def parse_reset(value):
    if not isinstance(value, str) or not value.strip():
        return None
    clean = re.sub(r"(\.\d{6})\d+", r"\1", value.strip().replace("Z", "+00:00"))
    try:
        return datetime.fromisoformat(clean).timestamp()
    except ValueError:
        return None


def bucket_window(bucket):
    if not isinstance(bucket, dict):
        return None
    rem = bucket.get("remaining_fraction")
    if isinstance(rem, bool) or not isinstance(rem, (int, float)) or not math.isfinite(rem):
        return None
    pct = round(max(0.0, min(100.0, (1.0 - float(rem)) * 100.0)), 1)
    return {"pct": pct, "resets": parse_reset(bucket.get("reset_time"))}


def parse_usage(text, now=None):
    """Extracts {five_hour, seven_day, t} for the Gemini pool from `agy usage --json`."""
    payload = json.loads(text)
    if not isinstance(payload, dict):
        raise ValueError("invalid agy usage envelope")
    if payload.get("status") != "SUCCESS":
        err = str(payload.get("error") or payload.get("response") or "")
        if signed_out(err):
            return None
        raise RuntimeError("agy usage status: %s" % (payload.get("status") or "unknown"))
    groups = (((payload.get("command") or {}).get("data") or {}).get("groups")) or []
    five = None
    week = None
    for group in groups:
        if not isinstance(group, dict):
            continue
        gname = str(group.get("name") or "").lower()
        is_gemini_group = "gemini" in gname
        for bucket in group.get("buckets") or []:
            if not isinstance(bucket, dict):
                continue
            bid = str(bucket.get("id") or "").lower()
            if not (is_gemini_group or bid.startswith("gemini-")):
                continue
            win = str(bucket.get("window") or "").lower()
            if bid == "gemini-5h" or win == "5h":
                five = bucket_window(bucket)
            elif bid == "gemini-weekly" or win == "weekly":
                week = bucket_window(bucket)
    if not (five or week):
        return None
    return {"five_hour": five, "seven_day": week, "t": time.time() if now is None else now}


def record_history(five, week, now):
    global _history
    point = [int(now), round(five["pct"], 1) if five else None, round(week["pct"], 1) if week else None]
    kept = [h for h in _history if now - h[0] < HISTORY_KEEP]
    if kept and now - kept[-1][0] < HISTORY_STEP:
        kept[-1] = point
    else:
        kept.append(point)
    _history = kept
    return [list(h) for h in _history]


def start():
    """Seed in-memory pace history from state.json if a recent reading is already there."""
    global _history
    state_path = os.path.join(os.path.expanduser("~"), ".agent-terrarium", "state.json")
    try:
        with open(state_path, encoding="utf-8") as f:
            prev = (json.load(f).get("antigravity") or {}).get("history") or []
        now = time.time()
        _history = [h for h in prev if isinstance(h, list) and len(h) == 3 and
                    isinstance(h[0], (int, float)) and now - h[0] < HISTORY_KEEP]
    except (OSError, ValueError, AttributeError):
        _history = []


def read(config, run=None, agy=None, now=None):
    """Gemini usage dict {five_hour, seven_day, history, t}, or None if agy is unavailable."""
    agy = agy if agy is not None else find_agy()
    if not agy:
        return None
    run = run or (lambda: run_agy(agy))
    code, out, err = run()
    if code != 0:
        if signed_out(err) or signed_out(out):
            return None
        raise RuntimeError("agy usage failed (%d)" % code)
    parsed = parse_usage(out, now=now)
    if not parsed:
        return None
    parsed["history"] = record_history(parsed["five_hour"], parsed["seven_day"], parsed["t"])
    return parsed
