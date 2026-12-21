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
  document.addEventListener("keydown", function (e) { if (e.key === "Escape" && state.selectedDate) closeSheet(); });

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
