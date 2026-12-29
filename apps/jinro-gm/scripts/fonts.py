"""画面で使う文字だけのフォントを Google Fonts から取り、src/fonts/ に置く（文言を変えたら実行し直す）。
使い方: python3 scripts/fonts.py   追加のライブラリは不要。利用者が入れる名前の漢字は端末のフォントで出る。"""
import pathlib, re, urllib.parse, urllib.request
root = pathlib.Path(__file__).resolve().parent.parent
out = root / "src/fonts"; out.mkdir(exist_ok=True)
text = "".join((root / p).read_text("utf-8") for p in ("src/game.ts", "src/main.ts", "index.html"))
text = re.sub(r"^\s*//[^\n]*", "", text, flags=re.M)
chars = {c for c in text if ord(c) >= 0x20} | {chr(c) for c in range(0x20, 0x7F)}
chars |= {chr(c) for c in range(0x3041, 0x3097)} | {chr(c) for c in range(0x30A1, 0x30FB)} | set("ー・、。（）")
chars = sorted(chars)
UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/120 Safari/537.36"
get = lambda u: urllib.request.urlopen(urllib.request.Request(u, headers={"User-Agent": UA})).read()
css, total = [], 0
for family, weight, slug in (("Shippori Mincho B1", 800, "mincho-800"), ("Zen Kaku Gothic New", 400, "gothic-400"), ("Zen Kaku Gothic New", 700, "gothic-700")):
    for k in range(0, len(chars), 200):
        part = "".join(chars[k:k + 200])
        sheet = get(f"https://fonts.googleapis.com/css2?family={urllib.parse.quote_plus(family)}:wght@{weight}&text={urllib.parse.quote(part)}").decode()
        for n, block in enumerate(re.findall(r"@font-face\s*{.*?}", sheet, re.S)):
            data = get(re.search(r"url\((.*?)\)", block)[1]); assert data[:4] == b"wOF2"
            name = f"{slug}-{k // 200}{n or ''}.woff2"; (out / name).write_bytes(data); total += len(data)
            rng = ", ".join(f"U+{ord(c):X}" for c in part)
            css.append(f'@font-face {{ font-family: "{family}"; font-weight: {weight}; font-display: swap; src: url("./fonts/{name}") format("woff2"); unicode-range: {rng}; }}')
(root / "src/fonts.css").write_text("\n".join(css) + "\n", "utf-8")
print(len(chars), "文字", total // 1024, "KB")
