"""What only Windows does: the chat checks, own widgets, install at login and
the Windows readers. Most of these run only on Windows."""

import io
import json
import os
import shutil
import subprocess
import sys
import tempfile
import time
import unittest
from unittest import mock

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)

import agent_terrarium as at

ON_WINDOWS = unittest.skipUnless(os.name == "nt", "Windows only")


class ReplaceTest(unittest.TestCase):
    def test_retries_while_a_reader_holds_the_file(self):
        # on Windows a file someone has open can't be replaced for a moment
        calls = []

        def replace(src, dst):
            calls.append(src)
            if len(calls) < 3:
                raise PermissionError(13, "in use")

        with mock.patch("os.replace", side_effect=replace), mock.patch("time.sleep"):
            at.replace_file("a.tmp", "a")
        self.assertEqual(len(calls), 3)

    def test_gives_up_after_a_while(self):
        with mock.patch("os.replace", side_effect=PermissionError(13, "in use")), \
                mock.patch("time.sleep"):
            with self.assertRaises(PermissionError):
                at.replace_file("a.tmp", "a")


@ON_WINDOWS
class RefusedPostTest(unittest.TestCase):
    """Windows resets a connection closed with unread bytes, and the client may
    then lose the answer: a refused POST must still be read as 404."""

    def test_refused_post_always_gets_its_answer(self):
        import http.client
        import threading
        from http.server import ThreadingHTTPServer
        server = ThreadingHTTPServer(("127.0.0.1", 0), at.Handler)
        server.key = "page-secret"
        threading.Thread(target=server.serve_forever, daemon=True).start()
        try:
            statuses = []
            for _ in range(40):
                conn = http.client.HTTPConnection("127.0.0.1", server.server_address[1], timeout=3)
                try:
                    conn.request("POST", "/settings", body=b"x" * 8000,
                                 headers={"Content-Type": "application/json"})
                    statuses.append(conn.getresponse().status)
                except OSError as e:
                    statuses.append(type(e).__name__)
                finally:
                    conn.close()
            self.assertEqual(set(statuses), {404})
        finally:
            server.shutdown()
            server.server_close()


class Utf8Test(unittest.TestCase):
    """Windows opens text as cp1252 by default; Claude Code's files and hook
    input are UTF-8, and a round trip through cp1252 garbles them."""

    def setUp(self):
        self.dir = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, self.dir, ignore_errors=True)

    def test_settings_keep_non_ascii_text(self):
        path = os.path.join(self.dir, "settings.json")
        with open(path, "w", encoding="utf-8") as f:
            f.write('{"permissions": {"allow": ["Read(C:/Users/Zo\u00eb/**)"], "note": "Zoë ✓"}}')
        with mock.patch.object(at, "SETTINGS", path):
            settings = at.load_settings()
            self.assertEqual(settings["permissions"]["note"], "Zoë ✓")
            at.save_settings(settings)
        with open(path, encoding="utf-8") as f:
            self.assertEqual(json.load(f), settings)

    def test_hook_input_is_read_as_utf8(self):
        raw = json.dumps({"cwd": "C:/x/Zoë"}, ensure_ascii=False).encode("utf-8")
        stdin = io.TextIOWrapper(io.BytesIO(raw), encoding="cp1252")
        with mock.patch.object(sys, "stdin", stdin):
            self.assertEqual(at.read_stdin_json()["cwd"], "C:/x/Zoë")


class ToolKindTest(unittest.TestCase):
    def test_powershell_holds_the_command_prop(self):
        # Claude Code on Windows runs commands with its PowerShell tool
        self.assertEqual(at.tool_kind("PowerShell"), "bash")


class HostTest(unittest.TestCase):
    def test_view_names_the_host_for_the_gauges_label(self):
        with mock.patch.object(at, "read_state", lambda: {}), mock.patch.object(at, "read_config", lambda: {}):
            with mock.patch.object(at, "WINDOWS", True):
                self.assertEqual(at.view()["host"], "pc")
            with mock.patch.object(at, "WINDOWS", False):
                self.assertEqual(at.view()["host"], "mac")


