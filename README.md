# APK.TW 自動簽到 Chrome 擴充功能

![Chrome Extension](https://img.shields.io/badge/Chrome-Extension-green)
![Manifest V3](https://img.shields.io/badge/Manifest-V3-blue)
![Version](https://img.shields.io/badge/version-2.2.1-blue)
![License](https://img.shields.io/badge/license-MIT-blue)
![Downloads](https://img.shields.io/github/downloads/js0935/APK_TW_SignIn_Extension/total?label=downloads)
![Latest Release](https://img.shields.io/github/v/release/js0935/APK_TW_SignIn_Extension?label=latest%20release)

## 概述

Chrome / Edge（Manifest V3）擴充功能，自動為 [APK.TW](https://apk.tw/) 論壇執行每日簽到與每週積分領取，也可設定為其他使用 `dsu_amupper` 簽到外掛的 Discuz! 站點。
支援排程自動簽到、失敗自動重試、登入後自動補簽、手動簽到、四態狀態驗證、統計歷史與備份匯入匯出；另有 Firefox MV3 打包輸出。

## 功能

- **自動簽到** — 依設定的時間（`HH:MM`，24 小時制；可選瀏覽器本地或台北時間）每日自動執行，可加上隨機延遲。無需保持分頁開啟。
- **手動簽到** — 不受「自動簽到」開關影響，隨時可從彈出視窗、右鍵選單或快捷鍵（`Alt+Shift+S`）立即執行。
- **簽到後二次驗證與錯誤分類** — 簽到端點回報成功後，再以 `forum.php` 簽到按鈕狀態確認；錯誤區分未登入、驗證碼、安全提問、操作頻繁、伺服器異常、遭拒等，驗證碼與安全提問不自動重試。
- **每週積分** — 簽到成功後自動領取 Discuz! 每週任務（預設任務 ID `7`，可於進階設定修改）；以 ISO-8601 週次追蹤，每週只領一次。另有獨立的每週排程鬧鐘（預設週一 00:10）與重試鬧鐘。
- **失敗自動重試** — 連線/伺服器異常時依設定的間隔重試（可設定每日上限、指數退避與當日截止時間）；未登入時不重試，改於登入後自動補簽。
- **網站改版保護** — 連續 3 次無法辨識簽到頁面時暫停自動簽到與重試、於徽章與 popup 提示，可手動解除保護。
- **登入後自動補簽** — 監聽 `apk.tw` 登入 cookie 變化，登入後若今日尚未簽到即自動執行。
- **瀏覽時自動補簽（內容腳本）** — 瀏覽 APK.TW 頁面時通知背景檢查，10 分鐘節流；可設定僅在 `forum.php` 觸發或關閉。
- **未簽到提醒** — 可設定提醒時間，已登入且當日尚未簽到時發送通知（每日一次）；通知按鈕可直接立即簽到或開啟論壇，並支援勿擾時段。
- **四態狀態檢查** — 已登入/未登入、已簽到/未簽到/無法判定/未登入；先顯示快取再非同步向網站做非破壞性驗證。
- **通知與工具列徽章** — 簽到成功/失敗、每週積分結果通知，含動作按鈕；工具列徽章顯示目前狀態。
- **統計與歷史** — 連續簽到天數、本月天數、累計天數；歷史保留天數與日誌保留筆數可設定，並有每週自動備份快照。
- **獨立選項頁與歷史月曆** — 集中管理所有設定，提供週一為首的簽到月曆、當月月報（簽到天數／統計天數／未簽到天數／簽到率）、完整歷史 CSV、單月 CSV 與每週領取 CSV 匯出。
- **每週領取統計** — 累計領取週數、目前與最佳連續週數、本月領取次數、最近領取週次與最近 8 週狀態；可於選項頁「重設本週領取狀態」清除誤判狀態並重新向網站確認。
- **備份與診斷** — 匯出/匯入 JSON（設定、日誌、歷史、每週歷史，不含 cookie；匯入支援覆蓋或合併模式），可立即備份／還原，一鍵複製去識別化診斷包。
- **Debug 模式與除錯日誌** — 開啟後記錄簽到、重試、每週任務與頁面訊號事件（最多 200 筆），可於選項頁檢視與清除；診斷包會自動移除 cookie、formhash、token、Email 等敏感資訊。
- **可選權限** — `cookies` 為可選權限：未授予時 popup 與選項頁會顯示提示與授權按鈕，授予後才讀取登入 cookie；未授予時簽到會回報 `cookie_permission_required`，不會誤判為未登入。
- **其他 Discuz! 站點與站點設定檔** — 選項頁可新增／切換多個站點設定檔（預設 `https://apk.tw`），各自保留獨立簽到狀態、歷史與統計；自訂站點以逐站 optional host permission 授權，背景會自動註冊內容腳本、右鍵選單與 cookie 監聽。
- **可設定的簽到外掛** — 可調整簽到按鈕選擇器（預設 `#my_amupper`）與外掛路徑（預設 `dsu_amupper:pper` 並支援 `{formhash}` 佔位符），並可自動偵測每週任務 ID。
- **自動登入（實驗性）** — 依 REA 解析的 apk.tw 登入頁欄位，選項頁可儲存帳號、密碼、安全提問與答案（僅存本機，不進備份／診斷包），開啟可見登入分頁自動填表；Cloudflare Turnstile 人機驗證仍需手動完成。詳見 [docs/AUTO_LOGIN.md](docs/AUTO_LOGIN.md)。
- **資料管理與備份** — 選項頁可檢視／搜尋／清除簽到日誌、刪除單筆歷史、清除每週歷史、管理多份自動備份（可設定保留份數、個別還原／刪除）、重設設定或清除所有本機資料。
- **健康面板與通知測試** — 顯示 Cookie／站點權限、目前站點與版本，可發送測試通知、重新檢查權限、重新排程鬧鐘，並可預覽去識別化診斷包。
- **熱力圖與進階排程** — 近 90 天簽到熱力圖、可選週末略過自動簽到（排程自動順延至週一）。
- **Firefox 打包** — `npm run package:firefox` 以 esbuild 將背景打包為事件頁腳本，產生 `dist/firefox/` 與 `dist/apk-tw-signin-extension-firefox-v<version>.zip`。
- **Playwright E2E** — `npm run test:e2e` 以本機 HTTPS mock Discuz! 站點載入真實擴充功能，驗證權限授予、簽到、每週任務、月曆統計、CSV 與診斷包下載。
- **介面** — 主題切換（跟隨系統／淺色／深色）、`prefers-reduced-motion`、popup 即時同步、日誌篩選與搜尋、鍵盤焦點樣式、`aria` 標籤、忙碌時鎖定按鈕、`zh_TW` / `en` / `zh_CN` / `ja` 語系。

## 安裝

### 從原始碼載入（開發者模式）

1. 下載或 clone 此倉庫
2. 開啟 Chrome → `chrome://extensions/`（Edge 為 `edge://extensions/`）
3. 開啟「開發人員模式」
4. 點擊「載入未封裝項目」→ 選擇專案根目錄（含 `manifest.json` 的資料夾）

### 從 Release 安裝

至 [Releases](https://github.com/js0935/APK_TW_SignIn_Extension/releases) 下載 `apk-tw-signin-extension-v<version>.zip`，解壓縮後以「載入未封裝項目」載入。

## 下載次數

[![總下載次數](https://img.shields.io/github/downloads/js0935/APK_TW_SignIn_Extension/total?label=downloads)](https://github.com/js0935/APK_TW_SignIn_Extension/releases)
[![最新版本](https://img.shields.io/github/v/release/js0935/APK_TW_SignIn_Extension?label=latest%20release)](https://github.com/js0935/APK_TW_SignIn_Extension/releases/latest)

> 下載次數由 Shields.io 讀取 GitHub Releases 的附件下載統計，快取關係可能會有數分鐘延遲。

### Firefox（開發者模式）

執行 `npm run package:firefox`，將 `dist/firefox/` 以 `about:debugging#/runtime/this-firefox` →「載入暫存附加元件」載入，或安裝 `dist/apk-tw-signin-extension-firefox-v<version>.zip`。需要 Firefox 142 以上；上架資料見 [docs/FIREFOX_AMO.md](docs/FIREFOX_AMO.md)。

## 使用

1. 先在瀏覽器登入 [APK.TW](https://apk.tw/forum.php)。
2. 點擊工具列上的擴充功能圖示開啟彈出視窗：
   - **檢查狀態**：即時驗證登入、簽到與每週積分狀態。
   - **手動簽到**：立即簽到並嘗試領取每週積分。
   - **領取每週積分**：單獨領取每週任務積分。
   - **打開 APK.TW**：開啟論壇首頁。
   - **開啟完整設定**：在分頁中開啟選項頁（所有設定、歷史月曆、月報、每週統計、CSV 匯出、備份與診斷工具）。
   - 未登入時點擊「登入狀態」可開啟登入頁。

### 基本設定

| 設定         | 說明                                                          |
| ------------ | ------------------------------------------------------------- |
| 自動簽到     | 啟用/停用排程與登入後自動簽到                                 |
| 簽到時間     | 每日排程時間（`HH:MM`，預設 `00:03`）                         |
| 使用台北時間 | 開啟後排程改用 `Asia/Taipei`（UTC+8），預設使用瀏覽器本地時區 |
| 通知提醒     | 是否顯示系統通知                                              |
| 未簽到提醒   | 開啟後於指定時間發送未簽到通知（每日一次）                    |
| 提醒時間     | 未簽到提醒時間（預設 `22:00`）                                |
| 外觀主題     | 跟隨系統／淺色／深色                                          |

### 進階設定

| 設定                 | 預設               | 說明                                                                        |
| -------------------- | ------------------ | --------------------------------------------------------------------------- |
| 失敗自動重試         | 開                 | 簽到失敗時自動安排重試（未登入除外）                                        |
| 重試間隔（分鐘）     | 30                 | 5–180 分鐘                                                                  |
| 每日重試上限         | 3                  | 1–10 次                                                                     |
| 指數退避重試         | 開                 | 每次重試延遲加倍（上限 240 分鐘，含最多 10% 抖動）                          |
| 當日重試截止         | 開                 | 超過截止時間即不再排重試                                                    |
| 重試截止時間         | 23:30              | 預設 `23:30`（本地或台北時間依時區設定）                                    |
| 隨機延遲（分鐘）     | 0                  | 0–60 分鐘，於排程時間後隨機延遲                                             |
| 自動領取每週積分     | 開                 | 簽到成功後自動領取每週任務                                                  |
| 每週任務 ID          | 7                  | Discuz! 任務 `id`（1–6 位數字）                                             |
| 每週任務時間（週一） | 00:10              | 獨立每週排程時間                                                            |
| 勿擾時段             | 關                 | 開啟後於指定時段（預設 23:00–08:00）不發送通知                              |
| 日誌保留筆數         | 50                 | 10–500 筆                                                                   |
| 歷史保留天數         | 180                | 30–1095 天                                                                  |
| 每週自動備份         | 開                 | 每 7 天建立本機備份快照，可於資料工具手動備份／還原                         |
| 網站改版保護         | 開                 | 連續 3 次無法辨識頁面時暫停自動簽到與重試                                   |
| 瀏覽時自動補簽       | 開                 | 內容腳本於 APK.TW 頁面通知背景補簽                                          |
| 內容腳本觸發範圍     | 所有               | 所有 APK.TW 頁面或僅 `forum.php`                                            |
| Debug 模式           | 關                 | 記錄除錯日誌（最多 200 筆，自動去除敏感資訊）                               |
| 除錯日誌保留時數     | 0                  | 0–720 小時；0 表示不自動清除                                                |
| 站點網址             | `https://apk.tw`   | 使用 `dsu_amupper` 的 Discuz! 站點；自訂站點需授權站點權限                  |
| 站點設定檔           | `apk.tw`           | 可新增／切換多個站點，各站點保留獨立歷史與狀態                              |
| 簽到按鈕選擇器       | `#my_amupper`      | CSS selector（支援 `#id`、`.class`、`tag.class`）                           |
| 簽到外掛路徑         | `dsu_amupper:pper` | 預設 `/plugin.php?id=dsu_amupper:pper&infloat=1&ajax=1&formhash={formhash}` |
| 每週任務 ID 自動偵測 | 開                 | 優先使用設定的任務 ID；無法辨識時才從任務列表尋找可領取任務                 |
| 自動備份保留份數     | 3                  | 1–10 份，可於備份列表個別還原或刪除                                         |
| 週末略過自動簽到     | 關                 | 週末略過排程、啟動補簽與非手動觸發，順延至週一                              |

> 鍵盤快捷鍵：`Alt+Shift+A` 開啟 popup、`Alt+Shift+S` 立即簽到（可於 `chrome://extensions/shortcuts` 自訂）。
> 首次使用需在 popup 或選項頁點擊「授予 Cookie 權限」；改用自訂站點後需再點擊「授予站點權限」。

### 狀態與徽章

| 徽章    | 意義                      |
| ------- | ------------------------- |
| ✓（綠） | 今日已簽到                |
| …（黃） | 今日尚未簽到 / 作業進行中 |
| !（紅） | 最近一次簽到失敗          |
| !（灰） | 尚未登入                  |

簽到狀態四態：**已簽到**、**未簽到**（網站頁面確認按鈕仍存在）、**未簽到（無法驗證）**（網路異常或頁面無法判斷）、**未登入**。

### 每週積分狀態異常

若工具顯示「本週已領取」但網站實際未領取：

1. 更新至 v2.1.6 以上（已修正任務 ID 自動偵測與任務頁文案誤判）
2. 到選項頁 →「每週領取統計」→ 點「**重設本週領取狀態**」
3. 回 popup 按「檢查狀態」或「領取每週積分」，讓工具重新向網站確認

## 運作方式

### 簽到流程

1. **排程觸發**：`chrome.alarms` 的 `dailySignIn` 鬧鐘於下一次排程時間（含隨機延遲）觸發；service worker 喚醒時只會重用尚未到期的鬧鐘，不會重複建立。瀏覽器啟動時（`runtime.onStartup`）若今日已過排程時間且尚未簽到會補簽。
2. **持久化鎖**：透過 `chrome.storage.local` 的 `apk_tw_lock`（TTL 180 秒）避免簽到與每週領取併發執行，service worker 重啟後仍有效。
3. **驗證或執行**：
   - 若本機記錄今日已簽到，會向簽到端點驗證真實狀態；若驗證失敗（非網路錯誤）則清除本機標記重新簽到。
   - 否則先檢查 `apk.tw` 登入 cookie，再開啟**背景非作用中分頁**（`active: false`）載入 `forum.php`，等待頁面就緒後**只點擊一次** `#my_amupper` 按鈕；分頁 ID 會暫存於 `apk_tw_signin_tab`，結束或 service worker 啟動時自動清理殘留分頁。
   - 最後由 service worker 直接呼叫 `plugin.php?id=dsu_amupper:pper&infloat=1&ajax=1&formhash=...` 做權威判定（15 秒逾時、有限重試）。
4. **記錄結果**：成功時寫入今日日期鍵（`Asia/Taipei` 的 `YYYY-MM-DD`）、`lastSignInTime` 與歷史記錄；失敗時記錄 `lastResult` 並安排重試（若啟用）。
5. **每週積分**（若啟用且簽到成功）：
   - 取得 `home.php?mod=task&do=view&id=<taskId>`，優先以頁面中的 `do=apply` / `do=draw` 操作連結判斷是否可領取，其次才看「已領取/已完成」等文字。
   - 取得 `formhash` 後依序呼叫 `do=apply`、`do=draw`，解析 JSON/XML/CDATA/HTML 回應，並再次檢視任務頁確認。每週只領取一次（`apk_tw_weekly_claimed` 儲存 ISO 週次，例如 `2026-W53`）。
6. **通知與徽章**：更新工具列徽章，依設定發送成功/失敗通知。

> 所有對 `apk.tw` 的網路請求都在背景 service worker 執行；內容腳本僅透過 `chrome.runtime.sendMessage` 請背景處理，不再自行 fetch 或讀取 cookie。

### 狀態檢查（非破壞性）

`checkSignInStatus` 只讀取 `forum.php` 頁面：若仍存在 `#my_amupper` 或 `a.amupper` 視為「未簽到」；若表單 token 存在且無簽到按鈕則視為「已簽到」；登入頁或無法判斷時回報「無法判定」。不會修改網站狀態。

### 日期與時區

- 「今日已簽到」以 `Asia/Taipei` 時區的 `YYYY-MM-DD` 計算，不受瀏覽器所在時區影響。
- 每週任務以 ISO-8601 週次（週一為一週起始）追蹤，年末年初由 ISO 週年規則處理。

## 權限說明

| 權限                                     | 用途                                                                       |
| ---------------------------------------- | -------------------------------------------------------------------------- |
| `storage`                                | 儲存設定（`sync`）與簽到狀態、日誌、歷史（`local`）                        |
| `alarms`                                 | 每日簽到排程與失敗重試                                                     |
| `notifications`                          | 簽到結果通知                                                               |
| `cookies`（可選）                        | 檢查站點登入 cookie 與監聽登入事件（不記錄、不上傳內容）；需使用者點擊授權 |
| `scripting`                              | 在背景分頁中檢查頁面並點擊簽到按鈕                                         |
| `contextMenus`                           | 在擴充功能圖示與站點頁面提供右鍵選單（立即簽到／檢查狀態／開啟論壇）       |
| `host_permissions: https://apk.tw/*`     | 與 APK.TW 網域通訊                                                         |
| `optional_host_permissions: https://*/*` | 僅在使用者設定其他 Discuz! 站點並點擊授權時，針對該站點來源要求權限        |

鍵盤快捷鍵（`commands`）不需額外權限：`_execute_action` 開啟 popup、`manual-sign-in` 立即簽到。

## 隱私

本擴充功能不收集、不上傳任何個人資料；所有資料僅存於瀏覽器本機。詳見 [PRIVACY.md](PRIVACY.md)。

## 檔案結構

```
├── manifest.json           # Manifest V3 設定（i18n 名稱/描述、PNG 圖示）
├── background.js           # Service Worker：排程、簽到、每週任務、通知、統計、訊息路由
├── zero-csp.js             # 內容腳本：頁面載入時通知背景補簽
├── popup.html / popup.js   # 彈出視窗（狀態、統計、設定、進階設定、日誌、備份）
├── options.html / options.js # 獨立選項頁（完整設定、歷史月曆、月報、每週統計、CSV、診斷）
├── lib/
│   ├── time.js             # Asia/Taipei 日期鍵、ISO 週次、台北時間反算
│   ├── schedule.js         # 排程/每週排程、退避重試、勿擾時段、HH:MM 驗證
│   ├── parser.js           # Discuz! 回應/頁面解析、簽到錯誤碼分類
│   ├── schema.js           # Schema 版本、日誌/歷史/每週歷史正規化與合併
│   ├── stats.js            # 連續/月度/累計統計
│   ├── report.js           # 月曆、月報、每週統計、CSV 匯出純函式
│   ├── diagnostics.js      # 去識別化文字處理與診斷包建立
│   ├── fixture-sanitizer.js # 實站 HTML/JSON/HAR fixture 去識別化
│   └── site.js             # 站點網址正規化、來源比對與權限 pattern
├── tests/                  # Node 內建測試
├── tests/e2e/              # Playwright E2E（本機 mock Discuz! 站點）
├── tests/fixtures/         # F22 去識別化實站 fixtures（目前為空，待樣本）
├── _locales/               # zh_TW（預設）、en、zh_CN、ja
├── icons/                  # PNG 圖示（16/48/128；SVG 僅作原始素材）
├── scripts/                # 版本檢查、Chrome/Firefox 打包與共用 zip 寫入器
├── docs/STORE_LISTING.md   # 上架資料與各瀏覽器評估
├── docs/FIREFOX_AMO.md     # Firefox AMO 上架資料
├── docs/REAL_SITE_FIXTURES.md # 實站 fixtures 收集與去識別化說明
├── docs/AUTO_LOGIN.md      # REA 解析與自動登入實作說明
├── .github/                # CI、Release workflow、Issue/PR 模板
├── CHANGELOG.md
├── CONTRIBUTING.md
├── PRIVACY.md
└── LICENSE
```

## 開發

需要 Node.js 20 以上。

```bash
npm install
npm test              # 執行 tests/*.test.js（無需網路）
npm run test:e2e      # Playwright E2E（需先 npx playwright install chromium）
npm run lint          # ESLint
npm run format:check  # Prettier 格式檢查
npm run version:check # 檢查 manifest.json / package.json 版本與參照檔案
npm run package       # 產生 Chrome/Edge 用 dist/apk-tw-signin-extension-v<version>.zip
npm run package:firefox # 產生 dist/firefox/ 與 Firefox 用 zip
npm run lint:firefox  # 以 web-ext lint 檢查 Firefox 套件
npm run sanitize:fixture -- <input> <output> --html # 去識別化實站 fixture
npm run verify        # lint + test + version:check
```

Chrome/Edge 無需建置步驟：`manifest.json` 直接參照原生 ES modules。Firefox 由 `scripts/build-firefox.mjs` 以 esbuild 打包背景事件頁並轉換 manifest。發佈流程見 [CONTRIBUTING.md](CONTRIBUTING.md) 與 `.github/workflows/release.yml`（推送 `v*` 標籤時自動驗證、打包並建立 GitHub Release）。

## 瀏覽器支援

- **Chrome / Edge**：完整支援（Manifest V3 service worker）。
- **Firefox**：提供 `npm run package:firefox` 產生的 MV3 事件頁版本（`dist/firefox/`、`dist/apk-tw-signin-extension-firefox-v<version>.zip`），需 Firefox 142 以上；AMO 上架資料見 [docs/FIREFOX_AMO.md](docs/FIREFOX_AMO.md)。

## 更新日誌

見 [CHANGELOG.md](CHANGELOG.md)。

## 授權

[MIT](LICENSE)
