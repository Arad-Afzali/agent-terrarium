"""The Mac's CPU, GPU and heat.
All three come from macOS without admin rights: CPU time from the kernel's
counters, GPU use from the graphics driver (ioreg), and the heat level that
macOS itself uses to slow things down (0 normal, 1 warm, 2 hot, 3+ very hot).
On Windows it reads CPU and memory only; GPU, heat and swap go as None."""

import ctypes
import os
import re
import subprocess
import time

EVERY = 15             # seconds between reads
START_AFTER = EVERY    # the first read is one interval after start, so the CPU share has a span to cover

# Pages moved to or from swap in one EVERY that count as swapping now:
# 1000 pages of 16 KB is about 1 MB a second. A big swap that sits still costs
# nothing; only this traffic slows the Mac down.
SWAPPING = 1000

_s = {}   # what the last read left behind: the libraries, CPU ticks, swap moves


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


def cpu_share(last, now):
    """Windows: percent of CPU busy between two (idle, kernel, user) readings
    of GetSystemTimes, rounded to 5. Kernel time includes idle time."""
    idle, kernel, user = (n - l for n, l in zip(now, last))
    total = kernel + user
    return round(100 * (total - idle) / total / 5) * 5 if total > 0 else 0


def win_cpu_times():
    from ctypes import wintypes
    idle, kernel, user = wintypes.FILETIME(), wintypes.FILETIME(), wintypes.FILETIME()
    ctypes.windll.kernel32.GetSystemTimes(ctypes.byref(idle), ctypes.byref(kernel), ctypes.byref(user))
    return tuple((t.dwHighDateTime << 32) | t.dwLowDateTime for t in (idle, kernel, user))


class MemoryStatus(ctypes.Structure):
    _fields_ = [("dwLength", ctypes.c_uint32), ("dwMemoryLoad", ctypes.c_uint32)] + \
               [(n, ctypes.c_uint64) for n in ("ullTotalPhys", "ullAvailPhys", "ullTotalPageFile",
                                               "ullAvailPageFile", "ullTotalVirtual", "ullAvailVirtual",
                                               "ullAvailExtendedVirtual")]


def win_memory():
    """Windows' own memory load (percent in use), rounded to 5."""
    st = MemoryStatus()
    st.dwLength = ctypes.sizeof(MemoryStatus)
    if not ctypes.windll.kernel32.GlobalMemoryStatusEx(ctypes.byref(st)):
        return None
    return round(st.dwMemoryLoad / 5) * 5


def read_windows():
    now = win_cpu_times()
    cpu = cpu_share(_s["last"], now)
    _s["last"] = now
    return {"cpu": cpu, "gpu": None, "heat": None, "mem": win_memory(), "squeeze": 0,
            "swap": None, "swapping": False, "t": time.time()}


def start():
    """Called once, before the first read: takes the first CPU and swap counts."""
    if os.name == "nt":
        _s.update(win=True, last=win_cpu_times())
        return
    libc = ctypes.CDLL("/usr/lib/libSystem.B.dylib")
    host = libc.mach_host_self()
    token = ctypes.c_int()
    libc.notify_register_check(b"com.apple.system.thermalpressurelevel", ctypes.byref(token))
    _s.update(libc=libc, host=host, token=token, last=cpu_ticks(libc, host), moves=swap_moves())


def read(config):
    if _s.get("win"):
        return read_windows()
    libc, host, token = _s["libc"], _s["host"], _s["token"]
    ticks = cpu_ticks(libc, host)
    last = _s["last"]
    busy = sum(ticks[i] - last[i] for i in (0, 1, 3))
    total = busy + ticks[2] - last[2]
    _s["last"] = ticks
    heat = ctypes.c_uint64()
    libc.notify_get_state(token, ctypes.byref(heat))
    gpu = gpu_percent()
    mem, squeeze = memory(libc)
    now_moves = swap_moves()
    moves = _s["moves"]
    swapping = bool(moves is not None and now_moves is not None and now_moves - moves >= SWAPPING)
    _s["moves"] = now_moves
    # rounded to 5%, so the page only updates when something really moves
    return {"cpu": round(100 * busy / total / 5) * 5 if total else 0,
            "gpu": None if gpu is None else round(gpu / 5) * 5,
            "heat": min(int(heat.value), 3), "mem": mem, "squeeze": squeeze,
            "swap": swap_used(libc), "swapping": swapping, "t": time.time()}
