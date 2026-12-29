// 追加のライブラリなしで組み立てる（Node 22.13 以上）。dist/ が公開用、dist-preview/index.html が1枚で動く見本。
import { stripTypeScriptTypes } from "node:module";
import { createHash } from "node:crypto";
import { cpSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";

const at = (p) => new URL(p, import.meta.url);
const read = (p) => readFileSync(at(p), "utf8");
const strip = (p) => stripTypeScriptTypes(read(p)).replace(/[ \t]+$/gm, "");
const game = strip("src/game.ts");
const names = [...game.matchAll(/^export (?:const|function) (\w+)/gm)].map((m) => m[1]);
const js = `const G = (() => {\n${game.replace(/^export /gm, "")}\nreturn { ${names.join(", ")} };\n})();\n{\n${strip("src/main.ts").replace(/^import .*$/gm, "")}\n}\n`;
const css = read("src/fonts.css") + read("src/style.css");
const html = read("index.html");
const hash = (s) => createHash("sha256").update(s).digest("hex").slice(0, 10);
const put = (tag, s) => (h) => h.replace(`<!--${tag}-->`, () => s);

mkdirSync(at("dist/fonts"), { recursive: true });
cpSync(at("public/"), at("dist/"), { recursive: true });
cpSync(at("src/fonts/"), at("dist/fonts/"), { recursive: true });
const app = `app.js?v=${hash(js)}`, style = `style.css?v=${hash(css)}`;
const boot = `\nif ("serviceWorker" in navigator) navigator.serviceWorker.register("./sw.js").catch(() => {});\n`;
writeFileSync(at("dist/app.js"), js + boot);
writeFileSync(at("dist/style.css"), css);
const policy = ["default-src 'self'", "img-src 'self' data:", "base-uri 'self'", "form-action 'none'", "object-src 'none'"].join("; ");
const page = [
  put("head", `<meta http-equiv="Content-Security-Policy" content="${policy}" />\n    <link rel="icon" href="./icon.svg" type="image/svg+xml" />\n    <link rel="icon" href="./favicon.png" type="image/png" sizes="48x48" />\n    <link rel="apple-touch-icon" href="./apple-touch-icon.png" />\n    <link rel="manifest" href="./manifest.webmanifest" />\n    <link rel="stylesheet" href="./${style}" />`),
  put("script", `<script type="module" src="./${app}"></script>`),
].reduce((h, f) => f(h), html);
writeFileSync(at("dist/index.html"), page);
const files = ["./", `./${app}`, `./${style}`, "./manifest.webmanifest", "./icon.svg", "./icon-192.png", "./icon-512.png", ...readdirSync(at("dist/fonts")).filter((f) => f.endsWith(".woff2")).map((f) => `./fonts/${f}`)];
writeFileSync(at("dist/sw.js"), read("public/sw.js").replace("__VERSION__", hash(page + js + css)).replace('["__FILES__"]', JSON.stringify(files)));

// 見本：フォントまで1つの HTML に入れる
const inlined = css.replace(/url\("\.\/(fonts\/[^"]+)"\)/g, (_, f) => `url("data:font/woff2;base64,${readFileSync(at(`src/${f}`)).toString("base64")}")`);
mkdirSync(at("dist-preview"), { recursive: true });
const search = `<meta name="claude:search" content="対面の人狼をGM役が進める見本。参加者と配役を決めてスマホを1周回して役職を配り、あとは音声の読み上げに合わせて指さされた人を押し、次へを押すだけで勝敗まで進む。月夜の村の絵で、空の色が場面ごとに変わる。werewolf / mafia game master app." />`;
writeFileSync(at("dist-preview/index.html"), [put("head", `${search}\n<style>\n${inlined}</style>`), put("script", `<script type="module">\n${js}</script>`)].reduce((h, f) => f(h), html));
console.log("できました", app, style);
