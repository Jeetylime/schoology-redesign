#!/usr/bin/env python3
"""
Generate styles/subject-icons.css: the subject icons and colours used for
course and group tiles in the header Courses / Groups menus.

Each subject gets a 24x24 stroke icon (applied as a CSS mask so it takes the
theme's colour) and a hue. content/header-menus.js tags each menu link with
data-sgyr-subject="<id>"; untagged links fall back to "course".

Usage:  python3 dev/build-subject-icons.py
"""

import pathlib
import urllib.parse

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT / "styles" / "subject-icons.css"

# id: (hue, path data)
SUBJECTS = {
    "course": (222, "M4 19.5A2.5 2.5 0 0 1 6.5 17H20V3H6.5A2.5 2.5 0 0 0 4 5.5zM4 19.5A2.5 2.5 0 0 0 6.5 22H20v-5"),
    "group": (200, "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"),
    "math": (215, "M18 4H6l6 8-6 8h12"),
    "science": (150, "M9 3h6M10 3v6l-5.6 9.4A2 2 0 0 0 6.1 21.5h11.8a2 2 0 0 0 1.7-3.1L14 9V3M7 15h10"),
    "computing": (262, "M8 6l-6 6 6 6M16 6l6 6-6 6M14 4l-4 16"),
    "english": (24, "M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"),
    "history": (352, "M3 21h18M5 21V10M9.5 21V10M14.5 21V10M19 21V10M2 10l10-6 10 6z"),
    "language": (188, "M5 8l6 6M4 14l6-6 2-3M2 5h12M7 2h1M22 22l-5-10-5 10M14 18h6"),
    "art": (325, "M12 22a10 10 0 1 1 10-10c0 2.8-2.2 4-4 4h-2a2 2 0 0 0-1.5 3.3A2 2 0 0 1 12 22zM7.5 10.5h.01M10.5 7h.01M15.5 7.5h.01"),
    "music": (295, "M9 18V5l12-2v13M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0zM21 16a3 3 0 1 1-6 0 3 3 0 0 1 6 0z"),
    "sports": (100, "M22 12h-4l-3 9L9 3l-3 9H2"),
    "lunch": (42, "M3 2v7c0 1.1.9 2 2 2h2a2 2 0 0 0 2-2V2M6 2v20M21 15V2a5 5 0 0 0-5 5v6c0 1.1.9 2 2 2h3zM21 15v7"),
    "study": (232, "M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 6.5V12l3.5 2"),
    "planning": (170, "M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM16.2 7.8l-2.1 6.3-6.3 2.1 2.1-6.3z"),
    "business": (12, "M4 7h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2zM16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"),
    "library": (32, "M4 19.5A2.5 2.5 0 0 1 6.5 17H20M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2zM9 7h7M9 11h5"),
    "graduation": (245, "M22 10 12 5 2 10l10 5 10-5zM6 12v5c3 3 9 3 12 0v-5"),
    # More specific subjects.
    "cyber": (128, "M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10zM9 12l2 2 4-4"),
    "learn": (55, "M9 18h6M10 22h4M12 2a7 7 0 0 0-4 12.7c.6.5 1 1.3 1 2.1V17h6v-.2c0-.8.4-1.6 1-2.1A7 7 0 0 0 12 2z"),
    # Alternates, used when two different courses share a subject
    # (content/course-names.js assigns them so no icon repeats).
    "computing-2": (280, "M6 6h12v12H6zM9 9h6v6H9zM9 2v4M15 2v4M9 18v4M15 18v4M2 9h4M2 15h4M18 9h4M18 15h4"),
    "lunch-2": (30, "M17 8h1a4 4 0 1 1 0 8h-1M3 8h14v9a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4zM6 2v2M10 2v2M14 2v2"),
    "science-2": (165, "M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM21 21l-5-5"),
    "math-2": (205, "M6 2h12a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2zM8 6h8M8 10h.01M12 10h.01M16 10h.01M8 14h.01M12 14h.01M16 14h.01M8 18h.01M12 18h.01M16 18h.01"),
    "history-2": (5, "M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM2 12h20M12 2a15 15 0 0 1 4 10 15 15 0 0 1-4 10 15 15 0 0 1-4-10 15 15 0 0 1 4-10z"),
    "english-2": (18, "M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2zM22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"),
    "sports-2": (112, "M6 9H4.5a2.5 2.5 0 0 1 0-5H6M18 9h1.5a2.5 2.5 0 0 0 0-5H18M4 22h16M10 14.7V17c0 .6-.5 1-1 1.2C7.9 18.8 7 20.2 7 22M14 14.7V17c0 .6.5 1 1 1.2 1.1.6 2 2 2 3.8M18 2H6v7a6 6 0 0 0 12 0z"),
    "study-2": (238, "M19 21l-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"),
    # Group icons (content/group-icons.js): clubs, teams and activities.
    "ball": (95, "M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 2a15 15 0 0 0 0 20M2 12h20"),
    "trophy": (45, "M6 9H4.5a2.5 2.5 0 0 1 0-5H6M18 9h1.5a2.5 2.5 0 0 0 0-5H18M4 22h16M10 14.7V17c0 .6-.5 1-1 1.2C7.9 18.8 7 20.2 7 22M14 14.7V17c0 .6.5 1 1 1.2 1.1.6 2 2 2 3.8M18 2H6v7a6 6 0 0 0 12 0z"),
    "mic": (310, "M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3zM19 10v2a7 7 0 0 1-14 0v-2M12 19v3"),
    "theater": (335, "M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM8 14s1.5 2 4 2 4-2 4-2M9 9h.01M15 9h.01"),
    "camera": (205, "M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3zM12 17a4 4 0 1 0 0-8 4 4 0 0 0 0 8z"),
    "film": (265, "M4 3h16a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zM7 3v18M17 3v18M3 8h4M17 8h4M3 16h4M17 16h4M3 12h18"),
    "robot": (180, "M12 8V4H8M4 8h16a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2zM2 14h2M20 14h2M15 13v2M9 13v2"),
    "globe": (195, "M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM2 12h20M12 2a15 15 0 0 1 4 10 15 15 0 0 1-4 10 15 15 0 0 1-4-10 15 15 0 0 1 4-10z"),
    "heart": (350, "M19 14c1.5-1.5 3-3.2 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.8 0-3 .5-4.5 2-1.5-1.5-2.7-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4 3 5.5l7 7z"),
    "star": (50, "M12 2l3.1 6.3 6.9 1-5 4.9 1.2 6.8L12 17.8 5.8 21l1.2-6.8-5-4.9 6.9-1z"),
    "megaphone": (20, "M3 11l18-5v12L3 14v-3zM11.6 16.8a3 3 0 1 1-5.8-1.6"),
    "leaf": (135, "M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.5 19 2c1 2 2 4.2 2 8 0 5.5-4.8 10-10 10zM2 21c0-3 1.9-5.4 5.2-6.1"),
    "gamepad": (275, "M6 11h4M8 9v4M15 12h.01M18 10h.01M17.3 5H6.7a4 4 0 0 0-4 3.6L2 15a3 3 0 0 0 5.2 2.1L9 15h6l1.8 2.1A3 3 0 0 0 22 15l-.7-6.4A4 4 0 0 0 17.3 5z"),
    "flag": (0, "M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1zM4 22v-7"),
    # Spare generic icons for courses with no free subject icon.
    "course-2": (48, "M12 2l3.1 6.3 6.9 1-5 4.9 1.2 6.8L12 17.8 5.8 21l1.2-6.8-5-4.9 6.9-1z"),
    "course-3": (300, "M12 2 2 7l10 5 10-5zM2 17l10 5 10-5M2 12l10 5 10-5"),
    "course-4": (340, "M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1zM4 22v-7"),
    "course-5": (190, "M21 16V8a2 2 0 0 0-1-1.7l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.7l7 4a2 2 0 0 0 2 0l7-4a2 2 0 0 0 1-1.7z"),
}


