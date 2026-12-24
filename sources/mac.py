"""The Mac's CPU, GPU, heat and fans.
All of them come from macOS without admin rights: CPU time from the kernel's
counters, GPU use from the graphics driver (ioreg), and the chip's temperature
and the fan speeds from the Mac's own controller (AppleSMC), which is only read."""

import ctypes
import re
import struct
import subprocess
import time

EVERY = 15             # seconds between reads
START_AFTER = EVERY    # the first read is one interval after start, so the CPU share has a span to cover

# Pages moved to or from swap in one EVERY that count as swapping now:
# 1000 pages of 16 KB is about 1 MB a second. A big swap that sits still costs
# nothing; only this traffic slows the Mac down.
SWAPPING = 1000

# The chip's temperature, in degrees, from which it counts as warm, hot and very hot.
# It gets this much cooler before the word goes back, so it does not flicker.
WARM, BACK = (60, 80, 95), 3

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


def smc_open(libc):
    """A connection to the controller that runs the fans, or None."""
    io = ctypes.CDLL("/System/Library/Frameworks/IOKit.framework/IOKit")
    io.IOServiceMatching.restype = ctypes.c_void_p
    io.IOServiceGetMatchingService.argtypes = [ctypes.c_uint, ctypes.c_void_p]
    service = io.IOServiceGetMatchingService(0, io.IOServiceMatching(b"AppleSMC"))
    if not service:
        return None
    conn = ctypes.c_uint()
    failed = io.IOServiceOpen(service, libc.mach_task_self(), 0, ctypes.byref(conn))
    io.IOObjectRelease(service)
    return None if failed else (io, conn)


def smc_call(smc, ask):
    io, conn = smc
    out = ctypes.create_string_buffer(80)
    size = ctypes.c_size_t(80)
    failed = io.IOConnectCallStructMethod(conn, 2, bytes(ask), ctypes.c_size_t(80), out, ctypes.byref(size))
    return None if failed or out.raw[40] else out.raw


def smc_read(smc, key):
    """(type, bytes) of one value, such as F0Ac, or None if this Mac lacks it.
    The driver takes and gives an 80-byte struct: the key at 0, the value's
    size at 28 and type at 32, the result at 40, the command at 42 and the
    value at 48. Command 9 asks for size and type, 5 reads; nothing is written."""
    ask = bytearray(80)
    ask[0:4] = key.encode()[::-1]
    ask[42] = 9
    info = smc_call(smc, ask)
    if not info:
        return None
    ask[28:32] = info[28:32]
    ask[42] = 5
    got = smc_call(smc, ask)
    size = min(32, struct.unpack_from("<I", info, 28)[0])
    return (info[32:36][::-1], got[48:48 + size]) if got else None


def smc_number(value):
    """The number in what smc_read gave: Apple silicon Macs use floats, Intel
    ones a 14.2 fixed point."""
    if not value:
        return None
    kind, raw = value
    if kind == b"flt " and len(raw) == 4:
        return struct.unpack("<f", raw)[0]
    if kind == b"fpe2" and len(raw) == 2:
        return struct.unpack(">H", raw)[0] / 4
    if kind == b"ui8 " and raw:
        return raw[0]
    return None


def chip_sensors(smc):
    """The names of the sensors in the chip's processor (Tp, Te) and graphics
    (Tg) parts. They differ from chip to chip, so the controller is asked for
    all its names, once; command 8 gives the name with that number."""
    count = smc_read(smc, "#KEY") if smc else None
    names = []
    for i in range(struct.unpack(">I", count[1])[0] if count and len(count[1]) == 4 else 0):
        ask = bytearray(80)
        ask[42] = 8
        struct.pack_into("<I", ask, 44, i)
        got = smc_call(smc, ask)
        name = got[3::-1].decode("latin-1") if got else ""
        if name[:2] in ("Tp", "Te", "Tg"):
            names.append(name)
    return names


def chip_temperature(smc, names):
    """The average over the processor or over the graphics part, whichever is
    hotter, in degrees; None on a Mac without these sensors."""
    parts = {}
    for name in names:
        degrees = smc_number(smc_read(smc, name))
        if degrees is not None and 10 < degrees < 130:   # a sleeping part gives 0
            parts.setdefault(name[:2], []).append(degrees)
    return max((sum(v) / len(v) for v in parts.values()), default=None)


def heat_level(degrees, macos, last=0):
    """0 cool, 1 warm, 2 hot, 3 very hot. macOS has a level of its own, but it
    stays 0 until the Mac must slow down, so it can only raise this one."""
    level = 0
    if degrees is not None:
        level = sum(degrees >= (t - BACK if i < last else t) for i, t in enumerate(WARM))
    return max(level, min(macos, 3))


def fans(smc):
    """[[speed now, top speed], ...] in turns a minute, one per fan (two at
    most, the widget has two corners); [] on a Mac with none. Rounded to 100,
    so the page only updates when something really moves."""
    out = []
    try:
        for i in range(min(2, int(smc_number(smc_read(smc, "FNum")) or 0)) if smc else 0):
            now, top = (smc_number(smc_read(smc, "F%d%s" % (i, k))) for k in ("Ac", "Mx"))
            if now is not None and top:
                out.append([round(max(0, now) / 100) * 100, round(top / 100) * 100])
    except (OSError, AttributeError, struct.error, ValueError):
        return []
    return out


def start():
    """Called once, before the first read: takes the first CPU and swap counts."""
    libc = ctypes.CDLL("/usr/lib/libSystem.B.dylib")
    host = libc.mach_host_self()
    token = ctypes.c_int()
    libc.notify_register_check(b"com.apple.system.thermalpressurelevel", ctypes.byref(token))
    try:
        smc = smc_open(libc)
        sensors = chip_sensors(smc)
    except (OSError, AttributeError):
        smc, sensors = None, []   # the other gauges work without the controller
    _s.update(libc=libc, host=host, token=token, last=cpu_ticks(libc, host), moves=swap_moves(), smc=smc,
              sensors=sensors, degrees=[], heat=0)


def read(config):
    libc, host, token = _s["libc"], _s["host"], _s["token"]
    ticks = cpu_ticks(libc, host)
    last = _s["last"]
    busy = sum(ticks[i] - last[i] for i in (0, 1, 3))
    total = busy + ticks[2] - last[2]
    _s["last"] = ticks
    heat = ctypes.c_uint64()
    libc.notify_get_state(token, ctypes.byref(heat))
    # the average of the last minute: the chip jumps up and down by the second
    now = chip_temperature(_s["smc"], _s["sensors"])
    _s["degrees"] = (_s["degrees"] + [now])[-4:] if now is not None else []
    degrees = sum(_s["degrees"]) / len(_s["degrees"]) if _s["degrees"] else None
    _s["heat"] = heat_level(degrees, int(heat.value), _s["heat"])
    gpu = gpu_percent()
    mem, squeeze = memory(libc)
    now_moves = swap_moves()
    moves = _s["moves"]
    swapping = bool(moves is not None and now_moves is not None and now_moves - moves >= SWAPPING)
    _s["moves"] = now_moves
    # rounded to 5%, so the page only updates when something really moves
    return {"cpu": round(100 * busy / total / 5) * 5 if total else 0,
            "gpu": None if gpu is None else round(gpu / 5) * 5,
            "heat": _s["heat"], "mem": mem, "squeeze": squeeze,
            "swap": swap_used(libc), "swapping": swapping, "fans": fans(_s["smc"]), "t": time.time()}
