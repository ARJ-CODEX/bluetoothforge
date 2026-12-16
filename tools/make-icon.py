#!/usr/bin/env python3
"""BluetoothForge icon by A.R.J. Clean flat 2D, transparent outside the
frame, glossy black only inside, a gold Bluetooth rune (vertical stem with
two right-hand triangles), and vivid red signal arcs. No white or
off-white anywhere. The frame occupies about 75% of the canvas so circle,
squircle, and rounded launcher masks never crop it."""
from PIL import Image, ImageDraw, ImageChops
import os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
S = 4096  # supersample canvas, downscaled for clean edges
img = Image.new("RGBA", (S, S), (0, 0, 0, 0))
d = ImageDraw.Draw(img)
u = S / 512.0

def rr(box, r, **kw): d.rounded_rectangle([v * u for v in box], radius=r * u, **kw)

# Frame: glossy black rounded square with a gold rim, inset to ~75% (64..448).
rr([64, 64, 448, 448], 88, fill=(10, 10, 12, 255))
rr([64, 64, 448, 448], 88, outline=(212, 160, 32, 255), width=int(9 * u))
# Gloss: soft diagonal sheen, clipped strictly inside the frame.
sheen = Image.new("RGBA", (S, S), (0, 0, 0, 0))
ImageDraw.Draw(sheen).polygon(
    [(96 * u, 448 * u), (300 * u, 64 * u), (410 * u, 64 * u), (210 * u, 448 * u)],
    fill=(255, 205, 80, 14))
mask = Image.new("L", (S, S), 0)
ImageDraw.Draw(mask).rounded_rectangle([72 * u, 72 * u, 440 * u, 440 * u], radius=82 * u, fill=255)
# Alpha-composite the clipped sheen. (Pasting with a mask would replace the
# frame's alpha with the sheen's near-zero alpha and erase the frame fill.)
sheen.putalpha(ImageChops.multiply(sheen.getchannel("A"), mask))
img.alpha_composite(sheen)
d = ImageDraw.Draw(img)

GOLD = (230, 178, 45, 255)
GOLD_DARK = (150, 105, 20, 255)
RED = (216, 28, 40, 255)
BLACK = (10, 10, 12, 255)

# Red signal arcs on the left of the stem (radio waves).
for r, w in [(86, 17), (128, 17)]:
    d.arc([(238 - r) * u, (256 - r) * u, (238 + r) * u, (256 + r) * u],
          start=128, end=232, fill=RED, width=int(w * u))
# Red source dot where the arcs originate.
d.ellipse([(238 - 15) * u, (256 - 15) * u, (238 + 15) * u, (256 + 15) * u], fill=RED)

# Gold Bluetooth rune: vertical stem plus two right-hand triangles.
# Dark under-stroke first for a crisp flat edge, then the gold stroke.
stem = [(268, 138), (268, 374)]
triangles = [(268, 138), (362, 197), (268, 256), (362, 315), (268, 374)]
cross = [(214, 197), (362, 315)]   # hagall cross strokes of the bind-rune
cross2 = [(214, 315), (362, 197)]
for width, color in [(46, BLACK), (34, GOLD)]:
    for pts in (cross, cross2):
        d.line([(x * u, y * u) for x, y in pts], fill=color, width=int(width * u))
    d.line([(x * u, y * u) for x, y in triangles], fill=color,
           width=int(width * u), joint="curve")
    d.line([(x * u, y * u) for x, y in stem], fill=color, width=int(width * u))
# Round caps at stem ends.
for cy in (138, 374):
    d.ellipse([(268 - 17) * u, (cy - 17) * u, (268 + 17) * u, (cy + 17) * u], fill=GOLD)
# Small dark-gold rivets at the triangle tips for a forged-metal accent.
for tx, ty in [(362, 197), (362, 315)]:
    d.ellipse([(tx - 10) * u, (ty - 10) * u, (tx + 10) * u, (ty + 10) * u], fill=GOLD_DARK)

master = img.resize((1024, 1024), Image.LANCZOS)
master.save(os.path.join(ROOT, "icon-1024.png"))
for size, name in [(512, "icon-512.png"), (192, "icon-192.png"),
                   (180, "apple-touch-icon.png"), (512, "icon-maskable-512.png")]:
    master.resize((size, size), Image.LANCZOS).save(os.path.join(ROOT, name))
master.resize((64, 64), Image.LANCZOS).save(
    os.path.join(ROOT, "favicon.ico"), sizes=[(16, 16), (32, 32), (48, 48), (64, 64)])

# Framing contact sheet: circle / squircle / rounded masks plus small sizes,
# on a mid-gray backdrop so transparency and cropping are visible.
sheet = Image.new("RGB", (1400, 900), (70, 70, 78))
sd = ImageDraw.Draw(sheet)
def masked(size, shape):
    im = master.resize((size, size), Image.LANCZOS)
    m = Image.new("L", (size, size), 0)
    md = ImageDraw.Draw(m)
    if shape == "circle": md.ellipse([0, 0, size, size], fill=255)
    elif shape == "squircle": md.rounded_rectangle([0, 0, size, size], radius=int(size * 0.36), fill=255)
    else: md.rounded_rectangle([0, 0, size, size], radius=int(size * 0.22), fill=255)
    out = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    out.paste(im, (0, 0), m)
    return out
x = 40
for shape in ["circle", "squircle", "rounded"]:
    sheet.paste(masked(300, shape), (x, 40), masked(300, shape))
    sd.text((x + 90, 355), shape, fill=(240, 220, 160))
    x += 340
x = 40
for size in [192, 128, 96, 64, 48, 32]:
    im = master.resize((size, size), Image.LANCZOS)
    sheet.paste(im, (x, 460), im)
    sd.text((x, 470 + size), f"{size}px", fill=(240, 220, 160))
    x += size + 60
sheet.save(os.path.join(ROOT, "icon-contact-sheet.png"))
print("icons written")
