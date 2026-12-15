#!/usr/bin/env python3
"""
Package a clean release zip of Redesign for Schoology (without .git, dev, docs, etc.).

Usage:
    python3 dev/pack-release.py
"""

import json
import pathlib
import shutil
import zipfile

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT_DIR = ROOT / "dev" / "out"
STAGE_DIR = OUT_DIR / "release"

RUNTIME_ITEMS = [
    "manifest.json",
    "LICENSE",
    "CHANGELOG.md",
    "assets",
    "background",
    "content",
    "popup",
    "selectors",
    "shared",
    "styles",
]

SKIP_NAMES = {".DS_Store", "__pycache__", "Thumbs.db"}


def should_skip(path: pathlib.Path) -> bool:
    return (
        path.name in SKIP_NAMES
        or path.name.startswith(".")
        or path.suffix == ".map"
    )


def main():
    manifest = json.loads((ROOT / "manifest.json").read_text())
    version = manifest["version"]
    zip_path = OUT_DIR / f"schoology-redesign-{version}.zip"

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    if STAGE_DIR.exists():
        shutil.rmtree(STAGE_DIR)
    STAGE_DIR.mkdir(parents=True, exist_ok=True)

    for rel in RUNTIME_ITEMS:
        src = ROOT / rel
        if not src.exists():
            continue
        dst = STAGE_DIR / rel
        if src.is_dir():
            shutil.copytree(
                src,
                dst,
                ignore=lambda _d, names: [
                    n for n in names
                    if n in SKIP_NAMES or n.startswith(".") or n.endswith(".map")
                ],
            )
        elif not should_skip(src):
            shutil.copy2(src, dst)

    with zipfile.ZipFile(zip_path, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=9) as zf:
        for file in sorted(STAGE_DIR.rglob("*")):
            if file.is_file() and not should_skip(file):
                zf.write(file, file.relative_to(STAGE_DIR))

    size_kb = zip_path.stat().st_size // 1024
    print(f"wrote {zip_path.relative_to(ROOT)} ({size_kb} KB)")


if __name__ == "__main__":
    main()
