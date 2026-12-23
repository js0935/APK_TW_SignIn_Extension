import test from 'node:test';
import assert from 'node:assert/strict';
import { sanitizeFixtureText } from '../lib/fixture-sanitizer.js';
import { classifySignInResponse, classifyWeeklyTaskView, probeSignInHtml } from '../lib/parser.js';

test('sanitizeFixtureText sanitizes HTML inputs and URL query params while keeping structure', () => {
  const html = `<!doctype html><html><body>
    <form>
      <input type="hidden" name="formhash" value="abc123def456">
      <input type="hidden" name="uid" value="98765">
    </form>
    <a id="my_amupper" class="amupper" href="/home.php?mod=task&do=apply&id=7&formhash=abc123def456">簽到</a>
    <a href="https://apk.tw/home.php?mod=task&do=view&id=7&formhash=secretvalue">任務</a>
    <script>var token = "secret"; var email = "user@example.com";</script>
    <div>Cookie: YQ5D_2132_auth=abcdef1234567890; saltkey=xyz</div>
  </body></html>`;
  const sanitized = sanitizeFixtureText(html, { contentType: 'html' });
  assert.ok(!sanitized.includes('abc123def456'));
  assert.ok(!sanitized.includes('secretvalue'));
  assert.ok(!sanitized.includes('98765'));
  assert.ok(!sanitized.includes('user@example.com'));
  assert.ok(!sanitized.includes('abcdef1234567890'));
  assert.ok(sanitized.includes('name="formhash" value="REDACTED"'));
  assert.ok(sanitized.includes('do=apply&id=7&formhash=REDACTED'));
  assert.ok(sanitized.includes('do=view&id=7&formhash=REDACTED'));
  assert.ok(sanitized.includes('/* redacted */'));
  assert.equal(probeSignInHtml(sanitized), 'not_signed');
});

test('sanitizeFixtureText sanitizes JSON/HAR cookies, headers and tokens', () => {
  const har = {
    log: {
      entries: [
        {
          request: {
            url: 'https://apk.tw/plugin.php?id=dsu_amupper:pper&formhash=abc123&cookie=xyz',
            headers: [
              { name: 'Cookie', value: 'YQ5D_2132_auth=secret; YQ5D_2132_saltkey=xyz' },
              { name: 'User-Agent', value: 'Mozilla/5.0' },
              { name: 'Accept', value: 'application/json' }
            ]
          },
          response: {
            content: {
              text: '{"message":"簽到成功","token":"shorttoken","formhash":"abc123def456","email":"a@b.com"}'
            }
          }
        }
      ]
    }
  };
  const sanitized = JSON.parse(sanitizeFixtureText(JSON.stringify(har), { contentType: 'json' }));
  const text = JSON.stringify(sanitized);
  assert.ok(!text.includes('YQ5D_2132_auth'));
  assert.ok(!text.includes('secret'));
  assert.ok(!text.includes('abc123def456'));
  assert.ok(!text.includes('shorttoken'));
  assert.ok(!text.includes('a@b.com'));
  assert.ok(text.includes('id=dsu_amupper:pper'));
  const headers = sanitized.log.entries[0].request.headers;
  assert.equal(headers[0].value, 'REDACTED');
  assert.equal(headers[1].value, 'REDACTED');
  assert.equal(headers[2].value, 'application/json');
});

test('sanitizeFixtureText preserves parser classification for plugin responses', () => {
  const plugin = JSON.stringify({ message: '簽到成功', formhash: 'abc123def456', email: 'a@b.com' });
  const sanitized = sanitizeFixtureText(plugin, { contentType: 'json' });
  assert.ok(!sanitized.includes('abc123def456'));
  assert.ok(!sanitized.includes('a@b.com'));
  assert.equal(classifySignInResponse(sanitized).status, 'success');

  const view =
    '<html><body><a href="home.php?mod=task&amp;do=apply&amp;id=7&amp;formhash=abc123def456">申請</a></body></html>';
  const sanitizedView = sanitizeFixtureText(view, { contentType: 'html' });
  assert.ok(!sanitizedView.includes('abc123def456'));
  assert.equal(classifyWeeklyTaskView(sanitizedView, '7').status, 'available');
});

test('sanitizeFixtureText handles plain text and malformed JSON', () => {
  const raw = 'GET /plugin.php?formhash=abc123&id=7 Cookie: auth=secret user@example.com';
  const sanitized = sanitizeFixtureText(raw, { contentType: 'text' });
  assert.ok(!sanitized.includes('abc123'));
  assert.ok(!sanitized.includes('secret'));
  assert.ok(!sanitized.includes('user@example.com'));
  assert.ok(sanitized.includes('id=7'));
  assert.equal(
    sanitizeFixtureText('{not json formhash=abc', { contentType: 'json' }),
    '{not json formhash=REDACTED'
  );
});
