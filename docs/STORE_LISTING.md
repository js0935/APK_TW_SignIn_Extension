# 上架資料與各瀏覽器評估

## 套件資訊

| 項目         | 內容                                                                                                                                                               |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 擴充功能名稱 | APK.TW 自動簽到 / APK.TW Auto Sign-In                                                                                                                              |
| 版本         | 2.2.7                                                                                                                                                              |
| 類別         | 生產力工具（Productivity）                                                                                                                                         |
| 語言         | 繁體中文（預設）、English、简体中文、日本語                                                                                                                        |
| 授權         | MIT                                                                                                                                                                |
| 隱私政策     | `PRIVACY.md`（需發佈為公開網址，例如 GitHub 頁面）                                                                                                                 |
| 打包檔       | Chrome/Edge：`npm run package` → `dist/apk-tw-signin-extension-v2.2.7.zip`；Firefox：`npm run package:firefox` → `dist/apk-tw-signin-extension-firefox-v2.2.7.zip` |

## Chrome Web Store 上架資料

### 簡短說明（132 字元內）

> 自動為 APK.TW 論壇執行每日簽到與每週積分領取，支援排程、失敗重試、狀態驗證與統計。

### 詳細說明

> APK.TW 自動簽到會在您已登入 apk.tw 的瀏覽器中，依設定的時間自動完成每日簽到與每週積分領取。
>
> 主要功能：
>
> - 每日排程自動簽到（可設定時間、時區與隨機延遲）
> - 每週積分自動領取（獨立排程與重試，可設定任務 ID）
> - 簽到後二次驗證、失敗自動重試（指數退避與當日截止）、登入後自動補簽
> - 未簽到提醒、通知動作按鈕、勿擾時段與鍵盤快捷鍵
> - 網站改版保護、四態狀態驗證（已簽到／未簽到／無法判定／未登入）
> - 工具列徽章、系統通知、連續簽到統計與可設定保留期的歷史
> - 獨立選項頁：簽到歷史月曆、月報、每週領取統計（可重設本週領取狀態）、CSV 匯出
> - Debug 模式除錯日誌與去識別化診斷包（自動移除 cookie、formhash、token、Email）
> - 自動備份（可保留多份並個別還原）、備份匯出／匯入（覆蓋或合併）、診斷包預覽
> - 支援其他使用 dsu_amupper 簽到外掛的 Discuz! 站點（逐站授權、多站點設定檔）
> - 選項頁日誌檢視、歷史管理、一鍵清除本機資料、測試通知與健康面板
> - 可調整簽到按鈕選擇器／外掛路徑、每週任務 ID 自動偵測、近 90 天熱力圖
> - 可選 Cookie 權限：僅在您點擊授權後讀取登入 cookie
> - 主題切換（跟隨系統／淺色／深色）、popup 即時同步與無障礙支援
> - 多語系介面：繁體中文、English、简体中文、日本語
>
> 隱私：不收集、不上傳任何個人資料；設定與紀錄僅儲存在您的瀏覽器本機。

### 權限用途說明（審查用）

| 權限                                     | 說明                                                                                                           |
| ---------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| `storage`                                | 儲存使用者設定、簽到狀態、日誌與歷史統計                                                                       |
| `alarms`                                 | 排定每日簽到與失敗重試時間                                                                                     |
| `notifications`                          | 顯示簽到結果通知                                                                                               |
| `cookies`（可選）                        | 由使用者於 popup／選項頁點擊授權後，檢查登入 cookie 是否存在以判斷登入狀態與觸發登入後補簽；內容不記錄、不上傳 |
| `scripting`                              | 在背景非作用中分頁中檢查簽到按鈕並點擊一次                                                                     |
| `contextMenus`                           | 提供右鍵選單（立即簽到／檢查狀態／開啟論壇）                                                                   |
| `https://apk.tw/*`                       | 與 APK.TW 論壇通訊以執行簽到與每週任務                                                                         |
| `optional_host_permissions: https://*/*` | 僅在您設定其他 Discuz! 站點並點擊「授予站點權限」時，針對該站點要求存取權限                                    |

### 遠端程式碼

未使用遠端程式碼。所有 JavaScript 皆包含在擴充功能套件中。

### 資料使用聲明（Developer Dashboard）

- 不收集使用者資料（No user data collected）。
- 僅在授予 `cookies` 權限後，於本機使用 `apk.tw`（或您設定的其他 Discuz! 站點）的必要 cookie 判斷登入狀態，不會傳送至第三方。
- 自訂站點網址僅儲存在 `chrome.storage.sync`，僅用於與該站點通訊。

### 送審檢查清單

