import os
import sys
import unittest
from types import SimpleNamespace
from unittest import mock

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)

import agent_terrarium as at
from sources import disk


def stat(blocks, bavail, frsize=4096, bsize=1048576):
    return SimpleNamespace(f_blocks=blocks, f_bavail=bavail, f_frsize=frsize, f_bsize=bsize)


class DiskTest(unittest.TestCase):
    def test_parse_free_total_and_percent(self):
        st = stat(blocks=125_000_000, bavail=45_000_000, frsize=4000)
        self.assertEqual(disk.parse(st, now=100), {
            "free": 180_000_000_000,
            "total": 500_000_000_000,
            "pct": 64,
            "t": 100,
        })

    def test_falls_back_to_bsize_and_handles_zero_total(self):
        st = stat(blocks=100, bavail=25, frsize=0, bsize=1000)
        self.assertEqual(disk.parse(st, now=10)["pct"], 75)
        self.assertIsNone(disk.parse(stat(blocks=0, bavail=0)))

    @unittest.skipIf(os.name == "nt", "no statvfs on Windows")
    def test_read_mocks_statvfs_and_handles_failure(self):
        st = stat(blocks=1000, bavail=100, frsize=1000)
        with mock.patch("os.statvfs", return_value=st) as m:
            d = disk.read({})
        m.assert_called_once_with("/")
        self.assertEqual(d["free"], 100_000)
        self.assertEqual(d["pct"], 90)

        with mock.patch("os.statvfs", side_effect=OSError("no volume")):
            with self.assertRaises(OSError):
                disk.read({})

    def test_view_staleness(self):
        now = 1_000_000.0
        with mock.patch.object(at, "read_config", lambda: {}), \
             mock.patch.object(at.time, "time", lambda: now):
            with mock.patch.object(at, "read_state", lambda: {"disk": {"free": 100, "total": 200, "pct": 50, "t": now - 60}}):
                self.assertEqual(at.view()["disk"]["pct"], 50)
            with mock.patch.object(at, "read_state", lambda: {"disk": {"free": 100, "total": 200, "pct": 50, "t": now - 31 * 60}}):
                self.assertIsNone(at.view()["disk"])


if __name__ == "__main__":
    unittest.main()
