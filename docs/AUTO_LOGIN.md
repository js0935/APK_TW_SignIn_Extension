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
   - 檢查 Cookie／站點權限與是否已登入
   - 開啟可見的登入分頁
   - 注入腳本填入 `username`、`password`、`questionid`、`answer`，並**強制勾選 `cookietime`（自動登錄）**
   - 偵測 Cloudflare Turnstile token：若無 Turnstile 或 token 已就緒，點擊 `loginsubmit`
   - 若 Turnstile 尚未完成，會在頁面注入 watcher；當 `cf-turnstile-response` token 出現時自動勾選自動登錄並送出表單
   - 等待登入 cookie／登入狀態（最多 120 秒，每秒重新檢查表單與 token，並重新確認自動登錄已勾選）；若背景等待逾時，回傳 `needsManualAction` 並保留登入分頁與 watcher 讓使用者完成驗證
4. 登入成功後，既有的 cookie 監聽與登入後自動補簽流程會接手執行簽到。

## 限制

- Cloudflare Turnstile 仍需真人完成（或由非 headless 瀏覽器自動通過）；擴充功能不會嘗試繞過人機驗證。
- 若帳號啟用安全提問但未填答案、或需要 Email／2FA 驗證，仍需手動完成。
- 登入頁改版時需重新用 REA 擷取並更新選擇器與欄位。
