#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
TCG 發售月曆 — 每週自動更新腳本（只用 Python 標準函式庫）

做的事：
1. 依 data/sources.json 內的 removeOnOrAfter，到期（Asia/Taipei 日期）自動把該遊戲
   從來源清單、releases.json 的 games 與 releases 移除（例如 WIXOSS 於 2027-03-01 起移除）。
2. 逐一讀取各遊戲官網的商品列表頁，解析「已公布確切日期」的卡牌商品，
   只把新發現的商品「加入」data/releases.json；既有已確認的資料不會被修改或刪除。
   任何網站連線失敗、改版或解析不到東西時，只記錄警告並保留原資料。
3. 視窗結束日（scope.windowTo）過後，自動往後延伸 6 個月，讓新公布的商品能被收錄。

用法：
  python3 scripts/update_releases.py            # 實際更新檔案
  python3 scripts/update_releases.py --dry-run  # 只顯示會做的變更，不寫檔
  python3 scripts/update_releases.py --today 2027-03-01 --dry-run
"""
import argparse
import datetime as dt
import html
import json
import os
import re
import sys
import time
import urllib.request
from html.parser import HTMLParser
from urllib.parse import urljoin, urlsplit, urlunsplit

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SOURCES_PATH = os.path.join(ROOT, "data", "sources.json")
RELEASES_PATH = os.path.join(ROOT, "data", "releases.json")
TAIPEI = dt.timezone(dt.timedelta(hours=8))
UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36"

# 各遊戲的商品列表頁（sources.json 內若有 fetchUrl 會優先使用）
LISTING_URLS = {
    "vg": "https://cf-vanguard.com/products/",
    "ws": "https://ws-tcg.com/products/",
    "wsr": "https://ws-rose.com/products/",
    "sve": "https://shadowverse-evolve.com/products/",
    "ll": "https://llofficial-cardgame.com/manage/card-list-user/products",
    "pw": "https://palworld-official-cardgame.com/products/",
    "holo": "https://hololive-official-cardgame.com/products/",
    "god": "https://godzilla-cardgame.com/products/",
    "dm": "https://dm.takaratomy.co.jp/product/",
    "wixoss": "https://www.takaratomy.co.jp/products/wixoss/product/",
    "horobeat": "https://www.takaratomy.co.jp/products/horobeat-cardgame/product/",
    "nijisanji": "https://www.takaratomy.co.jp/products/nijisanji-7colors/products/",
    "conan": "https://www.takaratomy.co.jp/products/conan-cardgame/products/",
    "haikyu": "https://www.takaratomy.co.jp/products/haikyuvobacabreak/product/",
    "fftcg": "https://www.square-enix-shop.com/jp/ff-tcg/products/index.html",
    "onepiece": "https://www.onepiece-cardgame.com/products/",
    "unionarena": "https://www.unionarena-tcg.com/jp/products/",
    "battlespirits": "https://www.battlespirits.com/product/",
    "digimon": "https://digimoncard.com/products/",
    "dbsfw": "https://www.dbs-cardgame.com/fw/jp/products/",
    "gundam": "https://www.gundam-gcg.com/jp/products/list.php",
    "naruto": "https://www.naruto-cardgame.com/jp/products/",
    "xrossstars": "https://xross-stars.com/product",
    "grandarchive": "https://www.gatcg.com/article/products",
    "pokemon": "https://www.pokemon-card.com/products/",
    "mtg": "https://magic.wizards.com/zh-Hant/products",
    "yugioh": "https://www.yugioh-card.com/japan/products/",
}

# ---------------------------------------------------------------- HTML tree
VOID = {"area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "param", "source", "track", "wbr"}


class Node:
    __slots__ = ("tag", "attrs", "children", "parent")

    def __init__(self, tag, attrs=None, parent=None):
        self.tag = tag
        self.attrs = dict(attrs or [])
        self.children = []
        self.parent = parent

    @property
    def cls(self):
        return self.attrs.get("class", "") or ""


class TreeBuilder(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.root = Node("[root]")
        self.cur = self.root
        self.skip = 0

    def handle_starttag(self, tag, attrs):
        if tag in ("script", "style", "noscript", "template"):
            self.skip += 1
            return
        if self.skip:
            return
        node = Node(tag, attrs, self.cur)
        self.cur.children.append(node)
        if tag not in VOID:
            self.cur = node

    def handle_startendtag(self, tag, attrs):
        if not self.skip:
            self.cur.children.append(Node(tag, attrs, self.cur))

    def handle_endtag(self, tag):
        if tag in ("script", "style", "noscript", "template"):
            if self.skip:
                self.skip -= 1
            return
        if self.skip:
            return
        n = self.cur
        while n is not None and n.tag != tag:
            n = n.parent
        if n is not None and n.parent is not None:
            self.cur = n.parent

    def handle_data(self, data):
        if not self.skip:
            self.cur.children.append(data)


def parse_html(text):
    b = TreeBuilder()
    b.feed(text)
    return b.root


def iter_nodes(node):
    for c in node.children:
        if not isinstance(c, str):
            yield c
            yield from iter_nodes(c)


def text_of(node):
    parts = []

    def rec(n):
        for c in n.children:
            if isinstance(c, str):
                parts.append(c)
            elif c.tag != "rt":  # 略過 ruby 的假名注音
                rec(c)

    rec(node)
    return re.sub(r"\s+", " ", "".join(parts)).strip()


def ancestors(n):
    while n is not None:
        yield n
        n = n.parent


def is_desc(anc, n):
    return any(p is anc for p in ancestors(n))


# ---------------------------------------------------------------- dates
DATE_PATTERNS = [
    re.compile(r"(20\d\d)\s*年\s*(\d{1,2})\s*月\s*(\d{1,2})\s*日"),
    re.compile(r"(20\d\d)\s*[./-]\s*(\d{1,2})\s*[./-]\s*(\d{1,2})(?!\d)"),
]
DATE_NO_YEAR = re.compile(r"(?<![\d年./-])(\d{1,2})\s*月\s*(\d{1,2})\s*日")


def find_date(s, window_from=None):
    for rx in DATE_PATTERNS:
        m = rx.search(s)
        if m:
            y, mo, d = map(int, m.groups())
            try:
                return dt.date(y, mo, d).isoformat()
            except ValueError:
                return None
    if window_from:
        m = DATE_NO_YEAR.search(s)
        if m:
            mo, d = int(m.group(1)), int(m.group(2))
            for y in (window_from.year, window_from.year + 1):
                try:
                    cand = dt.date(y, mo, d)
                except ValueError:
                    return None
                if cand >= window_from - dt.timedelta(days=60):
                    return cand.isoformat()
    return None


# ---------------------------------------------------------------- generic extraction
TITLE_CLASS = re.compile(r"(tit|name|ttl|subject|title)", re.I)
CAT_CLASS = re.compile(r"(^|[\s_-])(cat|cate|category|genre|tag|label|type)|product_type|listCategory|genrename|cardCategory", re.I)
BAD_TITLE = re.compile(r"^(希望小売価格|メーカー希望小売価格|価格|発売日|商品詳細|詳しくはこちら|カードリスト|MORE|購入する)$")
BAD_LINK = re.compile(
    r"cardlist|card-list|/cards?/|takaratomymall|/shop|twitter|x\.com|facebook|amazon|rakuten|yodobashi|searchresults|"
    r"\?tags=|\?cat|/cat/|/page/\d|#cardlist|\.(png|jpe?g|webp|gif)(\?|$)",
    re.I,
)

NOT_RELEASE_DATE = re.compile(r"受注開始|予約開始|予約受付|注文開始|受付開始|応募|抽選|締切|締め切り")

ACCESSORY = re.compile(
    r"周辺|サプライ|スリーブ|プロテクト|デッキケース|カードケース|ストレージ|プレイマット|ラバーマット|デッキホルダー|"
    r"バインダー|クリアポケット|ローダー|アクセサリ|オフィシャルカードケース|コレクションファイル|カードファイル|"
    r"ケースセット|フィギュア|supply|accessor|goods|sleeve",
    re.I,
)


def date_nodes(root, window_from):
    res = []
    for n in iter_nodes(root):
        own = text_of(n)
        d = find_date(own, window_from)
        if not d:
            continue
        # 只保留最內層帶有此日期的元素
        if any(find_date(text_of(c), window_from) == d for c in iter_nodes(n)):
            continue
        res.append((n, d, own))
    return res


def child_under(block, m):
    while m.parent is not None and m.parent is not block:
        m = m.parent
    return m


def links_around(block, base):
    found = []
    for a in ancestors(block):
        if a.tag == "a" and a.attrs.get("href"):
            found.append(a.attrs["href"].strip())
            break
    for c in iter_nodes(block):
        if c.tag == "a" and c.attrs.get("href"):
            found.append(c.attrs["href"].strip())
    out = []
    for h in found:
        if h.startswith(("#", "javascript:", "mailto:")):
            continue
        u = urljoin(base, h)
        if u not in out:
            out.append(u)
    good = [u for u in out if not BAD_LINK.search(u)]
    pool = good or []
    for u in pool:
        if "product" in u:
            return u
    return pool[0] if pool else ""


def data_url_around(block, base):
    """Digimon 等網站把商品連結放在 data-url 屬性。"""
    nodes = list(ancestors(block))[:3] + list(iter_nodes(block))
    for c in nodes:
        du = (c.attrs.get("data-url") or "").strip()
        if du and not BAD_LINK.search(du):
            return urljoin(base, du)
    return ""


def titles_in(block):
    out = []
    for c in iter_nodes(block):
        cls = c.cls
        if c.tag in ("h2", "h3", "h4", "h5") or (TITLE_CLASS.search(cls) and not CAT_CLASS.search(cls) and "description" not in cls):
            t = text_of(c)
            if t and "発売" not in t and not BAD_TITLE.match(t) and len(t) < 200 and t not in out:
                out.append(t)
    for c in iter_nodes(block):
        if c.tag == "img":
            alt = (c.attrs.get("alt") or "").strip()
            alt = re.sub(r"の商品画像$", "", alt)
            if alt and not BAD_TITLE.match(alt) and alt not in out:
                out.append(alt)
    return out


def cats_in(block):
    out = []
    for c in iter_nodes(block):
        if CAT_CLASS.search(c.cls) or c.attrs.get("data-category") or c.attrs.get("data-cat") or c.attrs.get("data-tags"):
            t = text_of(c).lstrip("#").strip()
            extra = " ".join(filter(None, [c.attrs.get("data-category"), c.attrs.get("data-cat"), c.attrs.get("data-tags")]))
            s = (t + " " + extra).strip()
            if s and s not in out and len(s) < 80:
                out.append(s)
    if block.attrs.get("data-category"):
        out.append(block.attrs["data-category"])
    return out


def generic_extract(text, base, window_from):
    root = parse_html(text)
    dns = date_nodes(root, window_from)
    items = []
    for n, d, own in dns:
        ctx, hops = n, 0
        while ctx is not None and "発売" not in text_of(ctx) and hops < 3:
            ctx = ctx.parent
            hops += 1
        if ctx is None or "発売" not in text_of(ctx):
            continue
        # 往上找：在「只包含一個商品日期」的前提下，盡量取得商品名稱與連結
        block = ctx
        best = ctx
        title = ""
        for _ in range(8):
            if block.parent is None:
                break
            block = block.parent
            cnt = len({id(child_under(block, m)) for (m, _, _) in dns if is_desc(block, m)})
            if cnt > 1:
                break
            best = block
            titles = titles_in(block)
            if titles:
                title = titles[0]
                break
        url = links_around(best, base)
        if not url:
            # 連結可能在同一商品卡片的兄弟節點（例如 hololive、DM、SVE）
            up = best
            for _ in range(3):
                if up.parent is None:
                    break
                up = up.parent
                cnt = len({id(child_under(up, m)) for (m, _, _) in dns if is_desc(up, m)})
                if cnt > 1:
                    break
                url = links_around(up, base) or data_url_around(up, base)
                if url:
                    best = up
                    break
        if not url:
            url = data_url_around(best, base)
        # 「受注開始」「予約開始」等不是發售日，略過
        if NOT_RELEASE_DATE.search(own) or NOT_RELEASE_DATE.search(text_of(n.parent) if n.parent is not None else ""):
            continue
        items.append({
            "date": d,
            "title": title,
            "category": " / ".join(cats_in(best)),
            "url": url,
        })
    # 去除同一區塊重複
    uniq, seen = [], set()
    for it in items:
        key = (it["date"], it["title"], it["url"])
        if key in seen:
            continue
        seen.add(key)
        uniq.append(it)
    return uniq


# ---------------------------------------------------------------- site specifics
def fftcg_extract(fetch, window_from):
    """FF-TCG：製品リスト頁連到年度スケジュール頁，解析表格列（日期 / 商品名）。"""
    index_url = LISTING_URLS["fftcg"]
    idx = fetch(index_url)
    pages = []
    for href in re.findall(r'href="([^"]*schedule[^"]*\.html)"', idx):
        u = urljoin(index_url, href)
        if u not in pages:
            pages.append(u)
    for u in ("https://www.square-enix-shop.com/jp/ff-tcg/news/fftcg_2026_schedule.html",
              "https://www.square-enix-shop.com/jp/ff-tcg/news/fftcg_2027_schedule.html"):
        if u not in pages:
            pages.append(u)
    items = []
    ok_pages = 0
    for page in pages:
        try:
            t = fetch(page)
        except Exception:
            continue
        ym = re.search(r"(20\d\d)年", re.sub(r"<[^>]+>", " ", t[:20000]))
        if not ym:
            continue
        year = int(ym.group(1))
        rows = re.findall(r"<tr[^>]*>(.*?)</tr>", t, flags=re.S)
        got = 0
        for row in rows:
            cells = re.findall(r"<td[^>]*>(.*?)</td>", row, flags=re.S)
            if len(cells) < 2:
                continue
            dtxt = clean_text(cells[0])
            m = re.search(r"(\d{1,2})\s*月\s*(\d{1,2})\s*日", dtxt)
            if not m:
                continue
            try:
                date = dt.date(year, int(m.group(1)), int(m.group(2))).isoformat()
            except ValueError:
                continue
            a = re.search(r'<a[^>]*href="([^"]*)"', cells[1])
            frag = a.group(1) if a and a.group(1).startswith("#") else ""
            title = clean_text(cells[1])
            items.append({"date": date, "title": title, "category": "", "url": page + frag})
            got += 1
        if got:
            ok_pages += 1
    if not ok_pages:
        raise RuntimeError("FF-TCG スケジュール頁解析不到任何商品")
    return items


def ll_extract(fetch, window_from):
    raw = fetch(LISTING_URLS["ll"])
    data = json.loads(raw)
    items = []
    for it in data.get("items", []):
        cats = [c.get("name", "") for c in it.get("categories", [])]
        date = find_date(it.get("release_date") or it.get("date") or "", window_from)
        if not date:
            continue
        items.append({
            "date": date,
            "title": clean_text(it.get("name", "")),
            "category": " / ".join(cats + [it.get("type", "")]),
            "url": urljoin("https://llofficial-cardgame.com/", it.get("url", "")),
        })
    return items


def clean_text(s):
    s = re.sub(r"<rt>.*?</rt>", "", s, flags=re.S)
    s = re.sub(r"<br\s*/?>", " ", s, flags=re.I)
    s = re.sub(r"<[^>]+>", "", s)
    s = html.unescape(s).replace("\u200b", "")
    return re.sub(r"\s+", " ", s).strip()


def clean_title(game, title):
    t = clean_text(title)
    t = re.sub(r"\s*/\s*詳しくはこちら$", "", t)
    if game == "vg":
        t = re.sub(r"^【[^】]*】\s*", "", t)
        t = re.sub(r"[（(][ぁ-ゖァ-ヶー・\s]+[)）]", "", t)  # 去掉讀音假名
    if game == "digimon":
        t = re.sub(r"^デジモンカードゲーム\s*", "", t)
    if game == "holo":
        t = re.sub(r"^(Booster Pack|Start Deck|Accessory|Other|Deck|Supply)\s+", "", t)
        # hololive 列表常重複標題兩次
        half = len(t) // 2
        if " / " in t:
            a, b = t.split(" / ", 1)
            if a.strip().endswith(b.strip()) or a.strip() == b.strip():
                t = b.strip()
    if game == "ws" and not re.search(r"パック|デッキ|ブースター", t):
        pass
    if game == "gundam" and not re.search(r"ブースター|デッキ|パック|セット", t):
        pass
    return t.strip()


def norm_url(u):
    if not u:
        return ""
    p = urlsplit(u.strip())
    path = p.path.rstrip("/")
    return urlunsplit((p.scheme.lower(), p.netloc.lower(), path, p.query, ""))


GENERIC_WORDS = [
    "デュエルマスターズtcg", "デュエルマスターズ", "ハイキューバボカbreak", "ハイキューバボカ", "名探偵コナンtcg",
    "ホロビートカードゲーム", "デジモンカードゲーム", "スペシャルシリーズ",
]
CODE_RX = re.compile(r"(?<![a-z0-9])(?=[a-z0-9-]*\d)[a-z]{1,6}-?[a-z]{0,4}\d{1,3}[a-z]?(?![a-z0-9])")


def codes_of(s):
    n = norm_name(s).replace("-", "")
    raw = clean_text(s).lower()
    raw = raw.translate(str.maketrans("０１２３４５６７８９－", "0123456789-"))
    return {c.replace("-", "") for c in CODE_RX.findall(raw)}


def core_name(s):
    n = norm_name(s)
    for w in GENERIC_WORDS:
        n = n.replace(norm_name(w), "")
    return n


def product_kind(s):
    n = clean_text(s)
    deck = bool(re.search(r"デッキ|スターター|スタートデッキ", n))
    pack = bool(re.search(r"ブースター|パック|エキスパンション", n))
    if deck and pack:
        return "both"
    if deck:
        return "deck"
    if pack:
        return "pack"
    return ""


def similar_same_day(a, b):
    """同一天的兩個商品名稱是否指同一商品（含合併列出的兩個牌組）。"""
    ca, cb = codes_of(a), codes_of(b)
    if ca and cb:
        return bool(ca & cb)
    if product_kind(a) and product_kind(b) and product_kind(a) != product_kind(b):
        return False  # 同一天的補充包與牌組是不同商品
    na, nb = core_name(a), core_name(b)
    if not na or not nb:
        return False
    if na in nb or nb in na:
        return True
    # 共同子字串：用於「A」「B」合併寫法或前後綴差異
    short, long_ = (na, nb) if len(na) <= len(nb) else (nb, na)
    best = 0
    for i in range(len(short)):
        for j in range(i + best + 1, len(short) + 1):
            if short[i:j] in long_:
                best = j - i
            else:
                break
    return best >= 5 and best >= 0.4 * len(short)


def norm_name(s):
    s = clean_text(s)
    s = s.translate(str.maketrans("０１２３４５６７８９ＡＢＣＤＥＦＧＨＩＪＫＬＭＮＯＰＱＲＳＴＵＶＷＸＹＺａｂｃｄｅｆｇｈｉｊｋｌｍｎｏｐｑｒｓｔｕｖｗｘｙｚ",
                                  "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz"))
    return re.sub(r"[\s「」『』【】\[\]（）()・:：!！?？~\-−ー＆&、。/]", "", s).lower()


# ---------------------------------------------------------------- network
def make_fetcher(timeout=30):
    cache = {}

    def fetch(url):
        if url in cache:
            return cache[url]
        last = None
        for attempt in range(2):
            try:
                req = urllib.request.Request(url, headers={
                    "User-Agent": UA,
                    "Accept": "text/html,application/json;q=0.9,*/*;q=0.8",
                    "Accept-Language": "ja,en;q=0.8",
                })
                with urllib.request.urlopen(req, timeout=timeout) as r:
                    raw = r.read()
                    charset = r.headers.get_content_charset() or "utf-8"
                try:
                    text = raw.decode(charset)
                except (LookupError, UnicodeDecodeError):
                    text = raw.decode("utf-8", "replace")
                cache[url] = text
                return text
            except Exception as e:  # noqa: BLE001
                last = e
                time.sleep(2)
        raise RuntimeError(f"{type(last).__name__}: {last}")

    return fetch


EN_MONTHS = {m: i for i, m in enumerate(["january", "february", "march", "april", "may", "june", "july",
                                        "august", "september", "october", "november", "december"], 1)}


def ga_extract(fetch, window_from):
    """Grand Archive：商品列表頁的橫幅標題格式為「商品名 (Set 類型 - December 11th, 2026)」。"""
    base = LISTING_URLS["grandarchive"]
    root = parse_html(fetch(base))
    items = []
    rx = re.compile(r"\(([^()]*?)\s+-\s+([A-Za-z]+)\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(20\d\d)\s*\)")
    for a in iter_nodes(root):
        if a.tag != "a" or "banner" not in a.cls.split():
            continue
        title_node = None
        for c in iter_nodes(a):
            if "banner__title" in c.cls.split():
                title_node = c
                break
        text = text_of(title_node if title_node is not None else a)
        m = rx.search(text)
        if not m:
            continue  # 只有月份或未定日期的商品不列入
        mon = EN_MONTHS.get(m.group(2).lower())
        if not mon:
            continue
        try:
            date = dt.date(int(m.group(4)), mon, int(m.group(3))).isoformat()
        except ValueError:
            continue
        name = text[:m.start()].strip()
        kind = m.group(1).strip()
        href = (a.attrs.get("href") or "").strip()
        items.append({
            "date": date,
            "title": f"{name} ({kind})" if kind else name,
            "category": kind,
            "url": urljoin(base, href) if href else base,
        })
    return items


# ---------------------------------------------------------------- main logic
def taipei_today():
    return dt.datetime.now(TAIPEI).date()


def load_json(path):
    with open(path, encoding="utf-8") as f:
        return json.load(f)


def dump_json(path, data):
    with open(path, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=2)
        f.write("\n")


def add_months(d, n):
    y, m = d.year, d.month - 1 + n
    return dt.date(y + m // 12, m % 12 + 1, 1)


def apply_removals(sources, releases, today):
    removed = []
    keep = []
    for g in sources.get("games", []):
        r = g.get("removeOnOrAfter")
        if r:
            try:
                if today >= dt.date.fromisoformat(r):
                    removed.append(g["id"])
                    continue
            except ValueError:
                pass
        keep.append(g)
    if removed:
        sources["games"] = keep
        releases["games"] = [g for g in releases.get("games", []) if g.get("id") not in removed]
        releases["releases"] = [r for r in releases.get("releases", []) if r.get("game") not in removed]
    return removed


def sync_games(sources, releases):
    """sources.json 新增的遊戲自動加入 releases.json 的 games。"""
    added = []
    ids = {g.get("id") for g in releases.get("games", [])}
    for g in sources.get("games", []):
        if g.get("id") not in ids:
            releases.setdefault("games", []).append({k: g[k] for k in ("id", "name", "shortName", "publisher", "source") if k in g})
            added.append(g["id"])
    return added


def pokemon_extract(fetch, window_from):
    """ポケモンカードゲーム：商品列表由 JSON API（/products/resultAPI.php）提供，依發售日由新到舊排序。"""
    base = "https://www.pokemon-card.com"
    items, seen = [], set()
    for pt in ("expansion", "construction", "others"):
        page = 1
        while page <= 5:
            data = json.loads(fetch(f"{base}/products/resultAPI.php?productType={pt}&page={page}"))
            prods = data.get("products") or []
            oldest = None
            for pr in prods:
                title = clean_text(html.unescape(pr.get("productTitle") or ""))
                rd = pr.get("releaseDate") or ""
                m = re.search(r"(20\d\d)\s*年\s*(\d{1,2})\s*月\s*(\d{1,2})\s*日", rd)
                if not m or not title:
                    continue
                date = dt.date(int(m.group(1)), int(m.group(2)), int(m.group(3)))
                oldest = date if oldest is None or date < oldest else oldest
                link = pr.get("link_detailPage") or ""
                url = urljoin(base + "/", link) if link else LISTING_URLS["pokemon"]
                key = (date.isoformat(), title)
                if key in seen:
                    continue
                seen.add(key)
                items.append({"date": date.isoformat(), "title": title, "category": pr.get("productType") or "", "url": url})
            if page >= int(data.get("maxPage") or 1):
                break
            if oldest is not None and oldest < window_from:
                break
            page += 1
    return items


def mtg_extract(fetch, window_from):
    """魔法風雲會（繁中官網）：產品卡片內含日期 <span>2027年2月5日</span>、<h3>系列名</h3> 與系列頁連結。"""
    base = LISTING_URLS["mtg"]
    text = fetch(base)
    items, seen = [], set()
    card_rx = re.compile(
        r"<span[^>]*>\s*(20\d\d)年\s*(\d{1,2})月\s*(\d{1,2})日\s*</span>\s*<h3[^>]*>(.*?)</h3>(.{0,3000}?)</swiper-slide>",
        re.S,
    )
    for m in card_rx.finditer(text):
        title = clean_text(html.unescape(re.sub(r"<[^>]+>", "", m.group(4))))
        if not title:
            continue
        href = re.search(r'href="([^"]+)"', m.group(5))
        url = urljoin(base, html.unescape(href.group(1))) if href else base
        date = dt.date(int(m.group(1)), int(m.group(2)), int(m.group(3))).isoformat()
        if (date, title) in seen:
            continue
        seen.add((date, title))
        items.append({"date": date, "title": title, "category": "", "url": url})
    return items


def yugioh_extract(fetch, window_from):
    """遊戯王OCG（日本語版）：商品清單以 JavaScript 物件內嵌在列表頁中，例如
    p[1]={"id":"cg2215",...,"class-name":"基本パック","title":"...","release-date":"2027年4月24日(土)","url":"paso",...}。
    只收有確切日期的卡牌商品；「デュエリストアイテム」（卡套、卡盒、掛軸等周邊）與只寫「下旬」等沒有日期的商品略過。
    尚未公開商品頁的新商品沒有連結，改連到列表頁。"""
    base = LISTING_URLS["yugioh"]
    text = fetch(base)
    items, seen = [], set()
    for m in re.finditer(r"p\[\d+\]\s*=\s*(\{.*?\});", text):
        raw = re.sub(r":\s*'([^']*)'", lambda mm: ":" + json.dumps(mm.group(1)), m.group(1))
        try:
            it = json.loads(raw)
        except ValueError:
            continue
        if (it.get("class-key") or "") == "item" or "アイテム" in (it.get("class-name") or ""):
            continue
        title = clean_text(html.unescape(it.get("title") or ""))
        title = re.sub(r"\s+", " ", title)
        dm = re.search(r"(20\d\d)\s*年\s*(\d{1,2})\s*月\s*(\d{1,2})\s*日", it.get("release-date") or "")
        if not title or not dm:
            continue
        link = (it.get("url") or "").strip()
        if (it.get("detail") or "") == "page" and link and not link.startswith("#"):
            url = urljoin(base, link.rstrip("/") + "/")
        else:
            url = base
        date = dt.date(int(dm.group(1)), int(dm.group(2)), int(dm.group(3))).isoformat()
        if (date, title) in seen:
            continue
        seen.add((date, title))
        items.append({"date": date, "title": title, "category": it.get("class-name") or "", "url": url})
    return items


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--dry-run", action="store_true", help="只顯示變更，不寫入檔案")
    ap.add_argument("--today", help="覆寫今天日期（YYYY-MM-DD，Asia/Taipei），測試用")
    ap.add_argument("--no-fetch", action="store_true", help="不上網，只處理 removeOnOrAfter 與遊戲清單同步")
    args = ap.parse_args()

    today = dt.date.fromisoformat(args.today) if args.today else taipei_today()
    sources = load_json(SOURCES_PATH)
    releases = load_json(RELEASES_PATH)
    before_sources = json.dumps(sources, ensure_ascii=False, sort_keys=True)
    before_releases = json.dumps(releases, ensure_ascii=False, sort_keys=True)

    print(f"今天（Asia/Taipei）：{today}")
    removed = apply_removals(sources, releases, today)
    if removed:
        print("已到期移除的遊戲：", ", ".join(removed))
    added_games = sync_games(sources, releases)
    if added_games:
        print("新增到 releases.json 的遊戲：", ", ".join(added_games))

    scope = sources.setdefault("scope", {})
    window_from = dt.date.fromisoformat(scope.get("windowFrom", "2026-12-01"))
    window_to = dt.date.fromisoformat(scope.get("windowTo", "2027-06-30"))
    if today > window_to:
        new_to = add_months(today.replace(day=1), 7) - dt.timedelta(days=1)
        print(f"視窗結束日 {window_to} 已過，延伸到 {new_to}")
        window_to = new_to
        scope["windowTo"] = new_to.isoformat()

    report = {"added": [], "warnings": [], "removed_games": removed}
    if not args.no_fetch:
        fetch = make_fetcher()
        existing = releases.setdefault("releases", [])
        game_names = {g["id"]: g.get("name", g["id"]) for g in releases.get("games", [])}
        for g in sources.get("games", []):
            gid = g["id"]
            url = g.get("fetchUrl") or LISTING_URLS.get(gid)
            if not url:
                hint = (g.get("releasePageHint") or g.get("source") or "").split("（")[0].strip()
                url = hint or None
            if not url:
                report["warnings"].append(f"{gid}: 沒有可讀取的網址")
                continue
            try:
                if gid == "ll":
                    found = ll_extract(fetch, window_from)
                elif gid == "fftcg":
                    found = fftcg_extract(fetch, window_from)
                elif gid == "grandarchive":
                    found = ga_extract(fetch, window_from)
                elif gid == "pokemon":
                    found = pokemon_extract(fetch, window_from)
                elif gid == "mtg":
                    found = mtg_extract(fetch, window_from)
                elif gid == "yugioh":
                    found = yugioh_extract(fetch, window_from)
                else:
                    found = generic_extract(fetch(url), url, window_from)
            except Exception as e:  # noqa: BLE001
                msg = f"{gid}: 讀取或解析失敗，保留原資料（{e}）"
                print("警告", msg)
                report["warnings"].append(msg)
                continue
            if not found:
                msg = f"{gid}: 解析不到任何商品（網站可能改版），保留原資料"
                print("警告", msg)
                report["warnings"].append(msg)
                continue

            mine = [r for r in existing if r.get("game") == gid]
            known_urls = {norm_url(r.get("source", "")) for r in mine}
            added_here = []
            skipped_accessory = 0
            for it in found:
                date = it["date"]
                if not (window_from.isoformat() <= date <= window_to.isoformat()):
                    continue
                title = clean_title(gid, it["title"])
                if not title or BAD_TITLE.match(title):
                    continue
                cat = it.get("category", "")
                if ACCESSORY.search(cat) or ACCESSORY.search(title) or ACCESSORY.search(it.get("url", "")):
                    skipped_accessory += 1
                    continue
                u = norm_url(it.get("url", ""))
                if u and u in known_urls:
                    continue
                dup = False
                for r in mine + added_here:
                    if r["date"] != date:
                        continue
                    if similar_same_day(title, r["product"]):
                        dup = True
                        break
                    # 同一天、同一商品頁（例如同頁的兩個牌組）
                    if u and norm_url(r.get("source", "")) == u:
                        dup = True
                        break
                if dup:
                    continue
                entry = {
                    "date": date,
                    "game": gid,
                    "gameName": game_names.get(gid, g.get("name", gid)),
                    "product": title,
                    "note": "英語版" if gid == "grandarchive" else ("官方上市日期" if gid == "mtg" else "日本語版"),
                    "source": it.get("url") or url,
                }
                added_here.append(entry)
                if u:
                    known_urls.add(u)
            existing.extend(added_here)
            report["added"].extend(added_here)
            print(f"{gid}: 解析到 {len(found)} 筆，略過周邊 {skipped_accessory} 筆，新增 {len(added_here)} 筆")
            for a in added_here:
                print(f"   + {a['date']} {a['product']} | {a['source']}")

    releases["releases"].sort(key=lambda r: (r["date"], r["game"], r["product"]))
    changed_sources = json.dumps(sources, ensure_ascii=False, sort_keys=True) != before_sources
    changed_releases_wo_stamp = json.dumps(releases, ensure_ascii=False, sort_keys=True) != before_releases
    if changed_releases_wo_stamp:
        releases["updatedAt"] = dt.datetime.now(TAIPEI).strftime("%Y-%m-%d %H:%M") + " (UTC+8)"

    print(f"新增發售 {len(report['added'])} 筆；警告 {len(report['warnings'])} 則")
    if args.dry_run:
        print("dry-run：不寫入檔案。" + ("（有變更）" if (changed_sources or changed_releases_wo_stamp) else "（無變更）"))
        return 0
    if changed_sources:
        dump_json(SOURCES_PATH, sources)
    if changed_releases_wo_stamp:
        dump_json(RELEASES_PATH, releases)
    print("sources.json 變更：" + ("是" if changed_sources else "否") + "；releases.json 變更：" + ("是" if changed_releases_wo_stamp else "否"))
    regenerate_ics()
    return 0


def regenerate_ics():
    """重新產生行事曆訂閱檔 ics/*.ics（內容沒變時不會改寫檔案）。"""
    try:
        sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
        import generate_ics
        n, total, changed, removed = generate_ics.generate()
        print("ics 訂閱檔：共 %d 個，%d 筆事件；更新 %d 個，移除 %d 個" % (n, total, len(changed), len(removed)))
    except Exception as e:  # 訂閱檔產生失敗不影響資料更新
        print("ics 訂閱檔產生失敗：%r" % (e,))


if __name__ == "__main__":
    sys.exit(main())
