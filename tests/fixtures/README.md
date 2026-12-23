# 實站 fixtures（F22）

此目錄用於存放**已去識別化**的 apk.tw／Discuz! 實站擷取樣本。請勿提交原始 HAR、Cookie、formhash、帳密或個資；處理方式見 [docs/REAL_SITE_FIXTURES.md](../../docs/REAL_SITE_FIXTURES.md)。

建議檔名：

- `forum_unsigned.html`：未簽到的 `forum.php`
- `forum_signed.html`：已簽到的 `forum.php`
- `forum_login.html`：未登入／登入頁
- `plugin_success.json|html|xml`：簽到成功回應
- `plugin_already.json|html|xml`：已簽到回應
- `plugin_error.json|html|xml`：簽到錯誤回應
- `weekly_view_available.html`：可領取任務頁
- `weekly_view_claimed.html`：已領取任務頁

放入檔案後執行 `node --test tests/fixtures.test.js`，測試會自動載入並用 `lib/parser.js` 驗證分類結果。
