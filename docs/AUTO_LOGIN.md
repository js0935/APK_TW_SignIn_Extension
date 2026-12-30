# REA 解析與自動登入（v2.2.0）

本文件記錄以 REA 6.8.0 解析 `https://apk.tw/` 登入流程的結果，以及擴充功能內「自動登入」的實作方式與限制。

## REA 擷取資料（D:\Work\APK）

- `scenario_root.json`、`apk_root_evidence.json`：首頁導向 `https://apk.tw/forum.php` 的 DOM／網路擷取
- `scenario_login.json`、`apk_login_evidence.json`：登入頁 DOM／網路擷取
- `login_dom.html`：登入頁 DOM
- `login_analysis.json`：表單、欄位與網路請求摘要
- `extract_login.mjs`：解析 evidence JSON 的輔助腳本

## 登入頁解析結果

- 登入頁：`https://apk.tw/member.php?mod=logging&action=login`
- 表單：`form[name="login"]` / `form[id^="loginform_"]`
- Action：`member.php?mod=logging&action=login&loginsubmit=yes&loginhash=<LOGINHASH>`
- 欄位：
  - `formhash`、`referer`（hidden）
  - `username`、`password`
  - `questionid`（安全提問 0–7）、`answer`
  - `seccodehash`、`seccodemodid`、`seccodeverify`（驗證碼區塊）
  - `cf-turnstile-response`（Cloudflare Turnstile 人機驗證 token）
  - `cookietime`（自動登錄，value `2592000`）
  - submit：`button[name="loginsubmit"]`
- 頁面載入 Cloudflare Turnstile widget（`challenges.cloudflare.com`），要求完成人機驗證後 5 分鐘內送出；因此**無法只靠表單解析在 headless 背景完成全自動登入**。

## 擴充功能實作

1. 選項頁「自動登入」可設定帳號、密碼、安全提問與答案、是否自動登錄。
2. 帳密只儲存在 `chrome.storage.local` 的 `apk_tw_login_credentials`，**不同步、不匯出備份、不進入診斷包**；可隨時清除。
3. 「立即自動登入」會：
   - 檢查 Cookie／站點權限與已儲存的帳密
   - 先寫入 15 分鐘有效的啟動狀態 `apk_tw_auto_login_armed`（含本次送出次數，上限 3 次），再開啟可見的登入分頁
   - 登入頁載入時，專屬 content script `login-autofill.js`（匹配 `https://apk.tw/member.php*`）接手處理，啟動時每 500ms 輪詢啟動狀態（最多 30 秒）：
     - 填入 `username`、`password`、`questionid`、`answer`
     - **每 300ms 確認 `cookietime`（自動登錄）已勾選**，未勾選就 `click()`
     - 偵測 `cf-turnstile-response` token；若無 Turnstile 或 token 已就緒，點擊 `loginsubmit`
     - 若頁面出現圖形驗證碼 `seccodeverify` 且未填，暫停送出等待使用者手動輸入
     - 狀態回報給 background 並寫入 Debug 日誌（`category: "login"`，訊息前綴 `[page]`）
   - background 每秒檢查登入 cookie 與分頁 URL（最多 150 秒）；登入成功才清除啟動狀態
   - 背景等待結束仍會保留啟動狀態與分頁，`login-autofill.js` 會持續等到 Turnstile 完成並自動送出（最長 15 分鐘）
   - content script 不依賴 service worker 存活，因此人機驗證需要較長時間也不會中斷
4. 登入成功後，既有的 cookie 監聽與登入後自動補簽流程會接手執行簽到。

## REA 再解析：為什麼「按了登入也沒用」

以 REA 6.8.0 `capture-browser-scenario` 重跑登入頁（填帳密 → 勾 `cookietime` → 點 `button[name="loginsubmit"]` → 等 8 秒），證據存於 `D:\Work\APK\login_click_evidence.json`，分析結果為 `login_click_analysis.json`、`login_click_transactions.json`、`login_click_dom.html`。

實測結果：

- 表單 `onsubmit`：`pwdclear = 1;ajaxpost('loginform_<HASH>', 'returnmessage_<HASH>', 'returnmessage_<HASH>', 'onerror');return false;`
  → 登入不是普通 POST 導向，而是由 `ajaxpost()`（`data/cache/common.js`）用 XHR 送出，網址會多帶 `inajax=1`
- 實際請求：`POST /member.php?mod=logging&action=login&loginsubmit=yes&loginhash=<HASH>&inajax=1` → `200`
- 請求內容：`formhash=...&username=...&password=...&seccodehash=<HASH>&seccodeverify=&cf-turnstile-response=&cookietime=2592000`（token 為空）
- 回應內容：`<![CDATA[抱歉，驗證碼填寫錯誤<script>errorhandle_('抱歉，驗證碼填寫錯誤', {})</script>]]>`
- 頁面同時出現紅字：`驗證框載入失敗，可能被廣告阻擋器、DNS 或網路擋住 challenges.cloudflare.com…`（headless 下 Turnstile widget 沒載入）

結論：

1. 按鈕本身沒問題，Discuz 真的會送 XHR；但 **`cf-turnstile-response` 為空時一定被拒**，只會彈出「抱歉，驗證碼填寫錯誤」，不會導向也不會登入。
2. 所以 `login-autofill.js` 必須等 token 有值才送出；若 Turnstile widget 載入失敗（廣告阻擋器／DNS／網路擋住 `challenges.cloudflare.com`），token 永遠是空字串，擴充功能就會一直等 → 看起來像「不會按登入」。
3. v2.2.7 起：偵測到 `#cf_turnstile_<HASH>_msg` 有錯誤訊息或 `window.__cfTurnstileFail` 時，會回報 `turnstile_failed`、寫入一般日誌，並自動點該訊息內的「重新驗證」連結重試（最多 3 次、間隔 15 秒）。

## 限制

- Cloudflare Turnstile 仍需真人完成（或由非 headless 瀏覽器自動通過）；擴充功能不會嘗試繞過人機驗證。
- 若帳號啟用安全提問但未填答案、或需要 Email／2FA 驗證，仍需手動完成。
- 登入頁改版時需重新用 REA 擷取並更新選擇器與欄位。
