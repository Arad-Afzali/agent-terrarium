import io
import json
import os
import sys
import tempfile
import unittest
from contextlib import redirect_stdout
from unittest import mock

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import agent_terrarium as at
from test_agents import Hooks


def ev(name, conv="c1", root=None, **extra):
    d = {"hookEventName": name, "conversationId": conv, "workspacePaths": ["/w/my-app"]}
    if root:
        d["rootConversationId"] = root
    d.update(extra)
    return d


class AgyEventTest(unittest.TestCase):
    def test_main_chat_events(self):
        self.assertEqual(at.agy_event(ev("SessionStart")), ("idle", "agy-c1", None, None))
        self.assertEqual(at.agy_event(ev("PreInvocation", invocationNum=0, lastUserInput="Fix the login\nmore")),
                         ("working", "agy-c1", None, "Fix the login"))
        self.assertEqual(at.agy_event(ev("PreInvocation", invocationNum=2)), ("working", "agy-c1", None, None))
        self.assertEqual(at.agy_event(ev("PreToolUse", toolCall={"name": "run_command"}))[0], "tool")
        self.assertEqual(at.agy_event(ev("Stop", terminationReason="NO_TOOL_CALL"))[0], "done")
        self.assertEqual(at.agy_event(ev("Stop", terminationReason="ERROR"))[0], "failed")
        self.assertIsNone(at.agy_event(ev("Stop", continuationActive=True)))
        self.assertIsNone(at.agy_event(ev("PostInvocation")))
        self.assertIsNone(at.agy_event({"hookEventName": "Stop"}))

    def test_helper_belongs_to_root(self):
        self.assertEqual(at.agy_event(ev("SessionStart", conv="h1", root="c1")), ("agent_start", "agy-c1", "h1", None))
        self.assertEqual(at.agy_event(ev("Stop", conv="h1", root="c1")), ("agent_stop", "agy-c1", "h1", None))
        self.assertEqual(at.agy_event(ev("PreToolUse", conv="h1", root="c1"))[0], "tool")

    def test_tool_kinds(self):
        self.assertEqual(at.tool_kind("run_command"), "bash")
        self.assertEqual(at.tool_kind("read_file"), "read")
        self.assertEqual(at.tool_kind("edit_file"), "edit")
        self.assertEqual(at.tool_kind("search_web"), "web")