class WindowsReadingsTest(unittest.TestCase):
    """The pure parts of the Windows readers: they run on any system."""

    def test_cpu_share_from_system_times(self):
        from sources import mac
        # (idle, kernel, user); Windows counts idle time inside kernel time
        self.assertEqual(mac.cpu_share((100, 300, 200), (150, 500, 350)), 85)
        self.assertEqual(mac.cpu_share((100, 300, 200), (200, 400, 200)), 0)
        self.assertEqual(mac.cpu_share((1, 1, 1), (1, 1, 1)), 0)

    def test_battery_from_power_status(self):
        from sources import battery
        p = battery.parse_windows
        self.assertIsNone(p(1, 128, 255, 0xFFFFFFFF))       # no battery: a desktop
        self.assertIsNone(p(1, 255, 255, 0xFFFFFFFF))       # unknown
        self.assertEqual(p(1, 8, 64, 0xFFFFFFFF), {"pct": 64, "state": "charging", "mins": None})
        self.assertEqual(p(1, 1, 100, 0xFFFFFFFF), {"pct": 100, "state": "charged", "mins": None})
        self.assertEqual(p(1, 1, 80, 0xFFFFFFFF), {"pct": 80, "state": "plugged", "mins": None})
        self.assertEqual(p(0, 1, 70, 7200), {"pct": 70, "state": "battery", "mins": 120})
        self.assertEqual(p(0, 2, 20, 0xFFFFFFFF), {"pct": 20, "state": "battery", "mins": None})


@ON_WINDOWS
class WindowsReadersTest(unittest.TestCase):
    def test_gauges_read_cpu_and_memory_only(self):
        from sources import mac
        mac.start()
        m = mac.read({})
        self.assertTrue(0 <= m["cpu"] <= 100 and m["cpu"] % 5 == 0)
        self.assertTrue(0 < m["mem"] <= 100 and m["mem"] % 5 == 0)
        self.assertEqual((m["gpu"], m["heat"], m["swap"], m["squeeze"], m["swapping"]),
                         (None, None, None, 0, False))

    def test_battery_reads_or_says_none(self):
        from sources import battery
        b = battery.read({})
        self.assertTrue(b is None or set(b) == {"pct", "state", "mins", "t"})

    def test_now_playing_stays_off(self):
        from sources import nowplaying
        self.assertIsNone(nowplaying.read({"nowplaying": True}))


@ON_WINDOWS
class DiskWindowsTest(unittest.TestCase):
    def test_reads_the_system_drive(self):
        from collections import namedtuple
        from sources import disk
        usage = namedtuple("usage", "total used free")(1000, 900, 100)
        with mock.patch.dict(os.environ, {"SystemDrive": "D:"}), \
                mock.patch("shutil.disk_usage", return_value=usage) as du:
            d = disk.read({})
        du.assert_called_once_with("D:\\")
        self.assertEqual((d["free"], d["total"], d["pct"]), (100, 1000, 90))

    def test_real_drive(self):
        from sources import disk
        d = disk.read({})
        self.assertGreater(d["total"], 0)


@ON_WINDOWS
class ChatProcessTest(unittest.TestCase):
    def test_chat_closed_never_kills(self):
        # os.kill(pid, 0) ends the process on Windows
        with mock.patch("os.kill") as kill:
            self.assertFalse(at.chat_closed({"pid": os.getpid()}))
        kill.assert_not_called()

    def test_finished_process_is_closed(self):
        p = subprocess.Popen([sys.executable, "-c", "pass"])
        p.wait()
        self.assertTrue(at.chat_closed({"pid": p.pid}))

    def test_process_we_may_not_open_counts_as_open(self):
        self.assertFalse(at.chat_closed({"pid": 4}))   # System

    def test_claude_pid_walks_up_to_claude_exe(self):
        me = os.getppid()
        tree = {me: (200, "bash.exe"), 200: (300, "claude.exe"), 300: (1, "explorer.exe")}
        with mock.patch.object(at, "_win_parents", return_value=tree):
            self.assertEqual(at.claude_pid(), 200)

    def test_claude_pid_none_without_claude(self):
        me = os.getppid()
        tree = {me: (200, "cmd.exe"), 200: (1, "explorer.exe")}
        with mock.patch.object(at, "_win_parents", return_value=tree):
            self.assertIsNone(at.claude_pid())

    def test_real_process_table_has_us(self):
        tree = at._win_parents()
        self.assertEqual(tree[os.getpid()][0], os.getppid())


