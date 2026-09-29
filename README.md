# APK.TW 自動簽到 Chrome 擴充功能

![Chrome Extension](https://img.shields.io/badge/Chrome-Extension-green)
![Version](https://img.shields.io/badge/version-1.0.9-blue)
![License](https://img.shields.io/badge/license-MIT-blue)

## 概述

Chrome 擴充功能，自動為 APK.TW 論壇執行每日簽到與每週積分領取。支援排程自動簽到與手動簽到，無需開啟網站即可簽到。

## 功能

- **自動簽到** — 設定時間排程，背景自動簽到（無需開啟分頁）
- **每週積分** — 簽到成功後自動領取每週任務積分（任務 id=7）
- **手動簽到** — 點擊彈出視窗立即簽到
- **內容腳本簽到** — 瀏覽 APK.TW 時自動觸發
- **狀態檢查** — 顯示登入狀態、簽到狀態、每週積分狀態、上次簽到時間
- **通知** — 簽到成功/失敗時顯示通知
- **無需開啟網站** — 背景隱藏分頁自動完成簽到，遞補 service worker fetch 不受節流影響

## 安裝

1. 下載原始碼或 clone 此倉庫
2. 開啟 Chrome → `chrome://extensions/`
3. 開啟右上角「開發人員模式」
4. 點擊「載入未封裝項目」→ 選擇專案目錄

## 檔案結構

```
├── manifest.json       # 擴充功能配置 (Manifest V3)
├── background.js       # 背景服務腳本（排程、簽到邏輯）
├── zero-csp.js         # 內容腳本（頁面載入時自動簽到）
├── popup.html          # 彈出視窗 HTML
├── popup.js            # 彈出視窗腳本
└── icons/              # SVG + PNG 圖示
```

## 技術規格

**Manifest V3** | **權限**: `storage`, `activeTab`, `scripting`, `alarms`, `notifications`, `cookies` | **主機**: `https://apk.tw/*`

### 簽到流程

1. **排程觸發** (alarms API) → 檢查 storage 確認是否已簽到
2. **分頁偵測** (12s) → 建立短暫 active 分頁，每秒注入腳本檢查 DOM
   - 按鈕消失 + formhash 存在 → **今日已簽到**，直接設 storage key
3. **fetch 遞補** → 分頁逾時改用 service worker 直接發送簽到請求（不受 Chrome 夜間節流影響）
4. **關閉分頁**，發送通知
5. **每週積分** → 簽到成功後自動領取 `home.php?mod=task&do=draw&id=7`

### 每週積分

簽到成功後自動執行 `do=apply` → `do=draw` 流程領取任務 id=7 的每週積分（Discuz! 標準任務系統），以 ISO 週編號追蹤，每週只會領取一次。無需開啟分頁，直接透過 service worker fetch 完成。

## 使用

- **手動簽到**: 點擊工具列圖示 → 按「手動簽到」
- **領取每週積分**: 按「領取每週積分」— 直接領取任務 id=7 的每週積分
- **測試自動簽到**: 按「測試自動簽到」— 簽到成功後自動領取每週積分
- **檢查狀態**: 按「檢查狀態」— 查看登入、簽到、每週積分狀態（會即時檢查網站上的實際狀態）
- **設定**: 開啟/關閉自動簽到、設定時間、通知開關

## 開發

### 核心檔案

| 檔案 | 職責 |
|------|------|
| `background.js` | 初始化、消息路由、排程、簽到邏輯、狀態檢查 |
| `zero-csp.js` | 頁面自動簽到、formhash 提取、錯誤記錄 |
| `popup.js` | UI 互動、狀態顯示、設定管理 |

### 建置

無需建置步驟，直接載入即可。所有檔案皆為原生 JavaScript。

## 更新日誌

### v1.0.9 (2026-09-30)
- **每週積分任務 id 自動偵測** — 不再硬編碼 `id=7`，改為從任務列表找出標題含「每週／積分」的任務，網站新增任務導致 id 變動也能正確領取
- **移除「已領取」預判** — 過去若任務頁面沒有 `do=apply`/`do=draw` 字串就直接當作已領取並跳過領取，Discuz! 改版後按鈕渲染方式改變會導致永遠領不到；現在一律直接執行申請＋領取，由伺服器判斷重複

### v1.0.8 (2026-08-05)
- **修復「顯示可簽到但實際已簽到」** — 檢查狀態時改用 `dsu_amupper` API 權威驗證（讀伺服器真實回應），不再靠頁面按鈕猜測；已簽到會自動補回 storage 標記
- **修復「待領取但沒自動領積分」** — 檢查狀態時若每週積分未領會自動領取；「已簽到」早退路徑也不再漏領積分
- **領取改以網站為準** — `claimWeeklyTask` 不再直接信任 storage 標記（避免舊版誤標卡死），改為抓取任務頁面判斷：有申請/領取按鈕就執行領取，無按鈕才是已領取

### v1.0.7 (2026-08-04)
- **修復「誤判已簽到」** — 移除寬鬆的「非 HTML 回應視為成功」規則，改用明確成功/錯誤關鍵字判定
- **修復「重新」關鍵字誤判** — 「請重新登入」「請重新整理」不再被當成「已簽到」
- **權威驗證** — storage 顯示已簽到時會實際發送請求驗證真實狀態，誤標會被清除並重新簽到
- **找不到簽到按鈕不再猜測** — 改用更廣的按鈕搜尋（`a.amupper`、`[onclick*="amupper"]` 等），找不到就交給 fetch 遞補判定

### v1.0.6 (2026-07-29)
- **新增每週積分自動領取** — 簽到成功後自動領取任務 id=7 的每週積分
- **新增「領取每週積分」按鈕** — popup 可直接手動領取
- **即時狀態同步** — 檢查狀態時會直接查詢網站確認每週積分是否已領取
- 修復 `setupAlarms` async callback 不被 await 導致鬧鐘未建立的問題
- 修復「測試自動簽到」後 popup 狀態未重新整理的問題
- 修復 popup cacheDOM 漏註冊 id 導致所有狀態卡在「檢查中」的錯誤

### v1.0.5 (2026-07-23)
- **重寫簽到核心**：改用 DOM 注入判斷按鈕狀態，不再依賴 fetch/XHR
- 修復 content script 在隱藏分頁中無法使用 `cookies.getAll` 導致的簽到失敗
- 修復 `getSignInLink()` 在 `#my_amupper` 消失後誤抓導航連結的問題
- 新增 PNG 圖示，修正 Chrome 通知不支援 SVG 的錯誤
- 簡化背景程式碼，移除多餘的 `waitForTabLoad` / `safeExecuteScript` 方法

### v1.0.4 (2026-06-22)
- 修復 link.href 為 `javascript:;` 或 `#` 時 fetch 使用無效 URL 導致 "Failed to fetch"
- 移除自訂 headers (`X-Requested-With`) 與 `credentials: 'include'`，避免 CORS 觸發
- fetch 改用絕對 URL (`location.origin + url`) 確保正確解析
- 加入診斷資訊輔助除錯

### v1.0.3 (2026-06-21)
- 回滾 `world: 'MAIN'`（`chrome.storage` 在 MAIN world 不可用）
- 新增 `apk_tw_signing_in` storage 旗標，避免內容腳本與背景重複簽到
- fetch 失敗自動重試一次
- 收到非 HTML 純文字回應視為成功

### v1.0.2 (2026-06-21)
- 修復 `Referer` forbidden header 導致 Failed to fetch
- 修復內容腳本點擊按鈕造成重定向無限迴圈
- 修復 `signInViaAPI` 缺少並發鎖導致重複開啟隱藏分頁
- 修復 cookies.getAll 空參數問題
- popup sendMessage 加入 runtime.lastError 處理

### v1.0.1 (2026-06-21)
- 改用點擊 `#my_amupper` 按鈕觸發正規簽到流程
- 新增 formhash (CSRF token) 提取機制
- fetch 加入 `credentials: include`、`X-Requested-With` headers
- 遞補多種 URL 格式 (`infloat=1&ajax=1`、`ppersubmit=1`)
- 修復 `checkSignInStatus` cookies API 呼叫
- 修復 popup `chrome.runtime.lastError` 未處理問題

### v1.0.0
- 初始版本，基本簽到功能

## 授權

MIT