class AgyChatTest(unittest.TestCase):
    def setUp(self):
        self.h = Hooks(self)

    def agy(self, data, t, env=None):
        out = io.StringIO()
        clean = {k: v for k, v in os.environ.items() if k not in ("CLAUDE_CODE_SESSION_ID", "CLAUDE_PID")}
        if env:
            clean.update(env)
        with mock.patch.object(at, "read_stdin_json", lambda: data), \
                mock.patch.object(at.time, "time", lambda: t), \
                mock.patch.dict(at.os.environ, clean, clear=True), redirect_stdout(out):
            at.cmd_agy_hook()
        self.assertEqual(out.getvalue().strip(), "{}")   # always an answer Antigravity can read

    def test_a_chat_becomes_a_pet_of_its_own(self):
        t = 1_000_000.0
        self.h.send("working", "claude-1", t)
        self.agy(ev("PreInvocation", invocationNum=0, lastUserInput="Fix the login"), t + 1)
        self.agy(ev("PreToolUse", toolCall={"name": "edit_file"}), t + 2)
        v = self.h.view(t + 3)
        agy = [c for c in v["chats"] if c.get("agent") == "agy"]
        self.assertEqual(len(agy), 1)
        self.assertGreaterEqual(agy[0]["c"], at.AGY_C)
        self.assertEqual(agy[0]["mood"], "working")
        self.assertEqual(agy[0]["tool"], "edit")
        self.assertEqual(agy[0]["title"], "Fix the login")
        self.assertEqual(agy[0]["project"], "my-app")
        claude = [c for c in v["chats"] if not c.get("agent")]
        self.assertEqual(claude[0]["c"], 0)

        self.agy(ev("Stop", terminationReason="NO_TOOL_CALL"), t + 10)
        self.assertEqual([c for c in self.h.view(t + 11)["chats"] if c.get("agent")][0]["mood"], "done")

    def test_helpers_show_on_the_parent(self):
        t = 1_000_000.0
        self.agy(ev("PreInvocation", invocationNum=0), t)
        self.agy(ev("SessionStart", conv="h1", root="c1"), t + 1)
        chat = self.h.view(t + 2)["chats"][0]
        self.assertEqual(chat["agents"], 1)
        self.assertNotIn("agy_agents", chat)
        self.agy(ev("Stop", conv="h1", root="c1"), t + 3)
        self.assertEqual(self.h.view(t + 4)["chats"][0]["agents"], 0)

    def test_bad_input_still_answers(self):
        self.agy({}, 1_000_000.0)
        self.agy({"hookEventName": "Stop", "conversationId": 5, "toolCall": "x"}, 1_000_000.0)

    def test_agy_under_claude_becomes_helper(self):
        t = 1_000_000.0
        cpid = os.getpid()
        with mock.patch.object(at, "claude_pid", lambda: cpid):
            self.h.send("working", "claude-1", t)
        with mock.patch.object(at, "ancestor_pids", lambda: [cpid]):
            self.agy(ev("SessionStart", conv="c1", workspacePaths=["/other/repo"]), t + 1)
            state = at.read_state()
            self.assertEqual(set(state["sessions"]), {"claude-1"})
            cs = state["sessions"]["claude-1"]
            self.assertIn("agy-c1", cs["agents"])
            self.assertIn("agy-c1", cs["agy_pids"])
            self.assertNotIn("agent", cs)
            self.assertEqual(cs["c"], 0)
            self.assertEqual(cs["project"], "my-site")

            v = self.h.view(t + 2)
            self.assertEqual(len(v["chats"]), 1)
            self.assertEqual(v["chats"][0]["agents"], 1)
            self.assertEqual(v["chats"][0]["agy_agents"], 1)
            self.assertNotIn("agent", v["chats"][0])

            # one of Claude's own beside it is not counted as Antigravity's
            self.h.send("agent_start", "claude-1", t + 2, agent_id="own-1")
            with mock.patch.object(at, "helper_gone", lambda *a: None):
                chat = self.h.view(t + 2)["chats"][0]
            self.assertEqual((chat["agents"], chat["agy_agents"]), (2, 1))
            self.h.send("agent_stop", "claude-1", t + 2, agent_id="own-1")

            # tools, later invocations and agy's own subagents do nothing
            self.agy(ev("PreToolUse", conv="c1", toolCall={"name": "edit_file"}), t + 3)
            self.agy(ev("PreInvocation", conv="c1", invocationNum=2), t + 4)
            self.agy(ev("SessionStart", conv="h1", root="c1"), t + 5)
            self.agy(ev("Stop", conv="h1", root="c1"), t + 6)
            self.agy(ev("Stop", conv="c1", continuationActive=True), t + 7)
            state = at.read_state()
            self.assertEqual(set(state["sessions"]), {"claude-1"})
            self.assertEqual(set(state["sessions"]["claude-1"]["agents"]), {"agy-c1"})
            self.assertIsNone(state["sessions"]["claude-1"].get("tool"))

            self.agy(ev("Stop", conv="c1", terminationReason="NO_TOOL_CALL"), t + 8)
            state = at.read_state()
            self.assertEqual(set(state["sessions"]), {"claude-1"})
            self.assertEqual(state["sessions"]["claude-1"]["agents"], {})
            self.assertNotIn("agy-c1", state["sessions"]["claude-1"].get("agy_pids", {}))
            chat = self.h.view(t + 9)["chats"][0]
            self.assertEqual(chat["agents"], 0)
            self.assertNotIn("agy_agents", chat)

    def test_agy_under_claude_starts_on_first_preinvocation(self):
        t = 1_000_000.0
        cpid = os.getpid()
        with mock.patch.object(at, "claude_pid", lambda: cpid):
            self.h.send("working", "claude-1", t)
        with mock.patch.object(at, "ancestor_pids", lambda: [cpid]):
            self.agy(ev("PreInvocation", conv="c2", invocationNum=0, lastUserInput="hi"), t + 1)
        state = at.read_state()
        self.assertEqual(set(state["sessions"]), {"claude-1"})
        self.assertIn("agy-c2", state["sessions"]["claude-1"]["agents"])

    def test_agy_without_claude_parent_keeps_own_pet(self):
        t = 1_000_000.0
        cpid = os.getpid()
        with mock.patch.object(at, "claude_pid", lambda: cpid):
            self.h.send("working", "claude-1", t)
        with mock.patch.object(at, "ancestor_pids", lambda: [cpid + 99999]):
            self.agy(ev("SessionStart", conv="c1"), t + 1)
        state = at.read_state()
        self.assertEqual(set(state["sessions"]), {"claude-1", "agy-c1"})
        self.assertEqual(state["sessions"]["agy-c1"]["agent"], "agy")
        self.assertEqual(state["sessions"]["claude-1"].get("agents", {}), {})

    def test_detached_agy_found_by_env_skips_process_walk(self):
        t = 1_000_000.0
        self.h.send("working", "claude-1", t)
        with mock.patch.object(at, "ancestor_pids", side_effect=AssertionError("should not walk")):
            self.agy(ev("SessionStart", conv="c1"), t + 1, env={"CLAUDE_CODE_SESSION_ID": "claude-1"})
        state = at.read_state()
        self.assertEqual(set(state["sessions"]), {"claude-1"})
        cs = state["sessions"]["claude-1"]
        self.assertIn("agy-c1", cs["agents"])
        self.assertEqual(cs["agy_pids"]["agy-c1"], os.getppid())


