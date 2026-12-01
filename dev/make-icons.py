#!/usr/bin/env python3
"""
Generate the extension's toolbar icons (assets/icons/icon-{16,32,48,128}.png).

Design: an indigo rounded square (the redesign's accent, #3451D1) with a white
check mark — "what needs your attention, done". Rendered with 4x4
supersampling using only the Python standard library.

Usage:  python3 dev/make-icons.py
"""

import math
import pathlib
import struct
import zlib

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT / "assets" / "icons"

BG = (0x34, 0x51, 0xD1)
FG = (0xFF, 0xFF, 0xFF)
SS = 4  # supersampling factor per axis


def rounded_rect_inside(x, y, x0, y0, x1, y1, r):
    cx = min(max(x, x0 + r), x1 - r)
    cy = min(max(y, y0 + r), y1 - r)
    return (x - cx) ** 2 + (y - cy) ** 2 <= r * r


def dist_to_segment(px, py, ax, ay, bx, by):
    dx, dy = bx - ax, by - ay
    t = ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)
    t = max(0.0, min(1.0, t))
    qx, qy = ax + t * dx, ay + t * dy
    return math.hypot(px - qx, py - qy)


def render(size):
    # Geometry in a 128-unit design space.
    scale = size / 128.0
    pixels = bytearray()
    for py in range(size):
        pixels.append(0)  # PNG filter type: none
        for px in range(size):
            cover_bg = 0
            cover_fg = 0
            for sy in range(SS):
                for sx in range(SS):
                    x = (px + (sx + 0.5) / SS) / scale
                    y = (py + (sy + 0.5) / SS) / scale
                    if rounded_rect_inside(x, y, 6, 6, 122, 122, 30):
                        cover_bg += 1
                        d = min(
                            dist_to_segment(x, y, 36, 66, 55, 85),
                            dist_to_segment(x, y, 55, 85, 93, 44),
                        )
                        if d <= 8.5:
                            cover_fg += 1
            total = SS * SS
            alpha = cover_bg / total
            mix = cover_fg / cover_bg if cover_bg else 0
            r = round(BG[0] * (1 - mix) + FG[0] * mix)
            g = round(BG[1] * (1 - mix) + FG[1] * mix)
            b = round(BG[2] * (1 - mix) + FG[2] * mix)
            pixels.extend((r, g, b, round(alpha * 255)))
    return bytes(pixels)


def png(size, raw):
    def chunk(tag, data):
        body = tag + data
        return struct.pack(">I", len(data)) + body + struct.pack(">I", zlib.crc32(body) & 0xFFFFFFFF)

    header = struct.pack(">IIBBBBB", size, size, 8, 6, 0, 0, 0)
    return (
        b"\x89PNG\r\n\x1a\n"
        + chunk(b"IHDR", header)
        + chunk(b"IDAT", zlib.compress(raw, 9))
        + chunk(b"IEND", b"")
    )


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    for size in (16, 32, 48, 128):
        path = OUT / f"icon-{size}.png"
        path.write_bytes(png(size, render(size)))
        print(f"wrote {path.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
