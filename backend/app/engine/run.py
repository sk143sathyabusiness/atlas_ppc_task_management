"""Repeatable verification and optional synced-folder automation. Run from this kit."""

import argparse
from datetime import datetime, timezone, timedelta
import json
import os
from pathlib import Path
import sys
from tempfile import TemporaryDirectory
import time
from zipfile import ZipFile

from .refresh import from_folder, save

ROOT = Path(__file__).resolve().parent
PRIVATE = ROOT / "private"
SAMPLE = PRIVATE / "inputs"
REFERENCE = PRIVATE / "reference" / "Trims_Auto_Results_2026-12-23.zip"
OUT = PRIVATE / "output"
IST = timezone(timedelta(hours=5, minutes=30))
NAMES = (
    "OVER ALL MEETING FILE.xlsx",
    "BOM WITH ARTICLE WISE DETAILS NEW1.xlsb",
    "Trims File Master1.xlsb",
    "OVER ALL FACTORY PLAN.xlsb",
)


def ist_today():
    return datetime.now(IST).date().isoformat()


def compare(actual, reference):
    with ZipFile(actual) as a, ZipFile(reference) as b:
        if set(a.namelist()) != set(b.namelist()):
            raise ValueError("Archive member lists differ")
        for name in b.namelist():
            left, right = a.read(name), b.read(name)
            if name.endswith(".json"):
                left, right = json.loads(left), json.loads(right)
            if left != right:
                raise ValueError(f"Reference mismatch in {name}")
        return len(a.namelist())


def signature(folder):
    return tuple(
        (s.st_mtime_ns, s.st_size) for s in ((folder / name).stat() for name in NAMES)
    )


def build(folder, day, weeks, verify=False):
    print(f"Reading four workbooks for {day} IST...", flush=True)
    data = from_folder(folder, day, weeks)
    if not data["rows"]:
        raise ValueError(
            "No plans for the selected weeks. Check the source dates and sheet layout."
        )
    output = OUT / ("Verified_2026-12-23.zip" if verify else "Latest.zip")
    OUT.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(dir=OUT) as tmp:
        candidate = Path(tmp) / "candidate.zip"
        save(data, candidate)
        if verify:
            n = compare(candidate, REFERENCE)
            print(f"PASS: {n} report files match the bundled reference.")
        os.replace(candidate, output)
    print(output, flush=True)
    for w in data["summary"]:
        print(
            f"Week {w['week']}: {w['entries']} plans, {w['reported_gap_entries']} reported gaps.",
            flush=True,
        )


def watch(folder, weeks, seconds):
    previous = None
    print(f"Watching {folder} every {seconds}s. Stop with Ctrl+C.", flush=True)
    while True:
        try:
            current = (ist_today(), signature(folder))
            if current != previous or not (OUT / "Latest.zip").exists():
                time.sleep(3)
                if current != (ist_today(), signature(folder)):
                    raise ValueError("Sources are changing. Waiting for sync.")
                build(folder, current[0], weeks)
                previous = current
        except Exception as exc:
            print(
                f"Refresh failed. Last output may be stale. Retrying. {exc}",
                file=sys.stderr,
                flush=True,
            )
        time.sleep(seconds)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("command", choices=["verify", "once", "watch"])
    parser.add_argument(
        "--folder", type=Path, help="Folder containing the four production workbooks"
    )
    parser.add_argument("--date", help="Report date YYYY-MM-DD, once only")
    parser.add_argument(
        "--weeks", type=int, default=1, choices=range(0, 53), metavar="0..52"
    )
    parser.add_argument("--seconds", type=int, default=60)
    args = parser.parse_args()
    if args.command == "verify":
        if args.folder or args.date or args.weeks != 1:
            parser.error(
                "verify uses the supplied inputs, fixed reference date and one forecast week"
            )
        build(SAMPLE, "2026-12-23", 1, verify=True)
        return
    if not args.folder:
        parser.error("Specify --folder with the live, locally readable folder")
    folder = args.folder.expanduser().resolve()
    if args.command == "watch":
        if args.date or args.seconds < 5:
            parser.error("watch uses today's date and requires --seconds of at least 5")
        watch(folder, args.weeks, args.seconds)
    else:
        build(folder, args.date or ist_today(), args.weeks)


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        print("Stopped.")
    except Exception as exc:
        print(f"Failed: {exc}", file=sys.stderr)
        sys.exit(1)