class ClaudeParentTest(unittest.TestCase):
    def test_picks_closest_ancestor(self):
        sessions = {"outer": {"pid": 100}, "inner": {"pid": 200}}
        self.assertEqual(at.claude_parent(sessions, [300, 200, 100]), "inner")
        self.assertEqual(at.claude_parent(sessions, [100, 200]), "outer")

    def test_ignores_agy_sessions(self):
        sessions = {"claude-1": {"pid": 100}, "agy-1": {"agent": "agy", "pid": 200}}
        self.assertEqual(at.claude_parent(sessions, [200, 100]), "claude-1")
        self.assertIsNone(at.claude_parent({"agy-1": {"agent": "agy", "pid": 200}}, [200]))

    def test_returns_none_with_no_match(self):
        self.assertIsNone(at.claude_parent({"claude-1": {"pid": 100}}, [200, 300]))
        self.assertIsNone(at.claude_parent({}, [100]))
        self.assertIsNone(at.claude_parent({"claude-1": {"pid": 100}}, []))

    def test_live_helpers_drops_dead_agy_pid(self):
        t = 1_000_000.0
        s = {
            "dir": "/nonexistent/chat",
            "agents": {"agy-dead": [t, 0], "agy-live": [t + 1, 0]},
            "agy_pids": {"agy-dead": 11111, "agy-live": 22222},
        }

        def fake_kill(pid, sig):
            if pid == 11111:
                raise ProcessLookupError()

        with mock.patch.object(at.os, "kill", side_effect=fake_kill), \
                mock.patch.object(at, "helper_gone", side_effect=AssertionError("should skip helper_gone")), \
                mock.patch.object(at, "log"):
            self.assertEqual(at.live_helpers(s, t + 10), {"agy-live": t + 1})

    def test_ancestor_pids_walks_up_and_stops(self):
        parents = {"40": "30", "30": "20", "20": "1"}

        def fake_run(cmd, **kw):
            return mock.Mock(stdout=parents.get(cmd[-1], "") + "\n")

        with mock.patch.object(at.os, "getppid", lambda: 40), \
                mock.patch.object(at.subprocess, "run", side_effect=fake_run):
            self.assertEqual(at.ancestor_pids(), [40, 30, 20])
            self.assertEqual(at.ancestor_pids(limit=2), [40, 30])

    def test_agy_pid_picks_nearest_agy_or_parent(self):
        comms = {"50": "/bin/sh", "40": "/usr/local/bin/agy", "30": "/bin/zsh", "20": "claude"}

        def fake_run(cmd, **kw):
            return mock.Mock(stdout=comms.get(cmd[-1], "") + "\n")

        with mock.patch.object(at.os, "getppid", lambda: 50), \
                mock.patch.object(at.subprocess, "run", side_effect=fake_run):
            self.assertEqual(at.agy_pid([50, 40, 30, 20], stop_pid=20), 40)
            self.assertEqual(at.agy_pid([50, 30, 20], stop_pid=20), 50)

    def test_claude_chat_for_agy_env_sid_wins(self):
        sessions = {"c-env": {"pid": 100}, "c-pid": {"pid": 200}, "c-walk": {"pid": 300}}
        no_walk = mock.Mock(side_effect=AssertionError("should not walk"))
        env = {"CLAUDE_CODE_SESSION_ID": "c-env", "CLAUDE_PID": "200"}
        self.assertEqual(at.claude_chat_for_agy(sessions, env, no_walk), "c-env")

    def test_claude_chat_for_agy_ignores_agy_or_unknown_env_sid(self):
        sessions = {"agy-1": {"agent": "agy", "pid": 100}, "c-pid": {"pid": 200}}
        no_walk = mock.Mock(side_effect=AssertionError("should not walk"))
        self.assertEqual(
            at.claude_chat_for_agy(sessions, {"CLAUDE_CODE_SESSION_ID": "agy-1", "CLAUDE_PID": "200"}, no_walk),
            "c-pid",
        )
        self.assertEqual(
            at.claude_chat_for_agy(sessions, {"CLAUDE_CODE_SESSION_ID": "missing", "CLAUDE_PID": "200"}, no_walk),
            "c-pid",
        )
        self.assertIsNone(at.claude_chat_for_agy(sessions, {"CLAUDE_CODE_SESSION_ID": "agy-1"}, lambda: []))
        self.assertIsNone(at.claude_chat_for_agy(sessions, {"CLAUDE_CODE_SESSION_ID": "missing"}, lambda: []))

    def test_claude_chat_for_agy_matches_claude_pid(self):
        sessions = {"c-1": {"pid": 200}, "agy-1": {"agent": "agy", "pid": 300}}
        no_walk = mock.Mock(side_effect=AssertionError("should not walk"))
        self.assertEqual(at.claude_chat_for_agy(sessions, {"CLAUDE_PID": "200"}, no_walk), "c-1")
        # non-integer or agy pid falls through to pid walk
        self.assertEqual(at.claude_chat_for_agy(sessions, {"CLAUDE_PID": "nope"}, lambda: [200]), "c-1")
        self.assertIsNone(at.claude_chat_for_agy(sessions, {"CLAUDE_PID": "300"}, lambda: []))

    def test_claude_chat_for_agy_falls_back_to_walk_and_none(self):
        sessions = {"c-1": {"pid": 100}}
        self.assertEqual(at.claude_chat_for_agy(sessions, {}, lambda: [400, 100]), "c-1")
        self.assertIsNone(at.claude_chat_for_agy(sessions, {}, lambda: [400, 500]))
        self.assertIsNone(at.claude_chat_for_agy({}, {"CLAUDE_CODE_SESSION_ID": "c-1"}, lambda: [100]))


