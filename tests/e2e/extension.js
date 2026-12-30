import { mkdtempSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { chromium } from '@playwright/test';
import { createMockDiscuzServer } from './mock-discuz-server.js';

const EXTENSION_ROOT = resolve(import.meta.dirname, '..', '..');

function findChromiumExecutable() {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  const candidates = [
    chromium.executablePath(),
    process.env.LOCALAPPDATA
      ? join(process.env.LOCALAPPDATA, 'ms-playwright', 'chromium-1228', 'chrome-win64', 'chrome.exe')
      : '',
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe'
  ];
  return candidates.find((candidate) => candidate && existsSync(candidate));
}

export async function launchExtension({ extraHosts = [] } = {}) {
  const mock = await createMockDiscuzServer();
  const userDataDir = mkdtempSync(join(tmpdir(), 'apk-tw-e2e-'));
  const hostRules = [`MAP apk.tw 127.0.0.1:${mock.port}`];
  for (const host of extraHosts) hostRules.push(`MAP ${host} 127.0.0.1:${mock.port}`);
  const executablePath = findChromiumExecutable();
  const useChromiumChannel = process.platform === 'linux' && !process.env.CHROME_PATH;
  const context = await chromium.launchPersistentContext(userDataDir, {
    headless: true,
    ...(useChromiumChannel ? { channel: 'chromium' } : {}),
    ...(!useChromiumChannel && executablePath ? { executablePath } : {}),
    args: [
      `--disable-extensions-except=${EXTENSION_ROOT}`,
      `--load-extension=${EXTENSION_ROOT}`,
      `--host-resolver-rules=${hostRules.join(', ')}`,
      '--ignore-certificate-errors',
      '--no-sandbox',
      '--disable-dev-shm-usage'
    ]
  });

  let [serviceWorker] = context.serviceWorkers();
  if (!serviceWorker) {
    serviceWorker = await context.waitForEvent('serviceworker', { timeout: 20000 });
  }
  const extensionId = new URL(serviceWorker.url()).host;

  await context.addCookies([
    {
      name: 'c_secure_auth',
      value: 'e2e-auth-cookie',
      domain: 'apk.tw',
      path: '/',
      secure: true,
      httpOnly: false,
      sameSite: 'Lax'
    }
  ]);
  await serviceWorker.evaluate(() =>
    globalThis.chrome.storage.sync.set({ notifications: false, weeklyTaskEnabled: true })
  );

  const close = async () => {
    await context.close().catch(() => {});
    await mock.close().catch(() => {});
    rmSync(userDataDir, { recursive: true, force: true });
  };

  return { context, mock, extensionId, serviceWorker, close };
}

export async function openExtensionPage(context, extensionId, path) {
  const page = await context.newPage();
  await page.goto(`chrome-extension://${extensionId}/${path}`);
  return page;
}

export async function grantCookiesFromPopup(page) {
  await page.locator('#permission-banner').waitFor({ state: 'visible' });
  await page.locator('#grant-permissions').click();
  await page.locator('#login-status').filter({ hasText: '已登入' }).waitFor({ timeout: 15000 });
}
