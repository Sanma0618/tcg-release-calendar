/* TCG 發售月曆 — standalone static app (no build step) */
(function () {
  "use strict";

  var GAME_COLORS = {
    vg: "#3b82f6", ws: "#a855f7", wsr: "#ec4899", sve: "#10b981", ll: "#eab308", pw: "#06b6d4",
    holo: "#f43f5e", god: "#f97316", dm: "#ef4444", wixoss: "#84cc16", horobeat: "#14b8a6",
    nijisanji: "#6366f1", conan: "#d946ef", haikyu: "#0ea5e9", fftcg: "#94a3b8", onepiece: "#f59e0b",
    unionarena: "#22c55e", battlespirits: "#c084fc", digimon: "#2563eb", dbsfw: "#b91c1c",
    gundam: "#e879f9", naruto: "#fcd34d"
  };
  var FALLBACK_COLORS = ["#78716c", "#a3a3a3", "#65a30d", "#92400e", "#be185d", "#475569"];
  var CELL_TAG = {
    vg: "VG", ws: "WS", wsr: "WSR", sve: "SVE", ll: "LL", pw: "PW", holo: "Holo", god: "ゴジラ",
    dm: "DM", wixoss: "WX", horobeat: "HB", nijisanji: "にじなな", conan: "コナン", haikyu: "ハイキュー",
    fftcg: "FFTCG", onepiece: "OPCG", unionarena: "UA", battlespirits: "BS", digimon: "DCG",
    dbsfw: "DBFW", gundam: "GCG", naruto: "ナルト",
    xrossstars: "XS", grandarchive: "GA"
  };
  var WEEKDAYS = ["日", "一", "二", "三", "四", "五", "六"];
  var RANGE_START = "2026-12";
  var RANGE_END = "2027-06";

  var $ = function (id) { return document.getElementById(id); };

  function taipeiToday() {
    try {
      return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Taipei", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
    } catch (e) {
      var d = new Date(Date.now() + 8 * 3600000);
      return d.toISOString().slice(0, 10);
    }
  }
  var TODAY = taipeiToday();

  function shiftMonth(month, delta) {
    var p = month.split("-").map(Number);
    var total = p[0] * 12 + (p[1] - 1) + delta;
    var ny = Math.floor(total / 12);
    var nm = (total % 12) + 1;
    return ny + "-" + String(nm).padStart(2, "0");
  }
  function monthLabel(month) {
    var p = month.split("-");
    return p[0] + " 年 " + Number(p[1]) + " 月";
  }
  function monthList(releases) {
    var set = {};
    for (var m = RANGE_START; m <= RANGE_END; m = shiftMonth(m, 1)) set[m] = true;
    releases.forEach(function (r) { if (/^\d{4}-\d{2}/.test(r.date)) set[r.date.slice(0, 7)] = true; });
    return Object.keys(set).sort();
  }
  function formatDate(date) { return date.replace(/-/g, "/"); }
  function weekdayOf(date) {
    var p = date.split("-").map(Number);
    return new Date(Date.UTC(p[0], p[1] - 1, p[2])).getUTCDay();
  }
  function buildWeeks(month) {
    var p = month.split("-").map(Number);
    var y = p[0], m = p[1];
    var startOffset = new Date(Date.UTC(y, m - 1, 1)).getUTCDay();
    var start = Date.UTC(y, m - 1, 1 - startOffset);
    var daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
    var total = Math.ceil((startOffset + daysInMonth) / 7) * 7;
    var weeks = [];
    for (var i = 0; i < total; i++) {
      var d = new Date(start + i * 86400000);
      var date = d.getUTCFullYear() + "-" + String(d.getUTCMonth() + 1).padStart(2, "0") + "-" + String(d.getUTCDate()).padStart(2, "0");
      if (i % 7 === 0) weeks.push([]);
      weeks[weeks.length - 1].push({ date: date, day: d.getUTCDate(), inMonth: date.indexOf(month) === 0, weekday: d.getUTCDay() });
    }
    return weeks;
  }
  function isWeekend(w) { return w === 0 || w === 6; }
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function safeUrl(u) { return /^https?:\/\//i.test(u || "") ? u : "#"; }
  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  // ---------- filter cookie ----------
  var FILTER_COOKIE = "tcg_calendar_filters";
  function saveFilters() {
    try {
      var payload = { p: state.selectedPublishers, i: state.selectedGames, e: state.hiddenGames };
      document.cookie = FILTER_COOKIE + "=" + encodeURIComponent(JSON.stringify(payload)) + "; max-age=31536000; path=/; SameSite=Lax";
    } catch (e) {}
  }
  function readCookie(name) {
    var parts = (document.cookie || "").split(";");
    for (var i = 0; i < parts.length; i++) {
      var kv = parts[i].trim();
      if (kv.indexOf(name + "=") === 0) return kv.slice(name.length + 1);
    }
    return null;
  }
  function restoreFilters() {
    try {
      var raw = readCookie(FILTER_COOKIE);
      if (!raw) return;
      var saved = JSON.parse(decodeURIComponent(raw));
      if (!saved || typeof saved !== "object") return;
      var games = data.games || [];
      var ids = {}, pubs = {};
      games.forEach(function (g) { ids[g.id] = true; if (g.publisher) pubs[g.publisher] = true; });
      var arr = function (x) { return Array.isArray(x) ? x.filter(function (v) { return typeof v === "string"; }) : []; };
      var uniq = function (x) { return x.filter(function (v, i) { return x.indexOf(v) === i; }); };
      state.selectedPublishers = uniq(arr(saved.p).filter(function (v) { return pubs[v]; }));
      state.selectedGames = uniq(arr(saved.i).filter(function (v) { return ids[v]; }));
      state.hiddenGames = uniq(arr(saved.e).filter(function (v) { return ids[v] && state.selectedGames.indexOf(v) < 0; }));
    } catch (e) {}
  }

  // ---------- state ----------
  var data = { updatedAt: "", games: [], releases: [] };
  var sources = { games: [] };
  var state = {
    month: null,
    selectedGames: [],
    hiddenGames: [],
    selectedPublishers: [],
    keyword: "",
    view: "month",
    selectedDate: null
  };

  function colorMap(games) {
    var map = {}, next = 0;
    games.forEach(function (g) {
      if (GAME_COLORS[g.id]) map[g.id] = GAME_COLORS[g.id];
      else if (g.color) map[g.id] = g.color;
      else { map[g.id] = FALLBACK_COLORS[next % FALLBACK_COLORS.length]; next++; }
    });
    return map;
  }
  function cellTag(gameId, g, fallbackName) {
    return CELL_TAG[gameId] || (g && g.cellTag) || (g && g.shortName) || (g && g.name) || fallbackName;
  }

  function compute() {
    var games = data.games || [];
    var releases = (data.releases || []).slice().sort(function (a, b) { return a.date.localeCompare(b.date); });
    var gameById = {};
    games.forEach(function (g) { gameById[g.id] = g; });
    var months = monthList(releases);
    var cur = TODAY.slice(0, 7);
    var month = state.month;
    if (!month || months.indexOf(month) < 0) {
      month = months.indexOf(cur) >= 0 ? cur : (months.filter(function (m) { return m > cur; })[0] || months[months.length - 1]);
    }
    var publishers = [];
    games.forEach(function (g) { if (g.publisher && publishers.indexOf(g.publisher) < 0) publishers.push(g.publisher); });
    var activePublishers = state.selectedPublishers.filter(function (p) { return publishers.indexOf(p) >= 0; });
    var publisherGames = activePublishers.length === 0 ? games : games.filter(function (g) { return activePublishers.indexOf(g.publisher) >= 0; });
    var pubIds = {};
    publisherGames.forEach(function (g) { pubIds[g.id] = true; });
    var activeGames = state.selectedGames.filter(function (id) { return pubIds[id]; });
    var activeHidden = state.hiddenGames.filter(function (id) { return pubIds[id] && activeGames.indexOf(id) < 0; });
    var kw = state.keyword.trim().toLowerCase();
    var filtered = releases.filter(function (r) {
      if (activePublishers.length > 0 && !pubIds[r.game]) return false;
      if (activeGames.length > 0) { if (activeGames.indexOf(r.game) < 0) return false; }
      else if (activeHidden.indexOf(r.game) >= 0) return false;
      if (!kw) return true;
      var g = gameById[r.game];
      return [r.product, r.gameName, (g && g.shortName) || "", (g && g.name) || ""].some(function (x) { return String(x).toLowerCase().indexOf(kw) >= 0; });
    });
    var monthReleases = filtered.filter(function (r) { return r.date.indexOf(month) === 0; });
    var upcoming = filtered.filter(function (r) { return r.date >= TODAY; });
    var gameCounts = {};
    releases.forEach(function (r) { gameCounts[r.game] = (gameCounts[r.game] || 0) + 1; });
    var publisherCounts = {};
    releases.forEach(function (r) {
      var p = gameById[r.game] && gameById[r.game].publisher;
      if (p) publisherCounts[p] = (publisherCounts[p] || 0) + 1;
    });
    var publisherReleaseCount = releases.filter(function (r) { return activePublishers.length === 0 || pubIds[r.game]; }).length;
    var nameOf = function (id) { return (gameById[id] && gameById[id].name) || id; };
    var suffix = activeGames.length > 0 ? "（" + activeGames.map(nameOf).join("、") + "）"
      : activeHidden.length > 0 ? "（已隱藏：" + activeHidden.map(nameOf).join("、") + "）" : "";
    return {
      games: games, releases: releases, gameById: gameById, months: months, month: month,
      publishers: publishers, activePublishers: activePublishers, publisherGames: publisherGames, pubIds: pubIds,
      activeGames: activeGames, activeHidden: activeHidden, filtered: filtered, monthReleases: monthReleases,
      upcoming: upcoming, colors: colorMap(games), gameCounts: gameCounts, publisherCounts: publisherCounts,
      publisherReleaseCount: publisherReleaseCount, suffix: suffix
    };
  }

  // ---------- render ----------
  function renderHeader(c) {
    var pubs = c.publishers.join("、");
    $("meta").textContent = "資料更新時間：" + (data.updatedAt || "—") + " · 共 " + c.games.length + " 款遊戲 · " + c.releases.length + " 筆發售" + (pubs ? " · " + pubs : "");
  }

  function renderMonthSwitcher(c) {
    var sel = $("monthSelect");
    sel.innerHTML = "";
    c.months.forEach(function (m) {
      var o = el("option", null, monthLabel(m));
      o.value = m;
      sel.appendChild(o);
    });
    sel.value = c.month;
    var idx = c.months.indexOf(c.month);
    $("prevMonth").disabled = !(idx > 0);
    $("nextMonth").disabled = !(idx >= 0 && idx < c.months.length - 1);
    $("prevMonth").dataset.target = idx > 0 ? c.months[idx - 1] : "";
    $("nextMonth").dataset.target = idx >= 0 && idx < c.months.length - 1 ? c.months[idx + 1] : "";
  }

  function renderPublishers(c) {
    var box = $("publisherPills");
    box.innerHTML = "";
    $("pubLabel").hidden = c.publishers.length === 0;
    box.hidden = c.publishers.length === 0;
    var allActive = c.activePublishers.length === 0;
    var all = el("button", "pill" + (allActive ? " active-all" : ""));
    all.type = "button";
    all.setAttribute("aria-pressed", String(allActive));
    all.appendChild(el("span", "name", "全部"));
    all.appendChild(el("span", "count", String(c.releases.length)));
    all.addEventListener("click", function () { state.selectedPublishers = []; saveFilters(); render(); });
    box.appendChild(all);
    c.publishers.forEach(function (p) {
      var active = c.activePublishers.indexOf(p) >= 0;
      var b = el("button", "pill" + (active ? " pub-active" : (!allActive ? " dim" : "")));
      b.type = "button";
      b.setAttribute("aria-pressed", String(active));
      b.appendChild(el("span", "name", p));
      b.appendChild(el("span", "count", String(c.publisherCounts[p] || 0)));
      if (active) b.appendChild(el("span", "check", "✓"));
      b.addEventListener("click", function () {
        var next = c.activePublishers.indexOf(p) >= 0 ? c.activePublishers.filter(function (x) { return x !== p; }) : c.activePublishers.concat([p]);
        state.selectedPublishers = next;
        if (next.length > 0) {
          var keep = function (id) {
            var g = c.gameById[id];
            return g && next.indexOf(g.publisher) >= 0;
          };
          state.selectedGames = state.selectedGames.filter(keep);
          state.hiddenGames = state.hiddenGames.filter(keep);
        }
        saveFilters();
        render();
      });
      box.appendChild(b);
    });
  }

  function renderGames(c) {
    var box = $("gamePills");
    box.innerHTML = "";
    var allActive = c.activeGames.length === 0 && c.activeHidden.length === 0;
    var anyIncluded = c.activeGames.length > 0;
    var all = el("button", "pill" + (allActive ? " active-all" : ""));
    all.type = "button";
    all.setAttribute("aria-pressed", String(allActive));
    all.appendChild(el("span", "name", "全部"));
    all.appendChild(el("span", "count", String(c.publisherReleaseCount)));
    all.addEventListener("click", function () { state.selectedGames = []; state.hiddenGames = []; saveFilters(); render(); });
    box.appendChild(all);
    c.publisherGames.forEach(function (g) {
      var included = c.activeGames.indexOf(g.id) >= 0;
      var hidden = !included && c.activeHidden.indexOf(g.id) >= 0;
      var dimmed = anyIncluded && !included;
      var color = c.colors[g.id] || "#888";
      var label = included ? "選中" : hidden ? "隱藏" : "通常";
      var b = el("button", "pill game" + (included ? " included" : "") + (hidden ? " hidden-state" : "") + (!hidden && dimmed ? " dim" : ""));
      b.type = "button";
      b.setAttribute("aria-pressed", included ? "true" : hidden ? "mixed" : "false");
      b.setAttribute("aria-label", g.name + "（" + label + "）");
      b.title = label;
      if (included) {
        b.style.borderColor = color;
        b.style.boxShadow = "inset 0 0 0 1px " + color;
        b.style.background = "color-mix(in srgb, " + color + " 14%, transparent)";
      }
      var dotWrap = el("span", "dot");
      var dot = el("span", "dot");
      dot.style.background = color;
      dotWrap.appendChild(dot);
      b.appendChild(dotWrap);
      b.appendChild(el("span", "name", g.name));
      b.appendChild(el("span", "count", String(c.gameCounts[g.id] || 0)));
      if (included) { var ck = el("span", "check", "✓"); ck.style.color = color; ck.style.fontWeight = "600"; b.appendChild(ck); }
      if (hidden) b.appendChild(el("span", "x", "✕"));
      b.addEventListener("click", function () {
        var sel = state.selectedGames.filter(function (x) { return x !== g.id && c.pubIds[x]; });
        var hid = state.hiddenGames.filter(function (x) { return x !== g.id && c.pubIds[x]; });
        if (!included && !hidden) sel.push(g.id);       // 通常 → 選中
        else if (included) hid.push(g.id);              // 選中 → 隱藏
        state.selectedGames = sel;                      // 隱藏 → 通常
        state.hiddenGames = hid;
        saveFilters();
        render();
      });
      box.appendChild(b);
    });
  }

  function renderCalendar(c) {
    var root = $("calendar");
    root.innerHTML = "";
    var byDate = {};
    c.monthReleases.forEach(function (r) { (byDate[r.date] = byDate[r.date] || []).push(r); });
    var head = el("div", "cal-row cal-head");
    WEEKDAYS.forEach(function (w, i) { head.appendChild(el("div", isWeekend(i) ? "weekend" : "", w)); });
    root.appendChild(head);
    buildWeeks(c.month).forEach(function (week) {
      var row = el("div", "cal-row cal-week");
      week.forEach(function (cell) {
        var items = cell.inMonth ? (byDate[cell.date] || []) : [];
        var clickable = cell.inMonth && items.length > 0;
        var d = el("div", "day" + (cell.inMonth ? "" : " out") + (clickable ? " clickable" : "") + (cell.date === state.selectedDate ? " selected" : ""));
        if (clickable) {
          d.setAttribute("role", "button");
          d.tabIndex = 0;
          d.setAttribute("aria-label", cell.date + "，" + items.length + " 件商品");
          var open = function () { state.selectedDate = state.selectedDate === cell.date ? null : cell.date; render(); };
          d.addEventListener("click", open);
          d.addEventListener("keydown", function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); open(); } });
        }
        var nw = el("div", "day-num-wrap");
        var isToday = cell.date === TODAY;
        nw.appendChild(el("span", "day-num" + (isWeekend(cell.weekday) ? " weekend" : "") + (isToday ? " today" : ""), String(cell.day)));
        d.appendChild(nw);
        items.forEach(function (r) {
          var g = c.gameById[r.game];
          var color = c.colors[r.game] || "#888";
          var chip = el("div", "chip");
          chip.style.setProperty("--chip", color);
          chip.title = "[" + ((g && g.name) || r.gameName) + "] " + r.product;
          chip.appendChild(el("div", "chip-tag", cellTag(r.game, g, r.gameName)));
          chip.appendChild(el("div", "chip-product", r.product));
          d.appendChild(chip);
        });
        row.appendChild(d);
      });
      root.appendChild(row);
    });
    $("monthSummary").textContent = monthLabel(c.month) + "共 " + c.monthReleases.length + " 筆發售" + c.suffix;
  }

  function renderTable(c) {
    var sw = $("viewSwitch");
    sw.innerHTML = "";
    [["month", "當月明細", c.monthReleases.length], ["all", "全部即將發售", c.upcoming.length]].forEach(function (o) {
      var b = el("button");
      b.type = "button";
      b.setAttribute("role", "tab");
      b.setAttribute("aria-selected", String(state.view === o[0]));
      b.appendChild(document.createTextNode(o[1]));
      b.appendChild(el("span", "count", String(o[2])));
      b.addEventListener("click", function () { state.view = o[0]; render(); });
      sw.appendChild(b);
    });
    var rows = state.view === "all" ? c.upcoming : c.monthReleases;
    var wrap = $("tableWrap");
    wrap.innerHTML = "";
    if (rows.length === 0) {
      wrap.appendChild(el("div", "empty", state.view === "all" ? "目前沒有符合條件的即將發售商品。" : monthLabel(c.month) + "沒有符合條件的發售商品。"));
    } else {
      var t = el("table");
      var thead = el("thead");
      var hr = el("tr");
      ["發售日", "遊戲", "商品名稱", "版本", "官網來源"].forEach(function (h) { var th = el("th", null, h); th.scope = "col"; hr.appendChild(th); });
      thead.appendChild(hr);
      t.appendChild(thead);
      var tb = el("tbody");
      rows.forEach(function (r) {
        var g = c.gameById[r.game];
        var tr = el("tr");
        tr.appendChild(el("td", "date" + (isWeekend(weekdayOf(r.date)) ? " weekend" : ""), formatDate(r.date) + "（" + WEEKDAYS[weekdayOf(r.date)] + "）"));
        var gd = el("td");
        var gc = el("span", "game-cell");
        var dot = el("span", "dot");
        dot.style.background = c.colors[r.game] || "currentColor";
        gc.appendChild(dot);
        gc.appendChild(el("span", null, (g && g.name) || r.gameName));
        gd.appendChild(gc);
        tr.appendChild(gd);
        tr.appendChild(el("td", null, r.product));
        tr.appendChild(el("td", "note", r.note || ""));
        var sd = el("td");
        var a = el("a", null, "官方頁面");
        a.href = safeUrl(r.source);
        a.target = "_blank";
        a.rel = "noopener";
        sd.appendChild(a);
        var cw = el("div", "cal-cell");
        cw.appendChild(calendarActions(r, c));
        sd.appendChild(cw);
        tr.appendChild(sd);
        tb.appendChild(tr);
      });
      t.appendChild(tb);
      wrap.appendChild(t);
    }
    $("footerNote").textContent = "資料更新時間：" + (data.updatedAt || "—") + "。每週一早上 9:00（UTC+8）由 GitHub Actions 自動更新，也可以按「手動更新資料」到 GitHub 立即執行。實際發售日請以官方公告為準。";
  }

  function renderLinks(c) {
    var box = $("linkCards");
    box.innerHTML = "";
    $("sitesSection").hidden = c.games.length === 0;
    c.games.forEach(function (g) {
      var a = el("a", "link-card");
      a.href = safeUrl(g.source);
      a.target = "_blank";
      a.rel = "noopener";
      var t = el("span", "t");
      var dot = el("span", "dot");
      dot.style.background = c.colors[g.id] || "#888";
      t.appendChild(dot);
      t.appendChild(el("span", null, g.name));
      a.appendChild(t);
      a.appendChild(el("span", "s", g.publisher ? g.publisher + " · " + g.shortName : g.shortName));
      box.appendChild(a);
    });
  }

  // ---------- calendar subscription (.ics) ----------
  var SITE_BASE = "https://sanma0618.github.io/tcg-release-calendar/";
  var ICS_UID_DOMAIN = "tcg-release-calendar.sanma0618.github.io";
  var ICS_PRODID = "-//Sanma0618//TCG Release Calendar//ZH";

  // SHA-1 (UTF-8), synchronous so the download stays inside the tap gesture.
  function sha1Hex(str) {
    var bytes = Array.from(new TextEncoder().encode(str));
    var bitLen = bytes.length * 8;
    bytes.push(0x80);
    while (bytes.length % 64 !== 56) bytes.push(0);
    var hi = Math.floor(bitLen / 4294967296), lo = bitLen >>> 0;
    [hi, lo].forEach(function (v) { bytes.push((v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255); });
    var h = [0x67452301, 0xefcdab89, 0x98badcfe, 0x10325476, 0xc3d2e1f0];
    var rol = function (n, s) { return ((n << s) | (n >>> (32 - s))) >>> 0; };
    for (var off = 0; off < bytes.length; off += 64) {
      var w = new Array(80);
      for (var i = 0; i < 16; i++) w[i] = ((bytes[off + i * 4] << 24) | (bytes[off + i * 4 + 1] << 16) | (bytes[off + i * 4 + 2] << 8) | bytes[off + i * 4 + 3]) >>> 0;
      for (i = 16; i < 80; i++) w[i] = rol(w[i - 3] ^ w[i - 8] ^ w[i - 14] ^ w[i - 16], 1);
      var a = h[0], b = h[1], c = h[2], d = h[3], e = h[4];
      for (i = 0; i < 80; i++) {
        var f, k;
        if (i < 20) { f = (b & c) | (~b & d); k = 0x5a827999; }
        else if (i < 40) { f = b ^ c ^ d; k = 0x6ed9eba1; }
        else if (i < 60) { f = (b & c) | (b & d) | (c & d); k = 0x8f1bbcdc; }
        else { f = b ^ c ^ d; k = 0xca62c1d6; }
        var t = (rol(a, 5) + f + e + k + w[i]) >>> 0;
        e = d; d = c; c = rol(b, 30); b = a; a = t;
      }
      h = [(h[0] + a) >>> 0, (h[1] + b) >>> 0, (h[2] + c) >>> 0, (h[3] + d) >>> 0, (h[4] + e) >>> 0];
    }
    return h.map(function (x) { return x.toString(16).padStart(8, "0"); }).join("");
  }

  function icsEscape(v) {
    return String(v == null ? "" : v).replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r\n|\r|\n/g, "\\n");
  }
  function icsFold(line) {
    var enc = new TextEncoder();
    var out = [], cur = "", len = 0;
    for (var ch of line) {
      var n = enc.encode(ch).length;
      if (len + n > 75) { out.push(cur); cur = " " + ch; len = 1 + n; }
      else { cur += ch; len += n; }
    }
    out.push(cur);
    return out.join("\r\n");
  }
  function icsUid(r) {
    return r.game + "-" + r.date.replace(/-/g, "") + "-" + sha1Hex(r.game + "|" + r.date + "|" + r.product).slice(0, 8) + "@" + ICS_UID_DOMAIN;
  }
  function icsStamp() {
    var m = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2}))?/.exec((data && data.updatedAt) || "");
    if (!m) return "19700101T000000Z";
    var t = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +(m[4] || 0) - 8, +(m[5] || 0)));
    return t.toISOString().replace(/[-:]/g, "").slice(0, 15) + "Z";
  }
  function icsNextDay(date) {
    var p = date.split("-").map(Number);
    var d = new Date(Date.UTC(p[0], p[1] - 1, p[2] + 1));
    return d.getUTCFullYear() + String(d.getUTCMonth() + 1).padStart(2, "0") + String(d.getUTCDate()).padStart(2, "0");
  }
  function srcById(id) {
    var list = (sources && sources.games) || [];
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
  }
  function icsEventLines(r, c) {
    var g = c.gameById[r.game];
    var name = (g && g.name) || r.gameName || r.game;
    var publisher = (g && g.publisher) || (srcById(r.game) || {}).publisher || "";
    var desc = ["遊戲：" + name];
    if (publisher) desc.push("發行商：" + publisher);
    if (r.note) desc.push("版本：" + r.note);
    var url = /^https?:\/\//i.test(r.source || "") ? r.source : "";
    if (url) desc.push("官方頁面：" + url);
    desc.push("來源：TCG 發售月曆 " + SITE_BASE);
    var lines = [
      "BEGIN:VEVENT",
      "UID:" + icsUid(r),
      "DTSTAMP:" + icsStamp(),
      "DTSTART;VALUE=DATE:" + r.date.replace(/-/g, ""),
      "DTEND;VALUE=DATE:" + icsNextDay(r.date),
      "SUMMARY:" + icsEscape("[" + cellTag(r.game, g, r.gameName) + "] " + r.product),
      "DESCRIPTION:" + icsEscape(desc.join("\n"))
    ];
    if (url) lines.push("URL:" + url);
    var cats = [name].concat(publisher ? [publisher] : []);
    lines.push("CATEGORIES:" + cats.map(icsEscape).join(","));
    lines.push("TRANSP:TRANSPARENT");
    lines.push("END:VEVENT");
    return lines;
  }
  function buildIcs(calname, events, c) {
    var lines = [
      "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:" + ICS_PRODID, "CALSCALE:GREGORIAN", "METHOD:PUBLISH",
      "X-WR-CALNAME:" + icsEscape(calname),
      "X-WR-CALDESC:" + icsEscape("TCG 卡牌商品發售日（" + SITE_BASE + "）"),
      "X-WR-TIMEZONE:Asia/Taipei", "REFRESH-INTERVAL;VALUE=DURATION:P1D", "X-PUBLISHED-TTL:P1D"
    ];
    events.forEach(function (r) { lines = lines.concat(icsEventLines(r, c)); });
    lines.push("END:VCALENDAR");
    return lines.map(icsFold).join("\r\n") + "\r\n";
  }
  function safeFileName(s) { return String(s).replace(/[\\/:*?"<>|\s]+/g, "_"); }
  function downloadIcs(text, filename) {
    var blob = new Blob([text], { type: "text/calendar;charset=utf-8" });
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.rel = "noopener";
    a.style.display = "none";
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { a.remove(); URL.revokeObjectURL(url); }, 4000);
  }
  function addCalendarButton(r, c) {
    var g = c.gameById[r.game];
    var b = el("button", "cal-add", "+ 行事曆");
    b.type = "button";
    b.title = "將此商品加入手機行事曆（下載單筆 .ics）";
    b.setAttribute("aria-label", "加入行事曆：" + r.date + " " + r.product);
    b.addEventListener("click", function (e) {
      e.stopPropagation();
      var text = buildIcs("TCG 發售月曆 - " + ((g && g.name) || r.gameName || r.game), [r], c);
      downloadIcs(text, safeFileName(cellTag(r.game, g, r.gameName)) + "-" + r.date.replace(/-/g, "") + ".ics");
      var self = this;
      self.textContent = "✓ 已產生";
      setTimeout(function () { self.textContent = "+ 行事曆"; }, 1800);
    });
    return b;
  }

  function googleEventUrl(r, c) {
    var g = c.gameById[r.game];
    var name = (g && g.name) || r.gameName || r.game;
    var publisher = (g && g.publisher) || (srcById(r.game) || {}).publisher || "";
    var details = ["遊戲：" + name];
    if (publisher) details.push("發行商：" + publisher);
    if (r.note) details.push("版本：" + r.note);
    if (/^https?:\/\//i.test(r.source || "")) details.push("官方頁面：" + r.source);
    details.push("來源：TCG 發售月曆 " + SITE_BASE);
    return "https://calendar.google.com/calendar/render?action=TEMPLATE" +
      "&text=" + encodeURIComponent("[" + cellTag(r.game, g, r.gameName) + "] " + r.product) +
      "&dates=" + r.date.replace(/-/g, "") + "/" + icsNextDay(r.date) +
      "&details=" + encodeURIComponent(details.join("\n"));
  }
  function googleAddLink(r, c) {
    var a = el("a", "cal-add cal-google", "+ Google");
    a.href = googleEventUrl(r, c);
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    a.title = "在 Google 日曆新增這個發售日（全日事件）";
    a.setAttribute("aria-label", "加入 Google 日曆：" + r.date + " " + r.product);
    a.addEventListener("click", function (e) { e.stopPropagation(); });
    return a;
  }
  function calendarActions(r, c) {
    var box = el("div", "cal-actions");
    var b = addCalendarButton(r, c);
    b.title = "下載單筆 .ics，加入 Apple 或其他行事曆";
    box.appendChild(b);
    box.appendChild(googleAddLink(r, c));
    return box;
  }

  function copyText(text, btn, label) {
    var done = function () {
      btn.textContent = "已複製";
      btn.classList.add("copied");
      setTimeout(function () { btn.textContent = label; btn.classList.remove("copied"); }, 1600);
    };
    var fallback = function () {
      var ta = document.createElement("textarea");
      ta.value = text;
      ta.setAttribute("readonly", "");
      ta.style.position = "fixed"; ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand("copy"); done(); } catch (e) { window.prompt("請複製網址：", text); }
      ta.remove();
    };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, fallback);
    else fallback();
  }
  function subRow(opts) {
    var row = el("div", "sub-row" + (opts.featured ? " featured" : ""));
    var info = el("div", "sub-info");
    var name = el("div", "sub-name");
    if (opts.color) { var dot = el("span", "dot"); dot.style.background = opts.color; name.appendChild(dot); }
    name.appendChild(el("span", null, opts.name));
    if (opts.tag) name.appendChild(el("span", "sub-tag", opts.tag));
    info.appendChild(name);
    info.appendChild(el("div", "sub-count", opts.count + " 筆發售"));
    row.appendChild(info);
    var acts = el("div", "sub-actions");
    var webcal = "webcal://" + SITE_BASE.replace(/^https?:\/\//, "") + "ics/" + opts.file;
    var sub = el("a", "btn sub-btn", "Apple 日曆");
    sub.href = webcal;
    sub.title = "在 iPhone／Mac 內建行事曆訂閱並自動同步";
    sub.setAttribute("aria-label", "用 Apple 日曆訂閱 " + opts.name);
    acts.appendChild(sub);
    var g = el("a", "btn sub-google" + (opts.featured ? " primary" : ""), "Google 日曆");
    g.href = "https://calendar.google.com/calendar/r?cid=" + encodeURIComponent(webcal);
    g.target = "_blank";
    g.rel = "noopener noreferrer";
    g.title = "開啟 Google 日曆並確認新增這個訂閱";
    g.setAttribute("aria-label", "用 Google 日曆訂閱 " + opts.name);
    acts.appendChild(g);
    var https = SITE_BASE + "ics/" + opts.file;
    var label = "複製";
    var cp = el("button", "btn sub-copy", label);
    cp.type = "button";
    cp.title = "複製訂閱網址（https）";
    cp.setAttribute("aria-label", "複製 " + opts.name + " 的訂閱網址");
    cp.addEventListener("click", function () { copyText(https, this, label); });
    acts.appendChild(cp);
    row.appendChild(acts);
    return row;
  }

  var subOpen = false, subFocus = null, lastCtx = null;
  function filtersActive(c) {
    return c.activePublishers.length > 0 || c.activeGames.length > 0 || c.activeHidden.length > 0 || state.keyword.trim() !== "";
  }
  function renderSubscribe(c) {
    var back = $("subBackdrop");
    if (!subOpen) {
      if (!back.hidden) {
        back.hidden = true;
        if (!state.selectedDate) document.body.classList.remove("sheet-open");
        if (subFocus && subFocus.focus) { try { subFocus.focus(); } catch (e) {} }
      }
      return;
    }
    var body = $("subBody");
    var scroll = body.scrollTop;
    var wasHidden = back.hidden;
    body.innerHTML = "";
    body.appendChild(el("p", "sub-hint", "點「Apple 日曆」會開啟 iPhone／Mac 內建行事曆自動同步；點「Google 日曆」會直接開啟 Google 日曆並跳出新增確認。"));
    body.appendChild(subRow({ featured: true, name: "全部遊戲（" + c.games.length + " 款）", count: c.releases.length, file: "all.ics" }));

    var exp = el("div", "sub-export");
    var active = filtersActive(c);
    var eb = el("button", "btn", "⬇ 下載" + (active ? "目前篩選結果" : "全部發售") + " (.ics)");
    eb.type = "button";
    eb.id = "subExport";
    eb.disabled = c.filtered.length === 0;
    eb.addEventListener("click", function () {
      var rows = c.filtered.slice().sort(function (a, b) { return a.date.localeCompare(b.date) || a.game.localeCompare(b.game) || a.product.localeCompare(b.product); });
      downloadIcs(buildIcs("TCG 發售月曆" + (active ? "（篩選結果）" : "（全部）"), rows, c), "TCG-calendar-" + (active ? "filtered-" : "all-") + TODAY.replace(/-/g, "") + ".ics");
    });
    exp.appendChild(eb);
    exp.appendChild(el("span", "sub-export-note", (active ? "目前篩選：" + c.filtered.length + " 筆" : "未套用篩選：全部 " + c.filtered.length + " 筆") + "。一次性匯出，之後不會自動更新。"));
    body.appendChild(exp);

    c.publishers.forEach(function (p) {
      var group = el("div", "sub-group");
      var gs = c.games.filter(function (g) { return g.publisher === p; });
      group.appendChild(el("div", "sub-pub", p + "（" + gs.length + " 款）"));
      gs.forEach(function (g) {
        group.appendChild(subRow({ name: g.name, tag: cellTag(g.id, g), color: c.colors[g.id] || "#888", count: c.gameCounts[g.id] || 0, file: g.id + ".ics" }));
      });
      body.appendChild(group);
    });
    var others = c.games.filter(function (g) { return !g.publisher; });
    if (others.length) {
      var og = el("div", "sub-group");
      og.appendChild(el("div", "sub-pub", "其他"));
      others.forEach(function (g) { og.appendChild(subRow({ name: g.name, tag: cellTag(g.id, g), color: c.colors[g.id] || "#888", count: c.gameCounts[g.id] || 0, file: g.id + ".ics" })); });
      body.appendChild(og);
    }
    back.hidden = false;
    document.body.classList.add("sheet-open");
    if (wasHidden) { subFocus = document.activeElement; body.scrollTop = 0; $("subX").focus(); }
    else body.scrollTop = scroll;
  }
  function openSubscribe() { if (state.selectedDate) closeSheet(); subOpen = true; render(); }
  function closeSubscribe() { subOpen = false; render(); }

  var lastFocus = null;
  function renderSheet(c) {
    var back = $("sheetBackdrop");
    var date = state.selectedDate;
    var items = date ? c.filtered.filter(function (r) { return r.date === date; }) : [];
    if (!date || items.length === 0) {
      if (!back.hidden) {
        back.hidden = true;
        document.body.classList.remove("sheet-open");
        if (lastFocus && lastFocus.focus) { try { lastFocus.focus(); } catch (e) {} }
      }
      if (date && items.length === 0) state.selectedDate = null;
      return;
    }
    var wasHidden = back.hidden;
    var title = $("sheetTitle");
    title.textContent = date + "（" + WEEKDAYS[weekdayOf(date)] + "）";
    title.className = "sheet-title" + (isWeekend(weekdayOf(date)) ? " weekend" : "");
    $("sheetCount").textContent = items.length + " 件商品";
    var body = $("sheetBody");
    body.innerHTML = "";
    items.forEach(function (r) {
      var g = c.gameById[r.game];
      var color = c.colors[r.game] || "#888";
      var it = el("div", "sheet-item");
      it.style.setProperty("--chip", color);
      var gm = el("span", "sheet-game");
      var dot = el("span", "dot");
      dot.style.background = color;
      dot.style.width = "9px"; dot.style.height = "9px";
      gm.appendChild(dot);
      gm.appendChild(el("span", null, (g && g.name) || r.gameName));
      it.appendChild(gm);
      it.appendChild(el("span", "sheet-product", r.product));
      var note = el("span", "sheet-note");
      note.appendChild(document.createTextNode((r.note || "") + " · "));
      var a = el("a", null, "官方頁面");
      a.href = safeUrl(r.source);
      a.target = "_blank";
      a.rel = "noopener";
      note.appendChild(a);
      it.appendChild(note);
      var act = el("div", "sheet-actions");
      act.appendChild(calendarActions(r, c));
      it.appendChild(act);
      body.appendChild(it);
    });
    back.hidden = false;
    document.body.classList.add("sheet-open");
    if (wasHidden) {
      lastFocus = document.activeElement;
      body.scrollTop = 0;
      $("sheetX").focus();
    }
  }
  function closeSheet() { state.selectedDate = null; render(); }

  function renderFilterSummary(c) {
    var parts = [];
    if (c.activePublishers.length > 0) parts.push("發行商 " + c.activePublishers.length);
    if (c.activeGames.length > 0) parts.push("已選 " + c.activeGames.length);
    if (c.activeHidden.length > 0) parts.push("隱藏 " + c.activeHidden.length);
    var badge = $("filterSummary");
    badge.textContent = parts.length ? parts.join("・") : "全部顯示";
    badge.classList.toggle("active", parts.length > 0);
  }

  function render() {
    var c = compute();
    renderFilterSummary(c);
    state.month = c.month;
    renderHeader(c);
    renderMonthSwitcher(c);
    renderPublishers(c);
    renderGames(c);
    renderCalendar(c);
    renderTable(c);
    renderLinks(c);
    renderSheet(c);
    lastCtx = c;
    renderSubscribe(c);
  }

  // ---------- theme ----------
  function effectiveTheme() {
    var t = document.documentElement.getAttribute("data-theme");
    if (t === "light" || t === "dark") return t;
    return window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  }
  function syncThemeButton() { $("themeToggle").textContent = effectiveTheme() === "dark" ? "☀️" : "🌙"; }
  $("themeToggle").addEventListener("click", function () {
    var next = effectiveTheme() === "dark" ? "light" : "dark";
    document.documentElement.setAttribute("data-theme", next);
    try { localStorage.setItem("tcg-theme", next); } catch (e) {}
    syncThemeButton();
  });
  if (window.matchMedia) {
    var mq = window.matchMedia("(prefers-color-scheme: dark)");
    if (mq.addEventListener) mq.addEventListener("change", syncThemeButton);
  }
  syncThemeButton();

  // ---------- events ----------
  $("prevMonth").addEventListener("click", function () { var t = this.dataset.target; if (t) { state.month = t; state.selectedDate = null; render(); } });
  $("nextMonth").addEventListener("click", function () { var t = this.dataset.target; if (t) { state.month = t; state.selectedDate = null; render(); } });
  $("monthSelect").addEventListener("change", function () { state.month = this.value; state.selectedDate = null; render(); });
  $("keyword").addEventListener("input", function () { state.keyword = this.value; render(); });
  $("sheetX").addEventListener("click", closeSheet);
  $("sheetClose").addEventListener("click", closeSheet);
  $("sheetBackdrop").addEventListener("click", function (e) { if (e.target === this) closeSheet(); });
  document.addEventListener("keydown", function (e) {
    if (e.key !== "Escape") return;
    if (subOpen) closeSubscribe();
    else if (state.selectedDate) closeSheet();
  });
  $("subscribeBtn").addEventListener("click", openSubscribe);
  $("subX").addEventListener("click", closeSubscribe);
  $("subClose").addEventListener("click", closeSubscribe);
  $("subBackdrop").addEventListener("click", function (e) { if (e.target === this) closeSubscribe(); });

  // ---------- collapsible filter panel (collapsed by default) ----------
  $("filterToggle").addEventListener("click", function () {
    var open = this.getAttribute("aria-expanded") === "true";
    this.setAttribute("aria-expanded", String(!open));
    $("filterPanel").classList.toggle("open", !open);
    $("filterBody").inert = open;
  });

  // ---------- data ----------
  function fetchJson(url) {
    return fetch(url, { cache: "no-cache" }).then(function (r) {
      if (!r.ok) throw new Error(url + " " + r.status);
      return r.json();
    });
  }
  Promise.all([
    fetchJson("./data/releases.json"),
    fetchJson("./data/sources.json").catch(function () { return { games: [] }; })
  ]).then(function (res) {
    data = res[0];
    sources = res[1] || { games: [] };
    // merge optional display fields (color / cellTag) from sources.json for newly added games
    var srcById = {};
    (sources.games || []).forEach(function (g) { srcById[g.id] = g; });
    (data.games || []).forEach(function (g) {
      var s = srcById[g.id];
      if (s) { if (s.color && !g.color) g.color = s.color; if (s.cellTag && !g.cellTag) g.cellTag = s.cellTag; }
    });
    restoreFilters();
    render();
  }).catch(function (err) {
    $("meta").textContent = "資料載入失敗：" + err.message;
  });

  // ---------- service worker ----------
  if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost" || location.hostname === "127.0.0.1")) {
    window.addEventListener("load", function () {
      navigator.serviceWorker.register("./sw.js").catch(function () {});
    });
  }
  window.addEventListener("online", function () { $("offlineNote").textContent = ""; });
  window.addEventListener("offline", function () { $("offlineNote").textContent = "目前離線，顯示的是上次快取的資料"; });
})();
