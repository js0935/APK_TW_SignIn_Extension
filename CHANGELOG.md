# Changelog

所有重要變更都記錄於此檔案。格式參考 [Keep a Changelog](https://keepachangelog.com/zh-TW/1.1.0/)，
版本號遵循 [Semantic Versioning](https://semver.org/lang/zh-TW/)。

## [2.2.7] - 2026-12-31

### Fixed

- 依 REA 6.8.0 重新擷取登入頁後確認：登入表單是 `onsubmit="...ajaxpost(...);return false;"` 的 AJAX 送出，`cf-turnstile-response` 為空時伺服器只回「抱歉，驗證碼填寫錯誤」，因此自動登入必須等 token 就緒才送出。
- `login-autofill.js` 新增 Cloudflare 驗證框失敗偵測：讀取 `#cf_turnstile_<HASH>_msg` 訊息與 `window.__cfTurnstileFail`，偵測到載入失敗時
  - 回報 `turnstile_failed` 事件（含錯誤文字）到 Debug 日誌
  - 自動點擊訊息內的「重新驗證」連結重試（最多 3 次、每次間隔 15 秒）
- `background.js` 收到 `turnstile_failed` 時寫入一般日誌（每個自動登入回合只記一次）：`自動登入：Cloudflare 驗證框載入失敗（請檢查廣告阻擋器或網路是否擋住 challenges.cloudflare.com）`。
- 逾時訊息補充提示：若驗證框一直沒出現，檢查廣告阻擋器是否擋住 `challenges.cloudflare.com`，或改用無痕視窗登入。
- 新增單元測試：`turnstile load failure is logged once per armed auto login attempt`。

## [2.2.6] - 2026-12-31

### Fixed

- 修正自動登入的啟動競態：background 改為**先寫入啟動狀態再開啟登入分頁**，且 `login-autofill.js` 啟動時會每 500ms 輪詢啟動狀態（最多 30 秒），不再因為 service worker 尚未寫入狀態而靜默結束（先前完全沒有 `[page]` 日誌就是這個情況）。
- 自動登入流程也會寫入一般日誌，即使沒開 Debug 模式也能看出是否執行過：`自動登入：已開啟登入分頁…`、`自動登入：已送出登入表單`、`自動登入成功`、`自動登入失敗: 尚未儲存帳號密碼／缺少 Cookie 或站點權限`。
- 選項頁按下「立即自動登入」後立刻顯示「已開啟登入分頁，等待 Cloudflare 人機驗證後會自動勾選自動登錄並送出」，不必等 150 秒才知道已開始。
- 新增 E2E 測試（`tests/e2e/extension.spec.js`）：以模擬登入頁（`cf-turnstile-response` 延遲 2.5 秒才出現）驗證 content script 會填入帳密、勾選 `cookietime`（POST 內容為 `cookietime=2592000`）、等待 token 後送出並完成登入，同時確認 `[page]` 與「自動登入成功」日誌。

## [2.2.5] - 2026-12-31

### Fixed

- 自動登入改由登入頁專屬 content script（`login-autofill.js`，匹配 `https://apk.tw/member.php*`）負責，不再依賴 background service worker 每秒注入腳本，因此 Cloudflare Turnstile 需要較長時間時仍會持續等待並自動處理：
  - 每 300ms 確認「自動登錄（`cookietime`）」已勾選（未勾選就 `click()`）
  - 持續補填帳號、密碼、安全提問與答案
  - 偵測到 `cf-turnstile-response` token 後自動點擊 `loginsubmit`
  - 若頁面需要圖形驗證碼（`seccodeverify`）且尚未輸入，會暫停送出並等待使用者手動填寫
- 新增自動登入啟動狀態 `apk_tw_auto_login_armed`（15 分鐘後失效，內含本次送出次數，上限 3 次避免登入失敗無限重送）。
- 新增 actions `getAutoLoginArmedState`、`reportAutoLoginState`；頁面 helper 的狀態會寫入 Debug 日誌（`category: "login"`，訊息前綴 `[page]`）。
- 清除登入資料或清除所有本機資料時會一併移除自動登入狀態；該狀態不會進入備份、匯出資料或診斷包。

## [2.2.4] - 2026-12-31

### Fixed

- 選項頁按「立即自動登入」時，若帳號與密碼欄位有輸入但尚未按「儲存登入資料」，會先自動儲存再執行自動登入；若未輸入且尚未儲存，會明確提示「請先輸入帳號與密碼並儲存登入資料」，不再無提示地停住。
- `autoLogin` 缺少帳密或權限時會寫入 Debug 日誌（`category: "login"`），方便從診斷包判斷是否根本未進入填表流程。
- 修正診斷包中沒有 `login` 日誌時無法分辨是「未儲存帳密」或「自動登入未執行」的問題。

## [2.2.3] - 2026-12-31

### Fixed

- 修正自動登入在「已有舊 cookie 但實際仍在登入頁」時直接回傳已登入、不填表／不勾自動登錄／不按登入的問題：
  - 不再於開啟登入頁前只憑 cookie 存在就提前結束。
  - 迴圈中改用 `tabs.get` 檢查目前分頁 URL；若仍在 `member.php?mod=logging` 登入頁，即使 cookie 存在也繼續填表、勾選 `cookietime` 與送出。
  - 若登入頁已自動導向 `forum.php` 且 cookie 存在才視為已登入。
- Debug 日誌新增「等待登入表單」「注入登入腳本失敗」與目前分頁 URL，便於判斷是頁面未載入、腳本注入失敗或表單選擇器不符。

## [2.2.2] - 2026-12-31

### Fixed

- 自動登入等待 Cloudflare Turnstile 時間延長為最多 120 秒，背景每秒重新檢查並填表；token 出現後自動送出，不再 12 秒後就停止等待。
- 「自動登錄（cookietime）」改用 `checkbox.click()` 勾選（原本只設定 property），並在每次重新檢查時確認已勾選；watcher 與背景送出都加上 `apkTwAutoLoginSubmitted` 防止重複送出。
- Debug 日誌新增自動登入表單狀態（`checkbox`、`turnstile`、`token`、`submitted`），方便診斷停在登入頁的原因。

## [2.2.1] - 2026-12-31

### Fixed

- 自動登入現在會**強制勾選「自動登錄（cookietime）」**，避免登入後 session 未保存。
- 修正自動登入停在登入頁等待 Cloudflare Turnstile 後不再送出的問題：填表時注入 watcher，當 `cf-turnstile-response` token 出現時會自動勾選自動登錄並點擊 `loginsubmit`；背景等待超時後回傳 `needsManualAction`（保留分頁與 watcher），使用者完成驗證後會自動送出表單，登入 cookie 再由既有流程觸發簽到。

## [2.2.0] - 2026-12-31

### Added

- 自動登入（依 REA 解析 apk.tw 登入頁）：選項頁新增帳號／密碼／安全提問／答案／自動登錄設定，新增 actions `saveLoginCredentials`、`getLoginCredentialStatus`、`clearLoginCredentials`、`autoLogin`。
- 自動登入流程會開啟可見登入分頁，填入 `username`、`password`、`questionid`、`answer`、`cookietime`，偵測 `cf-turnstile-response` 後送出 `loginsubmit`；若 Cloudflare Turnstile 尚未完成，回傳 `needsManualAction` 並保留分頁讓使用者完成驗證。
- 帳密僅存於 `chrome.storage.local` 的 `apk_tw_login_credentials`，不同步、不匯出備份、不進診斷包；清除所有本機資料會一併清除，並提供獨立「清除登入資料」按鈕。
- 新增 `docs/AUTO_LOGIN.md`：記錄 REA 擷取結果（登入頁表單、欄位、Cloudflare Turnstile 限制）與自動登入實作說明。
- 四語系新增自動登入相關文案。

### Changed

- 版本升為 `2.2.0`；README、STORE_LISTING、FIREFOX_AMO 同步更新版本與功能說明。

### Blocked / Limitations

- Cloudflare Turnstile 人機驗證仍需在可見分頁手動完成（或由非 headless 瀏覽器通過），擴充功能不繞過人機驗證。

## [2.1.7] - 2026-12-31

### Fixed

- 修正 GitHub Actions CI／Release 在 Node.js 20 的 Unit tests 失敗：`node --test "tests/*.test.js"` 的 glob 寫法在 Node 20 不支援，改為在 `package.json` 明確列出所有測試檔；本機以 Node 20.20.2 驗證通過。此修正讓 Release workflow 能完成並建立 GitHub Release 與下載附件。
- 修正 Linux CI E2E：改用 Playwright `channel: 'chromium'` 的 headless 模式載入擴充功能。

## [2.1.6] - 2026-12-30

### Fixed

- 修正「狀態檢查也顯示已領取但實際未領取」：
  - `classifyWeeklyTaskView` 不再以裸「已完成」判定已領取，避免任務頁側欄／其他任務列表的「已完成任務」造成誤判；改為要求「已領取／任務完成／任務…已完成／已經完成／已獲得／已領過」等明確文案。
  - `hasTaskActionLink` 支援單一任務頁省略 `id` 的 `do=apply`／`do=draw` 連結（例如 `home.php?mod=task&do=apply&formhash=...`），有操作連結時優先判定為可領取。
- 新增測試：側欄「已完成任務」不誤判、無 id 的申請／領取連結可辨識、其他任務 id 的連結不影響目前任務。

## [2.1.5] - 2026-12-30

### Added

- 選項頁「每週領取統計」新增「重設本週領取狀態」按鈕（`resetWeeklyClaimState` action），會清除 `apk_tw_weekly_claimed`、每週結果與重試狀態，下一次檢查或簽到即重新向網站確認；不會刪除每週歷史。
- 新增測試：重設本週領取狀態會清除已領取狀態、每週結果、每週重試狀態與鬧鐘，但保留每週歷史。

## [2.1.4] - 2026-12-30

### Fixed

- 修正「每週積分顯示已領取但實際未領取」：
  - `detectWeeklyTaskId` 改為優先檢查設定的 `weeklyTaskId`（預設 `7`）；只有設定 ID 無法辨識時才查任務列表，且只接受狀態為 `available` 的候選任務，不再把其他已領取任務（例如每日任務）誤認為每週積分並寫入已領取狀態。
- 新增測試：設定任務 ID 優先於其他已領取任務、其他已領取任務不會被當成每週獎勵。

## [2.1.3] - 2026-12-24

### Fixed

- 修正「已簽到後的每日驗證」在簽到端點回傳空內容／未知回應時誤判失敗並累積網站改版保護：
  - 已簽到狀態下 `fetchCheckSignIn({ recordSiteChange: false })` 不再記錄網站改版訊號；若端點回應 `unknown`，改以 `forum.php` 頁面狀態確認。
  - 頁面確認為已簽到或無法判定時，保留「今日已簽到」成功狀態，不再安排無意義重試；頁面明確顯示未簽到時才清除本地標記重新簽到。
  - 重試前檢查網站改版保護是否已觸發；已觸發時清除重試狀態與鬧鐘，不再於保護後重新排程重試。
  - 手動「解除網站改版保護」時同步清除殘留的重試狀態、每週重試狀態與鬧鐘。
- Debug 日誌新增 `verify-existing` 記錄（含 `probe`、`responseLength`、`responseSnippet`），可區分端點空回應與頁面狀態。

## [2.1.2] - 2026-12-23

### Fixed

- 修正簽到端點回傳空內容／無法辨識（`errorCode: "unknown"`、`簽到無結果`）時誤判失敗：`signInViaAPI` 會再探測 `forum.php`，若頁面已無簽到按鈕且具 `formhash` 或含已簽到標記，即視為「今日已簽到」並寫入成功。
- 修正 `probeSignInHtml` 將登出連結（`member.php?mod=logging&action=logout`）誤判為登入頁而回傳 `unknown`：登入頁偵測改為只匹配 `action=login` 或 `id="loginform"`。
- `signInViaTab` 的頁面檢查新增已簽到文字與 disabled／隱藏按鈕偵測，已簽到時不再重複點擊。
- 簽到端點明確回傳「已簽到／已經簽到／重複簽到」等訊息時優先判定為已簽到，不再被「請勿重複」之類的頻率限制規則搶先判成失敗。
- Debug 日誌與失敗結果新增 `responseLength`、`responseSnippet`（去識別化）與 `verifiedBy`，便於後續診斷空回應問題。

## [2.1.1] - 2026-12-23

### Fixed

- 修正「實際已簽到但工具顯示未簽到／上次失敗」：
  - `probeSignInHtml` 會辨識按鈕文字「已簽到」、`disabled`／`aria-disabled`／隱藏按鈕，以及頁面中的「今日已簽到」等已簽到標記。
  - 簽到後驗證遇到頁面仍留有舊簽到按鈕時，會再向簽到端點確認；端點確認成功／已簽到即視為成功（`verifiedBy: "endpoint"`）。
  - `checkSignInStatus` 在本地已記錄今日已簽到、但頁面仍偵測到按鈕時，保留「已簽到」顯示並標示狀態未驗證，不再直接顯示未簽到。

## [2.1.0] - 2026-12-23

### Added

- 選項頁資料管理：簽到日誌檢視（全部／成功／失敗＋關鍵字搜尋）、歷史記錄列表與單筆刪除、每週歷史列表與單筆刪除、清除日誌／歷史／每週歷史／自動備份、重設設定、清除所有本機資料。
- 多份自動備份：保留最近 N 份（設定 `autoBackupRetentionCount`，預設 3，1–10），備份列表可個別還原或刪除；相容舊版單一 `apk_tw_auto_backup` 快照並自動遷移。
- 系統健康面板：選項頁顯示 Cookie 權限、站點權限、目前站點、擴充功能版本，提供「發送測試通知」「重新檢查權限」「重新排程鬧鐘」按鈕；新增 `testNotification`、`rescheduleAlarms` actions。
- 診斷包預覽：選項頁可先預覽去識別化 JSON 再複製或下載。
- Debug 日誌增強：分類篩選、關鍵字搜尋、匯出 JSON、可設定保留時數（`debugLogRetentionHours`，0–720 小時，0 表示不自動清除）。
- 每週任務 ID 自動偵測：`weeklyTaskAutoDetect`（預設開啟）從任務列表頁與 `do=view/apply/draw` 連結找出可領取的任務 ID，失敗時 fallback 至 `weeklyTaskId`；新增 `extractWeeklyTaskIds()`。
- 站點設定檔（多站點）：可新增／切換／刪除多個 Discuz! 站點設定檔，各站點保留獨立簽到狀態、歷史、每週歷史、重試與頁面訊號資料；切換站點時透過 `apk_tw_site_data` 快照切換，備份檔同步包含站點資料。
- 可設定的簽到外掛：新增 `signInButtonSelector`（預設 `#my_amupper`）與 `signInPluginPath`（預設 `/plugin.php?id=dsu_amupper:pper&infloat=1&ajax=1&formhash={formhash}`），支援不同簽到按鈕與外掛路徑；`probeSignInHtml` 支援自訂 selector。
- 近 90 天簽到熱力圖與摘要（`buildHistoryHeatmap`）。
- 週末略過自動簽到（`skipWeekends`）：自動排程、啟動補簽與非手動觸發在週末略過，排程自動順延至週一。
- F22 fixture 測試骨架：`tests/fixtures.test.js` 與 `tests/fixtures/README.md`；放入去識別化實站樣本後自動驗證解析結果（目前無樣本時略過）。
- CI 新增 `npm run lint:firefox`（`web-ext lint`）檢查 Firefox 套件。

### Changed

- `exportData`／`importData` 加入 `siteData`，備份可保留多站點歷史與狀態；匯入支援覆蓋或合併。
- `settings` 新增 `siteProfiles` 正規化，`saveSettings` 驗證 `signInButtonSelector`／`signInPluginPath`。
- 選項頁與 popup 預設設定同步新增 `skipWeekends`、`autoBackupRetentionCount`、`debugLogRetentionHours`、`signInButtonSelector`、`signInPluginPath`。
- 選項頁歷史月曆下方新增歷史列表與熱力圖；Debug 日誌與簽到日誌分開呈現。
- 四語系（`zh_TW`、`en`、`zh_CN`、`ja`）同步新增所有新文案，並維持 placeholder 一致性測試。

### Fixed

- 修正右鍵選單重複 id 的 `Unchecked runtime.lastError: Cannot create item with duplicate id apk-tw-manual-signin`：序列化選單與站點整合佇列，並於 Chrome callback 讀取 `runtime.lastError`、Firefox 以 Promise catch 處理。
- 修正缺少權限時右鍵「檢查狀態」誤顯示未登入，改為顯示權限提示。

### Blocked

- F22 實站 fixtures 仍需使用者提供去識別化樣本；已提供 `tests/fixtures.test.js` 骨架與 `npm run sanitize:fixture` 工具。

## [2.0.0] - 2026-12-23

### Added

- Playwright E2E 測試（`tests/e2e/`、`npm run test:e2e`）：以本機 HTTPS mock Discuz! 站點（`--host-resolver-rules` 將 `apk.tw` 導向本機）載入真實擴充功能，涵蓋可選 Cookie 權限授予、簽到、每週任務領取、選項頁月曆／統計、CSV 與診斷包下載，以及自訂站點網址驗證。
- 支援其他 Discuz! 站點：新增 `siteBaseUrl` 設定（預設 `https://apk.tw`），可於選項頁填寫使用 `dsu_amupper` 簽到外掛的站點網址；自訂站點以 `optional_host_permissions` 逐站授權，背景自動註冊內容腳本、右鍵選單與 cookie 監聽，變更站點時重設當日簽到／每週領取狀態。
- `lib/site.js`：站點網址正規化、來源／網域比對與權限 pattern 純函式與測試。
- F22 樣本去識別化工具：`lib/fixture-sanitizer.js`、`scripts/sanitize-fixture.mjs`（`npm run sanitize:fixture`）與測試；可處理 HTML input／URL query、JSON／HAR Cookie header、Email、長 hex token 與 inline script，保留頁面結構與 `mod`／`do`／`id` 等參數供解析器測試。
- Firefox MV3 打包（`npm run package:firefox`）：以 esbuild 將 `background.js` 與 `lib/` 打包為 `background.bundle.js` 事件頁腳本，產生 `dist/firefox/` 與 `dist/apk-tw-signin-extension-firefox-v<version>.zip`；manifest 加入 `browser_specific_settings.gecko`（含 `data_collection_permissions.required: ["none"]`）。
- AMO 上架資料 `docs/FIREFOX_AMO.md` 與實站 fixtures 收集說明 `docs/REAL_SITE_FIXTURES.md`。

### Changed

- `cookies` 權限改為 `optional_permissions`：未授予時 popup／選項頁顯示權限提示與「授予 Cookie 權限」按鈕，簽到與每週任務回傳 `cookie_permission_required` 而不誤判為未登入；授予後背景自動掛載 cookie 監聽。
- 背景與內容腳本改用 `globalThis.browser ?? globalThis.chrome`，並將通知清除、右鍵選單清除改為 Promise 風格，以相容 Chrome 與 Firefox。
- `manifest.json` 的 CSP `connect-src` 放寬為 `https:` 以支援自訂站點（實際請求仍受 host permissions 限制）。
- popup「打開 APK.TW」與選項頁開啟論壇改由背景依 `siteBaseUrl` 開啟；診斷包保留 `cookiePermissionGranted`／`sitePermissionGranted` 等非敏感權限欄位。
- 建置腳本抽出共用 `scripts/zip.mjs`；CI 新增 E2E 與 Firefox 打包步驟。
- 選項頁狀態摘要新增目前站點，並在背景儲存變更時同步更新設定表單；右鍵「檢查狀態」在缺少權限時改為顯示權限提示。
- Firefox `strict_min_version` 設為 `142.0`（符合 AMO `data_collection_permissions` 要求），`web-ext lint` 為 0 errors / 0 warnings。

### Blocked

- F22 實站 fixtures 固化：需要已登入 apk.tw 的 CDP 分頁或去識別化 HTML／HAR 樣本，尚未提供；目前仍以既有防禦性解析規則與合成 fixtures 測試，收集流程見 `docs/REAL_SITE_FIXTURES.md`。

## [1.6.0] - 2026-12-23

### Added

- 獨立選項頁（`options.html` / `options.js`）：集中管理所有設定、狀態摘要、備份與匯入、診斷工具，popup 新增「開啟完整設定」按鈕。
- 簽到歷史月曆與月報：以週一為首的月曆檢視每日簽到狀態（含觸發來源提示），統計當月簽到天數、統計天數、未簽到天數與簽到率（當月僅計已過天數）。
- 每週領取統計：累計領取週數、目前與最佳連續週數、本月領取次數、最近領取週次，以及最近 8 週領取狀態。
- CSV 匯出：完整簽到歷史、單月月曆（每日簽到狀態）與每週領取歷史，含 UTF-8 BOM 方便試算表開啟。
- Debug 模式與除錯日誌：開啟後記錄簽到、重試、每週任務、頁面訊號與日誌事件（最多 200 筆，自動去除敏感資訊），可於選項頁檢視、重新整理與清除。
- 去識別化診斷包：整合診斷資訊、一般日誌與除錯日誌，遞迴移除 cookie、formhash、token、密碼、Email、長 token 與 URL query 等敏感資料；popup 的「複製診斷」與選項頁的複製／下載皆使用此格式（`kind: apk-tw-diagnostics-bundle`）。
- 新增語系：簡體中文（`zh_CN`）與日文（`ja`），涵蓋所有既有與新功能文案。

### Changed

- `getStats` 回傳值新增 `weekly` 每週統計；新增 `getHistory`、`getWeeklyStats`、`getDebugLogs`、`clearDebugLogs`、`exportDiagnosticsBundle` 訊息 action。
- `getDiagnostics` 新增 `debugMode` 與 `debugLogCount` 欄位。
- 診斷文字去識別化統一改用 `lib/diagnostics.js` 的 `redactText`，網站改版訊號樣本同步受惠。
- 打包與版本檢查納入 `options.html` / `options.js`；新增語系一致性測試（key、placeholder、HTML 與 script 使用的 i18n key）。

## [1.5.0] - 2026-12-23

### Added

- 網站改版偵測與保護：連續 3 次無法辨識簽到頁面（缺少 `formhash` 或回應不明）時暫停自動簽到與重試、於徽章與 popup 提示，並可於進階設定手動解除。
- 自適應重試：可啟用指數退避（每次延遲加倍，上限 240 分鐘，含最多 10% 抖動）與當日重試截止時間（預設 23:30），超過截止即停止重試。
- 每週任務獨立排程與重試：每週一可設定時間（預設 00:10）獨立嘗試領取；失敗時以獨立狀態與鬧鐘重試，不影響每日簽到流程。
- 通知按鈕（失敗／未簽到提醒提供「立即簽到」「開啟論壇」）與勿擾時段設定（預設 23:00–08:00，可關閉）。
- 資料保留設定：日誌保留筆數（10–500，預設 50）與歷史保留天數（30–1095，預設 180），儲存時自動套用。
- Schema 版本與遷移（schema 2）與每週自動備份快照，可手動「立即備份」或「還原備份」。
- 匯入合併模式：可選擇「覆蓋現有資料」或「合併現有資料」，日誌與歷史依時間去重合併；每週任務歷史一併匯出／匯入。
- 新 popup 狀態列（下次每週任務／下次每週任務重試／網站改版保護）與新進階設定 UI。

### Changed

- 簽到結果（`lastResult`）額外記錄 `errorCode`、`verified`、`notLoggedIn`、`manualActionRequired`。
- 重試與每週任務的診斷資訊、匯出格式（schema 2）與通知附加按鈕資料更完整。
- `saveSettings` 驗證所有時間設定（`HH:MM`），關閉自動簽到或每週任務時同步清除相關重試鬧鐘。

## [1.4.0] - 2026-12-23

### Added

- 排程時區選項：可選擇「使用台北時間（Asia/Taipei）」，跨時區也能對齊論壇換日。
- 簽到後二次驗證：簽到端點回報成功後，再以 `forum.php` 按鈕狀態確認，避免假成功。
- 結構化錯誤分類：未登入、驗證碼、安全提問、操作頻繁、伺服器異常、遭拒等，驗證碼與安全提問不自動重試。
- 未簽到提醒：可設定提醒時間，已登入且當日尚未簽到時發送通知（每日一次）。
- 鍵盤快捷鍵（`Alt+Shift+A` 開啟 popup、`Alt+Shift+S` 立即簽到）與擴充功能圖示/APK.TW 頁面右鍵選單。
- 主題切換（跟隨系統／淺色／深色）與 `prefers-reduced-motion` 支援。
- 內容腳本觸發範圍設定（所有 APK.TW 頁面／僅 `forum.php`）。
- popup 即時同步（監聽儲存變化自動更新狀態、統計與日誌）與日誌篩選（全部／成功／失敗＋關鍵字搜尋）。
- 狀態區顯示下次未簽到提醒時間。

## [1.3.0] - 2026-12-23

### Added

- 開發工具鏈：ESLint（flat config）、Prettier、Node 內建測試（`npm test`）、版本/Manifest 檢查與打包腳本。
- GitHub Actions CI（lint、test、版本檢查、格式檢查）與標籤發佈流程（自動產生 `dist/` zip 並建立 GitHub Release）。
- `LICENSE`（MIT）、`CONTRIBUTING.md`、`PRIVACY.md`、Issue/PR 模板、`docs/STORE_LISTING.md` 上架資料。

### Changed

- 版本號統一為 `1.3.0`（`manifest.json` 與 `package.json`）。
- 重寫 `README.md` 以完整對應實際功能、安裝方式、權限說明與開發流程。

## [1.2.0] - 2026-12-23

### Added

- 失敗自動重試（可設定間隔、每日上限），成功後自動清除重試排程。
- 登入後自動補簽：監聽 `apk.tw` 的登入 cookie 變化並觸發簽到。
- 工具列 badge 狀態（已簽到 / 未簽到 / 失敗 / 未登入 / 作業中）與滑鼠提示。
- 進階設定：重試開關/間隔/上限、隨機延遲、每週任務開關與任務 ID、瀏覽時自動補簽開關。
- 簽到統計（連續天數、本月、累計）、歷史記錄（180 天）、匯出/匯入 JSON 備份、一鍵複製診斷資訊。
- popup 深色模式、`focus-visible` 焦點樣式、`aria` 無障礙標記、操作進行中鎖定按鈕、跨語系（`zh_TW` / `en`）。

### Changed

- 內容腳本改為受設定控制且 10 分鐘節流，不再重複發送請求。
- 簽到狀態改為「已簽到 / 未簽到 / 無法判定 / 未登入」四態顯示：先顯示快取，再非同步驗證。
- 通知訊息支援語系切換，失敗與每週積分結果皆會通知；點擊通知可開啟 APK.TW。

## [1.1.0] - 2026-12-23

### Added

- 共用純函式模組：`lib/time.js`（Asia/Taipei 日期鍵、ISO-8601 週次）、`lib/schedule.js`（下次排程時間、時間驗證）、`lib/parser.js`（Discuz! 回應/頁面解析）、`lib/stats.js`（統計）。
- Node 內建測試（`tests/*.test.js`）覆蓋日期、ISO 週、排程、解析器與統計。
- 非破壞性的簽到狀態探測（`probeSignInState`），`checkSignInStatus` 不再只依賴本機快取。
- 重試與歷史記錄所需的儲存鍵、診斷資訊與資料匯入匯出。

### Changed

- 簽到流程統一由背景 service worker 執行：隱藏分頁（`active: false`）只點擊一次、記錄並清理殘留分頁、`AbortController` 逾時與有限重試。
- 每週任務領取改為解析 `view` 頁面的操作連結與 `apply`/`draw` 回應，帶上 `formhash` 並檢查 HTTP 狀態。
- 日誌格式、`lastSignInTime` 與「今日已簽到」狀態分離；日誌寫入改為 DOM 安全方式（移除 `innerHTML`）。
- 排程改用下一次觸發時間、只清除自己的 alarm、`runtime.onStartup` 補簽、`saveSettings` 驗證 `HH:MM`。
- 移除死碼與重複按鈕，日誌新增清除按鈕。

## [1.0.8] - 2026-12-23

### Fixed

- `manifest.json` 圖示改指向實際存在的 PNG（Chrome 不支援 SVG 圖示），移除多餘的 `activeTab` 權限。
- 修正內容腳本無法使用 `chrome.cookies` 導致簽到永遠失敗的問題：改由背景 service worker 統一檢查登入與執行簽到。
- 簽到鎖改為 `chrome.storage.local` 持久化鎖，service worker 重啟後仍可避免重複執行。
- 手動簽到/領取不再被「自動簽到已關閉」設定阻擋。
- 修正排程鬧鐘每次 service worker 喚醒都立即重複觸發的問題。
- 日期鍵與週次改以 `Asia/Taipei` 計算，修正 ISO 週年在年末年初的錯誤。
- 修正「今日已簽到」早退時跳過每週積分領取的問題。
- 所有背景請求加上逾時與重試。

[2.2.7]: https://github.com/js0935/APK_TW_SignIn_Extension/compare/v2.2.6...v2.2.7
[2.2.6]: https://github.com/js0935/APK_TW_SignIn_Extension/compare/v2.2.5...v2.2.6
[2.2.5]: https://github.com/js0935/APK_TW_SignIn_Extension/compare/v2.2.4...v2.2.5
[2.2.4]: https://github.com/js0935/APK_TW_SignIn_Extension/compare/v2.2.3...v2.2.4
[2.2.3]: https://github.com/js0935/APK_TW_SignIn_Extension/compare/v2.2.2...v2.2.3
[2.2.2]: https://github.com/js0935/APK_TW_SignIn_Extension/compare/v2.2.1...v2.2.2
[2.2.1]: https://github.com/js0935/APK_TW_SignIn_Extension/compare/v2.2.0...v2.2.1
[2.2.0]: https://github.com/js0935/APK_TW_SignIn_Extension/compare/v2.1.7...v2.2.0
[2.1.7]: https://github.com/js0935/APK_TW_SignIn_Extension/compare/v2.1.6...v2.1.7
[2.1.6]: https://github.com/js0935/APK_TW_SignIn_Extension/compare/v2.1.5...v2.1.6
[2.1.5]: https://github.com/js0935/APK_TW_SignIn_Extension/compare/v2.1.4...v2.1.5
[2.1.4]: https://github.com/js0935/APK_TW_SignIn_Extension/compare/v2.1.3...v2.1.4
[2.1.3]: https://github.com/js0935/APK_TW_SignIn_Extension/compare/v2.1.2...v2.1.3
[2.1.2]: https://github.com/js0935/APK_TW_SignIn_Extension/compare/v2.1.1...v2.1.2
[2.1.1]: https://github.com/js0935/APK_TW_SignIn_Extension/compare/v2.1.0...v2.1.1
[2.1.0]: https://github.com/js0935/APK_TW_SignIn_Extension/compare/v2.0.0...v2.1.0
[2.0.0]: https://github.com/js0935/APK_TW_SignIn_Extension/compare/v1.6.0...v2.0.0
[1.6.0]: https://github.com/js0935/APK_TW_SignIn_Extension/compare/v1.5.0...v1.6.0
[1.5.0]: https://github.com/js0935/APK_TW_SignIn_Extension/compare/v1.4.0...v1.5.0
[1.4.0]: https://github.com/js0935/APK_TW_SignIn_Extension/compare/v1.3.0...v1.4.0
[1.3.0]: https://github.com/js0935/APK_TW_SignIn_Extension/compare/v1.2.0...v1.3.0
[1.2.0]: https://github.com/js0935/APK_TW_SignIn_Extension/compare/v1.1.0...v1.2.0
[1.1.0]: https://github.com/js0935/APK_TW_SignIn_Extension/compare/v1.0.8...v1.1.0
[1.0.8]: https://github.com/js0935/APK_TW_SignIn_Extension/releases/tag/v1.0.8
