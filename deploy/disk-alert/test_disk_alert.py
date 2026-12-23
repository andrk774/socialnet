import contextlib
from io import StringIO
import json
from pathlib import Path
from tempfile import TemporaryDirectory
from types import SimpleNamespace
import unittest
from unittest.mock import patch

import disk_alert as alert


def counters(free=30, reserved=0, inodes=30):
    return SimpleNamespace(f_blocks=100 + reserved, f_bfree=free + reserved, f_bavail=free,
                           f_frsize=alert.GIB, f_files=100, f_ffree=inodes, f_favail=inodes)


class DiskAlertTest(unittest.TestCase):
    def test_thresholds_and_reserved_blocks(self):
        for free, level in [(16, "ok"), (15, "warning"), (6, "warning"), (5, "critical"), (0, "critical")]:
            with self.subTest(free=free):
                report = alert.measure(counters(free, reserved=10))
                self.assertEqual(report["severity"], level)
                self.assertEqual(report["used_pct"], 100 - free)
                self.assertEqual(report["free_gib"], free)

    def test_absolute_floor(self):
        for free, level in [(10, "ok"), (9, "warning"), (5, "warning"), (4, "critical")]:
            with self.subTest(free=free):
                fs = counters(free)
                fs.f_blocks = 20
                self.assertEqual(alert.measure(fs)["severity"], level)

    def test_inodes(self):
        for free, level in [(50, "ok"), (11, "warning"), (2, "critical")]:
            self.assertEqual(alert.measure(counters(inodes=free))["severity"], level)
        fs = counters()
        fs.f_files = 0
        self.assertIsNone(alert.measure(fs)["inode_pct"])

    def test_invalid_measurement(self):
        fs = counters()
        fs.f_blocks = 0
        with self.assertRaises(ValueError):
            alert.measure(fs)
        with patch("sys.argv", ["check"]), patch("os.statvfs", side_effect=OSError("unavailable")), \
                contextlib.redirect_stdout(StringIO()) as output:
            self.assertEqual(alert.main(), 3)
            self.assertEqual(json.loads(output.getvalue())["severity"], "unknown")

    def test_transitions_and_reminders(self):
        with TemporaryDirectory() as directory:
            state = Path(directory) / "status.json"
            state.write_text("not json", encoding="utf8")
            with contextlib.redirect_stdout(StringIO()) as output:
                for now, free in [(0, 15), (300, 15), (600, 5), (900, 5),
                                  (600 + alert.REMINDER, 5), (30000, 30), (60000, 30)]:
                    alert.publish(state, dict(alert.measure(counters(free)), path="/"), now)
            lines = output.getvalue().splitlines()
            self.assertEqual([line[:3] for line in lines], ["<4>", "<2>", "<2>", "<6>"])
            self.assertEqual(json.loads(state.read_text())["severity"], "ok")

    def test_alert_precedes_disk_full_error(self):
        with TemporaryDirectory() as directory:
            state = Path(directory) / "status.json"
            with patch.object(Path, "write_text", side_effect=OSError("full")), \
                    contextlib.redirect_stdout(StringIO()) as output, self.assertRaises(OSError):
                alert.publish(state, dict(alert.measure(counters(0)), path="/"), 100)
            self.assertTrue(output.getvalue().startswith("<2>"))


if __name__ == "__main__":
    unittest.main()
