# web/ の部品を1枚の dist/index.html にまとめる（外部ファイル・外部通信なし）。
# 見本ログは web/sample_run.json。実際に回した run.json に差し替えるときは、
# そのファイルを置き換えて "sample": true を付ける（見本の注意書きが出る）。
import base64, hashlib, json, pathlib, sys

root = pathlib.Path(__file__).resolve().parent.parent
web = root / "web"
html = (web / "index.html").read_text(encoding="utf-8")
css = (web / "style.css").read_text(encoding="utf-8")
js = (web / "app.js").read_text(encoding="utf-8")
sample = json.loads((web / "sample_run.json").read_text(encoding="utf-8"))
if not str(sample.get("format", "")).startswith("madamis-testplay-run/"):
    sys.exit("build: sample_run.json の format が違います")

# <script> の中で閉じタグにならないよう "<" を逃がす
sample_text = json.dumps(sample, ensure_ascii=False, separators=(",", ":")).replace("<", "\\u003c")

def sha(s: str) -> str:
    return "'sha256-" + base64.b64encode(hashlib.sha256(s.encode("utf-8")).digest()).decode() + "'"

csp = (
    "default-src 'none'; "
    f"script-src {sha(js)}; style-src {sha(css)}; "
    "img-src data:; base-uri 'none'; form-action 'none'"
)
for marker, value in [
    ("/*__STYLE__*/", css),
    ("/*__SCRIPT__*/", js),
    ("__SAMPLE_JSON__", sample_text),
    ("<!--CSP-->", f'<meta http-equiv="Content-Security-Policy" content="{csp}">'),
]:
    if html.count(marker) != 1:
        sys.exit(f"build: 印 {marker} が1つではありません")
    html = html.replace(marker, value)

out = root / "dist"
out.mkdir(exist_ok=True)
(out / "index.html").write_text(html, encoding="utf-8")
print("built", out / "index.html", f"{len(html.encode()) // 1024}KB")
