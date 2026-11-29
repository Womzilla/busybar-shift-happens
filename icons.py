"""Builds the app icons from text pixel art.

Usage:  python icons.py [firmware_images_dir]
        -> src/appmeta/: icon_front_8x8.png, icon_back_11x11.png, img_*.png (alert icons)
           and sh_*.png (their shadows). With the folder of the bar's stock
           images (busybar-firmware/assets/shared/images/external), it also makes
           the shadows of the stock icons listed in src/appmeta/settings.json.
Standard library only. Edit the drawings below and run it again.

Design: a calendar with a tomato in front of it.
"""
import json
import os
import struct
import sys
import zlib

HERE = os.path.dirname(os.path.abspath(__file__))
APPMETA = os.path.join(HERE, "src", "appmeta")   # what the bar reads: manifest, settings, icons

# ---- Front: 8x8, colour (RGBA) -------------------------------------------
FRONT = [
    ".g..g...",
    "RRRRRR..",
    "WWWWWW..",
    "WWWWLLL.",
    "WWWTTTTT",
    "WWWTHTTT",
    "WWWTTTTT",
    "....TTT.",
]
COLOURS = {
    ".": (0, 0, 0, 0),          # transparent
    "g": (150, 150, 150, 255),  # calendar rings
    "R": (255, 42, 42, 255),    # calendar header
    "W": (235, 235, 235, 255),  # calendar page
    "L": (0, 200, 70, 255),     # tomato leaves
    "T": (240, 30, 30, 255),    # tomato
    "H": (255, 255, 255, 255),  # highlight
}

# ---- Back: 11x11, greyscale (0 = off, 9 = white) -------------------------
BACK = [
    ".5..5......",
    "9999999....",
    "9.....9....",
    "9.3.3.9.9..",
    "9......999.",
    "9.3...7777.",
    "9....777777",
    "9.3..797777",
    "9999.777777",
    ".....777777",
    "......7777.",
]


# ---- Alert icons: 16x16, colour (RGBA) -> src/img_<name>.png ---------------
# Chosen in Setup (Break/Work alert > Icon) as "my_<name>"; the package puts
# them in appmeta/ and the app draws them with "path" (see alertIconElement).
ALERT_ICONS = {
    "water": [
        "................",
        ".GGGGGGGGGGGGGG.",
        ".G............G.",
        ".G............G.",
        "..G..........G..",
        "..GLLLLLLLLLLG..",
        "..GBWBBBBBBBBG..",
        "..GBWBBBBBBBBG..",
        "...GBWBBBBBBG...",
        "...GBWBBBBBBG...",
        "...GBBBBBBBBG...",
        "...GBBBBBBBBG...",
        "....GBBBBBBG....",
        "....GDDDDDDG....",
        "....GGGGGGGG....",
        "................",
    ],
    "dumbbell": [
        "................",
        "................",
        "................",
        "................",
        ".KK..........KK.",
        "KWWK........KWWK",
        "KWWKK......KKWWK",
        "KWWKKMMMMMMKKWWK",
        "KWWKKMMMMMMKKWWK",
        "KWWKK......KKWWK",
        "KWWK........KWWK",
        ".KK..........KK.",
        "................",
        "................",
        "................",
        "................",
    ],
    "muscle": [
        "................",
        "..........OOO...",
        ".........OSSSO..",
        ".........OSSSSO.",
        ".........OSHSSO.",
        "..........OSSSO.",
        "....OOO...OSSO..",
        "...OSSSO..OSSO..",
        "..OSHSSSOOSSSO..",
        ".OSSSSSSSSSSSO..",
        "OSSSSSSSSSSSSO..",
        "OSSSSSSSSSSSO...",
        "OSSSSSSSSSSO....",
        ".OOOOOOOOOO.....",
        "................",
        "................",
    ],
}
ALERT_COLOURS = {
    ".": (0, 0, 0, 0),
    "B": (40, 140, 255, 255),   # water
    "W": (200, 230, 255, 255),  # water shine
    "D": (20, 80, 200, 255),    # water shadow
    "L": (120, 190, 255, 255),  # water surface
    "G": (190, 210, 225, 255),  # glass
    "K": (90, 90, 100, 255),    # dumbbell outline
    "M": (170, 170, 180, 255),  # dumbbell bar
    "S": (255, 200, 60, 255),   # arm
    "H": (255, 235, 150, 255),  # arm shine
    "O": (200, 120, 20, 255),   # arm outline
}


def write_png(path, width, height, rows, colour_type):
    raw = b"".join(b"\x00" + bytes(r) for r in rows)

    def chunk(kind, data):
        c = kind + data
        return struct.pack(">I", len(data)) + c + struct.pack(">I", zlib.crc32(c) & 0xFFFFFFFF)

    ihdr = struct.pack(">IIBBBBB", width, height, 8, colour_type, 0, 0, 0)
    with open(path, "wb") as f:
        f.write(b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", ihdr)
                + chunk(b"IDAT", zlib.compress(raw, 9)) + chunk(b"IEND", b""))


