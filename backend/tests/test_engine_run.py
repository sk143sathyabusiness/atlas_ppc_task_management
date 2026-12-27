"""Tests for the IDE helper. The original 14 tests cover the engine."""

from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
from zipfile import ZipFile

from app.engine import run


class Runner(unittest.TestCase):
    def test_watch_refreshes_only_when_changed_or_new_day(self):
        with tempfile.TemporaryDirectory() as tmp:
            directory = Path(tmp)
            builds = []

            def write(folder, day, weeks):
                builds.append(day)
                (directory / "Latest.zip").touch()

            sleeps = []

            def wait(seconds):
                if seconds == 3:
                    return
                sleeps.append(seconds)
                if len(sleeps) == 4:
                    raise KeyboardInterrupt

            # Four polls. The first, third and fourth must publish.
            with patch.object(run, "OUT", directory), patch.object(
                run, "ist_today", side_effect=["2026-12-23"] * 5 + ["2026-12-24"] * 2
            ), patch.object(
                run, "signature", side_effect=[1, 1, 1, 2, 2, 2, 2]
            ), patch.object(
                run, "build", side_effect=write
            ), patch.object(
                run.time, "sleep", side_effect=wait
            ):
                with self.assertRaises(KeyboardInterrupt):
                    run.watch(directory, 1, 60)
            self.assertEqual(builds, ["2026-12-23", "2026-12-23", "2026-12-24"])

    def test_empty_result_preserves_previous_archive(self):
        with tempfile.TemporaryDirectory() as tmp:
            directory = Path(tmp)
            path = directory / "Latest.zip"
            path.write_bytes(b"prior")
            with patch.object(run, "OUT", directory), patch.object(
                run, "from_folder", return_value={"rows": []}
            ):
                with self.assertRaises(ValueError):
                    run.build(directory, "2026-12-23", 1)
            self.assertEqual(path.read_bytes(), b"prior")

    def test_detect_reference_mismatch(self):
        with tempfile.TemporaryDirectory() as tmp:
            a, b = Path(tmp) / "a.zip", Path(tmp) / "b.zip"
            for p, val in [(a, "1"), (b, "2")]:
                with ZipFile(p, "w") as z:
                    z.writestr("answer.json", val)
            with self.assertRaises(ValueError):
                run.compare(a, b)
