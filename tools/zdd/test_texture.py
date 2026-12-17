"""A 512 x 512 test image for the carrier's colour texture: four coloured corners, an arrow pointing up and
text, so one look in game shows that the model's own texture is drawn and which way up it lands.

    python test_texture.py out.png
"""
import sys
from PIL import Image, ImageDraw, ImageFont

S = 512
img = Image.new("RGBA", (S, S), (255, 255, 255, 255))
d = ImageDraw.Draw(img)
h = S // 2
d.rectangle((0, 0, h, h), fill=(230, 40, 120, 255))       # top left: pink
d.rectangle((h, 0, S, h), fill=(0, 200, 210, 255))        # top right: teal
d.rectangle((0, h, h, S), fill=(255, 170, 0, 255))        # bottom left: orange
d.rectangle((h, h, S, S), fill=(120, 60, 220, 255))       # bottom right: purple
d.rectangle((6, 6, S - 7, S - 7), outline=(255, 255, 255, 255), width=12)
d.polygon([(h, 70), (h + 90, 200), (h + 35, 200), (h + 35, 330), (h - 35, 330), (h - 35, 200), (h - 90, 200)],
          fill=(255, 255, 255, 255), outline=(0, 0, 0, 255))
font = ImageFont.load_default(size=56)
for text, y in (("TOP", 18), ("CHARACTER", 350), ("SWAP", 415)):
    w = d.textlength(text, font=font)
    d.text(((S - w) / 2, y), text, font=font, fill=(255, 255, 255, 255), stroke_width=4, stroke_fill=(0, 0, 0, 255))
img.save(sys.argv[1])
