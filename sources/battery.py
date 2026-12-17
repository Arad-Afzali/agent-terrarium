"""The Mac's battery, from `pmset -g batt`; on Windows, from GetSystemPowerStatus.
A computer without a battery (a desktop) gives None, and the Battery tile
stays away."""

import ctypes
import os
import re
import subprocess
import time

EVERY = 60             # seconds between reads
WHEN_EMPTY = 10 * 60   # no battery: look again rarely

LINE = re.compile(r"(\d+)%;\s*([^;]*?)\s*(?:;\s*([^;]*?))?\s*(?:present:.*)?$")


def parse(text):
    """The first battery line of `pmset -g batt` as a dict, or None.
    state: "charging", "charged" (full on the charger), "plugged" (on the charger
    but not charging) or "battery". mins: the estimate in minutes, or None."""
    for line in text.splitlines():
        if "InternalBattery" not in line:
            continue
        m = LINE.search(line.strip())
        if not m:
            continue
        pct, word, rest = int(m.group(1)), m.group(2).lower(), m.group(3) or ""
        if word == "discharging":
            state = "battery"
        elif word == "charged":
            state = "charged"
        elif word in ("charging", "finishing charge"):
            state = "charging"
        elif word == "ac attached":
            state = "plugged"
        else:
            state = "battery"
        mins = None
        t = re.match(r"(\d+):(\d\d) remaining", rest)
        if t:
            mins = int(t.group(1)) * 60 + int(t.group(2))
            if mins == 0 or state in ("charged", "plugged"):
                mins = None
        return {"pct": min(pct, 100), "state": state, "mins": mins}
    return None


def parse_windows(ac, flag, pct, secs):
    """GetSystemPowerStatus's fields as parse() gives them, or None with no
    battery. Windows tells no time to full, so charging has no estimate."""
    if flag == 255 or flag & 128 or pct > 100:
        return None
    if ac == 1:
        state = "charging" if flag & 8 else "charged" if pct >= 100 else "plugged"
        return {"pct": pct, "state": state, "mins": None}
    mins = secs // 60 if 0 < secs < 0xFFFFFFFF else None
    return {"pct": pct, "state": "battery", "mins": mins or None}


class PowerStatus(ctypes.Structure):
    _fields_ = [("ACLineStatus", ctypes.c_ubyte), ("BatteryFlag", ctypes.c_ubyte),
                ("BatteryLifePercent", ctypes.c_ubyte), ("SystemStatusFlag", ctypes.c_ubyte),
                ("BatteryLifeTime", ctypes.c_uint32), ("BatteryFullLifeTime", ctypes.c_uint32)]


def read_windows():
    st = PowerStatus()
    if not ctypes.windll.kernel32.GetSystemPowerStatus(ctypes.byref(st)):
        return None
    return parse_windows(st.ACLineStatus, st.BatteryFlag, st.BatteryLifePercent, st.BatteryLifeTime)


def read(config):
    if os.name == "nt":
        found = read_windows()
        if found:
            found["t"] = time.time()
        return found
    out = subprocess.run(["pmset", "-g", "batt"], capture_output=True, timeout=5).stdout
    found = parse(out.decode("utf-8", "replace"))
    if found:
        found["t"] = time.time()
    return found
