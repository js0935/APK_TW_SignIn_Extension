# 貢獻指南

感謝您願意協助改進「APK.TW 自動簽到」！

## 開發環境

- Node.js 20 以上
- Chrome / Edge（Manifest V3）；選用 Firefox 142+ 驗證 Firefox 打包
- E2E 需要 Playwright Chromium：`npx playwright install chromium`

```bash
npm install
npm run verify          # lint + test + 版本/Manifest 檢查
npm run test:e2e        # Playwright E2E（本機 HTTPS mock Discuz! 站點）
npm run package         # 產生 Chrome/Edge 用 dist/apk-tw-signin-extension-v<version>.zip
npm run package:firefox # 產生 dist/firefox/ 與 Firefox 用 zip
```

載入未封裝擴充功能：開啟 `chrome://extensions` → 開啟「開發人員模式」→「載入未封裝項目」→ 選擇專案根目錄。Firefox 可用 `about:debugging#/runtime/this-firefox` 載入 `dist/firefox/manifest.json`。

## 專案結構

| 路徑                          | 說明                                             |
| ----------------------------- | ------------------------------------------------ |
| `manifest.json`               | MV3 擴充功能資訊與權限                           |
| `background.js`               | Service Worker：排程、簽到、每週任務、通知、統計 |
| `popup.html` / `popup.js`     | 擴充功能彈出視窗                                 |
| `zero-csp.js`                 | 內容腳本：瀏覽 APK.TW 時通知背景補簽             |
| `lib/time.js`                 | Asia/Taipei 日期鍵與 ISO 週次（純函式）          |
| `lib/schedule.js`             | 排程時間計算與 `HH:MM` 驗證（純函式）            |
| `lib/parser.js`               | Discuz! 回應與頁面解析（純函式）                 |
| `lib/stats.js`                | 連續天數/月/總計統計（純函式）                   |
| `lib/report.js`               | 月曆、月報、每週統計與 CSV 匯出（純函式）        |
| `lib/diagnostics.js`          | 去識別化與診斷包建立（純函式）                   |
| `lib/site.js`                 | 站點網址正規化與權限 pattern（純函式）           |
| `options.html` / `options.js` | 獨立選項頁（完整設定、月曆、統計、CSV、診斷）    |
| `tests/`                      | Node 內建測試（`node --test`）                   |
| `tests/e2e/`                  | Playwright E2E（本機 mock Discuz! 站點）         |
| `_locales/`                   | 語系檔（`zh_TW` 預設、`en`、`zh_CN`、`ja`）      |
| `scripts/`                    | 版本檢查、Chrome/Firefox 打包與共用 zip 寫入器   |

## 開發原則

1. 純邏輯請放入 `lib/` 並補上 `tests/` 測試；不要依賴 `chrome.*`（瀏覽器端使用 `globalThis.browser ?? globalThis.chrome`）。
2. 所有對站點的網路請求集中在 `background.js`，內容腳本只透過 `runtime.sendMessage` 溝通。
3. 不要提交任何 cookie、`formhash`、HAR、帳號密碼或個人資料；討論解析問題時請先去識別化，實站樣本收集方式見 [docs/REAL_SITE_FIXTURES.md](docs/REAL_SITE_FIXTURES.md)。
4. 送出 PR 前請執行 `npm run verify` 與 `npm run test:e2e`（若有修改瀏覽器行為），並更新 `CHANGELOG.md`。

## 送出 Pull Request

- 一個 PR 聚焦一個主題，說明動機與變更內容。
- 若修正簽到解析相關問題，請附上去識別化後的回應片段（不要含 cookie/token）。
- 請確認 `manifest.json` 與 `package.json` 版本號一致（`npm run version:check`）。
