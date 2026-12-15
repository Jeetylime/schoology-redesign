#!/usr/bin/env python3
"""
Generate styles/color-themes.css: accent colours and background styles.

  html[data-sgyr-accent="<id>"]   accent, links, focus ring, soft tints
  html[data-sgyr-surface="<id>"]  page, card and raised surfaces + lines

Accent colours are built from a hue/saturation and checked for contrast:
  - light: filled accent vs its text >= 4.5:1, link on white >= 4.5:1,
    soft-text on the soft tint >= 4.5:1
  - dark:  link and soft-text on the dark surface >= 4.5:1
For very light hues (amber, lime, yellow) the text on filled buttons is
dark instead of white. High contrast (data-sgyr-contrast="more") is never
changed. "indigo" and "default" mean the built-in palette (no rules).

Usage: python3 dev/build-color-themes.py
"""

import colorsys
import pathlib

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT / "styles" / "color-themes.css"

# id: (hue, saturation)
ACCENTS = {
    "blue": (217, 0.82),
    "sky": (199, 0.85),
    "teal": (174, 0.75),
    "green": (145, 0.62),
    "lime": (85, 0.70),
    "amber": (38, 0.92),
    "orange": (24, 0.88),
    "red": (358, 0.75),
    "rose": (342, 0.75),
    "pink": (322, 0.68),
    "purple": (278, 0.62),
    "violet": (258, 0.68),
    "slate": (215, 0.22),
}

LIGHT_BG = (1, 1, 1)
DARK_SURFACE = (0x16 / 255, 0x19 / 255, 0x20 / 255)
DARK_TEXT = "#111317"


def hsl(h, s, l):
    return colorsys.hls_to_rgb(h / 360, l, s)


def hexc(rgb):
    return "#" + "".join(f"{round(max(0, min(1, c)) * 255):02x}" for c in rgb)


def lum(rgb):
    def ch(c):
        return c / 12.92 if c <= 0.03928 else ((c + 0.055) / 1.055) ** 2.4
    r, g, b = (ch(c) for c in rgb)
    return 0.2126 * r + 0.7152 * g + 0.0722 * b


def contrast(a, b):
    la, lb = sorted((lum(a), lum(b)), reverse=True)
    return (la + 0.05) / (lb + 0.05)


def darkest_passing(h, s, start, bg, target=4.5, step=-0.01):
    """Walk lightness from start until the colour meets target on bg."""
    l = start
    while 0.05 < l < 0.95:
        c = hsl(h, s, l)
        if contrast(c, bg) >= target:
            return c, l
        l += step
    return hsl(h, s, l), l


def accent(h, s):
    white = (1, 1, 1)
    dark_text = tuple(int(DARK_TEXT[i:i + 2], 16) / 255 for i in (1, 3, 5))
    # Light theme: a filled accent that white text can sit on (4.5:1); very
    # light hues keep their brightness and use dark text instead.
    fill, fl = darkest_passing(h, s, 0.50, white)
    on = "#ffffff"
    if fl < 0.36:  # had to go very dark: keep it bright, use dark text
        fill, fl = hsl(h, s, 0.52), 0.52
        on = DARK_TEXT
        if contrast(fill, dark_text) < 4.5:
            fill, fl = darkest_passing(h, s, 0.60, dark_text, step=0.01)
    hover = hsl(h, s, max(0.1, fl - 0.08)) if on == "#ffffff" else hsl(h, s, min(0.9, fl + 0.06))
    link, ll = darkest_passing(h, s, 0.45, LIGHT_BG)
    link_hover = hsl(h, s, max(0.08, ll - 0.10))
    soft = hsl(h, min(1, s), 0.96)
    soft_strong = hsl(h, min(1, s), 0.91)
    soft_text, _ = darkest_passing(h, s, 0.40, soft)
    light = {
        "--sgyr-accent": hexc(fill),
        "--sgyr-accent-hover": hexc(hover),
        "--sgyr-accent-soft": hexc(soft),
        "--sgyr-accent-soft-strong": hexc(soft_strong),
        "--sgyr-accent-soft-text": hexc(soft_text),
        "--sgyr-text-on-accent": on,
        "--sgyr-link": hexc(link),
        "--sgyr-link-hover": hexc(link_hover),
        "--sgyr-focus-color": hexc(fill if on == "#ffffff" else link),
    }

    # Dark theme: filled accent with white text where possible.
    dfill, dl = darkest_passing(h, s, 0.56, white)
    don = "#ffffff"
    if dl < 0.36:
        dfill, dl = hsl(h, s, 0.58), 0.58
        don = DARK_TEXT
    dhover = hsl(h, s, min(0.9, dl + 0.06))
    dlink, dll = darkest_passing(h, s, 0.70, DARK_SURFACE, step=0.01)
    dsoft_text, _ = darkest_passing(h, s, 0.80, DARK_SURFACE, target=7, step=0.01)
    r, g, b = (round(c * 255) for c in hsl(h, s, 0.65))
    dark = {
        "--sgyr-accent": hexc(dfill),
        "--sgyr-accent-hover": hexc(dhover),
        "--sgyr-accent-soft": f"rgba({r}, {g}, {b}, 0.14)",
        "--sgyr-accent-soft-strong": f"rgba({r}, {g}, {b}, 0.24)",
        "--sgyr-accent-soft-text": hexc(dsoft_text),
        "--sgyr-text-on-accent": don,
        "--sgyr-link": hexc(dlink),
        "--sgyr-link-hover": hexc(hsl(h, s, min(0.92, dll + 0.10))),
        "--sgyr-focus-color": hexc(dlink),
    }
    return light, dark


