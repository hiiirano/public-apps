"""アプリのアイコンを描く（Pillow が必要）。使い方: python3 scripts/icons.py
月夜の村に、灯りのついた家が1軒。端が丸く切り抜かれても絵が欠けないよう、中央に寄せてある。"""
import pathlib
from PIL import Image, ImageDraw

out = pathlib.Path(__file__).resolve().parent.parent / "public"
S = 2048  # 大きく描いて縮める
k = S / 512
img = Image.new("RGB", (S, S), "#1c2556")
d = ImageDraw.Draw(img)
poly = lambda pts, c: d.polygon([(x * k, y * k) for x, y in pts], fill=c)
disc = lambda x, y, r, c: d.ellipse([(x - r) * k, (y - r) * k, (x + r) * k, (y + r) * k], fill=c)
disc(256, 206, 124, "#f4e3ad")
for x, y, r in ((206, 170, 20), (300, 150, 13), (318, 214, 26)):
    disc(x, y, r, "#dcc88d")
poly([(0, 512), (0, 396), (74, 332), (148, 396), (148, 360), (256, 258), (364, 360), (364, 396), (438, 332), (512, 396), (512, 512)], "#0b1028")
d.rectangle([232 * k, 356 * k, 280 * k, 416 * k], fill="#ffd77a")
for name, size in (("icon-512.png", 512), ("icon-192.png", 192), ("apple-touch-icon.png", 180), ("favicon.png", 48)):
    img.resize((size, size), Image.LANCZOS).save(out / name, optimize=True)
    print(name, size)
