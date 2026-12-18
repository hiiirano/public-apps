// 卓のログビューア。外部への通信はしない。利用者のファイルは FileReader で読むだけ。
// 画面に出す文字はすべて textContent で入れる（innerHTML に生の文字列を入れない）。
(function () {
  "use strict";
  var FORMAT = "madamis-testplay-run/";
  var state = { run: null, tab: "all", memo: true, isSample: true };
  var $ = function (id) { return document.getElementById(id); };

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = String(text);
    return e;
  }

  // **太字** だけを解釈して DOM にする（それ以外の記号はそのまま文字として出す）
  function rich(tag, text, cls) {
    var e = el(tag, cls);
    String(text == null ? "" : text).split("**").forEach(function (part, i) {
      if (!part) return;
      e.appendChild(i % 2 ? el("strong", null, part) : document.createTextNode(part));
    });
    return e;
  }

  function validate(d) {
    if (!d || typeof d !== "object") return "JSONの形が読めません。";
    if (typeof d.format !== "string" || d.format.indexOf(FORMAT) !== 0) {
      if (d.run_id && d.players) return "この run.json は古い版で作られたため、ログが入っていません。最新版で卓を回し直してください。";
      return "madamis-testplay の run.json ではないようです。";
    }
    if (!Array.isArray(d.players) || !Array.isArray(d.log)) return "run.json の中身が足りません（players / log）。";
    for (var i = 0; i < d.log.length; i++) {
      var r = d.log[i];
      if (!r || typeof r.kind !== "string") return "ログの " + (i + 1) + " 件目が読めません。";
    }
    return null;
  }

  function pcIndex(name) {
    var ps = state.run.players;
    for (var i = 0; i < ps.length; i++) if (ps[i].pc === name) return i;
    return -1;
  }
  function pcColor(name) {
    var i = pcIndex(name);
    return i < 0 ? "var(--line)" : "var(--pc" + ((i % 6) + 1) + ")";
  }
  function pcLabel(name) {
    var i = pcIndex(name);
    return i < 0 ? "" : (state.run.players[i].personality_label || state.run.players[i].personality || "");
  }

  function cardBox(c, prefix) {
    var d = el("details", "cardbox");
    d.appendChild(el("summary", null, (prefix || "") + (c.id || "?") + " " + (c.name || "")));
    d.appendChild(rich("p", c.body || ""));
    return d;
  }

  function who(r, extra) {
    var w = el("div", "who", r.pc || "GM");
    var lab = extra != null ? extra : pcLabel(r.pc);
    if (lab) w.appendChild(el("small", null, lab));
    return w;
  }

  function renderItem(r) {
    var li = el("li", "item");
    li.style.setProperty("--pc", pcColor(r.pc));
    if (r.kind === "memo") {
      li.classList.add("memo");
      li.appendChild(who(r, r.phase || ""));
      li.appendChild(rich("p", r.text));
    } else if (r.kind === "speech") {
      li.classList.add("speech");
      li.appendChild(who(r, r.final ? "最終弁明" : null));
      li.appendChild(rich("p", r.text));
      (r.revealed || []).forEach(function (c) { li.appendChild(cardBox(c, "公開したカード: ")); });
    } else if (r.kind === "investigate") {
      li.classList.add("inv");
      li.appendChild(who(r, "調査" + (r.round || "")));
      (r.cards || []).forEach(function (c) { li.appendChild(cardBox(c, "取ったカード: ")); });
    } else if (r.kind === "gm") {
      li.classList.add("gm");
      li.appendChild(el("div", "who", "GM裁定"));
      li.appendChild(rich("p", r.text));
    } else if (r.kind === "vote") {
      li.classList.add("vote");
      li.appendChild(who(r, "秘密投票"));
      li.appendChild(el("p", "target", "投票先: " + (r.target || "（無効票）")));
      var f = r.final || {};
      var keys = Object.keys(f);
      if (keys.length) {
        var dl = el("dl", "final");
        keys.forEach(function (k) { dl.appendChild(el("dt", null, k)); dl.appendChild(rich("dd", f[k])); });
        li.appendChild(dl);
      }
    } else {
      return null;
    }
    return li;
  }

  function renderReport(text) {
    var box = el("li", "item report");
    if (!text) { box.appendChild(el("p", null, "検証レポートは入っていません（--no-report で回したか、途中で止まりました）。")); return box; }
    var list = null;
    String(text).split(/\r?\n/).forEach(function (line) {
      var t = line.trim();
      if (!t) { list = null; return; }
      var m = /^(#{1,6})\s+(.*)$/.exec(t);
      if (m) { list = null; box.appendChild(rich(m[1].length <= 1 ? "h3" : "h3", m[2])); return; }
      m = /^[-*]\s+(.*)$/.exec(t);
      if (m) { if (!list) { list = el("ul"); box.appendChild(list); } list.appendChild(rich("li", m[1])); return; }
      list = null; box.appendChild(rich("p", t));
    });
    return box;
  }

  function phaseTitle(r) {
    if (r.kind === "vote") return "秘密投票と最終推理書";
    if (r.round == null) return null;
    return "第" + r.round + "巡";
  }

  function renderTabs() {
    var g = document.querySelector(".tabs");
    g.textContent = "";
    var tabs = [["all", "すべて"]];
    for (var i = 1; i <= (state.run.rounds || 0); i++) tabs.push([String(i), "第" + i + "巡"]);
    tabs.push(["vote", "投票"], ["report", "検証レポート"]);
    if (!tabs.some(function (t) { return t[0] === state.tab; })) state.tab = "all";
    tabs.forEach(function (t) {
      var b = el("button", "tab", t[1]);
      b.type = "button";
      b.setAttribute("aria-pressed", String(state.tab === t[0]));
      b.addEventListener("click", function () { state.tab = t[0]; renderTabs(); renderLog(); });
      g.appendChild(b);
    });
  }

  function renderHead() {
    var d = state.run, h = $("run-head");
    h.textContent = "";
    h.appendChild(el("div", "title", d.scenario || "（シナリオ名なし）"));
    var ul = el("ul", "players");
    d.players.forEach(function (p, i) {
      var li = el("li");
      li.style.setProperty("--pc", "var(--pc" + ((i % 6) + 1) + ")");
      li.appendChild(el("div", "who", p.pc));
      li.appendChild(el("div", "meta", (p.personality_label || p.personality || "") + " ・ 投票: " + (p.vote || "（無効票）")));
      ul.appendChild(li);
    });
    h.appendChild(ul);
    var tally = d.tally || {};
    var parts = Object.keys(tally).map(function (k) { return k + " " + tally[k] + "票"; });
    var line = "開票: " + (parts.join("・") || "なし");
    if (d.model) line += "　／　モデル: " + d.model + (d.effort ? "（" + d.effort + "）" : "");
    h.appendChild(el("p", "tally", line));
    if (d.usage) h.appendChild(el("p", "hint", d.usage));
  }

  function renderLog() {
    var ol = $("log");
    ol.textContent = "";
    if (state.tab === "report") { ol.appendChild(renderReport(state.run.report)); return; }
    var last = null, shown = 0;
    state.run.log.forEach(function (r) {
      if (r.kind === "memo" && !state.memo) return;
      if (state.tab === "vote" && r.kind !== "vote") return;
      if (/^\d+$/.test(state.tab) && (r.kind === "vote" || String(r.round) !== state.tab)) return;
      var item = renderItem(r);
      if (!item) return;
      var t = phaseTitle(r);
      if (t && t !== last && state.tab === "all") { ol.appendChild(el("li", "phase", t)); last = t; }
      ol.appendChild(item);
      shown++;
    });
    if (!shown) ol.appendChild(el("li", "hint", "この場面の記録はありません。"));
  }

  function show(run, isSample) {
    state.run = run;
    state.isSample = isSample;
    $("sample-note").hidden = !isSample;
    $("back-sample").hidden = isSample;
    renderHead();
    renderTabs();
    renderLog();
  }

  function sample() { return JSON.parse($("sample-data").textContent); }

  $("show-memo").addEventListener("change", function (e) { state.memo = e.target.checked; renderLog(); });
  $("back-sample").addEventListener("click", function () { $("load-error").hidden = true; show(sample(), true); });
  $("file").addEventListener("change", function (e) {
    var f = e.target.files && e.target.files[0];
    var err = $("load-error");
    err.hidden = true;
    if (!f) return;
    if (f.size > 20 * 1024 * 1024) { err.textContent = "ファイルが大きすぎます（20MBまで）。"; err.hidden = false; return; }
    var rd = new FileReader();
    rd.onload = function () {
      var d;
      try { d = JSON.parse(String(rd.result)); } catch (x) { d = null; }
      var msg = validate(d);
      if (msg) { err.textContent = msg; err.hidden = false; return; }
      state.tab = "all";
      show(d, false);
      $("viewer").focus();
    };
    rd.onerror = function () { err.textContent = "ファイルを読めませんでした。"; err.hidden = false; };
    rd.readAsText(f, "utf-8");
    e.target.value = "";
  });

  var toastTimer = null;
  function toast(msg) {
    var t = $("toast");
    t.textContent = msg;
    t.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove("show"); }, 1600);
  }
  Array.prototype.forEach.call(document.querySelectorAll(".code .copy"), function (b) {
    b.addEventListener("click", function () {
      var text = b.parentNode.querySelector("code").textContent;
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(function () { toast("コピーしました"); }, function () { toast("コピーできませんでした。長押しで選んでください"); });
      } else {
        toast("コピーできませんでした。長押しで選んでください");
      }
    });
  });

  show(sample(), true);
})();