def data_uri(path):
    svg = (
        "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' "
        "stroke='black' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'>"
        f"<path d='{path}'/></svg>"
    )
    return "data:image/svg+xml," + urllib.parse.quote(svg, safe="/:=' ,.-")


def main():
    lines = [
        "/*",
        " * Redesign for Schoology — subject icons: header Courses/Groups menus and",
        " * the course-page icon tile (elements with data-sgyr-subject; every",
        " * selector ends in a class or tag so it can be matched quickly).",
        " * GENERATED by dev/build-subject-icons.py — edit that file, not this one.",
        " *",
        " * --sgyr-subject-icon: mask image;  --sgyr-subject-hue: tile hue.",
        " * Tile colours are derived in styles/header-menus.css per theme.",
        " */",
        "",
    ]
    # Every selector ends in a class or a tag, never the attribute alone:
    # browsers file rules under their last class / id / tag, and a bare
    # [data-sgyr-subject="…"] had to be tested against every element on the
    # page (~5 ms per subject on each full restyle, ~150 ms in all).
    # The elements that carry data-sgyr-subject:
    targets = [
        ".sgyr-subject-chip",   # the redesign's own icon chips
        "a",                    # header menu cards, Grade Report course links
        "li",                   # My Courses items, the Now / Next timeline
        "section",              # course-dashboard cards
        ".fc-event",            # calendar events
        ".profile-picture",     # the course page's icon tile
        ".sgyr-sday__ring",     # Home: the countdown ring
    ]
    for sid, (hue, path) in SUBJECTS.items():
        if sid == "course":
            parts = ["html.sgyr #header [data-sgyr-menu] a"] + [f"html.sgyr {t}[data-sgyr-subject]" for t in targets]
        else:
            parts = [f'html.sgyr #header [data-sgyr-menu] a[data-sgyr-subject="{sid}"]'] + [f'html.sgyr {t}[data-sgyr-subject="{sid}"]' for t in targets]
        selector = ",\n".join(parts)
        lines += [
            f"{selector} {{",
            f"  --sgyr-subject-hue: {hue};",
            f'  --sgyr-subject-icon: url("{data_uri(path)}");',
            "}",
            "",
        ]
    OUT.write_text("\n".join(lines))
    print(f"wrote {OUT.relative_to(ROOT)} ({len(SUBJECTS)} subjects)")


if __name__ == "__main__":
    main()