- [ ] `manifest.json` 與 `package.json` 版本一致（`npm run version:check`）
- [ ] `npm run verify` 與 `npm run test:e2e` 通過
- [ ] 上傳 `dist/apk-tw-signin-extension-v<version>.zip`（Firefox 另上傳 `dist/apk-tw-signin-extension-firefox-v<version>.zip`）
- [ ] 商店圖示 128×128（`icons/icon128.png`）
- [ ] 至少 1 張截圖（1280×800 或 640×400）
- [ ] 隱私政策公開網址
- [ ] 填寫權限用途說明

## Microsoft Edge Add-ons

- 可直接使用相同的 MV3 zip 上架（Edge 原生支援 Chrome 擴充功能 API，包括 `chrome.*`、`action`、`alarms`、`scripting`、`notifications`、`cookies`）。
- 於 Microsoft Partner Center 建立新提交，上傳同一 zip，填寫與 Chrome 相同的說明與權限用途。
- 建議先以「載入解壓縮的擴充功能」在 Edge 手動驗證一輪（`edge://extensions/`）。

## Firefox（AMO）

已提供 Firefox MV3 事件頁打包：

```bash
npm run package:firefox
# → dist/firefox/（未壓縮載入目錄）
# → dist/apk-tw-signin-extension-firefox-v2.2.7.zip（AMO 上傳用）
```

- `scripts/build-firefox.mjs` 以 esbuild 將 `background.js` + `lib/*` 打包為 `background.bundle.js`，並以 `scripts/firefox-manifest.mjs` 轉換 manifest：`background: { scripts: ["background.bundle.js"] }`、移除內容腳本 `world`、加入 `browser_specific_settings.gecko`（id、`strict_min_version: "142.0"`、`data_collection_permissions.required: ["none"]`）。
- 擴充功能程式碼使用 `globalThis.browser ?? globalThis.chrome`，通知清除與右鍵選單清除已改為 Promise 風格以同時相容 Chrome 與 Firefox。
- 上架文案、權限用途與送審資料見 [FIREFOX_AMO.md](FIREFOX_AMO.md)。
- `npx --yes web-ext lint --source-dir dist/firefox --output text` 已通過（0 errors / 0 warnings）。
- 目前環境未安裝 Firefox，尚待於 Firefox 142+ 手動驗證 alarm、隱藏分頁點擊與 optional host permission 流程。

## 版本更新說明（商店「新增功能」欄位用）

### 2.2.7

> 自動登入修正：新增 Cloudflare 驗證框載入失敗偵測與自動重試（最多 3 次），失敗會寫入日誌並提示檢查廣告阻擋器是否擋住 challenges.cloudflare.com；登入頁改由頁面常駐腳本填表、勾選自動登錄，並在驗證通過後自動送出。

### 2.2.6

> 修正自動登入啟動時序（先寫入啟動狀態再開分頁）與頁面腳本輪詢等待；自動登入流程寫入一般日誌，選項頁按下「立即自動登入」後立即顯示進度訊息。

### 2.2.5

> 自動登入改由登入頁專屬內容腳本處理（填表、每 300ms 確認自動登錄已勾選、等待 Cloudflare Turnstile token 後送出），不再受背景 service worker 暫停影響。

### 2.2.4

> 選項頁按「立即自動登入」時會先自動儲存帳密；缺少帳密或權限時會明確提示並寫入日誌。

### 2.2.3

> 修正殘留舊 cookie 時自動登入直接結束、不填表也不送出的問題。

### 2.2.2

> 延長自動登入等待 Turnstile 時間至 120 秒，改用真實點擊勾選「自動登錄」，並加入表單狀態除錯日誌。

### 2.2.1

> 強制勾選「自動登錄（cookietime）」，Turnstile 完成後自動送出登入表單。

### 2.2.0

> 新增「輔助式自動登入」：選項頁儲存帳密（僅存本機、不同步、不進備份與診斷包），自動開啟登入頁填表並在完成 Cloudflare 人機驗證後送出。

## 發佈流程

1. 更新 `CHANGELOG.md` 並同步 `manifest.json` / `package.json` 版本（`npm run version:check`）。
2. 提交變更後建立並推送標籤：`git tag v2.2.7 && git push origin v2.2.7`。
3. `.github/workflows/release.yml` 會驗證、打包（Chrome 與 Firefox）並建立 GitHub Release 附件；Release 內文由 `npm run release:notes <version>`（`scripts/release-notes.mjs`）從 `CHANGELOG.md` 對應版本區段產生。
4. 從 Release 下載 zip 上傳至 Chrome Web Store / Edge Partner Center / AMO，並把上方「版本更新說明」貼到商店的更新說明欄位。