# Background styles: (light, dark) surface sets. None = keep the default.
SURFACES = {
    "neutral": (
        {"bg": "#f5f5f5", "surface": "#ffffff", "surface-2": "#fafafa", "surface-3": "#efefef", "surface-raised": "#ffffff",
         "border": "#e3e3e3", "border-strong": "#cccccc", "divider": "#ededed"},
        {"bg": "#0f0f0f", "surface": "#171717", "surface-2": "#1c1c1c", "surface-3": "#262626", "surface-raised": "#1f1f1f",
         "border": "#2a2a2a", "border-strong": "#383838", "divider": "#222222"},
    ),
    "warm": (
        {"bg": "#f6f3ee", "surface": "#fffdfa", "surface-2": "#faf7f2", "surface-3": "#efe9e0", "surface-raised": "#fffdfa",
         "border": "#e6dfd4", "border-strong": "#d0c6b7", "divider": "#eee8de"},
        {"bg": "#12100d", "surface": "#1b1815", "surface-2": "#201c18", "surface-3": "#2b2620", "surface-raised": "#221e19",
         "border": "#2f2a23", "border-strong": "#3d362d", "divider": "#26221c"},
    ),
    "slate": (
        {"bg": "#edf1f7", "surface": "#ffffff", "surface-2": "#f5f8fc", "surface-3": "#e6ecf4", "surface-raised": "#ffffff",
         "border": "#dae2ed", "border-strong": "#c2cddc", "divider": "#e6ecf3"},
        {"bg": "#0b111c", "surface": "#111927", "surface-2": "#151e2e", "surface-3": "#1e293c", "surface-raised": "#172133",
         "border": "#223047", "border-strong": "#2d3d57", "divider": "#1a2436"},
    ),
    "midnight": (
        None,
        {"bg": "#05070f", "surface": "#0b0f1c", "surface-2": "#0f1424", "surface-3": "#182036", "surface-raised": "#10162a",
         "border": "#1b2440", "border-strong": "#263256", "divider": "#141b30"},
    ),
    "black": (
        None,
        {"bg": "#000000", "surface": "#0a0a0a", "surface-2": "#0f0f0f", "surface-3": "#1a1a1a", "surface-raised": "#111111",
         "border": "#222222", "border-strong": "#303030", "divider": "#181818"},
    ),
}
# Midnight and Black are dark-only looks; in light themes they follow Slate
# and Neutral.
LIGHT_FALLBACK = {"midnight": "slate", "black": "neutral"}


def block(selector, props):
    body = "\n".join(f"  {k}: {v};" for k, v in props.items())
    return f"{selector} {{\n{body}\n}}\n"


def main():
    out = [
        "/*",
        " * Redesign for Schoology — colour themes (Display settings → Accent colour,",
        " * Background). GENERATED by dev/build-color-themes.py; edit that file.",
        " * High contrast is never changed.",
        " */",
        "",
    ]
    light_sel = 'html.sgyr[data-sgyr-contrast="standard"]:not([data-sgyr-scheme="dark"])'
    dark_sel = 'html.sgyr[data-sgyr-contrast="standard"][data-sgyr-scheme="dark"]'
    for aid, (h, s) in ACCENTS.items():
        light, dark = accent(h, s)
        out.append(block(f'{light_sel}[data-sgyr-accent="{aid}"]', light))
        out.append(block(f'{dark_sel}[data-sgyr-accent="{aid}"]', dark))
    for sid, (light, dark) in SURFACES.items():
        lp = light or SURFACES[LIGHT_FALLBACK[sid]][0]
        out.append(block(f'{light_sel}[data-sgyr-surface="{sid}"]', {f"--sgyr-{k}": v for k, v in lp.items()}))
        out.append(block(f'{dark_sel}[data-sgyr-surface="{sid}"]', {f"--sgyr-{k}": v for k, v in dark.items()}))
    OUT.write_text("\n".join(out))
    print(f"wrote {OUT.relative_to(ROOT)} ({len(ACCENTS)} accents, {len(SURFACES)} backgrounds)")


if __name__ == "__main__":
    main()
