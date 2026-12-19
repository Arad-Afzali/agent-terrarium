import http.client
import json
import os
import sys
import tempfile
import threading
import unittest
from http.server import ThreadingHTTPServer

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)

import agent_terrarium as at


class ApplySettingTest(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.old_paths = at.DATA_DIR, at.CONFIG_FILE
        at.DATA_DIR = self.temp.name
        at.CONFIG_FILE = os.path.join(self.temp.name, "config.json")

    def tearDown(self):
        at.DATA_DIR, at.CONFIG_FILE = self.old_paths
        self.temp.cleanup()

    def test_unknown_setting_is_refused(self):
        with self.assertRaises(ValueError):
            at.apply_setting("unknown", "value")

    def test_wrong_types_are_refused(self):
        for key, value in (("github", "on"), ("nowplaying", 1), ("weather", "Paris"),
                           ("calendar_countdown", "trip"), ("workdays", ["mon"]),
                           ("birthday", 123), ("calendar", {"url": "https://example.test"})):
            with self.subTest(key=key):
                with self.assertRaises((ValueError, TypeError)):
                    at.apply_setting(key, value)

    def test_too_long_values_are_refused(self):
        cases = [
            ("weather", {"name": "x" * 101, "lat": 1, "lon": 1}),
            ("calendar", "https://example.test/" + "x" * 2048),
            ("calendar_countdown", ["x" * 33]),
        ]
        for key, value in cases:
            with self.subTest(key=key):
                with self.assertRaises(ValueError):
                    at.apply_setting(key, value)

    def test_out_of_range_values_are_refused(self):
        for key, value in (("weather", {"name": "Paris", "lat": 91, "lon": 2}),
                           ("weather", {"name": "Paris", "lat": 48, "lon": -181}),
                           ("workdays", [7]), ("birthday", "02-30")):
            with self.subTest(key=key, value=value):
                with self.assertRaises(ValueError):
                    at.apply_setting(key, value)

    def test_each_page_setting_is_accepted_and_saved(self):
        values = {
            "weather": {"name": "Paris", "lat": 48.86, "lon": 2.35},
            "calendar": "https://example.test/private.ics",
            "calendar_countdown": ["Trip", "Birthday"],
            "github": True,
            "nowplaying": False,
            "workdays": [1, 2, 3, 4, 5],
            "birthday": "02-29",
        }
        for key, value in values.items():
            with self.subTest(key=key):
                at.apply_setting(key, value)
                self.assertIn(key, at.read_config())
        self.assertEqual(at.read_config()["weather"]["name"], "Paris")
        self.assertEqual(at.read_config()["calendar"]["url"], values["calendar"])

    def test_calendar_secret_is_not_in_page_config(self):
        secret = "https://example.test/private-token.ics"
        at.apply_setting("calendar", secret)
        from sources import calendar
        self.assertNotIn(secret, json.dumps(at.config_view()))

    def test_weather_setting_wakes_weather_and_air_sources(self):
        at.SOURCE_WAKE["weather"].clear()
        at.SOURCE_WAKE["air"].clear()
        at.apply_setting("weather", {"name": "Paris", "lat": 48.86, "lon": 2.35})
        self.assertTrue(at.SOURCE_WAKE["weather"].is_set())
        self.assertTrue(at.SOURCE_WAKE["air"].is_set())

    def test_parse_coords_and_pick_place_name(self):
        self.assertEqual(at.parse_coords("48.8566", "2.3522"), (48.86, 2.35))
        self.assertIsNone(at.parse_coords("95", "2"))
        self.assertIsNone(at.parse_coords("abc", "2"))
        self.assertEqual(at.pick_place_name({"address": {"city": "Paris", "state": "IDF"}}), "Paris")
        self.assertEqual(at.pick_place_name({"address": {"town": "Annecy"}}), "Annecy")
        self.assertEqual(at.pick_place_name({"name": "Fallback"}), "Fallback")
        self.assertEqual(at.pick_place_name({}), "")


class SettingsHandlerTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.server = ThreadingHTTPServer(("127.0.0.1", 0), at.Handler)
        cls.server.key = "page-secret"
        cls.thread = threading.Thread(target=cls.server.serve_forever, daemon=True)
        cls.thread.start()
        cls.port = cls.server.server_address[1]

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()
        cls.server.server_close()
        cls.thread.join()

    def post(self, path, headers=None, body=b""):
        conn = http.client.HTTPConnection("127.0.0.1", self.port, timeout=3)
        conn.request("POST", path, body=body, headers=headers or {})
        response = conn.getresponse()
        status = response.status
        response.read()
        conn.close()
        return status

    def test_settings_requires_page_key(self):
        self.assertEqual(self.post("/settings", {"Content-Type": "application/json",
                                                 "Origin": self.origin()}, b'{"key":"github","value":true}'), 404)
        self.assertEqual(self.post("/settings?key=wrong", {"Content-Type": "application/json",
                                                           "Origin": self.origin()}, b'{"key":"github","value":true}'), 404)

    def test_settings_refuses_other_origins(self):
        self.assertEqual(self.post("/settings?key=page-secret", {
            "Content-Type": "application/json", "Origin": "http://attacker.invalid",
            "Sec-Fetch-Site": "cross-site",
        }, b'{"key":"github","value":true}'), 403)

    def test_settings_refuses_oversize_body(self):
        self.assertEqual(self.post("/settings?key=page-secret", {
            "Content-Type": "application/json", "Origin": self.origin(),
        }, b" " * (at.SETTINGS_BODY_MAX + 1)), 413)

    def origin(self):
        return "http://127.0.0.1:%d" % self.port


if __name__ == "__main__":
    unittest.main()
