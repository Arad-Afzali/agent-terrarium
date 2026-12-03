#!/usr/bin/env python3
"""Draws Agent Terrarium's home-screen icon: Pip's face up close: a screen with two glowing eyes.

Prints three data URIs (180 px for iPhone and iPad, 192 and 512 px for Android)
to paste into index.html. Plain Python, no image library.
"""

import base64
import struct
import zlib

BODY = (0xC3, 0xB1, 0xF5)      # Pip's lavender
SCREEN = (0x0F, 0x17, 0x20)
EYE = (0x8F, 0xF0, 0xFF)       # the robots' cyan
PINK = (0xF2, 0x9B, 0xB0)

# rectangles as fractions of the icon: (x, y, w, h, colour), drawn in order
SHAPES = [
    (0.12, 0.16, 0.76, 0.60, SCREEN),
    (0.28, 0.30, 0.12, 0.25, EYE),
    (0.60, 0.30, 0.12, 0.25, EYE),
    (0.44, 0.63, 0.12, 0.04, EYE),
    (0.15, 0.82, 0.12, 0.05, PINK),
    (0.73, 0.82, 0.12, 0.05, PINK),
]


def png(size):
    rows = []
    for y in range(size):
        row = bytearray([0])
        for x in range(size):
            colour = BODY
            for sx, sy, sw, sh, c in SHAPES:
                if sx * size <= x < (sx + sw) * size and sy * size <= y < (sy + sh) * size:
                    colour = c
            row += bytes(colour)
        rows.append(bytes(row))
    raw = zlib.compress(b"".join(rows), 9)

    def chunk(kind, data):
        return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data))

    head = struct.pack(">IIBBBBB", size, size, 8, 2, 0, 0, 0)
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", head) + chunk(b"IDAT", raw) + chunk(b"IEND", b"")


if __name__ == "__main__":
    for size in (180, 192, 512):
        data = png(size)
        with open("icon-%d.png" % size, "wb") as f:
            f.write(data)
        print(size, "data:image/png;base64," + base64.b64encode(data).decode())
