#!/usr/bin/env python3
"""Check one local filesystem. Report transitions to the system journal with --state."""
import argparse
import json
import os
from pathlib import Path
import time

GIB = 1 << 30
REMINDER = 6 * 3600
PRIORITY = {"ok": 6, "warning": 4, "critical": 2, "unknown": 3}


def percent(used, available):
    total = used + available
    if total <= 0 or used < 0:
        raise ValueError("invalid filesystem counters")
    return used * 100 / total


def measure(fs):
    # Exclude blocks reserved for root from the space available to applications.
    if fs.f_frsize <= 0 or fs.f_blocks <= 0:
        raise ValueError("missing filesystem size")
    available = max(0, fs.f_bavail)
    free = available * fs.f_frsize
    blocks = percent(fs.f_blocks - fs.f_bfree, available)
    inodes = percent(fs.f_files - fs.f_ffree, max(0, fs.f_favail)) if fs.f_files > 0 else None
    highest = max(blocks, inodes or 0)
    if highest >= 95 or free < 5 * GIB:
        severity = "critical"
    elif highest >= 85 or free < 10 * GIB:
        severity = "warning"
    else:
        severity = "ok"
    return dict(severity=severity, used_pct=round(blocks, 2), free_bytes=free,
                free_gib=round(free / GIB, 2), inode_pct=None if inodes is None else round(inodes, 2))


def publish(state, report, now):
    try:
        previous = json.loads(state.read_text(encoding="utf8"))
        when = int(previous["timestamp"])
        same = previous["severity"] == report["severity"] and previous["path"] == report["path"]
    except (FileNotFoundError, KeyError, TypeError, ValueError):
        same = False
    severity = report["severity"]
    if same and 0 <= now - when and (severity == "ok" or now - when < REMINDER):
        return
    # Emit before persisting, so ENOSPC cannot suppress a critical alert.
    print(f"<{PRIORITY[severity]}>{json.dumps(report, sort_keys=True)}", flush=True)
    tmp = state.with_name(state.name + ".tmp")
    tmp.write_text(json.dumps(dict(report, timestamp=now)), encoding="utf8")
    tmp.replace(state)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--path", type=Path, default=Path("/"))
    parser.add_argument("--state", type=Path, help="state file in the service's private directory")
    args = parser.parse_args()
    try:
        report = measure(os.statvfs(args.path))
    except (ValueError, OSError) as error:
        report = {"severity": "unknown", "error": str(error)}
    report["path"] = str(args.path)
    if args.state:
        publish(args.state, report, int(time.time()))
        return int(report["severity"] == "unknown")
    print(json.dumps(report, sort_keys=True))
    return {"ok": 0, "warning": 1, "critical": 2, "unknown": 3}[report["severity"]]


if __name__ == "__main__":
    raise SystemExit(main())