@ON_WINDOWS
class OwnWidgetWindowsTest(unittest.TestCase):
    def setUp(self):
        import tempfile
        self.temp = tempfile.TemporaryDirectory()
        self.old = at.DATA_DIR, at.WIDGET_TIMEOUT
        at.DATA_DIR = self.temp.name

    def tearDown(self):
        at.DATA_DIR, at.WIDGET_TIMEOUT = self.old
        self.temp.cleanup()

    def test_python3_path_runs_with_this_python(self):
        with open(os.path.join(self.temp.name, "c.py"), "w") as f:
            f.write('print(\'{"label": "L", "value": "3"}\')')
        config = {"template": "stat", "command": ["/usr/bin/python3", "c.py"]}
        self.assertEqual(at.run_widget_command(config, self.temp.name)["value"], "3")

    def test_hung_command_and_its_children_are_killed(self):
        pidfile = os.path.join(self.temp.name, "child.pid")
        with open(os.path.join(self.temp.name, "c.py"), "w") as f:
            f.write("import subprocess, sys, time\n"
                    "p = subprocess.Popen([sys.executable, '-c', 'import time; time.sleep(30)'])\n"
                    "open(%r, 'w').write(str(p.pid))\n"
                    "time.sleep(30)\n" % pidfile)
        at.WIDGET_TIMEOUT = 2
        config = {"template": "stat", "command": [sys.executable, "c.py"]}
        with self.assertRaises(at.WidgetError):
            at.run_widget_command(config, self.temp.name)
        with open(pidfile) as f:
            child = int(f.read())
        self.assertFalse(at._win_alive(child))

    def test_helper_left_behind_by_the_command_is_killed_on_time(self):
        # the command prints and exits, but a helper it started keeps the
        # output open; with its parent gone, taskkill /T can't find it
        pidfile = os.path.join(self.temp.name, "helper.pid")
        with open(os.path.join(self.temp.name, "c.py"), "w") as f:
            f.write("import subprocess, sys\n"
                    "p = subprocess.Popen([sys.executable, '-c', 'import time; time.sleep(30)'], stdout=sys.stdout)\n"
                    "open(%r, 'w').write(str(p.pid))\n"
                    "print('{}')\n" % pidfile)
        at.WIDGET_TIMEOUT = 2
        config = {"template": "stat", "command": [sys.executable, "c.py"]}
        start = time.monotonic()
        with self.assertRaises(at.WidgetError):
            at.run_widget_command(config, self.temp.name)
        self.assertLess(time.monotonic() - start, 5)
        with open(pidfile) as f:
            helper = int(f.read())
        self.assertFalse(at._win_alive(helper))


