"""Read-only contract test for the fixed Linux owner helper.

Mocks loginctl and never requests polkit authorization or opens a session.
"""
import runpy
import types
import unittest
from pathlib import Path
from unittest.mock import patch

SOURCE = Path(__file__).resolve().parents[1] / "native/linux-owner-polkit/owner-polkit-consent"


class NativeOwnerSeatTests(unittest.TestCase):
    def setUp(self):
        self.api = runpy.run_path(str(SOURCE), run_name="__test__")

    def loginctl(self, argv, **kwargs):
        if argv[1] == "list-sessions":
            return types.SimpleNamespace(
                returncode=0, stderr="",
                stdout="c1 1000 owner seat0\nc2 1000 owner seat0\nc3 1001 other seat1\n",
            )
        if argv[1] == "show-session":
            sid = argv[2]
            if sid == "c1":
                state = "User=1000\nActive=yes\nRemote=no\nClass=user\nState=active\nType=x11\n"
            elif sid == "c2":
                state = "User=1000\nActive=yes\nRemote=no\nClass=user\nState=active\nType=wayland\n"
            else:
                state = "User=1001\nActive=yes\nRemote=no\nClass=user\nState=active\nType=wayland\n"
            return types.SimpleNamespace(returncode=0, stderr="", stdout=state)
        raise AssertionError("Unexpected command")

    def test_exact_owner_session_required(self):
        with patch.object(self.api["subprocess"], "run", side_effect=self.loginctl):
            check = self.api["local_active_owner"]
            self.assertTrue(check(1000, "c1"))
            self.assertTrue(check(1000, "c2"))
            self.assertFalse(check(1000, "c3"))
            self.assertFalse(check(1000, "c9"))
            self.assertFalse(check(1001, "c1"))

    def test_remote_or_inactive_session_denied(self):
        def fake(argv, **kwargs):
            result = self.loginctl(argv, **kwargs)
            if argv[1] == "show-session":
                result.stdout = result.stdout.replace("Remote=no", "Remote=yes")
            return result
        with patch.object(self.api["subprocess"], "run", side_effect=fake):
            self.assertFalse(self.api["local_active_owner"](1000, "c2"))


if __name__ == "__main__":
    unittest.main()
