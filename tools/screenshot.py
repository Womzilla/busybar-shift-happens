"""Screenshots of the BUSY Bar for the Apps Catalog: PNG 72x16 (front) or
160x80 (back), straight from the bar (GET /api/screen).

Usage:
    python tools/screenshot.py <bar-ip>              press Enter for each shot, q to quit
    python tools/screenshot.py <bar-ip> --back       the back screen (160x80)

Saved as screenshots/1.png, 2.png... (back-1.png... for the back screen).
Python standard library only.
"""
import base64
import os
import struct
import sys
import urllib.request
import zlib

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(HERE, "screenshots")


def fetch(ip, display):
    with urllib.request.urlopen("http://%s/api/screen?display=%d" % (ip, display), timeout=10) as r:
        body = r.read()
    if not body.startswith(b"BM"):                     # the API may send the BMP as base64 text
        body = base64.b64decode(body.strip().strip(b'"'))
    return body


def bmp_pixels(bmp):
    """-> (width, height, rows of (r, g, b)) from an uncompressed 24/32-bit or palette BMP."""
    offset, = struct.unpack_from("<I", bmp, 10)
    width, height, _, bpp, compression = struct.unpack_from("<iiHHI", bmp, 18)
    top_down = height < 0
    height = abs(height)
    palette = []
    if bpp <= 8:
        header_size, = struct.unpack_from("<I", bmp, 14)
        colors, = struct.unpack_from("<I", bmp, 46)
        colors = colors or (1 << bpp)
        start = 14 + header_size
        palette = [tuple(bmp[start + 4 * i:start + 4 * i + 3][::-1]) for i in range(colors)]
    if compression not in (0, 3):
        raise ValueError("compressed BMP not supported (compression %d)" % compression)
    stride = ((width * bpp + 31) // 32) * 4
    rows = []
    for y in range(height):
        line = bmp[offset + y * stride: offset + (y + 1) * stride]
        row = []
        for x in range(width):
            if bpp == 24 or bpp == 32:
                b, g, r = line[x * bpp // 8: x * bpp // 8 + 3]
                row.append((r, g, b))
            elif bpp == 16:                            # RGB565
                v, = struct.unpack_from("<H", line, x * 2)
                row.append((((v >> 11) & 31) * 255 // 31, ((v >> 5) & 63) * 255 // 63, (v & 31) * 255 // 31))
            else:
                per = 8 // bpp
                k = (line[x // per] >> (8 - bpp * (x % per + 1))) & ((1 << bpp) - 1)
                row.append(palette[k])
        rows.append(row)
    if not top_down:
        rows.reverse()
    return width, height, rows


def write_png(path, width, height, rows):
    raw = b"".join(b"\0" + bytes(v for px in row for v in px) for row in rows)
    chunk = lambda t, c: struct.pack(">I", len(c)) + t + c + struct.pack(">I", zlib.crc32(t + c) & 0xFFFFFFFF)
    with open(path, "wb") as f:
        f.write(b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", width, height, 8, 2, 0, 0, 0))
                + chunk(b"IDAT", zlib.compress(raw, 9)) + chunk(b"IEND", b""))


def main():
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    ip, back = sys.argv[1], "--back" in sys.argv
    display, prefix, size = (1, "back-", (160, 80)) if back else (0, "", (72, 16))
    os.makedirs(OUT, exist_ok=True)
    n = 1
    while os.path.exists(os.path.join(OUT, "%s%d.png" % (prefix, n))):
        n += 1
    print("Put the screen you want on the bar and press Enter (q + Enter to quit).")
    while input("> ").strip().lower() != "q":
        try:
            w, h, rows = bmp_pixels(fetch(ip, display))
        except Exception as e:                         # keep going: the next shot may work
            print("  could not capture:", e)
            continue
        if (w, h) != size:
            print("  warning: %dx%d, the catalog wants %dx%d" % (w, h, size[0], size[1]))
        path = os.path.join(OUT, "%s%d.png" % (prefix, n))
        write_png(path, w, h, rows)
        print("  saved", os.path.relpath(path, HERE))
        n += 1


if __name__ == "__main__":
    main()
