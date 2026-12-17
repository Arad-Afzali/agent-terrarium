import os
import subprocess
import sys
import unittest
from types import SimpleNamespace
from unittest import mock

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)

import agent_terrarium as at
from sources import nowplaying as np

SEP = np.SEP


class ParseTest(unittest.TestCase):
    def test_playing(self):
        d = np.parse(f"playing{SEP}Slow Tide{SEP}Paper Lanterns", "Music", now=100)
        self.assertEqual(d, {
            "playing": True, "state": "playing", "track": "Slow Tide",
            "artist": "Paper Lanterns", "app": "Music", "t": 100,
        })

    def test_paused_without_artist(self):
        d = np.parse(f"paused{SEP}Live Stream{SEP}", "Spotify", now=200)
        self.assertEqual(d, {
            "playing": False, "state": "paused", "track": "Live Stream",
            "artist": None, "app": "Spotify", "t": 200,
        })

    def test_stopped(self):
        d = np.parse("stopped\n", "Music", now=300)
        self.assertEqual(d, {
            "playing": False, "state": "stopped", "track": None,
            "artist": None, "app": None, "t": 300,
        })


@unittest.skipIf(os.name == "nt", "Now playing reads Music and Spotify on a Mac only")
class ReadTest(unittest.TestCase):
    def test_off_does_not_call_subprocess(self):
        with mock.patch("subprocess.run") as run:
            self.assertIsNone(np.read({}))
            self.assertIsNone(np.read({"nowplaying": False}))
        run.assert_not_called()

    def test_no_running_apps_never_calls_osascript(self):
        calls = []

        def fake_run(cmd, capture_output=True, timeout=None):
            calls.append((cmd, timeout))
            return SimpleNamespace(returncode=0, stdout=b"/bin/zsh\n/usr/bin/python3\n", stderr=b"")

        with mock.patch("subprocess.run", side_effect=fake_run):
            d = np.read({"nowplaying": True}, now=100)
        self.assertEqual(len(calls), 1)
        self.assertEqual(calls[0][0][0], "ps")
        self.assertEqual(d["state"], "stopped")
        self.assertFalse(d["playing"])

    def test_playing_beats_paused_and_uses_5s_timeout(self):
        calls = []

        def fake_run(cmd, capture_output=True, timeout=None):
            calls.append((cmd, timeout))
            if cmd[0] == "ps":
                return SimpleNamespace(
                    returncode=0,
                    stdout=b"/System/Applications/Music.app/Contents/MacOS/Music\n/Applications/Spotify.app/Contents/MacOS/Spotify\n",
                    stderr=b"",
                )
            if 'application "Music"' in cmd[2]:
                return SimpleNamespace(returncode=0, stdout=f"paused{SEP}Old Track{SEP}Artist A".encode(), stderr=b"")
            return SimpleNamespace(returncode=0, stdout=f"playing{SEP}New Track{SEP}Artist B".encode(), stderr=b"")

        with mock.patch("subprocess.run", side_effect=fake_run):
            d = np.read({"nowplaying": True}, now=500)
        self.assertEqual(d["app"], "Spotify")
        self.assertEqual(d["track"], "New Track")
        self.assertTrue(d["playing"])
        self.assertTrue(all(t == 5 for _, t in calls))

    def test_paused_returned_when_only_paused_app_running(self):
        def fake_run(cmd, capture_output=True, timeout=None):
            if cmd[0] == "ps":
                return SimpleNamespace(returncode=0, stdout=b"/System/Applications/Music.app/Contents/MacOS/Music\n", stderr=b"")
            return SimpleNamespace(returncode=0, stdout=f"paused{SEP}Track{SEP}Artist".encode(), stderr=b"")

        with mock.patch("subprocess.run", side_effect=fake_run):
            d = np.read({"nowplaying": True}, now=500)
        self.assertEqual(d["state"], "paused")
        self.assertEqual(d["track"], "Track")

    def test_osascript_error_or_timeout_raises(self):
        def fake_err(cmd, capture_output=True, timeout=None):
            if cmd[0] == "ps":
                return SimpleNamespace(returncode=0, stdout=b"/System/Applications/Music.app/Contents/MacOS/Music\n", stderr=b"")
            return SimpleNamespace(returncode=1, stdout=b"", stderr=b"Not authorized")

        with mock.patch("subprocess.run", side_effect=fake_err):
            with self.assertRaises(RuntimeError):
                np.read({"nowplaying": True})

        def fake_timeout(cmd, capture_output=True, timeout=None):
            if cmd[0] == "ps":
                return SimpleNamespace(returncode=0, stdout=b"/System/Applications/Music.app/Contents/MacOS/Music\n", stderr=b"")
            raise subprocess.TimeoutExpired(cmd, timeout)

        with mock.patch("subprocess.run", side_effect=fake_timeout):
            with self.assertRaises(subprocess.TimeoutExpired):
                np.read({"nowplaying": True})

    def test_view_staleness_and_off_gate(self):
        now = 1_000_000.0
        fresh = {"nowplaying": {"playing": True, "state": "playing", "track": "Song", "artist": "Band", "app": "Music", "t": now - 10}}
        with mock.patch.object(at, "read_state", lambda: fresh), \
             mock.patch.object(at.time, "time", lambda: now):
            with mock.patch.object(at, "read_config", lambda: {"nowplaying": True}):
                self.assertEqual(at.view()["nowplaying"]["track"], "Song")
            with mock.patch.object(at, "read_config", lambda: {}):
                self.assertIsNone(at.view()["nowplaying"])
        stale = {"nowplaying": {"playing": True, "state": "playing", "track": "Song", "artist": "Band", "app": "Music", "t": now - 120}}
        with mock.patch.object(at, "read_state", lambda: stale), \
             mock.patch.object(at, "read_config", lambda: {"nowplaying": True}), \
             mock.patch.object(at.time, "time", lambda: now):
            self.assertIsNone(at.view()["nowplaying"])


if __name__ == "__main__":
    unittest.main()