def readpng(p):
    b = open(p, "rb").read(); i = 8; w = h = 0; idat = b""; ct = 0; pal = None; trns = None; bd = 8
    while i < len(b):
        ln, = struct.unpack(">I", b[i:i + 4]); tp = b[i + 4:i + 8]; c = b[i + 8:i + 8 + ln]; i += 12 + ln
        if tp == b"IHDR": w, h, bd, ct = struct.unpack(">IIBB", c[:10])
        elif tp == b"PLTE": pal = [c[j:j + 3] for j in range(0, len(c), 3)]
        elif tp == b"tRNS": trns = c
        elif tp == b"IDAT": idat += c
    raw = zlib.decompress(idat)
    ch = {0: 1, 2: 3, 3: 1, 4: 2, 6: 4}[ct]; bpp = max(1, ch * bd // 8); stride = (w * ch * bd + 7) // 8
    rows = []; prev = bytearray(stride); p = 0
    for y in range(h):
        f = raw[p]; p += 1; line = bytearray(raw[p:p + stride]); p += stride
        for x in range(stride):
            a = line[x - bpp] if x >= bpp else 0; bb = prev[x]; cc = prev[x - bpp] if x >= bpp else 0
            if f == 1: line[x] = (line[x] + a) & 255
            elif f == 2: line[x] = (line[x] + bb) & 255
            elif f == 3: line[x] = (line[x] + (a + bb) // 2) & 255
            elif f == 4:
                pa = abs(bb - cc); pb = abs(a - cc); pc = abs(a + bb - 2 * cc)
                line[x] = (line[x] + (a if pa <= pb and pa <= pc else bb if pb <= pc else cc)) & 255
        rows.append(line); prev = line
    px = []
    for y in range(h):
        r = []
        for x in range(w):
            if ct == 6: r.append(tuple(rows[y][x * 4:x * 4 + 4]))
            elif ct == 2: r.append(tuple(rows[y][x * 3:x * 3 + 3]) + (255,))
            elif ct == 3:
                if bd == 8: k = rows[y][x]
                else:
                    per = 8 // bd; k = (rows[y][x // per] >> (8 - bd * (x % per + 1))) & ((1 << bd) - 1)
                a = trns[k] if trns and k < len(trns) else 255; r.append(tuple(pal[k]) + (a,))
            elif ct == 4: v = rows[y][x * 2]; r.append((v, v, v, rows[y][x * 2 + 1]))
            else: v = rows[y][x]; r.append((v, v, v, 255))
        px.append(r)
    return w, h, px


# ---- Shadows of the alert icons: the silhouette in translucent black. The bar
# cannot darken an image, so the app draws this one 1 px down-right, below it.
SHADOW_ALPHA = 0xA0


# Stock icons the app draws by itself (not chosen in Setup): meeting alert
APP_STOCK_ICONS = ["dialog"]


def find_field(fields, key):
    """A setting of settings.json by key, in any group."""
    for k, v in fields.items():
        if k == key:
            return v
        if v.get("type") == "group":
            found = find_field(v["fields"], key)
            if found:
                return found
    return None


def write_shadow(src, dst):
    w, h, px = readpng(src)
    rows = [[v for x in range(w) for v in ((0, 0, 0, SHADOW_ALPHA) if px[y][x][3] > 40 else (0, 0, 0, 0))]
            for y in range(h)]
    write_png(dst, w, h, rows, 6)


def main():
    assert len(FRONT) == 8 and all(len(r) == 8 for r in FRONT)
    assert len(BACK) == 11 and all(len(r) == 11 for r in BACK)
    rgba = [[v for c in row for v in COLOURS[c]] for row in FRONT]
    grey = [[0 if c == "." else round(int(c) * 255 / 9) for c in row] for row in BACK]
    write_png(os.path.join(APPMETA, "icon_front_8x8.png"), 8, 8, rgba, 6)    # RGBA
    write_png(os.path.join(APPMETA, "icon_back_11x11.png"), 11, 11, grey, 0)  # greyscale
    for name, art in ALERT_ICONS.items():
        assert len(art) == 16 and all(len(r) == 16 for r in art), name
        rows = [[v for c in row for v in ALERT_COLOURS[c]] for row in art]
        write_png(os.path.join(APPMETA, "img_%s.png" % name), 16, 16, rows, 6)
    for name in ALERT_ICONS:
        write_shadow(os.path.join(APPMETA, "img_%s.png" % name), os.path.join(APPMETA, "sh_my_%s.png" % name))
    stock = 0
    if len(sys.argv) > 1:                      # stock icons offered in Setup + the ones the app uses
        with open(os.path.join(APPMETA, "settings.json"), encoding="utf-8") as f:
            opts = find_field(json.load(f)["fields"], "stand_up_icon")["options"]
        for v in [o["value"] for o in opts] + APP_STOCK_ICONS:
            if v == "none" or v.startswith("my_"):
                continue
            write_shadow(os.path.join(sys.argv[1], "dt_%s.png" % v), os.path.join(APPMETA, "sh_%s.png" % v))
            stock += 1
    print("OK -> src/appmeta/: icon_front_8x8.png, icon_back_11x11.png, img_*.png (%d), shadows (%d + %d stock)"
          % (len(ALERT_ICONS), len(ALERT_ICONS), stock))


if __name__ == "__main__":
    main()
