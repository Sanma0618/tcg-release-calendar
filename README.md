# TCG 發售月曆

整理武士道（Bushiroad）、タカラトミー（Takara Tomy）、スクウェア・エニックス（Square Enix）、バンダイ（BANDAI）、Game & Co.（Xross Stars）旗下 TCG 的**日文版**卡牌商品發售日，以及 Grand Archive（Weebs of the Shore，目前僅有英語版）、ポケモンカードゲーム（Pokémon）的官方發售日、魔法風雲會（Wizards of the Coast，依繁體中文官網列出的上市日期）與遊戯王OCGデュエルモンスターズ（Konami）的日文版發售日。
純靜態網頁（HTML / CSS / JavaScript，不需建置）。

**網址：https://sanma0618.github.io/tcg-release-calendar/**

## 功能

- 月曆：週日開頭，週六、週日以紅色顯示；每天格子內以各遊戲代表色與縮寫（VG、WS、にじなな…）顯示當天發售商品。
- 點選有發售商品的日期，會從下方彈出當日完整商品清單（完整品名、版本、官方頁面連結），點背景、× 或「關閉」即可關閉。
- 月份切換列置中：［上個月］ ［月份 ▾］ ［下個月］。
- 關鍵字搜尋（商品名稱或遊戲）。
- 「發行商」多選標籤：全部 ＋ 各發行商。
- 「遊戲」三檔標籤：每點一下依序切換 **通常 → 選中 ✓ → 隱藏 ✕ → 通常**。有選中的遊戲時只顯示選中的；沒有選中但有隱藏時，顯示其餘遊戲。「全部」可一鍵重設。
- 「發售明細」表格：當月明細／全部即將發售，所有欄位靠左。
- 深色／淺色模式：預設跟隨系統，右上角按鈕可手動切換。
- 官方網站連結卡片。
- 「📅 訂閱行事曆」（篩選列右側）：開啟訂閱面板，可訂閱全部遊戲或單一遊戲的行事曆（「Apple 日曆」會以 `webcal://` 開啟 iPhone／Mac 內建行事曆並自動同步；「Google 日曆」會直接開啟 Google 日曆並跳出新增確認），也可一次下載目前篩選結果的 `.ics`。
- 單筆「+ 行事曆」／「+ Google」：日期彈出清單與發售明細的每筆商品都可下載單筆 `.ics` 加入行事曆，或直接在 Google 日曆新增該發售日。

## 加到手機主畫面（像 APP 一樣使用）

本網站支援 PWA：

- **iPhone / iPad**：用 Safari 開啟網址 → 點下方「分享」按鈕 → 「加入主畫面」→「新增」。
- **Android**：用 Chrome 開啟網址 → 右上角 ⋮ 選單 → 「加到主畫面」或「安裝應用程式」。

加入後會以獨立視窗開啟，並可在離線時顯示上次載入的資料。

## 資料更新

- **自動更新**：GitHub Actions 每週一 09:00（UTC+8）執行 `scripts/update_releases.py`，到各遊戲官網尋找新公布、且有確切日期的卡牌商品並加入 `data/releases.json`，有變更才提交並重新部署網站。
- **手動更新**：打開 [Update release data 工作流程](https://github.com/Sanma0618/tcg-release-calendar/actions/workflows/update-releases.yml) → 右側「Run workflow」→「Run workflow」。網站最下方（官方網站之後）的「手動更新資料」按鈕也會直接連到這裡（需要登入有權限的 GitHub 帳號）。
- 在本機測試：`python3 scripts/update_releases.py --dry-run`（只顯示會新增什麼，不寫檔）。
- 手動修改資料後可執行 `python3 scripts/generate_ics.py` 重新產生 `ics/` 訂閱檔。

### 更新腳本的原則

- 只**新增**商品，不會修改或刪除既有已確認的資料；網站連線失敗或改版解析不到資料時，只記錄警告並保留原資料。
- 只收錄有確切日期的卡牌商品，略過周邊（卡套、牌盒、墊板等），也略過只寫「受注開始」「予約開始」的日期。
- `data/sources.json` 中設有 `removeOnOrAfter` 的遊戲（例如 WIXOSS 的 `2027-03-01`），到期當天起會自動從來源清單與月曆資料中移除。
- 先前刻意未收錄的商品列在 `scripts/update_releases.py` 的 `EXCLUDED_URLS`，更新時不會自動加入。
- 收錄範圍：從 `scope.windowFrom`（2026-12-01）起，沒有結束日上限；之後公布、有確切日期的卡牌商品不論多晚都會被收錄。
- 月份選單從 2026 年 12 月連續列到「2027 年 6 月」與資料中最晚月份兩者較晚的那一個，中間沒有資料的月份也會顯示。

### 手動修改資料

- 直接編輯 `data/releases.json` 的 `releases` 陣列即可，每筆格式：
  `{ "date": "2027-01-30", "game": "conan", "gameName": "名探偵コナンカードゲーム", "product": "商品名稱", "note": "日本語版", "source": "https://官方商品頁" }`
- 若自動判斷有誤（例如把周邊當成卡牌商品），手動刪除該筆後，若下次更新又被加入，請在 GitHub 告訴維護者調整規則。

## 新增遊戲

1. 在 `data/sources.json` 的 `games` 陣列加入一筆，`id` 需唯一：

   ```json
   {
     "id": "newgame",
     "name": "遊戲名稱",
     "shortName": "English Name",
     "publisher": "發行商",
     "source": "https://官方網站/",
     "releasePageHint": "https://官方網站/products/",
     "color": "#ff8800",
     "cellTag": "縮寫"
   }
   ```

2. 在 `data/releases.json` 的 `games` 陣列加入同樣的遊戲（或執行一次更新腳本，會自動同步）。
3. 若商品列表頁不是首頁，可加上 `"fetchUrl": "https://官方商品列表頁"`。
4. 想指定月曆格子的縮寫與顏色，也可以直接在 `app.js` 的 `CELL_TAG` 與 `GAME_COLORS` 加上該 `id`。

## 部署

推送到 `main` 後，`Deploy to GitHub Pages` 工作流程會自動部署。若第一次沒有自動啟用，請到倉庫 **Settings → Pages → Build and deployment → Source** 選擇 **GitHub Actions**。

## 檔案結構

| 檔案 | 說明 |
| --- | --- |
| `index.html` / `styles.css` / `app.js` | 網頁本體 |
| `data/releases.json` | 遊戲與發售資料 |
| `data/sources.json` | 資料來源清單 |
| `ics/all.ics` / `ics/<遊戲id>.ics` | 行事曆訂閱檔，由 `scripts/generate_ics.py` 產生（更新腳本結束時會自動重新產生） |
| `scripts/generate_ics.py` | 產生行事曆訂閱檔 |
| `manifest.webmanifest` / `sw.js` / `icons/` | PWA 設定、離線快取、APP 圖示 |
| `scripts/update_releases.py` | 自動更新腳本（Python 標準函式庫） |
| `.github/workflows/` | 部署與每週更新流程 |
