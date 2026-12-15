#!/usr/bin/env python3
"""
Build shared/community-schools.js from the reviewed school files in schools/.

Each schools/<id>.json is one school, usually added from a "School: …" issue
(the extension's Submit my school button). This script checks every file and
writes the list the extension ships with; nothing is downloaded at runtime.

Usage:
    python3 dev/build-community-schools.py          # check and write
    python3 dev/build-community-schools.py --check  # check only (CI / hook)

See docs/COMMUNITY-SCHOOLS.md for the format and the review steps.
"""

import json
import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
SRC = ROOT / "schools"
OUT = ROOT / "shared" / "community-schools.js"

ID_RE = re.compile(r"^[a-z0-9]+(?:-[a-z0-9]+){0,8}$")
TIME_RE = re.compile(r"^([01]\d|2[0-3]):[0-5]\d$")
DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
BELL_ID_RE = re.compile(r"^(\d{1,2}|LL)$")
RESERVED = {"rustin", "other"}
KEYS = {"id", "name", "district", "place", "website", "cycle", "anchor", "bells", "calendars", "added", "kind"}


def text(value, field, limit, required=True):
    if not required and (value is None or (isinstance(value, str) and not value.strip())):
        return None
    if not isinstance(value, str) or not value.strip():
        raise ValueError(f"{field} must be text")
    value = value.strip()
    if len(value) > limit:
        raise ValueError(f"{field} is longer than {limit} characters")
    if re.search(r"[<>]", value):
        raise ValueError(f"{field} can't contain < or >")
    return value


def bell_list(items, field):
    if not isinstance(items, list) or not items or len(items) > 20:
        raise ValueError(f"{field} must list 1–20 periods")
    out, seen = [], set()
    for b in items:
        bid, start, end = str(b.get("id", "")), b.get("start", ""), b.get("end", "")
        if not BELL_ID_RE.match(bid):
            raise ValueError(f"{field}: period id {bid!r} must be a number 1–99 or LL")
        if bid in seen:
            raise ValueError(f"{field}: period {bid} is listed twice")
        if not TIME_RE.match(start) or not TIME_RE.match(end) or end <= start:
            raise ValueError(f"{field}: period {bid} needs HH:MM times with the end after the start")
        seen.add(bid)
        out.append({"id": bid, "start": start, "end": end})
    return sorted(out, key=lambda b: b["start"])


def calendar(cal, field):
    year = text(cal.get("year"), field + ".year", 12)
    first, last = cal.get("first"), cal.get("last")
    if not (isinstance(first, str) and DATE_RE.match(first) and isinstance(last, str) and DATE_RE.match(last) and first < last):
        raise ValueError(f"{field}: first and last must be YYYY-MM-DD dates, first before last")
    off = cal.get("off") or {}
    if not isinstance(off, dict) or len(off) > 120:
        raise ValueError(f"{field}.off must map up to 120 dates to a reason")
    clean_off = {}
    for d, why in sorted(off.items()):
        if not DATE_RE.match(d):
            raise ValueError(f"{field}.off: {d!r} isn't a YYYY-MM-DD date")
        clean_off[d] = text(why, f"{field}.off[{d}]", 40)
    half = cal.get("half") or []
    if not isinstance(half, list) or any(not (isinstance(d, str) and DATE_RE.match(d)) for d in half):
        raise ValueError(f"{field}.half must be a list of YYYY-MM-DD dates")
    return {"year": year, "first": first, "last": last, "off": clean_off, "half": sorted(set(half))}


def school(path):
    data = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(data, dict):
        raise ValueError("must be a JSON object")
    extra = set(data) - KEYS
    if extra:
        raise ValueError("unknown fields: " + ", ".join(sorted(extra)))
    sid = data.get("id", "")
    if not ID_RE.match(sid) or sid in RESERVED or sid != path.stem:
        raise ValueError(f"id {sid!r} must be lowercase-with-dashes, match the file name, and not be rustin / other")
    cycle = data.get("cycle", 1)
    if not isinstance(cycle, int) or not 1 <= cycle <= 10:
        raise ValueError("cycle must be 1 (no rotation) to 10")
    out = {
        "id": sid,
        "name": text(data.get("name"), "name", 80),
        "district": text(data.get("district"), "district", 80, required=False) or "",
        "place": text(data.get("place"), "place", 60),
        "cycle": cycle,
    }
    website = data.get("website")
    if website:
        if not isinstance(website, str) or not re.match(r"^https://[^\s<>\"']{4,200}$", website):
            raise ValueError("website must be an https:// link")
        out["website"] = website
    if cycle > 1:
        anchor = data.get("anchor") or {}
        if not (DATE_RE.match(str(anchor.get("date", ""))) and isinstance(anchor.get("day"), int) and 1 <= anchor["day"] <= cycle):
            raise ValueError("a rotating school needs anchor: { date: YYYY-MM-DD, day: 1…cycle }")
        out["anchor"] = {"date": anchor["date"], "day": anchor["day"]}
    bells = data.get("bells")
    if not isinstance(bells, dict) or "regular" not in bells:
        raise ValueError("bells needs at least regular")
    out["bells"] = {k: bell_list(v, "bells." + k) for k, v in bells.items() if k in ("regular", "delay", "half")}
    cals = data.get("calendars") or []
    if not isinstance(cals, list) or len(cals) > 3:
        raise ValueError("calendars must be a list of up to 3 school years")
    out["calendars"] = [calendar(c, f"calendars[{i}]") for i, c in enumerate(cals)]
    added = data.get("added")
    if added is not None:
        if not (isinstance(added, str) and DATE_RE.match(added)):
            raise ValueError("added must be a YYYY-MM-DD date")
        out["added"] = added
    return out


def main():
    check_only = "--check" in sys.argv
    files = sorted(SRC.glob("*.json")) if SRC.exists() else []
    schools, problems = [], []
    for path in files:
        try:
            schools.append(school(path))
        except (ValueError, json.JSONDecodeError) as err:
            problems.append(f"schools/{path.name}: {err}")
    if problems:
        print("\n".join(problems), file=sys.stderr)
        sys.exit(1)
    schools.sort(key=lambda s: (s["name"].lower(), s["place"].lower()))
    body = json.dumps(schools, indent=2, ensure_ascii=False)
    js = (
        "/*\n"
        " * Redesign for Schoology — community school schedules.\n"
        " * GENERATED by dev/build-community-schools.py from schools/*.json. Don't edit:\n"
        " * change the JSON files and run the script. See docs/COMMUNITY-SCHOOLS.md.\n"
        " */\n"
        "(() => {\n"
        "  'use strict';\n"
        "  const SGYR = (globalThis.SGYR = globalThis.SGYR || {});\n"
        "  SGYR.communitySchools = " + body.replace("\n", "\n  ") + ";\n"
        "})();\n"
    )
    if check_only:
        current = OUT.read_text(encoding="utf-8") if OUT.exists() else ""
        if current != js:
            print("shared/community-schools.js is out of date: run python3 dev/build-community-schools.py", file=sys.stderr)
            sys.exit(1)
        print(f"ok: {len(schools)} community schools")
        return
    OUT.write_text(js, encoding="utf-8")
    print(f"wrote shared/community-schools.js ({len(schools)} schools)")


if __name__ == "__main__":
    main()
