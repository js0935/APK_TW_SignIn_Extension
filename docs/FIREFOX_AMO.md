# Firefox AMO 上架資料

## 套件資訊

| 項目       | 內容                                                 |
| ---------- | ---------------------------------------------------- |
| 名稱       | APK.TW 自動簽到 / APK.TW Auto Sign-In                |
| 版本       | 2.1.0                                                |
| Add-on ID  | `apk-tw-signin@js0935.github.io`                     |
| 最低版本   | Firefox 142.0                                        |
| 類別       | 生產力（Productivity）                               |
| 語言       | 繁體中文（預設）、English、简体中文、日本語          |
| 授權       | MIT                                                  |
| 建置指令   | `npm run package:firefox`                            |
| 上傳檔案   | `dist/apk-tw-signin-extension-firefox-v2.1.0.zip`    |
| 未壓縮目錄 | `dist/firefox/`（可用於 `about:debugging` 暫時載入） |

## 建置與 manifest 轉換

`scripts/build-firefox.mjs` 會：

1. 以 esbuild 將 `background.js` 與其 `lib/*` imports 打包成單一經典腳本 `background.bundle.js`（IIFE）。
2. 由 `scripts/firefox-manifest.mjs` 將 Chrome manifest 轉為 Firefox manifest：
   - `background: { scripts: ["background.bundle.js"] }`（Firefox MV3 使用事件頁，不支援 service worker）
   - 內容腳本移除 `world` 欄位（沿用預設 isolated world）
   - 加入 `browser_specific_settings.gecko`：`id`、`strict_min_version: "142.0"`、`data_collection_permissions: { required: ["none"] }`
3. 複製 `popup.*`、`options.*`、`lib/`、`icons/`、`_locales/`、`zero-csp.js`、`LICENSE`、`README.md`。
4. 以共用 `scripts/zip.mjs` 產生 zip（檔名使用正斜線、UTF-8 檔名）。

擴充功能程式碼以 `globalThis.browser ?? globalThis.chrome` 取得 API 命名空間；背景與內容腳本在 Firefox 使用 `browser.*` Promise API，在 Chrome 使用 `chrome.*`。通知清除與右鍵選單清除已改為 Promise 風格，避免 Firefox 忽略 callback。

## AMO 上架文案（英文）

### Summary

Automatically performs daily sign-in and weekly reward claims on APK.TW (and other compatible Discuz! sites), with scheduling, retries, history calendar and sanitized diagnostics.

### Description

APK.TW Auto Sign-In runs in the background after you sign in to apk.tw in Firefox. It performs the daily sign-in and weekly reward claim at your configured time, supports retries with exponential backoff, optional Taipei timezone scheduling, quiet hours, reminders, a history calendar with monthly/weekly statistics, CSV export, backups, and a sanitized diagnostics bundle.

Key points:

- Daily scheduled sign-in and weekly reward claim
- Retry with backoff and daily cutoff, login-triggered sign-in
- Optional cookie permission: cookies are read only after you grant permission from the popup/options page
- Supports other Discuz! sites using the `dsu_amupper` sign-in plugin after per-site optional host permission
- History calendar, monthly report, weekly stats, CSV export, backups, debug mode
- Sanitized diagnostics bundle removes cookies, formhash, tokens, e-mails and URL queries
- No data collection; all data stays in local browser storage

### Privacy

No user data is collected, transmitted to the developer, or sold. Settings, logs and history are stored in browser storage. Network requests go only to the configured site (default `https://apk.tw`) using the browser's existing login cookies.

## 權限用途（AMO 審查）

| 權限                                       | 用途                                                              |
| ------------------------------------------ | ----------------------------------------------------------------- |
| `storage`                                  | 儲存設定、簽到狀態、日誌與歷史                                    |
| `alarms`                                   | 每日簽到、每週任務與重試排程                                      |
| `notifications`                            | 簽到結果與未簽到提醒                                              |
| `scripting`                                | 在背景分頁檢查並點擊簽到按鈕、為自訂站點註冊內容腳本              |
| `contextMenus`                             | 右鍵選單（立即簽到／檢查狀態／開啟論壇）                          |
| `cookies`（optional）                      | 由使用者點擊授權後檢查登入 cookie 與監聽登入事件                  |
| `https://apk.tw/*`                         | 與預設 APK.TW 站點通訊                                            |
| `https://*/*`（optional_host_permissions） | 僅在使用者設定其他 Discuz! 站點並點擊授權時，對該站點要求存取權限 |

## 資料收集聲明

- `browser_specific_settings.gecko.data_collection_permissions.required`: `["none"]`
- 不收集、不上傳、不販售任何個人資料；cookie 內容僅在瀏覽器本機用於判斷登入狀態，不寫入日誌或備份。
- 診斷包由使用者主動複製或下載，且會自動去識別化。

## 送審前檢查清單

- [ ] `npm run verify` 通過（lint、Node 測試、版本檢查）
- [ ] `npm run test:e2e` 通過（Chrome/Chromium mock 站點）
- [ ] `npm run package:firefox` 產生 `dist/firefox/` 與 zip
- [ ] 以 Firefox 142+ 的 `about:debugging#/runtime/this-firefox` 載入 `dist/firefox/manifest.json`
- [ ] 手動驗證：授予 Cookie 權限、手動簽到、每週任務、選項頁月曆/CSV、自訂站點授權、通知與 alarm
- [x] 以 `npx --yes web-ext lint --source-dir dist/firefox --output text` 檢查（已通過 0 errors / 0 warnings）
- [ ] 準備至少 1 張截圖（1280×800 或 640×400）與公開隱私政策網址

## 已知限制

- 僅支援使用 `dsu_amupper` 簽到外掛與標準 Discuz! 任務頁面的站點；不同簽到外掛或改版頁面可能無法辨識（可由 `siteBaseUrl` 與選項頁的網站改版保護處理）。
- 目前開發環境未安裝 Firefox，背景事件頁的 alarm 精度、隱藏分頁點擊與 optional host permission 流程尚未在 Firefox 實機驗證。
