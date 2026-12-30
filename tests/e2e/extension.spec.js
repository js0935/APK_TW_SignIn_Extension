import test, { expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { launchExtension, openExtensionPage, grantCookiesFromPopup } from './extension.js';

test('grants optional cookie permission, signs in, claims weekly task and exports data', async () => {
  const app = await launchExtension();
  try {
    const popup = await openExtensionPage(app.context, app.extensionId, 'popup.html');
    await expect(popup.locator('#permission-banner')).toBeVisible();
    await expect(popup.locator('#permission-message')).toContainText('Cookie');

    await grantCookiesFromPopup(popup);
    await expect(popup.locator('#permission-banner')).toBeHidden();

    await popup.locator('#manual-signin').click();
    await expect(popup.locator('#signin-status')).toHaveText('已簽到', { timeout: 40000 });
    await expect(popup.locator('#weekly-status')).toHaveText('本週已領', { timeout: 15000 });

    expect(app.mock.state.signed).toBe(true);
    expect(app.mock.state.weeklyClaimed).toBe(true);
    const paths = app.mock.state.requests.map((entry) => entry.path);
    expect(paths.some((path) => path.startsWith('/plugin.php?id=dsu_amupper:pper'))).toBe(true);
    expect(paths.some((path) => path.includes('mod=task') && path.includes('do=apply'))).toBe(true);
    expect(paths.some((path) => path.includes('mod=task') && path.includes('do=draw'))).toBe(true);

    const options = await openExtensionPage(app.context, app.extensionId, 'options.html');
    await expect(options.locator('#report-signed')).toHaveText('1', { timeout: 15000 });
    await expect(options.locator('#weekly-total')).toHaveText('1');
    await expect(options.locator('#calendar-grid .cal-cell.signed')).toHaveCount(1);
    await expect(options.locator('#history-list .data-row')).toHaveCount(1);
    await expect(options.locator('#history-heatmap .heatmap-cell.signed')).toHaveCount(1);
    await expect(options.locator('#opt-logs-container .log-item').first()).toBeVisible();
    await expect(options.locator('#site-profile-select option')).toHaveCount(1);
    await options.locator('#backup-now').click();
    await expect(options.locator('#backup-list .data-row').first()).toBeVisible();
    await options.locator('#preview-diagnostics-bundle').click();
    await expect(options.locator('#diagnostics-preview')).toContainText('apk-tw-diagnostics-bundle');

    await options.locator('#login-username').fill('e2e-user');
    await options.locator('#login-password').fill('e2e-pass');
    await options.locator('#save-login-credentials').click();
    await expect(options.locator('#login-credential-status')).toContainText('e2e-user');

    const [historyDownload] = await Promise.all([
      options.waitForEvent('download'),
      options.locator('#export-history-csv').click()
    ]);
    const historyPath = await historyDownload.path();
    const historyCsv = readFileSync(historyPath, 'utf8');
    expect(historyCsv).toContain('date,signedAt,trigger');
    expect(historyCsv).toContain('manual');

    const [monthDownload] = await Promise.all([
      options.waitForEvent('download'),
      options.locator('#export-month-csv').click()
    ]);
    const monthCsv = readFileSync(await monthDownload.path(), 'utf8');
    expect(monthCsv).toContain('date,signed,trigger');

    const [weeklyDownload] = await Promise.all([
      options.waitForEvent('download'),
      options.locator('#export-weekly-csv').click()
    ]);
    const weeklyCsv = readFileSync(await weeklyDownload.path(), 'utf8');
    expect(weeklyCsv).toContain('week,claimedAt,trigger');

    const [bundleDownload] = await Promise.all([
      options.waitForEvent('download'),
      options.locator('#download-diagnostics-bundle').click()
    ]);
    const bundlePath = await bundleDownload.path();
    const bundle = JSON.parse(readFileSync(bundlePath, 'utf8'));
    expect(bundle.kind).toBe('apk-tw-diagnostics-bundle');
    expect(bundle.diagnostics.cookiePermissionGranted).toBe(true);
    expect(JSON.stringify(bundle)).not.toContain('e2e-auth-cookie');

    await options.locator('#debug-mode').evaluate((input) => {
      input.checked = true;
      input.dispatchEvent(new globalThis.Event('change', { bubbles: true }));
    });
    await expect(options.locator('#debug-mode')).toBeChecked();
    await popup.locator('#manual-signin').click();
    await expect(popup.locator('#signin-status')).toHaveText('已簽到', { timeout: 40000 });
    await options.locator('#refresh-debug-logs').click();
    await expect(options.locator('#debug-logs-container .debug-item').first()).toBeVisible({
      timeout: 15000
    });
  } finally {
    await app.close();
  }
});

test('auto login content script fills the form, ticks remember-login and submits after Turnstile resolves', async () => {
  const app = await launchExtension();
  try {
    const popup = await openExtensionPage(app.context, app.extensionId, 'popup.html');
    await grantCookiesFromPopup(popup);
    await app.serviceWorker.evaluate(() => globalThis.chrome.storage.sync.set({ debugMode: true }));

    const options = await openExtensionPage(app.context, app.extensionId, 'options.html');
    await options.locator('#login-username').fill('e2e-user');
    await options.locator('#login-password').fill('e2e-pass');
    await options.locator('#save-login-credentials').click();
    await expect(options.locator('#login-credential-status')).toContainText('e2e-user');

    await options.locator('#auto-login').click();

    await expect.poll(() => app.mock.state.loginSubmissions.length, { timeout: 60000 }).toBeGreaterThan(0);

    const submission = app.mock.state.loginSubmissions[0];
    expect(submission.username).toBe('e2e-user');
    expect(submission.password).toBe('e2e-pass');
    expect(submission.cookietime).toBe('2592000');
    expect(submission.turnstile).toBe('mock-turnstile-token');

    const debugLogs = await options.evaluate(
      () =>
        new Promise((resolve) => globalThis.chrome.runtime.sendMessage({ action: 'getDebugLogs' }, resolve))
    );
    expect(debugLogs.some((entry) => entry.category === 'login' && entry.message.includes('[page]'))).toBe(
      true
    );
    await expect
      .poll(
        () =>
          options.evaluate(
            () =>
              new Promise((resolve) =>
                globalThis.chrome.runtime.sendMessage({ action: 'getDebugLogs' }, (logs) =>
                  resolve(Array.isArray(logs) && logs.some((entry) => entry.message.includes('自動登入成功')))
                )
              )
          ),
        { timeout: 30000 }
      )
      .toBe(true);
  } finally {
    await app.close();
  }
});

test('without cookie permission the popup shows the permission banner and blocks sign-in', async () => {
  const app = await launchExtension();
  try {
    const popup = await openExtensionPage(app.context, app.extensionId, 'popup.html');
    await expect(popup.locator('#permission-banner')).toBeVisible();
    await expect(popup.locator('#permission-message')).toContainText('Cookie');
    await expect(popup.locator('#login-status')).toHaveText('未登入（點此登入）');

    await popup.locator('#manual-signin').click();
    await expect
      .poll(
        () =>
          popup.evaluate(
            () =>
              new Promise((resolve) =>
                globalThis.chrome.storage.local.get('apk_tw_last_result', (data) =>
                  resolve(data.apk_tw_last_result?.errorCode || null)
                )
              )
          ),
        { timeout: 15000 }
      )
      .toBe('cookie_permission_required');
    expect(app.mock.state.requests.some((entry) => entry.path.startsWith('/plugin.php'))).toBe(false);
  } finally {
    await app.close();
  }
});

test('options page validates the site URL and asks for optional host permission', async () => {
  const app = await launchExtension({ extraHosts: ['example.com'] });
  try {
    const popup = await openExtensionPage(app.context, app.extensionId, 'popup.html');
    await grantCookiesFromPopup(popup);
    await expect(popup.locator('#permission-banner')).toBeHidden();

    const options = await openExtensionPage(app.context, app.extensionId, 'options.html');
    await options.locator('#site-base-url').fill('http://example.com');
    await options.locator('#site-base-url').dispatchEvent('change');
    await expect(options.locator('#site-base-url')).toHaveValue('https://apk.tw', { timeout: 15000 });

    await options.locator('#site-base-url').fill('https://example.com');
    await options.locator('#site-base-url').dispatchEvent('change');
    await expect(options.locator('#grant-site')).toBeVisible({ timeout: 15000 });
    await expect(options.locator('#grant-cookies')).toBeHidden();

    const status = await options.evaluate(
      () =>
        new Promise((resolve) =>
          globalThis.chrome.runtime.sendMessage({ action: 'getCachedStatus' }, resolve)
        )
    );
    expect(status.siteBaseUrl).toBe('https://example.com');
    expect(status.needsSitePermission).toBe(true);
    expect(status.needsCookiePermission).toBe(false);
  } finally {
    await app.close();
  }
});
