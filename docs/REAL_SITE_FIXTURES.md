# 實站 Fixtures 收集與去識別化（F22）

F22「實站 fixtures 固化」目前為 **Blocked**：需要使用者提供已登入 `apk.tw` 的 CDP 分頁或去識別化 HTML／HAR 樣本，才能在 `tests/` 固化真實頁面結構。目前解析器仍以既有防禦性規則與合成 fixtures 測試，未提交任何真實站點資料。

## 需要收集的樣本

請在已登入的瀏覽器中取得以下回應（HTML 或 JSON 皆可）：

1. `https://apk.tw/forum.php`
   - 未簽到狀態（頁面仍有 `#my_amupper` 或 `a.amupper` 簽到按鈕與 `formhash`）
   - 已簽到狀態（簽到按鈕消失、仍有 `formhash`）
   - 未登入／登入頁狀態（若可取得）
2. `https://apk.tw/plugin.php?id=dsu_amupper:pper&infloat=1&ajax=1&formhash=<FORMHASH>`
   - 簽到成功回應（JSON／XML／HTML 皆可）
   - 已簽到／重複簽到回應
   - 驗證碼或安全提問等錯誤回應（若遇過）
3. `https://apk.tw/home.php?mod=task&do=view&id=7`
   - 可領取狀態（含 `do=apply`／`do=draw` 連結）
   - 已領取／已完成狀態
   - 未登入狀態（若可取得）
4. `https://apk.tw/home.php?mod=task&do=apply&id=7&formhash=...` 與 `do=draw` 的成功／已領取／失敗回應

## 去識別化規則

提交前請務必移除或替換：

- `Cookie`、`Set-Cookie`、`formhash`、`auth`、`saltkey`、`uid`、`token`、`session` 等值
- 帳號名稱、Email、頭像網址、個人訊息、IP、瀏覽器 User-Agent
- URL 中的 query 參數（可保留 `id=dsu_amupper:pper`、`mod=task`、`do=view` 等結構欄位）
- HTML 中的 CSRF token、nonce、內嵌追蹤腳本

建議使用內建去識別化工具處理擷取檔（保留 URL 路徑與 `mod`／`do`／`id` 等結構參數，只替換敏感值）：

```bash
npm run sanitize:fixture -- raw-forum.html tests/fixtures/forum_unsigned.html --html
npm run sanitize:fixture -- raw-plugin.json tests/fixtures/plugin_success.json --json
node scripts/sanitize-fixture.mjs - --text < raw-response.txt > sanitized.txt
```

工具會處理 `formhash`／`auth`／`token` 等 query 與 input 值、`Cookie`／`Set-Cookie` header、Email、長 hex token、HAR header 的 `Cookie` 值與 inline script 內容；仍請人工檢查一次再提交。保留標籤結構、class/id、Discuz! 提示文字與回應包裝格式（JSON/XML/CDATA）。

## 建議存放位置與測試

將去識別化樣本放在 `tests/fixtures/`，例如：

```
tests/fixtures/forum_unsigned.html
tests/fixtures/forum_signed.html
tests/fixtures/plugin_success.json
tests/fixtures/weekly_view_available.html
tests/fixtures/weekly_view_claimed.html
tests/fixtures/weekly_apply.json
tests/fixtures/weekly_draw.json
```

新增 `tests/fixtures.test.js`，使用 `lib/parser.js` 的 `classifySignInResponse`、`probeSignInHtml`、`classifyWeeklyTaskView`、`classifyWeeklyActionResult` 對每個樣本斷言分類結果。請勿提交原始 HAR、cookie、帳密或任何可識別個人資料。
