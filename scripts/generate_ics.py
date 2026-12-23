#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
TCG 發售月曆 — 產生行事曆訂閱檔（.ics，只用 Python 標準函式庫）

依 data/releases.json 與 data/sources.json 產生：
  ics/all.ics          全部遊戲
  ics/<gameId>.ics     每款遊戲一個（供 iPhone 內建行事曆 / Google 日曆以網址訂閱）

- RFC 5545：CRLF 換行、每行 ≤ 75 UTF-8 位元組並以單一空白接續、文字欄位跳脫。
- 全日事件：DTSTART;VALUE=DATE 與 DTEND;VALUE=DATE（發售日 + 1 天）。
- 固定 UID（gameId、日期、商品名稱的 sha1），資料更新時不會產生重複事件。
- DTSTAMP 取自 releases.json 的 updatedAt，因此資料沒變時產生的檔案內容完全相同。
- 每筆事件的 UID / 內容與網頁上「加入行事曆」按鈕（app.js）產生的單筆 .ics 一致。

用法：python3 scripts/generate_ics.py
"""
import datetime as dt
import hashlib
import json
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RELEASES_PATH = os.path.join(ROOT, "data", "releases.json")
SOURCES_PATH = os.path.join(ROOT, "data", "sources.json")
ICS_DIR = os.path.join(ROOT, "ics")

UID_DOMAIN = "tcg-release-calendar.sanma0618.github.io"
SITE_URL = "https://sanma0618.github.io/tcg-release-calendar/"
PRODID = "-//Sanma0618//TCG Release Calendar//ZH"
TAIPEI = dt.timezone(dt.timedelta(hours=8))

# 與 app.js 的 CELL_TAG 相同；找不到時改用 sources.json 的 cellTag。
CELL_TAG = {
    "vg": "VG", "ws": "WS", "wsr": "WSR", "sve": "SVE", "ll": "LL", "pw": "PW", "holo": "Holo",
    "god": "ゴジラ", "dm": "DM", "wixoss": "WX", "horobeat": "HB", "nijisanji": "にじなな",
    "conan": "コナン", "haikyu": "ハイキュー", "fftcg": "FFTCG", "onepiece": "OPCG",
    "unionarena": "UA", "battlespirits": "BS", "digimon": "DCG", "dbsfw": "DBFW",
    "gundam": "GCG", "naruto": "ナルト", "xrossstars": "XS", "grandarchive": "GA",
    "pokemon": "PKM", "mtg": "MTG",
    "yugioh": "YGO",
}


def load_json(path):
    with open(path, encoding="utf-8") as f:
        return json.load(f)


def escape_text(value):
    s = "" if value is None else str(value)
    s = s.replace("\\", "\\\\").replace(";", "\\;").replace(",", "\\,")
    return re.sub(r"\r\n|\r|\n", "\\\\n", s)


def fold_line(line):
    """Fold a content line so each physical line is at most 75 UTF-8 octets."""
    out, cur, cur_len, limit = [], "", 0, 75
    for ch in line:
        n = len(ch.encode("utf-8"))
        if cur_len + n > limit:
            out.append(cur)
            cur, cur_len, limit = " " + ch, 1 + n, 75
        else:
            cur += ch
            cur_len += n
    out.append(cur)
    return "\r\n".join(out)


def sha1_hex(text):
    return hashlib.sha1(text.encode("utf-8")).hexdigest()


def event_uid(game, date, product):
    return "%s-%s-%s@%s" % (game, date.replace("-", ""), sha1_hex("%s|%s|%s" % (game, date, product))[:8], UID_DOMAIN)


def dtstamp_from(updated_at):
    m = re.match(r"(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2}))?", updated_at or "")
    if not m:
        return "19700101T000000Z"
    y, mo, d = int(m.group(1)), int(m.group(2)), int(m.group(3))
    hh, mm = int(m.group(4) or 0), int(m.group(5) or 0)
    t = dt.datetime(y, mo, d, hh, mm, tzinfo=TAIPEI).astimezone(dt.timezone.utc)
    return t.strftime("%Y%m%dT%H%M%SZ")


def cell_tag(game_id, src):
    return CELL_TAG.get(game_id) or (src or {}).get("cellTag") or (src or {}).get("shortName") or game_id


def vevent_lines(r, games, sources, stamp):
    gid = r["game"]
    g = games.get(gid, {})
    s = sources.get(gid, {})
    name = g.get("name") or r.get("gameName") or gid
    publisher = g.get("publisher") or s.get("publisher") or ""
    start = dt.date.fromisoformat(r["date"])
    end = start + dt.timedelta(days=1)
    desc = ["遊戲：" + name]
    if publisher:
        desc.append("發行商：" + publisher)
    if r.get("note"):
        desc.append("版本：" + r["note"])
    url = r.get("source") or ""
    if re.match(r"^https?://", url):
        desc.append("官方頁面：" + url)
    desc.append("來源：TCG 發售月曆 " + SITE_URL)
    lines = [
        "BEGIN:VEVENT",
        "UID:" + event_uid(gid, r["date"], r["product"]),
        "DTSTAMP:" + stamp,
        "DTSTART;VALUE=DATE:" + start.strftime("%Y%m%d"),
        "DTEND;VALUE=DATE:" + end.strftime("%Y%m%d"),
        "SUMMARY:" + escape_text("[%s] %s" % (cell_tag(gid, s), r["product"])),
        "DESCRIPTION:" + escape_text("\n".join(desc)),
    ]
    if re.match(r"^https?://", url):
        lines.append("URL:" + url)
    cats = [name] + ([publisher] if publisher else [])
    lines.append("CATEGORIES:" + ",".join(escape_text(c) for c in cats))
    lines.append("TRANSP:TRANSPARENT")
    lines.append("END:VEVENT")
    return lines


def calendar_text(calname, events, games, sources, stamp):
    lines = [
        "BEGIN:VCALENDAR",
        "VERSION:2.0",
        "PRODID:" + PRODID,
        "CALSCALE:GREGORIAN",
        "METHOD:PUBLISH",
        "X-WR-CALNAME:" + escape_text(calname),
        "X-WR-CALDESC:" + escape_text("TCG 卡牌商品發售日（" + SITE_URL + "）"),
        "X-WR-TIMEZONE:Asia/Taipei",
        "REFRESH-INTERVAL;VALUE=DURATION:P1D",
        "X-PUBLISHED-TTL:P1D",
    ]
    for r in events:
        lines.extend(vevent_lines(r, games, sources, stamp))
    lines.append("END:VCALENDAR")
    return "".join(fold_line(l) + "\r\n" for l in lines)


def generate():
    releases = load_json(RELEASES_PATH)
    sources = load_json(SOURCES_PATH)
    games = {g["id"]: g for g in releases.get("games", [])}
    src = {g["id"]: g for g in sources.get("games", [])}
    stamp = dtstamp_from(releases.get("updatedAt"))
    rels = sorted(releases.get("releases", []), key=lambda r: (r["date"], r["game"], r["product"]))
    rels = [r for r in rels if re.match(r"^\d{4}-\d{2}-\d{2}$", r.get("date", ""))]

    order = [g["id"] for g in sources.get("games", [])]
    for g in releases.get("games", []):
        if g["id"] not in order:
            order.append(g["id"])

    files = {"all.ics": calendar_text("TCG 發售月曆（全部）", rels, games, src, stamp)}
    for gid in order:
        g = games.get(gid) or src.get(gid) or {}
        name = g.get("name") or gid
        files[gid + ".ics"] = calendar_text("TCG 發售月曆 - " + name, [r for r in rels if r["game"] == gid], games, src, stamp)

    os.makedirs(ICS_DIR, exist_ok=True)
    changed = []
    for fname, text in files.items():
        path = os.path.join(ICS_DIR, fname)
        old = None
        if os.path.exists(path):
            with open(path, "rb") as f:
                old = f.read()
        data = text.encode("utf-8")
        if old != data:
            with open(path, "wb") as f:
                f.write(data)
            changed.append(fname)
    # 已不在清單中的遊戲（例如到期移除）其訂閱檔也一併移除
    removed = []
    for fname in sorted(os.listdir(ICS_DIR)):
        if fname.endswith(".ics") and fname not in files:
            os.remove(os.path.join(ICS_DIR, fname))
            removed.append(fname)
    return len(files), len(rels), changed, removed


def main():
    n, total, changed, removed = generate()
    print("ics：共 %d 個檔案，%d 筆事件；更新 %d 個，移除 %d 個" % (n, total, len(changed), len(removed)))
    return 0


if __name__ == "__main__":
    sys.exit(main())
