#!/usr/bin/env python3
"""
Set manifest.json's version from git history.

  version       1.0.N      N = number of commits (Chrome only allows digits
                           and dots here)
  version_name  1.0.N · YYYY-MM-DD   shown in chrome://extensions

Usage:
  python3 dev/set-version.py          # version of the current HEAD
  python3 dev/set-version.py --next   # version for the commit being made
                                      # (used by .githooks/pre-commit)
"""

import datetime
import json
import pathlib
import subprocess
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
MANIFEST = ROOT / "manifest.json"


def commit_count():
    try:
        out = subprocess.run(["git", "rev-list", "--count", "HEAD"], cwd=ROOT, capture_output=True, text=True, check=True)
        return int(out.stdout.strip())
    except (subprocess.CalledProcessError, ValueError):
        return 0  # no commits yet


def main():
    n = commit_count() + (1 if "--next" in sys.argv else 0)
    version = f"1.0.{n}"
    name = f"{version} · {datetime.date.today().isoformat()}"
    data = json.loads(MANIFEST.read_text())
    if data.get("version") == version and data.get("version_name") == name:
        return
    out = {}
    for key, value in data.items():
        if key == "version_name":
            continue
        out[key] = value
        if key == "version":
            out["version"] = version
            out["version_name"] = name
    MANIFEST.write_text(json.dumps(out, indent=2, ensure_ascii=False) + "\n")
    print(f"manifest.json → {name}")


if __name__ == "__main__":
    main()
