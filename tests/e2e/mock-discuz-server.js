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

/**
 * Local HTTPS mock of the small subset of Discuz! endpoints the extension uses.
 * The extension is pointed at it with Chromium's --host-resolver-rules.
 */
export async function createMockDiscuzServer() {
  const pems = await getCertificate();
  const state = {
    signed: false,
    weeklyClaimed: false,
    requests: []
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
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      res.end(htmlPage('<form id="loginform"><input name="formhash" value="deadbeef"></form>'));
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
