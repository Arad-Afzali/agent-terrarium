import base64
import hashlib
import http.client
import os
import re
import sys
import tempfile
import threading
import unittest
from http.server import ThreadingHTTPServer

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)

import agent_terrarium as at

# the same policy the Worker's pageCsp() must give for this page (tests/csp.test.js)
TINY_POLICY = ("default-src 'none'; script-src 'sha256-ypeBEsobvcr6wjGzmiPcTaeG7/gUfE5yuYB3ha/uSLs='; "
               "style-src 'unsafe-inline'; img-src 'self' data:; media-src data:; connect-src 'self'; "
               "manifest-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'")


def read_page():
    with open(os.path.join(ROOT, "index.html"), encoding="utf-8") as f:
        return f.read()


class PolicyTest(unittest.TestCase):
    def test_policy_for_a_tiny_page(self):
        self.assertEqual(at.page_csp("<p></p><script>a</script>"), TINY_POLICY)

    def test_page_has_one_inline_script_and_nothing_from_outside(self):
        page = read_page()
        self.assertEqual(len(re.findall(r"<script\b", page)), 1)
        self.assertEqual(page.count("<script>"), 1)
        head = page.split("<script>")[0]
        self.assertNotRegex(head, r"<[^>]+\son[a-z]+\s*=")
        self.assertNotRegex(head, r'(src|href)="(https?:)?//')
        self.assertNotIn('rel="stylesheet"', page)
        self.assertNotIn("javascript:", page)

    def test_policy_hash_matches_the_page_script(self):
        page = read_page()
        script = page.split("<script>", 1)[1].split("</script>", 1)[0]
        digest = base64.b64encode(hashlib.sha256(script.encode("utf-8")).digest()).decode()
        policy = at.page_csp(page)
        self.assertIn("script-src 'sha256-%s';" % digest, policy)
        self.assertNotIn("unsafe-eval", policy)
        self.assertNotRegex(policy, r"script-src[^;]*unsafe-inline")


class PageHeadersTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.server = ThreadingHTTPServer(("127.0.0.1", 0), at.Handler)
        cls.server.key = "page-secret"
        cls.thread = threading.Thread(target=cls.server.serve_forever, daemon=True)
        cls.thread.start()

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()
        cls.server.server_close()
        cls.thread.join()

    def get(self, path):
        conn = http.client.HTTPConnection("127.0.0.1", self.server.server_address[1], timeout=3)
        conn.request("GET", path)
        response = conn.getresponse()
        response.read()
        conn.close()
        return response

    def test_page_is_sent_with_the_policy(self):
        response = self.get("/?key=page-secret")
        self.assertEqual(response.status, 200)
        self.assertEqual(response.getheader("Content-Security-Policy"), at.page_csp(read_page()))
        self.assertEqual(response.getheader("X-Content-Type-Options"), "nosniff")
        self.assertEqual(response.getheader("Referrer-Policy"), "no-referrer")

    def test_no_page_without_the_key(self):
        self.assertEqual(self.get("/").status, 404)


class SettingsCannotReachFilesOrProgramsTest(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.old_paths = at.DATA_DIR, at.CONFIG_FILE
        at.DATA_DIR = self.temp.name
        at.CONFIG_FILE = os.path.join(self.temp.name, "config.json")

    def tearDown(self):
        at.DATA_DIR, at.CONFIG_FILE = self.old_paths
        self.temp.cleanup()

    def test_only_web_calendar_addresses(self):
        for url in ("file:///etc/passwd", "javascript:alert(1)", "/etc/hosts", "ftp://x.test/a.ics",
                    "~/Library/Calendars"):
            with self.assertRaises(ValueError, msg=url):
                at.apply_setting("calendar", url)

    def test_no_setting_names_a_file_or_a_command(self):
        for key in ("character", "widgets", "command", "add-widget", "worker", "key", "hooks", "install"):
            with self.assertRaises(ValueError, msg=key):
                at.apply_setting(key, "x")
