#!/usr/bin/env python3
"""Serves the built page with fixed demo data, so it can be viewed in a
browser without Claude Code running. It answers like the Mac's server does:
the page, /events (server-sent events), /state, the manifest and the icons.

  /usr/bin/python3 tools/demo_server.py [port]
  open http://localhost:8799/

Any key is accepted. Build the page first with tools/build_page.py.
"""

import base64
import json
import os
import re
import sys
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)
from agent_terrarium import page_csp  # noqa: E402  the same policy as the Mac
PORT = 8799   # the real server uses 8765


def demo(now=None):
    """The same shape as view() in agent_terrarium.py, with fixed numbers."""
    now = now or time.time()
    history = [[now - i * 600, 20 + (i % 30), 40 + (i % 50) / 5] for i in range(300, 0, -1)]
    return {
        "mood": "working", "sessions": 2,
        "usage": {"five_hour": {"pct": 42, "resets": now + 2 * 3600},
                  "seven_day": {"pct": 31, "resets": now + 4 * 86400}, "t": now - 60},
        "antigravity": {"five_hour": {"pct": 16, "resets": now + 4 * 3600},
                        "seven_day": {"pct": 4, "resets": now + 6 * 86400},
                        "history": [[now - i * 600, 6 + (i % 10), 3 + (i % 8) / 5] for i in range(60, 0, -1)],
                        "t": now - 30},
        "now": now,
        "mac": {"cpu": 25, "gpu": 10, "heat": 0, "mem": 55, "squeeze": 0, "swap": 0.0, "swapping": False,
                "fans": [[2300, 6800], [2500, 6800]], "t": now},
        "chats": [
            {"c": 0, "mood": "needs", "project": "my-site", "title": "Add a dark mode", "tool": None,
             "since": now - 840, "agents": 0, "long": False, "last": None},
            {"c": 1, "mood": "working", "project": "api", "title": "Refactor the payment flow", "tool": "edit",
             "since": now - 420, "agents": 2, "agy_agents": 1, "long": False, "last": None},
            {"c": 100, "agent": "agy", "mood": "working", "project": "landing", "title": "Make the hero responsive",
             "tool": "read", "since": now - 180, "agents": 1, "long": False, "last": None},
            {"c": 3, "mood": "done", "project": "docs", "title": "Write the release notes", "tool": None,
             "since": None, "agents": 0, "long": False, "last": None},
            {"c": 4, "mood": "idle", "project": "docs", "title": "Update the docs", "tool": None,
             "since": None, "agents": 0, "long": False, "last": int(now - 1200)},
        ],
        "agents": {"recent": [{"title": "Write the release notes", "project": "docs", "c": 3, "t": int(now - 3000), "ran": 1380},
                              {"title": "Add tests for checkout", "project": "api", "c": 5, "t": int(now - 7000), "ran": 2460}],
                   "counts": {"needs": 1, "working": 2, "done": 1, "idle": 1}},
        "history": history,
        "weather": {"temp": 8, "code": 3, "day": 1, "place": "Paris", "t": now,
                    "today": {"high": 10, "low": 3, "sunrise": "08:25", "sunset": "16:52",
                              "rain_from": "18:00", "rain_chance": 60, "wind": 14},
                    "sun": {"sunrise": "08:25", "sunset": "16:52", "length": 507},
                    "hours": [{"h": "%02d:00" % ((time.localtime(now).tm_hour + i) % 24),
                               "temp": 8 - i // 2, "code": 61 if i >= 3 else 3} for i in range(1, 7)]},
        "battery": {"pct": 84, "state": "charging", "mins": 42, "t": now},
        "air": {"aqi": 28, "pm2_5": 8.2, "pm10": 14.1,
                "pollen": {"grass": 18.5, "birch": 4.2, "alder": 0.0, "mugwort": 0.0, "olive": 0.0, "ragweed": 0.0},
                "place": "Paris", "t": now},
        "nowplaying": {"playing": True, "state": "playing", "track": "Slow Tide", "artist": "Paper Lanterns",
                       "app": "Music", "t": now},
        "disk": {"free": 180_000_000_000, "total": 500_000_000_000, "pct": 64, "t": now},
        "prs": {"t": now, "items": [
            {"repo": "my-site", "number": 14, "title": "Dark mode", "checks": "pass", "failed": 0, "updated": "2026-12-11T15:00:00Z"},
            {"repo": "api", "number": 52, "title": "Payment refactor", "checks": "running", "failed": 0, "updated": "2026-12-11T12:00:00Z"},
            {"repo": "docs", "number": 9, "title": "Release notes", "checks": "failed", "failed": 1, "updated": "2026-12-10T09:00:00Z"},
            {"repo": "my-site", "number": 11, "title": "Fix the footer", "checks": "none", "failed": 0, "updated": "2026-12-09T09:00:00Z"}]},
        "calendar": {"t": now, "date": time.strftime("%Y-%m-%d", time.localtime(now)),
                     "today": [{"time": "16:00", "title": "Design review", "all_day": False, "ends": int(now + 3600)},
                               {"time": "18:30", "title": "Gym", "all_day": False, "ends": int(now + 7200)},
                               {"time": "19:30", "title": "Dinner with Sam", "all_day": False, "ends": int(now + 9000)}],
                     "tomorrow": [{"time": "10:00", "title": "Farmers market", "all_day": False, "ends": int(now + 90000)}],
                     "coming": [{"days": 3, "title": "Project report due",
                                 "date": time.strftime("%Y-%m-%d", time.localtime(now + 3 * 86400))},
                                {"days": 9, "title": "Team offsite",
                                 "date": time.strftime("%Y-%m-%d", time.localtime(now + 9 * 86400))},
                                {"days": 14, "title": "Tax form due",
                                 "date": time.strftime("%Y-%m-%d", time.localtime(now + 14 * 86400))}]},
        "config": {"calendar": {"connected": True, "read": now - 60, "error": None},
                   "github": {"on": True, "reason": None},
                   "nowplaying": {"on": True}},
        "active": {"start": now - 28 * 60, "last": now - 30},
        "birthday": None, "workdays": None, "character": None,
    }


def page_bytes():
    with open(os.path.join(ROOT, "index.html"), "rb") as f:
        return f.read()


def page_icon(size):
    m = re.search(r'sizes="%sx%s" href="data:image/png;base64,([^"]+)"' % (size, size), page_bytes().decode())
    return base64.b64decode(m.group(1)) if m else None


class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        url = urlparse(self.path)
        key = (parse_qs(url.query).get("key") or [""])[0]
        if url.path == "/" and not key:
            # without a key the page looks for the Worker's /live; send it to the demo mode
            self.send_response(302)
            self.send_header("Location", "/?key=demo")
            self.end_headers()
        elif url.path == "/":
            self.send_bytes(page_bytes(), "text/html; charset=utf-8",
                            (("Content-Security-Policy", page_csp(page_bytes().decode("utf-8"))),))
        elif url.path == "/state":
            self.send_bytes(json.dumps(demo()).encode(), "application/json")
        elif url.path == "/manifest.webmanifest":
            self.send_bytes(json.dumps({"name": "Agent Terrarium", "short_name": "Terrarium",
                                        "start_url": "/?key=demo", "display": "standalone"}).encode(),
                            "application/manifest+json")
        elif re.fullmatch(r"/icon-(192|512)\.png", url.path) and page_icon(url.path[6:9]):
            self.send_bytes(page_icon(url.path[6:9]), "image/png")
        elif url.path == "/events":
            self.send_events()
        else:
            self.send_error(404)

    def send_bytes(self, body, kind, extra=()):
        self.send_response(200)
        self.send_header("Content-Type", kind)
        self.send_header("Cache-Control", "no-store")
        for name, value in extra:
            self.send_header(name, value)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def send_events(self):
        self.send_response(200)
        self.send_header("Content-Type", "text/event-stream")
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        try:
            while True:
                self.wfile.write(("data: " + json.dumps(demo()) + "\n\n").encode())
                self.wfile.flush()
                time.sleep(10)
        except (BrokenPipeError, ConnectionResetError):
            pass

    def log_message(self, *args):
        pass


def main():
    port = int(sys.argv[1]) if len(sys.argv) > 1 else PORT
    server = ThreadingHTTPServer(("127.0.0.1", port), Handler)
    server.daemon_threads = True
    print("Demo page on http://localhost:%d/" % port)
    server.serve_forever()


if __name__ == "__main__":
    main()
