
"""Regenerate the synthetic hydrographic plates; no inputs or third-party assets."""
from pathlib import Path
import math
import struct
import zlib

DEST = Path(__file__).resolve().parent.parent
VARIANTS = {
    'breakwater': ((124, 168, 158), (32, 68, 94), (239, 204, 132)),
    'floodplain': ((121, 137, 95), (31, 71, 86), (224, 198, 126)),
    'estuary': ((92, 155, 151), (32, 75, 83), (226, 209, 154)),
    'headland': ((176, 111, 82), (48, 87, 116), (252, 209, 148)),
    'silt-bank': ((189, 148, 83), (91, 66, 53), (243, 218, 142)),
    'harbor': ((191, 108, 93), (39, 62, 87), (244, 195, 121)),
    'channel': ((117, 141, 145), (46, 61, 110), (220, 215, 153)),
    'spit': ((169, 145, 84), (70, 85, 65), (250, 205, 124)),
    'marsh': ((151, 162, 121), (32, 82, 75), (242, 215, 158)),
}


def piece(kind, body):
    return struct.pack('!I', len(body)) + kind + body + struct.pack('!I', zlib.crc32(kind + body))


def export(path, width, height, rows):
    raw = b''.join(b'\x00' + row for row in rows)
    png = b'\x89PNG\r\n\x1a\n'
    png += piece(b'IHDR', struct.pack('!IIBBBBB', width, height, 8, 2, 0, 0, 0))
    png += piece(b'IDAT', zlib.compress(raw, 9))
    png += piece(b'IEND', b'')
    path.write_bytes(png)


def blend(a, b, value):
    return tuple(round(a[i] + (b[i] - a[i]) * value) for i in range(3))


def graphic(width, height, colors, sequence):
    shelf, deep, cream = colors
    angle = (-.35 + sequence * .08)
    sine, cosine = math.sin(angle), math.cos(angle)
    coordinate = (sequence * .44 + 1.7)
    for j in range(height):
        row = bytearray()
        for i in range(width):
            x, y = i / width - .5, j / height - .5
            a, b = x * cosine + y * sine, -x * sine + y * cosine
            coast = math.sin(a * 8.8 + coordinate) * .115 + math.cos(a * 19 - coordinate) * .052
            ridge = (b - coast) + .040 * math.sin(a * 14 + b * 9)
            shelf_amount = max(0, min(1, (.77 - abs(ridge * 1.9)) * (1 if ridge < 0 else .68)))
            rgb = blend(deep, shelf, shelf_amount)
            fine = abs(math.sin((ridge + math.sin(a * 9 + sequence) * .027) * 176))
            if fine < .107 and abs(ridge) < .5:
                rgb = blend(rgb, cream, .58 if abs(ridge) < .13 else .33)
            if abs(ridge) < .007:
                rgb = blend(rgb, cream, .72)
            if (i % 72 in (0, 1) and j % 9 < 6) or (j % 72 in (0, 1) and i % 9 < 6):
                rgb = blend(rgb, cream, .23)
            if (i in range(22, 25) or i in range(width - 25, width - 22)) and 21 <= j <= height - 21:
                rgb = blend(rgb, cream, .75)
            if (j in range(21, 24) or j in range(height - 24, height - 21)) and 21 <= i <= width - 21:
                rgb = blend(rgb, cream, .75)
            if 46 < i < 133 and 43 <= j < 49 + sequence % 4:
                rgb = blend(rgb, cream, .77)
            if 46 < i < 90 + sequence * 3 and 55 <= j < 58:
                rgb = blend(rgb, cream, .65)
            noise = ((i * 127 + j * 119 + i * j * 13) % 13) - 6
            row.extend(max(0, min(255, value + noise)) for value in rgb)
        yield row


if __name__ == '__main__':
    (DEST / 'art').mkdir(exist_ok=True)
    for position, (name, palette) in enumerate(VARIANTS.items()):
        export(DEST / 'art' / (name + '.png'), 720, 480, graphic(720, 480, palette, position))
    export(DEST / 'favicon.png', 32, 32, graphic(32, 32, VARIANTS['breakwater'], 0))
