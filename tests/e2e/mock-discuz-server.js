import https from 'node:https';
import selfsigned from 'selfsigned';

let certPromise = null;

function getCertificate() {
  if (!certPromise) {
    certPromise = selfsigned.generate([{ name: 'commonName', value: 'apk.tw' }], {
      days: 1,
      keySize: 2048,
      extensions: [
        {
          name: 'subjectAltName',
          altNames: [
            { type: 2, value: 'apk.tw' },
            { type: 2, value: '*.apk.tw' },
            { type: 2, value: 'example.com' },
            { type: 2, value: '*.example.com' }
          ]
        }
      ]
    });
  }
  return certPromise;
}

function htmlPage(body) {
  return `<!doctype html><html><head><meta charset="utf-8"><title>Mock Discuz</title></head><body>${body}</body></html>`;
}

function loginPage(formhash) {
  return `<form name="login" id="loginform_test" method="post" action="/member.php?mod=logging&action=login&loginsubmit=yes&loginhash=test">
    <input type="hidden" name="formhash" value="${formhash}">
    <input type="text" name="username" id="username" value="">
    <input type="password" name="password" id="password" value="">
    <select name="questionid"><option value="0">0</option><option value="1">1</option></select>
    <input type="text" name="answer" value="">
    <input type="checkbox" name="cookietime" id="cookietime_test" value="2592000">
    <input type="hidden" name="cf-turnstile-response" value="">
    <button name="loginsubmit" type="submit">登入</button>
  </form>
  <script>
    setTimeout(function () {
      var input = document.querySelector('input[name="cf-turnstile-response"]');
      if (input) {
        input.value = 'mock-turnstile-token';
        input.dispatchEvent(new Event('change', { bubbles: true }));
      }
    }, 2500);
  </script>`;
}

/**
 * Local HTTPS mock of the small subset of Discuz! endpoints the extension uses.
 * The extension is pointed at it with Chromium's --host-resolver-rules.
 */
export async function createMockDiscuzServer() {
  const pems = await getCertificate();
  const state = {
    signed: false,
    weeklyClaimed: false,
    requests: [],
    loginSubmissions: [],
    loginUsername: 'e2e-user',
    loginPassword: 'e2e-pass'
  };
  const formhash = 'abcdef1234567890';

  const server = https.createServer({ key: pems.private, cert: pems.cert }, (req, res) => {
    const url = new URL(req.url, `https://${req.headers.host || 'apk.tw'}`);
    state.requests.push({
      method: req.method,
      host: req.headers.host || '',
      path: url.pathname + url.search
    });

    if (url.pathname === '/favicon.ico') {
      res.writeHead(204);
      res.end();
      return;
    }

    if (url.pathname === '/forum.php') {
      const body = state.signed
        ? `<form><input type="hidden" name="formhash" value="${formhash}"></form><div id="signed-note">今日已簽到</div>`
        : `<form><input type="hidden" name="formhash" value="${formhash}"></form><a id="my_amupper" class="amupper" href="/plugin.php?id=dsu_amupper:pper&infloat=1&ajax=1&formhash=${formhash}">簽到</a>`;
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      res.end(htmlPage(body));
      return;
    }

    if (url.pathname === '/plugin.php' && url.searchParams.get('id') === 'dsu_amupper:pper') {
      state.signed = true;
      res.writeHead(200, { 'content-type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ message: '簽到成功' }));
      return;
    }

    if (url.pathname === '/home.php' && url.searchParams.get('mod') === 'task') {
      const action = url.searchParams.get('do');
      const taskId = url.searchParams.get('id') || '7';
      if (action === 'view') {
        const body = state.weeklyClaimed
          ? `<form><input type="hidden" name="formhash" value="${formhash}"></form><div>任務已完成，已領取</div>`
          : `<form><input type="hidden" name="formhash" value="${formhash}"></form><a href="/home.php?mod=task&amp;do=apply&amp;id=${taskId}&amp;formhash=${formhash}">申請任務</a>`;
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
        res.end(htmlPage(body));
        return;
      }
      if (action === 'apply') {
        res.writeHead(200, { 'content-type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ message: '申請成功' }));
        return;
      }
      if (action === 'draw') {
        const already = state.weeklyClaimed;
        state.weeklyClaimed = true;
        res.writeHead(200, { 'content-type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ message: already ? '已經領取' : '領取成功，獲得 10 積分' }));
        return;
      }
    }

    if (url.pathname === '/member.php') {
      if (url.searchParams.get('loginsubmit') === 'yes') {
        let body = '';
        req.on('data', (chunk) => {
          body += chunk;
        });
        req.on('end', () => {
          const params = new URLSearchParams(body);
          const submission = {
            username: params.get('username') || '',
            password: params.get('password') || '',
            questionid: params.get('questionid') || '',
            answer: params.get('answer') || '',
            cookietime: params.get('cookietime') || '',
            turnstile: params.get('cf-turnstile-response') || ''
          };
          state.loginSubmissions.push(submission);
          const ok =
            submission.username === state.loginUsername &&
            submission.password === state.loginPassword &&
            submission.turnstile === 'mock-turnstile-token';
          if (ok) {
            res.writeHead(302, {
              location: '/forum.php',
              'set-cookie': 'c_secure_auth=e2e-login-cookie; path=/; secure'
            });
            res.end();
          } else {
            res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
            res.end(htmlPage(`<div id="login-error">登入失敗</div>${loginPage(formhash)}`));
          }
        });
        return;
      }
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      res.end(htmlPage(loginPage(formhash)));
      return;
    }

    res.writeHead(404, { 'content-type': 'text/html; charset=utf-8' });
    res.end(htmlPage('<div>not found</div>'));
  });

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const address = server.address();
  const port = typeof address === 'object' && address ? address.port : 0;

  return {
    server,
    port,
    state,
    close: () => new Promise((resolve) => server.close(resolve))
  };
}