class AgyInstallTest(unittest.TestCase):
    def setUp(self):
        d = tempfile.TemporaryDirectory()
        self.addCleanup(d.cleanup)
        self.home = d.name
        gem = os.path.join(self.home, ".gemini")
        os.makedirs(os.path.join(gem, "config"))
        self.path = os.path.join(gem, "config", "hooks.json")
        for p in (mock.patch.object(at, "AGY_DIR", gem), mock.patch.object(at, "AGY_HOOKS", self.path),
                  mock.patch.object(at, "DATA_DIR", self.home)):
            p.start()
            self.addCleanup(p.stop)

    def test_keeps_other_hooks_and_removes_only_ours(self):
        other = {"vault-guard": {"PreToolUse": [{"matcher": "write_file", "hooks": []}]}}
        with open(self.path, "w") as f:
            json.dump(other, f)
        at.install_agy_hooks()
        at.install_agy_hooks()   # twice: still one entry
        with open(self.path) as f:
            hooks = json.load(f)
        self.assertEqual(set(hooks), {"vault-guard", "agent-terrarium"})
        self.assertIn("agy-hook", hooks["agent-terrarium"]["Stop"][0]["command"])
        self.assertIn("agy-hook", hooks["agent-terrarium"]["PreToolUse"][0]["hooks"][0]["command"])
        with redirect_stdout(io.StringIO()):
            at.uninstall_agy_hooks()
        with open(self.path) as f:
            self.assertEqual(json.load(f), other)

    def test_unreadable_file_is_left_alone(self):
        with open(self.path, "w") as f:
            f.write("{not json")
        self.assertIn("left alone", at.install_agy_hooks())
        with open(self.path) as f:
            self.assertEqual(f.read(), "{not json")

    def test_no_antigravity_no_file(self):
        with mock.patch.object(at, "AGY_DIR", os.path.join(self.home, "nope")):
            self.assertIn("not found", at.install_agy_hooks())


if __name__ == "__main__":
    unittest.main()