@ON_WINDOWS
class InstallWindowsTest(unittest.TestCase):
    def setUp(self):
        import tempfile
        self.temp = tempfile.TemporaryDirectory()
        self.old = at.DATA_DIR, at.PID_FILE
        at.DATA_DIR = self.temp.name
        at.PID_FILE = os.path.join(self.temp.name, "server.pid")

    def tearDown(self):
        at.DATA_DIR, at.PID_FILE = self.old
        self.temp.cleanup()

    def test_command_for_is_shell_neutral(self):
        # Claude Code runs hooks in Git Bash, Antigravity maybe in cmd or PowerShell
        with mock.patch.object(at, "PYTHON", r"C:\Program Files\Python312\python.exe"), \
                mock.patch.object(at, "APP_DIR", r"C:\Users\Some One\.agent-terrarium\app"):
            command = at.command_for("hook", "working")
        self.assertNotIn("'", command)
        self.assertNotIn("\\", command)
        import shlex
        parts = shlex.split(command)
        self.assertTrue(parts[0].lower().endswith("python.exe"))
        self.assertTrue(parts[1].endswith("agent_terrarium.py"))
        self.assertEqual(parts[2:], ["hook", "working"])

    def test_win_path_has_no_space_when_windows_has_a_short_name(self):
        path = at.win_path(os.environ.get("ProgramFiles", r"C:\Program Files"))
        self.assertNotIn("\\", path)
        self.assertTrue(" " not in path or path.startswith('"'))

    def test_install_sets_one_run_value_and_restarts_the_server(self):
        order = []
        reg = mock.MagicMock()
        with mock.patch.object(at, "_winreg", return_value=reg), \
                mock.patch.object(at, "stop_windows_server", side_effect=lambda: order.append("stop")), \
                mock.patch.object(at, "start_windows_server", side_effect=lambda: order.append("start")):
            at.install_windows_startup()
            at.install_windows_startup()
        self.assertEqual(order, ["stop", "start", "stop", "start"])
        names = {c.args[1] for c in reg.SetValueEx.call_args_list}
        self.assertEqual(names, {at.RUN_NAME})
        value = reg.SetValueEx.call_args.args[4]
        self.assertIn("pythonw.exe", value.lower())
        self.assertTrue(value.endswith(" run"))

    def test_uninstall_removes_run_value_and_stops(self):
        reg = mock.MagicMock()
        with mock.patch.object(at, "_winreg", return_value=reg), \
                mock.patch.object(at, "stop_windows_server") as stop:
            at.uninstall_windows_startup()
        self.assertEqual(reg.DeleteValue.call_args.args[1], at.RUN_NAME)
        stop.assert_called_once()

    def test_keeper_starts_the_server_again_after_it_stops(self):
        class Enough(Exception):
            pass
        sleeps = []

        def sleep(s):
            sleeps.append(s)
            if len(sleeps) == 2:
                raise Enough()

        child = mock.MagicMock()
        child.wait.return_value = 1
        with mock.patch.object(at, "_win_popen_in_job", return_value=(child, None)) as popen, \
                mock.patch("time.sleep", side_effect=sleep):
            with self.assertRaises(Enough):
                at.keep_running()
        self.assertEqual(popen.call_count, 2)
        self.assertEqual(popen.call_args.args[0][-2:], ["run", "--child"])
        self.assertTrue(popen.call_args.kwargs["kill_on_close"])   # it ends with the keeper
        self.assertEqual(sleeps, [10, 10])
        with open(at.PID_FILE) as f:
            self.assertEqual(f.read().split(), [str(os.getpid()), str(at._win_started(os.getpid()))])

    def test_job_ends_its_processes_when_closed(self):
        proc, job = at._win_popen_in_job([sys.executable, "-c", "import time; time.sleep(30)"],
                                         kill_on_close=True)
        self.assertTrue(at._win_alive(proc.pid))
        at._win_end_job(job, close_only=True)
        proc.wait(timeout=5)                       # raises if it still runs

    def test_stop_leaves_a_python_that_took_the_saved_pid(self):
        # after a restart, the saved pid may now be someone else's Python
        sleeper = subprocess.Popen([sys.executable, "-c", "import time; time.sleep(30)"])
        self.addCleanup(sleeper.kill)
        with open(at.PID_FILE, "w") as f:
            f.write("%d %d" % (sleeper.pid, at._win_started(sleeper.pid) - 1))
        at.stop_windows_server()
        self.assertTrue(at._win_alive(sleeper.pid))
        self.assertFalse(os.path.exists(at.PID_FILE))

    def test_a_second_server_cannot_share_the_port(self):
        first = at.Server(("127.0.0.1", 0), at.Handler)
        self.addCleanup(first.server_close)
        with self.assertRaises(OSError):
            at.Server(("127.0.0.1", first.server_address[1]), at.Handler).server_close()

    def test_stop_leaves_a_process_that_is_not_ours(self):
        with open(at.PID_FILE, "w") as f:
            f.write("1234 500")
        with mock.patch.object(at, "_win_started", return_value=999), \
                mock.patch("subprocess.run") as run:
            at.stop_windows_server()
        run.assert_not_called()

    def test_stop_kills_our_keeper(self):
        with open(at.PID_FILE, "w") as f:
            f.write("1234 500")
        with mock.patch.object(at, "_win_started", return_value=500), \
                mock.patch("subprocess.run") as run:
            at.stop_windows_server()
        self.assertEqual(run.call_args.args[0][:3], ["taskkill", "/PID", "1234"])
        self.assertFalse(os.path.exists(at.PID_FILE))


if __name__ == "__main__":
    unittest.main()
