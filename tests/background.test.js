// Smoke tests for background.js using an in-memory chrome.* stub.
import test from 'node:test';
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

const BACKGROUND_PATH = resolve(import.meta.dirname, '..', 'background.js');
let importCounter = 0;

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function createChromeStub({
  local = {},
  sync = {},
  cookies = [],
  permissions = ['cookies'],
  origins = ['https://apk.tw/*']
} = {}) {
  const localStore = clone(local);
  const syncStore = clone(sync);
  const grantedPermissions = new Set(permissions);
  const grantedOrigins = new Set(origins);
  const alarms = new Map();
  const badge = { text: '', color: '', title: '' };
  const listeners = {
    message: [],
    alarm: [],
    startup: [],
    installed: [],
    cookie: [],
    notificationClick: [],
    notificationButton: [],
    command: [],
    contextMenu: [],
    permissionAdded: [],
    permissionRemoved: []
  };
  const createdTabs = [];
  const removedTabs = [];
  const notifications = [];
  const contextMenuItems = [];
  const registeredContentScripts = [];
  let nextTabId = 100;

  const readFrom = (store, keys) => {
    if (keys === undefined || keys === null) return clone(store);
    if (typeof keys === 'string') return keys in store ? { [keys]: clone(store[keys]) } : {};
    if (Array.isArray(keys)) {
      const out = {};
      for (const key of keys) if (key in store) out[key] = clone(store[key]);
      return out;
    }
    if (typeof keys === 'object') {
      const out = {};
      for (const [key, fallback] of Object.entries(keys)) {
        out[key] = key in store ? clone(store[key]) : clone(fallback);
      }
      return out;
    }
    return {};
  };

  const chrome = {
    runtime: {
      onMessage: { addListener: (fn) => listeners.message.push(fn) },
      onInstalled: { addListener: (fn) => listeners.installed.push(fn) },
      onStartup: { addListener: (fn) => listeners.startup.push(fn) },
      getManifest: () => ({ version: 'test' }),
      getURL: (path) => `chrome-extension://test/${path}`
    },
    i18n: { getMessage: () => '' },
    storage: {
      local: {
        get: async (keys) => readFrom(localStore, keys),
        set: async (patch) => {
          for (const [key, value] of Object.entries(patch)) localStore[key] = clone(value);
        },
        remove: async (keys) => {
          for (const key of Array.isArray(keys) ? keys : [keys]) delete localStore[key];
        }
      },
      sync: {
        get: async (keys) => readFrom(syncStore, keys),
        set: async (patch) => {
          for (const [key, value] of Object.entries(patch)) syncStore[key] = clone(value);
        }
      }
    },
    alarms: {
      onAlarm: { addListener: (fn) => listeners.alarm.push(fn) },
      get: async (name) => alarms.get(name),
      create: async (name, info) => {
        alarms.set(name, { name, scheduledTime: info.when ?? Date.now() });
      },
      clear: async (name) => alarms.delete(name)
    },
    action: {
      setBadgeText: async ({ text }) => {
        badge.text = text;
      },
      setBadgeBackgroundColor: async ({ color }) => {
        badge.color = color;
      },
      setTitle: async ({ title }) => {
        badge.title = title;
      }
    },
    cookies: {
      onChanged: {
        addListener: (fn) => {
          if (!listeners.cookie.includes(fn)) listeners.cookie.push(fn);
        },
        removeListener: (fn) => {
          const index = listeners.cookie.indexOf(fn);
          if (index >= 0) listeners.cookie.splice(index, 1);
        }
      },
      getAll: async () => clone(cookies)
    },
    permissions: {
      contains: async ({ permissions: neededPermissions = [], origins: neededOrigins = [] } = {}) =>
        neededPermissions.every((name) => grantedPermissions.has(name)) &&
        neededOrigins.every((pattern) => grantedOrigins.has(pattern)),
      onAdded: { addListener: (fn) => listeners.permissionAdded.push(fn) },
      onRemoved: { addListener: (fn) => listeners.permissionRemoved.push(fn) }
    },
    notifications: {
      onClicked: { addListener: (fn) => listeners.notificationClick.push(fn) },
      onButtonClicked: { addListener: (fn) => listeners.notificationButton.push(fn) },
      create: async (options) => {
        notifications.push(options);
        return `n${notifications.length}`;
      },
      clear: (id, callback) => {
        if (callback) callback(true);
        return Promise.resolve(true);
      }
    },
    commands: {
      onCommand: { addListener: (fn) => listeners.command.push(fn) }
    },
    contextMenus: {
      onClicked: { addListener: (fn) => listeners.contextMenu.push(fn) },
      removeAll: (callback) => {
        contextMenuItems.length = 0;
        if (callback) callback();
        return Promise.resolve();
      },
      create: (options, callback) => {
        contextMenuItems.push(options);
        if (callback) callback();
        return String(contextMenuItems.length);
      }
    },
    tabs: {
      create: async (info) => {
        const tab = { id: nextTabId++, ...info };
        createdTabs.push(tab);
        return tab;
      },
      remove: async (id) => {
        removedTabs.push(id);
      }
    },
    scripting: {
      executeScript: async ({ func }) => {
        const source = String(func);
        if (source.includes('btn.click')) return [{ result: true }];
        if (source.includes('hasBtn')) {
          return [{ result: { loading: false, ready: true, hasBtn: false, hasFh: true } }];
        }
        return [{ result: false }];
      },
      registerContentScripts: async (scripts) => {
        registeredContentScripts.push(...scripts);
      },
      unregisterContentScripts: async ({ ids = [] } = {}) => {
        for (const id of ids) {
          const index = registeredContentScripts.findIndex((script) => script.id === id);
          if (index >= 0) registeredContentScripts.splice(index, 1);
        }
      }
    }
  };

  return {
    chrome,
    localStore,
    syncStore,
    grantedPermissions,
    grantedOrigins,
    alarms,
    badge,
    listeners,
    createdTabs,
    removedTabs,
    notifications,
    contextMenuItems,
    registeredContentScripts
  };
}

async function loadBackground(stub, { browserNamespace = false } = {}) {
  globalThis.chrome = stub.chrome;
  if (browserNamespace) globalThis.browser = stub.chrome;
  else delete globalThis.browser;
  importCounter += 1;
  await import(`${pathToFileURL(BACKGROUND_PATH).href}?t=${importCounter}`);
  if (browserNamespace) delete globalThis.browser;
  await new Promise((resolve) => setTimeout(resolve, 5));
}

function sendMessage(stub, message) {
  return new Promise((resolveResponse, rejectResponse) => {
    const listener = stub.listeners.message[0];
    assert.ok(listener, 'message listener registered');
    try {
      listener(message, {}, (response) => resolveResponse(response));
    } catch (error) {
      rejectResponse(error);
    }
  });
}

function jsonResponse(text, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    text: async () => text
  };
}

const AUTH_COOKIE = { name: 'YQ5D_2132_auth', value: 'abc123', domain: '.apk.tw' };

test('status endpoints report not logged in when no auth cookie exists', async () => {
  const stub = createChromeStub();
  globalThis.fetch = async () => jsonResponse('<html></html>');
  await loadBackground(stub);

  const cached = await sendMessage(stub, { action: 'getCachedStatus' });
  assert.equal(cached.isLoggedIn, false);
  assert.equal(cached.isSignedIn, false);
  assert.equal(cached.message, '請先登入');

  const status = await sendMessage(stub, { action: 'checkSignInStatus' });
  assert.equal(status.isLoggedIn, false);
  assert.equal(status.signedState, 'unknown');
  assert.equal(status.canSignIn, false);
});

test('manual sign-in works even when autoSignIn is disabled and records history', async () => {
  const stub = createChromeStub({
    sync: { autoSignIn: false, signInTime: '09:30', notifications: false },
    cookies: [AUTH_COOKIE]
  });
  globalThis.fetch = async (url) => {
    if (String(url).includes('plugin.php')) return jsonResponse('{"message":"簽到成功"}');
    return jsonResponse('<input name="formhash" value="deadbeef">');
  };
  await loadBackground(stub);

  const result = await sendMessage(stub, { action: 'manualSignIn' });
  assert.equal(result.success, true);
  assert.equal(result.alreadySigned, undefined);
  assert.equal(typeof stub.localStore.apk_tw_signed_today, 'string');
  assert.equal(typeof stub.localStore.apk_tw_last_sign_in, 'number');
  assert.equal(stub.localStore.apk_tw_last_result.success, true);

  const stats = await sendMessage(stub, { action: 'getStats' });
  assert.equal(stats.totalDays, 1);
  assert.equal(stats.streak, 1);
  assert.equal(stats.thisMonth, 1);

  const logs = await sendMessage(stub, { action: 'getLogs' });
  assert.ok(logs.some((log) => log.message === '簽到成功' && log.success === true));
  // The hidden tab is always cleaned up.
  assert.equal(stub.createdTabs.length, 1);
  assert.equal(stub.createdTabs[0].active, false);
  assert.equal(stub.removedTabs.length, 1);
});

test('weekly claim sends formhash and apply/draw requests and parses responses', async () => {
  const stub = createChromeStub({ cookies: [AUTH_COOKIE], sync: { notifications: false } });
  const requested = [];
  globalThis.fetch = async (url, options = {}) => {
    const href = String(url);
    requested.push(href);
    if (href.includes('do=apply')) return jsonResponse('{"message":"申請成功"}');
    if (href.includes('do=draw')) return jsonResponse('<root><![CDATA[領取成功，獲得 10 積分]]></root>');
    if (href.includes('mod=task')) {
      return jsonResponse(
        '<input name="formhash" value="deadbeef"><a href="home.php?mod=task&amp;do=apply&amp;id=7">申請</a>'
      );
    }
    assert.equal(options.credentials, 'include');
    return jsonResponse('<html></html>');
  };
  await loadBackground(stub);

  const result = await sendMessage(stub, { action: 'claimWeeklyTask' });
  assert.equal(result.claimed, true);
  const applyUrl = requested.find((url) => url.includes('do=apply'));
  const drawUrl = requested.find((url) => url.includes('do=draw'));
  assert.ok(applyUrl.includes('formhash=deadbeef'));
  assert.ok(drawUrl.includes('formhash=deadbeef'));
  assert.match(stub.localStore.apk_tw_weekly_claimed, /^\d{4}-W\d{2}$/);
});

test('checkSignInStatus probes forum.php and reconciles local state', async () => {
  const stub = createChromeStub({ cookies: [AUTH_COOKIE], sync: { notifications: false } });
  globalThis.fetch = async (url) => {
    if (String(url).includes('mod=task')) return jsonResponse('<div>任務已完成，獎勵已領取</div>');
    return jsonResponse('<input name="formhash" value="deadbeef"><div>forum</div>');
  };
  await loadBackground(stub);

  const status = await sendMessage(stub, { action: 'checkSignInStatus' });
  assert.equal(status.isLoggedIn, true);
  assert.equal(status.signedState, 'signed');
  assert.equal(status.verified, true);
  assert.equal(status.isSignedIn, true);
  assert.equal(status.weeklyClaimed, true);
});

test('checkSignInStatus keeps local signed state when a stale button remains', async () => {
  const { getTaipeiDateKey } = await import('../lib/time.js');
  const stub = createChromeStub({
    cookies: [AUTH_COOKIE],
    sync: { notifications: false, weeklyTaskEnabled: false },
    local: { apk_tw_signed_today: getTaipeiDateKey() }
  });
  globalThis.fetch = async () =>
    jsonResponse('<input name="formhash" value="deadbeef"><a id="my_amupper">簽到</a>');
  await loadBackground(stub);
  const status = await sendMessage(stub, { action: 'checkSignInStatus' });
  assert.equal(status.isSignedIn, true);
  assert.equal(status.signedState, 'unknown');
  assert.equal(status.verified, false);
});

test('failed automatic sign-in schedules a retry alarm with attempt state', async () => {
  const stub = createChromeStub({
    cookies: [AUTH_COOKIE],
    sync: {
      notifications: false,
      retryOnFailure: true,
      retryIntervalMinutes: 30,
      retryMaxAttempts: 3,
      retryCutoffEnabled: false
    }
  });
  globalThis.fetch = async (url) => {
    if (String(url).includes('plugin.php')) return jsonResponse('簽到失敗，請稍後再試');
    return jsonResponse('<input name="formhash" value="deadbeef">');
  };
  await loadBackground(stub);

  await stub.listeners.alarm[0]({ name: 'dailySignIn' });

  assert.equal(stub.localStore.apk_tw_last_result.success, false);
  assert.equal(stub.localStore.apk_tw_retry_state.attempts, 1);
  assert.equal(typeof stub.localStore.apk_tw_next_retry, 'number');
  assert.ok(stub.alarms.has('retrySignIn'));
  assert.equal(stub.alarms.has('dailySignIn'), true);
  assert.equal(stub.badge.text, '!');
});

test('auto sign-in stays off when autoSignIn is disabled and retries stop after max attempts', async () => {
  const stub = createChromeStub({
    cookies: [AUTH_COOKIE],
    sync: { autoSignIn: false, notifications: false, retryOnFailure: true }
  });
  globalThis.fetch = async () => jsonResponse('<input name="formhash" value="deadbeef">');
  await loadBackground(stub);

  await stub.listeners.alarm[0]({ name: 'dailySignIn' });
  assert.equal(stub.createdTabs.length, 0);
  assert.equal(stub.localStore.apk_tw_last_result, undefined);
  assert.equal(stub.alarms.has('retrySignIn'), false);
});

test('sign-in response success reconfirms via endpoint when a stale button remains', async () => {
  const stub = createChromeStub({ cookies: [AUTH_COOKIE], sync: { notifications: false } });
  globalThis.fetch = async (url) => {
    if (String(url).includes('plugin.php')) return jsonResponse('{"message":"簽到成功"}');
    return jsonResponse('<input name="formhash" value="deadbeef"><a id="my_amupper" href="#">簽到</a>');
  };
  await loadBackground(stub);

  const result = await sendMessage(stub, { action: 'manualSignIn' });
  assert.equal(result.success, true);
  assert.equal(result.verified, true);
  assert.equal(result.verifiedBy, 'endpoint');
  assert.equal(stub.localStore.apk_tw_last_result.success, true);
});

test('sign-in verification fails when endpoint reconfirmation does not confirm', async () => {
  const stub = createChromeStub({ cookies: [AUTH_COOKIE], sync: { notifications: false } });
  let pluginCalls = 0;
  globalThis.fetch = async (url) => {
    if (String(url).includes('plugin.php')) {
      pluginCalls += 1;
      return jsonResponse(pluginCalls === 1 ? '{"message":"簽到成功"}' : '{"message":"未知回應"}');
    }
    return jsonResponse('<input name="formhash" value="deadbeef"><a id="my_amupper" href="#">簽到</a>');
  };
  await loadBackground(stub);

  const result = await sendMessage(stub, { action: 'manualSignIn' });
  assert.equal(result.success, false);
  assert.equal(result.errorCode, 'verification_failed');
  assert.equal(result.verified, false);
  assert.equal(stub.localStore.apk_tw_last_result.success, false);
});

test('captcha and security-question failures are not retried', async () => {
  const stub = createChromeStub({
    cookies: [AUTH_COOKIE],
    sync: { notifications: false, retryOnFailure: true, autoSignIn: true }
  });
  globalThis.fetch = async (url) => {
    if (String(url).includes('plugin.php')) return jsonResponse('請輸入驗證碼後再簽到');
    return jsonResponse('<input name="formhash" value="deadbeef">');
  };
  await loadBackground(stub);
  const result = await sendMessage(stub, { action: 'manualSignIn' });
  assert.equal(result.success, false);
  assert.equal(result.errorCode, 'captcha');
  assert.equal(result.manualActionRequired, true);
  assert.equal(stub.alarms.has('retrySignIn'), false);
});

test('taipei timezone option saves and reminder alarm sends once per day', async () => {
  const stub = createChromeStub({
    cookies: [AUTH_COOKIE],
    sync: {
      notifications: true,
      reminderEnabled: true,
      reminderTime: '22:00',
      useTaipeiTime: true
    }
  });
  globalThis.fetch = async () => jsonResponse('<input name="formhash" value="deadbeef">');
  await loadBackground(stub);

  const saved = await sendMessage(stub, {
    action: 'saveSettings',
    settings: { useTaipeiTime: true, reminderEnabled: true, reminderTime: '21:30' }
  });
  assert.equal(saved.success, true);
  assert.equal(saved.settings.useTaipeiTime, true);
  assert.equal(saved.settings.reminderTime, '21:30');
  assert.equal(stub.alarms.has('unsignedReminder'), true);

  const invalid = await sendMessage(stub, {
    action: 'saveSettings',
    settings: { reminderTime: '25:99' }
  });
  assert.equal(invalid.success, false);

  const reminderListener = stub.listeners.alarm[0];
  await reminderListener({ name: 'unsignedReminder' });
  assert.equal(stub.notifications.length, 1);
  assert.ok(stub.localStore.apk_tw_reminder_notified);

  await reminderListener({ name: 'unsignedReminder' });
  assert.equal(stub.notifications.length, 1, 'reminder should not duplicate on the same day');
});

test('export and import round-trip settings, logs and history without cookies', async () => {
  const stub = createChromeStub({ sync: { signInTime: '07:45', notifications: false } });
  globalThis.fetch = async () => jsonResponse('<html></html>');
  await loadBackground(stub);

  await sendMessage(stub, {
    action: 'importData',
    data: {
      settings: { signInTime: '06:30', retryMaxAttempts: 99 },
      logs: [{ timestamp: 1700000000000, message: '測試日誌', success: true }],
      history: [{ date: '2026-12-22', timestamp: 1700000000000, trigger: 'auto' }]
    }
  });
  const imported = stub.syncStore;
  assert.equal(imported.signInTime, '06:30');
  assert.equal(imported.retryMaxAttempts, 10); // clamped to allowed range

  const exported = await sendMessage(stub, { action: 'exportData' });
  assert.equal(exported.settings.signInTime, '06:30');
  assert.equal(exported.logs.length, 1);
  assert.equal(exported.history.length, 1);
  assert.ok(!JSON.stringify(exported).includes('abc123'), 'export must not contain cookie values');

  const rejected = await sendMessage(stub, { action: 'importData', data: { foo: 'bar' } });
  assert.equal(rejected.success, false);
});

test('adaptive retry grows with exponential backoff and respects retry cutoff', async () => {
  const stub = createChromeStub({
    cookies: [AUTH_COOKIE],
    sync: {
      notifications: false,
      retryOnFailure: true,
      retryIntervalMinutes: 30,
      retryMaxAttempts: 3,
      retryBackoff: true,
      retryCutoffEnabled: false
    }
  });
  globalThis.fetch = async (url) => {
    if (String(url).includes('plugin.php')) return jsonResponse('簽到失敗，請稍後再試');
    return jsonResponse('<input name="formhash" value="deadbeef">');
  };
  await loadBackground(stub);
  const alarm = stub.listeners.alarm[0];

  const beforeFirst = Date.now();
  await alarm({ name: 'dailySignIn' });
  const firstDelay = stub.localStore.apk_tw_next_retry - beforeFirst;
  assert.ok(firstDelay >= 30 * 60000, `first delay ${firstDelay} >= 30min`);
  assert.ok(firstDelay <= 35 * 60000, `first delay ${firstDelay} <= 35min`);
  assert.equal(stub.localStore.apk_tw_retry_state.attempts, 1);

  const beforeSecond = Date.now();
  await alarm({ name: 'retrySignIn' });
  const secondDelay = stub.localStore.apk_tw_next_retry - beforeSecond;
  assert.ok(secondDelay >= 60 * 60000, `second delay ${secondDelay} >= 60min`);
  assert.ok(secondDelay <= 70 * 60000, `second delay ${secondDelay} <= 70min`);
  assert.equal(stub.localStore.apk_tw_retry_state.attempts, 2);

  const cutoffStub = createChromeStub({
    cookies: [AUTH_COOKIE],
    sync: {
      notifications: false,
      retryOnFailure: true,
      retryIntervalMinutes: 30,
      retryMaxAttempts: 3,
      retryCutoffEnabled: true,
      retryCutoffTime: '00:00'
    }
  });
  await loadBackground(cutoffStub);
  await cutoffStub.listeners.alarm[0]({ name: 'dailySignIn' });
  assert.equal(cutoffStub.alarms.has('retrySignIn'), false);
  assert.equal(cutoffStub.localStore.apk_tw_retry_state, undefined);
});

test('weekly task has independent schedule and retries after failures', async () => {
  const stub = createChromeStub({
    cookies: [AUTH_COOKIE],
    sync: {
      notifications: false,
      retryOnFailure: true,
      retryIntervalMinutes: 15,
      retryMaxAttempts: 3,
      retryCutoffEnabled: false,
      weeklyTaskEnabled: true,
      weeklyTaskTime: '00:10'
    }
  });
  let weeklyDrawCount = 0;
  globalThis.fetch = async (url) => {
    const href = String(url);
    if (href.includes('plugin.php')) return jsonResponse('{"message":"簽到成功"}');
    if (href.includes('mod=task')) {
      if (href.includes('do=apply')) return jsonResponse('{"message":"申請成功"}');
      if (href.includes('do=draw')) {
        weeklyDrawCount += 1;
        return jsonResponse('<root><![CDATA[系統忙碌，請稍後再試]]></root>');
      }
      return jsonResponse(
        '<input name="formhash" value="deadbeef"><a href="home.php?mod=task&amp;do=apply&amp;id=7">申請</a>'
      );
    }
    return jsonResponse('<input name="formhash" value="deadbeef">');
  };
  await loadBackground(stub);
  assert.equal(stub.alarms.has('weeklyTask'), true);
  assert.equal(typeof stub.localStore.apk_tw_next_weekly_task, 'number');
  assert.ok(stub.localStore.apk_tw_next_weekly_task > Date.now());

  const result = await sendMessage(stub, { action: 'manualSignIn' });
  assert.equal(result.success, true);
  assert.equal(result.weekly.claimed, false);
  assert.equal(stub.alarms.has('weeklyRetry'), true);
  assert.equal(stub.localStore.apk_tw_weekly_retry_state.attempts, 1);
  assert.equal(stub.localStore.apk_tw_weekly_last_result.success, false);
  assert.equal(weeklyDrawCount, 1);

  const beforeRetry = Date.now();
  await stub.listeners.alarm[0]({ name: 'weeklyRetry' });
  assert.equal(weeklyDrawCount, 2);
  assert.equal(stub.localStore.apk_tw_weekly_retry_state.attempts, 2);
  const delay = stub.localStore.apk_tw_next_weekly_retry - beforeRetry;
  assert.ok(delay >= 30 * 60000 && delay <= 40 * 60000, `weekly retry delay ${delay}`);
});

test('repeated missing formhash triggers site-change guard and can be cleared', async () => {
  const stub = createChromeStub({
    cookies: [AUTH_COOKIE],
    sync: { notifications: false, retryOnFailure: false, autoSignIn: true }
  });
  let fetchCount = 0;
  globalThis.fetch = async () => {
    fetchCount += 1;
    return jsonResponse('<html><body>unexpected layout</body></html>');
  };
  await loadBackground(stub);
  const alarm = stub.listeners.alarm[0];

  await alarm({ name: 'dailySignIn' });
  await alarm({ name: 'dailySignIn' });
  assert.equal(stub.localStore.apk_tw_site_change_state.count, 2);
  assert.equal(stub.localStore.apk_tw_site_change_state.detected, undefined);
  await alarm({ name: 'dailySignIn' });

  const state = stub.localStore.apk_tw_site_change_state;
  assert.equal(state.detected, true);
  assert.equal(state.count, 3);
  assert.equal(stub.badge.text, '!');
  assert.ok(String(stub.badge.title).includes('改版'));

  const fetchesAtDetection = fetchCount;
  await alarm({ name: 'dailySignIn' });
  assert.equal(fetchCount, fetchesAtDetection, 'auto sign-in should pause when guarded');

  const cleared = await sendMessage(stub, { action: 'clearSiteChangeGuard' });
  assert.equal(cleared.success, true);
  assert.equal(stub.localStore.apk_tw_site_change_state, undefined);
});

test('notifications include action buttons and respect quiet hours', async () => {
  const now = new Date();
  const minutes = now.getHours() * 60 + now.getMinutes();
  const pad = (m) => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
  const start = pad((minutes + 1435) % 1440);
  const end = pad((minutes + 2) % 1440);

  const quietStub = createChromeStub({
    cookies: [AUTH_COOKIE],
    sync: {
      notifications: true,
      quietHoursEnabled: true,
      quietHoursStart: start,
      quietHoursEnd: end,
      weeklyTaskEnabled: false
    }
  });
  globalThis.fetch = async (url) => {
    if (String(url).includes('plugin.php')) return jsonResponse('{"message":"簽到成功"}');
    return jsonResponse('<input name="formhash" value="deadbeef">');
  };
  await loadBackground(quietStub);
  const quietResult = await sendMessage(quietStub, { action: 'manualSignIn' });
  assert.equal(quietResult.success, true);
  assert.equal(quietStub.notifications.length, 0, 'notifications should be silent during quiet hours');

  const loudStub = createChromeStub({
    cookies: [AUTH_COOKIE],
    sync: { notifications: true, quietHoursEnabled: false, weeklyTaskEnabled: false }
  });
  await loadBackground(loudStub);
  const loudResult = await sendMessage(loudStub, { action: 'manualSignIn' });
  assert.equal(loudResult.success, true);
  assert.equal(loudStub.notifications.length, 1);
  assert.ok(Array.isArray(loudStub.notifications[0].buttons));
  assert.equal(loudStub.notifications[0].buttons.length, 1);

  const failStub = createChromeStub({
    cookies: [AUTH_COOKIE],
    sync: { notifications: true, quietHoursEnabled: false, weeklyTaskEnabled: false }
  });
  globalThis.fetch = async (url) => {
    if (String(url).includes('plugin.php')) return jsonResponse('請輸入驗證碼後再簽到');
    return jsonResponse('<input name="formhash" value="deadbeef">');
  };
  await loadBackground(failStub);
  await sendMessage(failStub, { action: 'manualSignIn' });
  assert.equal(failStub.notifications.length, 1);
  assert.equal(failStub.notifications[0].buttons.length, 2);
  assert.equal(failStub.notifications[0].requireInteraction, true);

  const buttonListener = failStub.listeners.notificationButton[0];
  assert.ok(buttonListener, 'notification button listener registered');
  buttonListener('n1', 1);
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.ok(failStub.createdTabs.some((tab) => tab.url === 'https://apk.tw/forum.php' && tab.active));
});

test('import merge mode combines logs and history without overwriting', async () => {
  const stub = createChromeStub({
    sync: { notifications: false },
    local: {
      apk_tw_logs: [{ timestamp: 100, message: 'existing', success: true }],
      apk_tw_history: [{ date: '2026-12-20', timestamp: 100, trigger: 'auto' }]
    }
  });
  globalThis.fetch = async () => jsonResponse('<html></html>');
  await loadBackground(stub);

  const merged = await sendMessage(stub, {
    action: 'importData',
    mode: 'merge',
    data: {
      logs: [
        { timestamp: 100, message: 'existing', success: true },
        { timestamp: 300, message: 'merged', success: false }
      ],
      history: [
        { date: '2026-12-20', timestamp: 200, trigger: 'manual' },
        { date: '2026-12-22', timestamp: 300, trigger: 'import' }
      ],
      weeklyHistory: [{ week: '2026-W51', timestamp: 100, trigger: 'weekly' }]
    }
  });
  assert.equal(merged.success, true);
  assert.equal(merged.mode, 'merge');
  assert.equal(merged.importedLogs, 1);
  assert.equal(merged.importedHistory, 1);
  assert.equal(stub.localStore.apk_tw_logs.length, 2);
  assert.equal(stub.localStore.apk_tw_logs[0].message, 'merged');
  assert.equal(stub.localStore.apk_tw_history.length, 2);
  assert.equal(stub.localStore.apk_tw_history.find((item) => item.date === '2026-12-20').trigger, 'manual');

  const replaced = await sendMessage(stub, {
    action: 'importData',
    mode: 'replace',
    data: {
      logs: [{ timestamp: 500, message: 'only', success: true }],
      history: [{ date: '2026-12-23', timestamp: 500, trigger: 'import' }]
    }
  });
  assert.equal(replaced.success, true);
  assert.equal(replaced.mode, 'replace');
  assert.equal(stub.localStore.apk_tw_logs.length, 1);
  assert.equal(stub.localStore.apk_tw_history.length, 1);
});

test('retention limits applied logs/history and automatic backups can be created and restored', async () => {
  const stub = createChromeStub({
    cookies: [AUTH_COOKIE],
    sync: {
      notifications: false,
      signInTime: '05:15',
      weeklyTaskEnabled: false,
      logRetentionCount: 10,
      historyRetentionDays: 30,
      autoBackupEnabled: true,
      retryCutoffEnabled: false
    },
    local: {
      apk_tw_logs: Array.from({ length: 10 }, (_, index) => ({
        timestamp: 1000 + index,
        message: `old-${index}`,
        success: true
      }))
    }
  });
  globalThis.fetch = async (url) => {
    if (String(url).includes('plugin.php')) return jsonResponse('{"message":"簽到成功"}');
    return jsonResponse('<input name="formhash" value="deadbeef">');
  };
  await loadBackground(stub);

  const result = await sendMessage(stub, { action: 'manualSignIn' });
  assert.equal(result.success, true);
  const logs = await sendMessage(stub, { action: 'getLogs' });
  assert.equal(logs.length, 10, 'logs should be capped at logRetentionCount');
  assert.equal(logs[0].message, '簽到成功');

  const backup = await sendMessage(stub, { action: 'backupNow' });
  assert.equal(backup.success, true);
  assert.equal(backup.backup.available, true);
  assert.ok(backup.backup.createdAt);

  await sendMessage(stub, { action: 'saveSettings', settings: { signInTime: '08:40' } });
  assert.equal(stub.syncStore.signInTime, '08:40');

  const restored = await sendMessage(stub, { action: 'restoreAutoBackup' });
  assert.equal(restored.success, true);
  assert.equal(stub.syncStore.signInTime, '05:15');

  const info = await sendMessage(stub, { action: 'getBackupInfo' });
  assert.equal(info.available, true);
});

test('taipei schedule, clear-logs and diagnostics expose weekly and guard metadata', async () => {
  const stub = createChromeStub({
    cookies: [AUTH_COOKIE],
    sync: { notifications: false, useTaipeiTime: true, weeklyTaskEnabled: true }
  });
  globalThis.fetch = async () => jsonResponse('<input name="formhash" value="deadbeef">');
  await loadBackground(stub);
  const diag = await sendMessage(stub, { action: 'getDiagnostics' });
  assert.equal(diag.scheduleTimeZone, 'Asia/Taipei');
  assert.equal(diag.schemaVersion, 2);
  assert.ok(diag.nextWeeklyTaskTime);
  assert.equal(diag.siteChange.detected, false);

  const cached = await sendMessage(stub, { action: 'getCachedStatus' });
  assert.ok(cached.nextWeeklyTaskTime);
  assert.equal(cached.siteChanged, false);

  const weeklyHistory = await sendMessage(stub, { action: 'getWeeklyHistory' });
  assert.ok(Array.isArray(weeklyHistory));
});

test('history and weekly statistics actions return computed data', async () => {
  const { getIsoWeekId } = await import('../lib/time.js');
  const currentWeek = getIsoWeekId();
  const stub = createChromeStub({
    cookies: [AUTH_COOKIE],
    sync: { notifications: false, weeklyTaskEnabled: false },
    local: {
      apk_tw_history: [{ date: '2026-12-23', timestamp: 1000, trigger: 'auto' }],
      apk_tw_weekly_history: [
        { week: currentWeek, timestamp: Date.now(), trigger: 'weekly' },
        { week: '2020-W01', timestamp: 1, trigger: 'auto' }
      ]
    }
  });
  globalThis.fetch = async () => jsonResponse('<html></html>');
  await loadBackground(stub);

  const history = await sendMessage(stub, { action: 'getHistory' });
  assert.equal(history.length, 1);
  const stats = await sendMessage(stub, { action: 'getStats' });
  assert.equal(stats.weekly.totalWeeks, 2);
  assert.ok(stats.weekly.currentStreak >= 1);
  const weekly = await sendMessage(stub, { action: 'getWeeklyStats' });
  assert.equal(weekly.totalWeeks, 2);
  assert.equal(weekly.recentWeeks.at(-1).week, currentWeek);
  assert.equal(weekly.recentWeeks.at(-1).claimed, true);
});

test('debug mode records redacted debug logs and diagnostics bundle is sanitized', async () => {
  const stub = createChromeStub({
    cookies: [AUTH_COOKIE],
    sync: {
      notifications: false,
      weeklyTaskEnabled: false,
      debugMode: true,
      retryCutoffEnabled: false
    },
    local: {
      apk_tw_logs: [{ timestamp: 1, message: 'cookie=secret formhash=abcdef1234567890', success: false }]
    }
  });
  globalThis.fetch = async (url) => {
    if (String(url).includes('plugin.php')) return jsonResponse('{"message":"簽到成功"}');
    return jsonResponse('<input name="formhash" value="deadbeef">');
  };
  await loadBackground(stub);

  const result = await sendMessage(stub, { action: 'manualSignIn' });
  assert.equal(result.success, true);
  const logs = await sendMessage(stub, { action: 'getDebugLogs' });
  assert.ok(logs.length >= 1);
  assert.ok(logs.some((entry) => entry.category === 'signin' && entry.message.includes('success=true')));
  assert.ok(logs.some((entry) => entry.category === 'log'));

  const diag = await sendMessage(stub, { action: 'getDiagnostics' });
  assert.equal(diag.debugMode, true);
  assert.ok(diag.debugLogCount >= 1);

  const bundle = await sendMessage(stub, { action: 'exportDiagnosticsBundle' });
  assert.equal(bundle.kind, 'apk-tw-diagnostics-bundle');
  assert.equal('userAgent' in bundle.diagnostics, false);
  const rawBundle = JSON.stringify(bundle);
  assert.ok(!rawBundle.includes('secret'));
  assert.ok(!rawBundle.includes('abcdef1234567890'));

  const cleared = await sendMessage(stub, { action: 'clearDebugLogs' });
  assert.equal(cleared, true);
  assert.equal((await sendMessage(stub, { action: 'getDebugLogs' })).length, 0);
});

test('debug logs stay empty when debug mode is disabled', async () => {
  const stub = createChromeStub({
    cookies: [AUTH_COOKIE],
    sync: { notifications: false, weeklyTaskEnabled: false, debugMode: false }
  });
  globalThis.fetch = async (url) => {
    if (String(url).includes('plugin.php')) return jsonResponse('{"message":"簽到成功"}');
    return jsonResponse('<input name="formhash" value="deadbeef">');
  };
  await loadBackground(stub);
  await sendMessage(stub, { action: 'manualSignIn' });
  assert.deepEqual(await sendMessage(stub, { action: 'getDebugLogs' }), []);
  const diag = await sendMessage(stub, { action: 'getDiagnostics' });
  assert.equal(diag.debugMode, false);
  assert.equal(diag.debugLogCount, 0);
});

test('missing optional cookie permission is reported and can be granted later', async () => {
  const stub = createChromeStub({
    cookies: [AUTH_COOKIE],
    permissions: [],
    sync: { notifications: false, weeklyTaskEnabled: false }
  });
  await loadBackground(stub);
  assert.equal(stub.listeners.cookie.length, 0);

  const cached = await sendMessage(stub, { action: 'getCachedStatus' });
  assert.equal(cached.needsCookiePermission, true);
  assert.equal(cached.isLoggedIn, false);
  assert.equal(cached.message, '請授予 Cookie 權限');

  const status = await sendMessage(stub, { action: 'checkSignInStatus' });
  assert.equal(status.needsCookiePermission, true);

  const blocked = await sendMessage(stub, { action: 'manualSignIn' });
  assert.equal(blocked.success, false);
  assert.equal(blocked.errorCode, 'cookie_permission_required');

  stub.grantedPermissions.add('cookies');
  const refreshed = await sendMessage(stub, { action: 'refreshPermissions' });
  assert.equal(refreshed.permissions.cookies, true);
  assert.equal(stub.listeners.cookie.length, 1);

  const diag = await sendMessage(stub, { action: 'getDiagnostics' });
  assert.equal(diag.cookiePermissionGranted, true);
});

test('custom Discuz site URL is used and requires optional host permission', async () => {
  const stub = createChromeStub({
    cookies: [AUTH_COOKIE],
    origins: [],
    sync: {
      notifications: false,
      weeklyTaskEnabled: false,
      siteBaseUrl: 'https://example.com/forum'
    }
  });
  const requested = [];
  globalThis.fetch = async (url) => {
    const href = String(url);
    requested.push(href);
    if (href.includes('plugin.php')) return jsonResponse('{"message":"簽到成功"}');
    return jsonResponse('<input name="formhash" value="deadbeef">');
  };
  await loadBackground(stub);

  const cached = await sendMessage(stub, { action: 'getCachedStatus' });
  assert.equal(cached.needsSitePermission, true);
  assert.equal(cached.siteBaseUrl, 'https://example.com/forum');

  const blocked = await sendMessage(stub, { action: 'manualSignIn' });
  assert.equal(blocked.errorCode, 'site_permission_required');
  assert.equal(requested.length, 0);

  stub.grantedOrigins.add('https://example.com/*');
  await sendMessage(stub, { action: 'refreshPermissions' });
  assert.ok(
    stub.registeredContentScripts.some(
      (script) => script.id === 'apk-tw-custom-site' && script.matches[0] === 'https://example.com/*'
    )
  );

  const result = await sendMessage(stub, { action: 'manualSignIn' });
  assert.equal(result.success, true);
  assert.ok(requested.includes('https://example.com/forum/forum.php'));
  assert.ok(requested.some((url) => url.startsWith('https://example.com/forum/plugin.php')));
});

test('saveSettings validates siteBaseUrl and resets site-specific state on change', async () => {
  const stub = createChromeStub({
    cookies: [AUTH_COOKIE],
    sync: { notifications: false },
    local: {
      apk_tw_signed_today: '2026-12-23',
      apk_tw_weekly_claimed: '2026-W52'
    }
  });
  await loadBackground(stub);

  const bad = await sendMessage(stub, {
    action: 'saveSettings',
    settings: { siteBaseUrl: 'http://example.com' }
  });
  assert.equal(bad.success, false);

  const ok = await sendMessage(stub, {
    action: 'saveSettings',
    settings: { siteBaseUrl: 'https://example.com/' }
  });
  assert.equal(ok.success, true);
  assert.equal(ok.settings.siteBaseUrl, 'https://example.com');
  assert.equal(stub.localStore.apk_tw_signed_today, undefined);
  assert.equal(stub.localStore.apk_tw_weekly_claimed, undefined);
});

test('revoking cookie permission detaches the cookie listener and requires permission again', async () => {
  const stub = createChromeStub({
    cookies: [AUTH_COOKIE],
    sync: { notifications: false, weeklyTaskEnabled: false }
  });
  await loadBackground(stub);
  assert.equal(stub.listeners.cookie.length, 1);

  stub.grantedPermissions.delete('cookies');
  assert.equal(stub.listeners.permissionRemoved.length, 1);
  stub.listeners.permissionRemoved[0]();
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.equal(stub.listeners.cookie.length, 0);

  const cached = await sendMessage(stub, { action: 'getCachedStatus' });
  assert.equal(cached.needsCookiePermission, true);
  assert.equal(cached.isLoggedIn, false);
});

test('background runs when only the browser namespace exists (Firefox-style)', async () => {
  const stub = createChromeStub({
    cookies: [AUTH_COOKIE],
    sync: { notifications: false, weeklyTaskEnabled: false }
  });
  globalThis.fetch = async (url) => {
    if (String(url).includes('plugin.php')) return jsonResponse('{"message":"簽到成功"}');
    return jsonResponse('<input name="formhash" value="deadbeef">');
  };
  await loadBackground(stub, { browserNamespace: true });

  const cached = await sendMessage(stub, { action: 'getCachedStatus' });
  assert.equal(cached.isLoggedIn, true);
  const result = await sendMessage(stub, { action: 'manualSignIn' });
  assert.equal(result.success, true);
});

test('concurrent menu synchronization never creates duplicate context menu items', async () => {
  const stub = createChromeStub({
    cookies: [AUTH_COOKIE],
    sync: { notifications: false, weeklyTaskEnabled: false }
  });
  await loadBackground(stub);
  assert.equal(stub.contextMenuItems.length, 3);

  await Promise.all([
    sendMessage(stub, { action: 'refreshPermissions' }),
    sendMessage(stub, { action: 'refreshPermissions' }),
    sendMessage(stub, { action: 'refreshPermissions' })
  ]);
  assert.equal(stub.contextMenuItems.length, 3);
  assert.deepEqual(
    stub.contextMenuItems.map((item) => item.id),
    ['apk-tw-manual-signin', 'apk-tw-check-status', 'apk-tw-open-forum']
  );
});

test('already-signed auto verification succeeds when endpoint returns unknown and page is signed', async () => {
  const { getTaipeiDateKey } = await import('../lib/time.js');
  const stub = createChromeStub({
    cookies: [AUTH_COOKIE],
    sync: {
      notifications: false,
      weeklyTaskEnabled: false,
      retryOnFailure: true,
      retryCutoffEnabled: false,
      debugMode: true
    },
    local: { apk_tw_signed_today: getTaipeiDateKey() }
  });
  globalThis.fetch = async (url) => {
    if (String(url).includes('plugin.php')) return jsonResponse('');
    return jsonResponse(
      '<input name="formhash" value="deadbeef"><a href="member.php?mod=logging&action=logout&formhash=deadbeef">登出</a><div>forum</div>'
    );
  };
  await loadBackground(stub);
  await stub.listeners.alarm[0]({ name: 'dailySignIn' });
  assert.equal(stub.localStore.apk_tw_last_result.success, true);
  assert.equal(stub.localStore.apk_tw_last_result.alreadySigned, undefined);
  assert.equal(stub.localStore.apk_tw_site_change_state, undefined);
  assert.equal(stub.alarms.has('retrySignIn'), false);
  const debugLogs = await sendMessage(stub, { action: 'getDebugLogs' });
  assert.ok(debugLogs.some((entry) => entry.message.includes('verify-existing')));
});

test('already-signed verification with a visible button clears local state and signs in again', async () => {
  const { getTaipeiDateKey } = await import('../lib/time.js');
  const stub = createChromeStub({
    cookies: [AUTH_COOKIE],
    sync: { notifications: false, weeklyTaskEnabled: false },
    local: { apk_tw_signed_today: getTaipeiDateKey() }
  });
  let pluginCalls = 0;
  globalThis.fetch = async (url) => {
    if (String(url).includes('plugin.php')) {
      pluginCalls += 1;
      return jsonResponse(pluginCalls === 1 ? '' : '{"message":"簽到成功"}');
    }
    return jsonResponse(
      '<input name="formhash" value="deadbeef"><a id="my_amupper" class="amupper">簽到</a>'
    );
  };
  await loadBackground(stub);
  const result = await sendMessage(stub, { action: 'manualSignIn' });
  assert.equal(result.success, true);
  assert.equal(pluginCalls, 3);
  assert.equal(typeof stub.localStore.apk_tw_signed_today, 'string');
  assert.equal(stub.localStore.apk_tw_last_result.success, true);
});

test('clearing site change guard also clears stale retry state and alarms', async () => {
  const stub = createChromeStub({
    cookies: [AUTH_COOKIE],
    sync: { notifications: false, weeklyTaskEnabled: false },
    local: {
      apk_tw_site_change_state: { count: 3, detected: true, reason: 'unknown' },
      apk_tw_retry_state: { attempts: 1, date: '2026-12-24' },
      apk_tw_next_retry: Date.now() + 60000
    }
  });
  stub.alarms.set('retrySignIn', { name: 'retrySignIn', scheduledTime: Date.now() + 60000 });
  await loadBackground(stub);
  const cleared = await sendMessage(stub, { action: 'clearSiteChangeGuard' });
  assert.equal(cleared.success, true);
  assert.equal(stub.localStore.apk_tw_site_change_state, undefined);
  assert.equal(stub.localStore.apk_tw_retry_state, undefined);
  assert.equal(stub.localStore.apk_tw_next_retry, undefined);
  assert.equal(stub.alarms.has('retrySignIn'), false);
});

test('unknown endpoint response falls back to forum page signed state', async () => {
  const stub = createChromeStub({
    cookies: [AUTH_COOKIE],
    sync: { notifications: false, weeklyTaskEnabled: false }
  });
  globalThis.fetch = async (url) => {
    if (String(url).includes('plugin.php')) return jsonResponse('');
    return jsonResponse(
      '<input name="formhash" value="deadbeef"><a href="member.php?mod=logging&action=logout&formhash=deadbeef">登出</a><div>forum</div>'
    );
  };
  await loadBackground(stub);
  const result = await sendMessage(stub, { action: 'manualSignIn' });
  assert.equal(result.success, true);
  assert.equal(result.alreadySigned, true);
  assert.equal(result.verified, true);
  assert.equal(typeof stub.localStore.apk_tw_signed_today, 'string');
  assert.equal(stub.localStore.apk_tw_last_result.success, true);
  assert.equal(stub.localStore.apk_tw_site_change_state, undefined);
});

test('endpoint reconfirmation overrides a stale sign-in button during verification', async () => {
  const stub = createChromeStub({
    cookies: [AUTH_COOKIE],
    sync: { notifications: false, weeklyTaskEnabled: false }
  });
  let pluginCalls = 0;
  globalThis.fetch = async (url) => {
    if (String(url).includes('plugin.php')) {
      pluginCalls += 1;
      return jsonResponse('{"message":"簽到成功"}');
    }
    return jsonResponse(
      '<input name="formhash" value="deadbeef"><a id="my_amupper" class="amupper">簽到</a>'
    );
  };
  await loadBackground(stub);
  const result = await sendMessage(stub, { action: 'manualSignIn' });
  assert.equal(result.success, true);
  assert.equal(result.verified, true);
  assert.ok(pluginCalls >= 2);
  assert.equal(typeof stub.localStore.apk_tw_signed_today, 'string');
});

test('custom sign-in selector and plugin path are used and validated', async () => {
  const stub = createChromeStub({
    cookies: [AUTH_COOKIE],
    sync: {
      notifications: false,
      weeklyTaskEnabled: false,
      signInButtonSelector: '#custom-signin',
      signInPluginPath: '/plugin.php?id=custom:sign&formhash={formhash}'
    }
  });
  const requested = [];
  globalThis.fetch = async (url) => {
    const href = String(url);
    requested.push(href);
    if (href.includes('plugin.php')) return jsonResponse('{"message":"簽到成功"}');
    return jsonResponse('<input name="formhash" value="deadbeef">');
  };
  await loadBackground(stub);
  const result = await sendMessage(stub, { action: 'manualSignIn' });
  assert.equal(result.success, true);
  assert.ok(requested.includes('https://apk.tw/plugin.php?id=custom:sign&formhash=deadbeef'));

  const badPath = await sendMessage(stub, {
    action: 'saveSettings',
    settings: { signInPluginPath: 'plugin.php?formhash={formhash}' }
  });
  assert.equal(badPath.success, false);
  const badSelector = await sendMessage(stub, {
    action: 'saveSettings',
    settings: { signInButtonSelector: '' }
  });
  assert.equal(badSelector.success, false);
});

test('site profiles keep independent state and history when switching', async () => {
  const stub = createChromeStub({
    cookies: [AUTH_COOKIE],
    origins: ['https://apk.tw/*', 'https://example.com/*'],
    sync: {
      notifications: false,
      weeklyTaskEnabled: false,
      siteBaseUrl: 'https://apk.tw',
      weeklyTaskId: '7'
    },
    local: {
      apk_tw_history: [{ date: '2026-12-23', timestamp: 1000, trigger: 'auto' }],
      apk_tw_signed_today: '2026-12-23'
    }
  });
  globalThis.fetch = async (url) => {
    if (String(url).includes('plugin.php')) return jsonResponse('{"message":"簽到成功"}');
    return jsonResponse('<input name="formhash" value="deadbeef">');
  };
  await loadBackground(stub);

  const saved = await sendMessage(stub, {
    action: 'saveSiteProfile',
    profile: { name: 'Example', siteBaseUrl: 'https://example.com', weeklyTaskId: '12' }
  });
  assert.equal(saved.success, true);
  const example = saved.profiles.find((profile) => profile.siteBaseUrl === 'https://example.com');
  assert.ok(example);

  const switched = await sendMessage(stub, { action: 'switchSiteProfile', id: example.id });
  assert.equal(switched.success, true);
  assert.equal(switched.settings.siteBaseUrl, 'https://example.com');
  assert.equal(switched.settings.weeklyTaskId, '12');
  assert.equal(stub.localStore.apk_tw_history, undefined);
  assert.equal(stub.localStore.apk_tw_signed_today, undefined);

  const signed = await sendMessage(stub, { action: 'manualSignIn' });
  assert.equal(signed.success, true);
  assert.equal(stub.localStore.apk_tw_history.length, 1);
  const exampleHistoryDate = stub.localStore.apk_tw_history[0].date;

  const currentProfiles = (await sendMessage(stub, { action: 'getSiteProfiles' })).profiles;
  const apkProfile = currentProfiles.find((profile) => profile.siteBaseUrl === 'https://apk.tw');
  const back = await sendMessage(stub, { action: 'switchSiteProfile', id: apkProfile.id });
  assert.equal(back.success, true);
  assert.equal(back.settings.siteBaseUrl, 'https://apk.tw');
  assert.equal(stub.localStore.apk_tw_history.length, 1);
  assert.equal(stub.localStore.apk_tw_history[0].date, '2026-12-23');

  const again = await sendMessage(stub, { action: 'switchSiteProfile', id: example.id });
  assert.equal(again.success, true);
  assert.equal(stub.localStore.apk_tw_history.length, 1);
  assert.equal(stub.localStore.apk_tw_history[0].date, exampleHistoryDate);

  const deleteActive = await sendMessage(stub, { action: 'deleteSiteProfile', id: example.id });
  assert.equal(deleteActive.success, false);
  await sendMessage(stub, { action: 'switchSiteProfile', id: apkProfile.id });
  const deleted = await sendMessage(stub, { action: 'deleteSiteProfile', id: example.id });
  assert.equal(deleted.success, true);
  assert.ok(!deleted.profiles.some((profile) => profile.siteBaseUrl === 'https://example.com'));
});

test('multiple auto backups respect retention and support restore and delete by id', async () => {
  const stub = createChromeStub({
    cookies: [AUTH_COOKIE],
    sync: {
      notifications: false,
      autoBackupEnabled: true,
      autoBackupRetentionCount: 2,
      signInTime: '09:00'
    }
  });
  await loadBackground(stub);

  const first = await sendMessage(stub, { action: 'backupNow' });
  assert.equal(first.success, true);
  const firstId = first.backup.backups[0].id;
  await new Promise((resolve) => setTimeout(resolve, 5));
  await sendMessage(stub, { action: 'saveSettings', settings: { signInTime: '10:00' } });
  const second = await sendMessage(stub, { action: 'backupNow' });
  assert.equal(second.success, true);
  await new Promise((resolve) => setTimeout(resolve, 5));
  await sendMessage(stub, { action: 'saveSettings', settings: { signInTime: '11:00' } });
  const third = await sendMessage(stub, { action: 'backupNow' });
  assert.equal(third.success, true);

  const list = await sendMessage(stub, { action: 'getBackups' });
  assert.equal(list.length, 2);
  assert.ok(!list.some((backup) => backup.id === firstId));
  const olderId = list[1].id;
  const restored = await sendMessage(stub, { action: 'restoreAutoBackup', backupId: olderId });
  assert.equal(restored.success, true);
  assert.equal(stub.syncStore.signInTime, '10:00');

  const removed = await sendMessage(stub, { action: 'deleteAutoBackup', backupId: list[0].id });
  assert.equal(removed.success, true);
  assert.equal(removed.remaining, 1);
  const missing = await sendMessage(stub, { action: 'deleteAutoBackup', backupId: 'nope' });
  assert.equal(missing.success, false);
});

test('weekly task auto-detection selects a claimable task id from the task list', async () => {
  const stub = createChromeStub({
    cookies: [AUTH_COOKIE],
    sync: {
      notifications: false,
      weeklyTaskEnabled: true,
      weeklyTaskId: '7',
      weeklyTaskAutoDetect: true
    }
  });
  const requested = [];
  globalThis.fetch = async (url) => {
    const href = String(url);
    requested.push(href);
    if (href.endsWith('/home.php?mod=task')) {
      return jsonResponse(
        '<a href="home.php?mod=task&amp;do=view&amp;id=9">task 9</a><a href="home.php?mod=task&amp;do=view&amp;id=12">task 12</a>'
      );
    }
    if (href.includes('mod=task') && href.includes('do=view') && href.includes('id=9')) {
      return jsonResponse('<div>任務不存在</div>');
    }
    if (href.includes('mod=task') && href.includes('do=view') && href.includes('id=12')) {
      return jsonResponse(
        '<input name="formhash" value="deadbeef"><a href="home.php?mod=task&amp;do=apply&amp;id=12">申請</a>'
      );
    }
    if (href.includes('do=apply') && href.includes('id=12')) {
      return jsonResponse('{"message":"申請成功"}');
    }
    if (href.includes('do=draw') && href.includes('id=12')) {
      return jsonResponse('<root><![CDATA[領取成功，獲得 10 積分]]></root>');
    }
    return jsonResponse('{}', 404);
  };
  await loadBackground(stub);
  const result = await sendMessage(stub, { action: 'claimWeeklyTask' });
  assert.equal(result.claimed, true);
  assert.ok(requested.includes('https://apk.tw/home.php?mod=task&do=apply&id=12&formhash=deadbeef'));
  assert.ok(requested.some((url) => url.includes('do=draw') && url.includes('id=12')));
});

test('weekly task auto-detection prefers the configured task id over claimed other tasks', async () => {
  const stub = createChromeStub({
    cookies: [AUTH_COOKIE],
    sync: {
      notifications: false,
      weeklyTaskEnabled: true,
      weeklyTaskId: '7',
      weeklyTaskAutoDetect: true
    }
  });
  const requested = [];
  globalThis.fetch = async (url) => {
    const href = String(url);
    requested.push(href);
    if (href.endsWith('/home.php?mod=task')) {
      return jsonResponse(
        '<a href="home.php?mod=task&amp;do=view&amp;id=9">task 9</a><a href="home.php?mod=task&amp;do=view&amp;id=7">task 7</a>'
      );
    }
    if (href.includes('mod=task') && href.includes('do=view') && href.includes('id=9')) {
      return jsonResponse('<div>任務已完成，獎勵已領取</div>');
    }
    if (href.includes('mod=task') && href.includes('do=view') && href.includes('id=7')) {
      return jsonResponse(
        '<input name="formhash" value="deadbeef"><a href="home.php?mod=task&amp;do=apply&amp;id=7">申請</a>'
      );
    }
    if (href.includes('do=apply') && href.includes('id=7')) {
      return jsonResponse('{"message":"申請成功"}');
    }
    if (href.includes('do=draw') && href.includes('id=7')) {
      return jsonResponse('<root><![CDATA[領取成功，獲得 10 積分]]></root>');
    }
    return jsonResponse('{}', 404);
  };
  await loadBackground(stub);
  const result = await sendMessage(stub, { action: 'claimWeeklyTask' });
  assert.equal(result.claimed, true);
  assert.ok(requested.includes('https://apk.tw/home.php?mod=task&do=apply&id=7&formhash=deadbeef'));
  assert.ok(requested.some((url) => url.includes('do=draw') && url.includes('id=7')));
  assert.ok(
    !requested.some((url) => (url.includes('do=apply') || url.includes('do=draw')) && url.includes('id=9'))
  );
});

test('weekly task auto-detection does not treat another claimed task as the weekly reward', async () => {
  const stub = createChromeStub({
    cookies: [AUTH_COOKIE],
    sync: {
      notifications: false,
      weeklyTaskEnabled: true,
      weeklyTaskId: '7',
      weeklyTaskAutoDetect: true
    }
  });
  const requested = [];
  globalThis.fetch = async (url) => {
    const href = String(url);
    requested.push(href);
    if (href.endsWith('/home.php?mod=task')) {
      return jsonResponse('<a href="home.php?mod=task&amp;do=view&amp;id=9">task 9</a>');
    }
    if (href.includes('mod=task') && href.includes('do=view') && href.includes('id=9')) {
      return jsonResponse('<div>任務已完成，獎勵已領取</div>');
    }
    if (href.includes('mod=task') && href.includes('do=view') && href.includes('id=7')) {
      return jsonResponse('<div>找不到任務</div>');
    }
    return jsonResponse('{}', 404);
  };
  await loadBackground(stub);
  const result = await sendMessage(stub, { action: 'claimWeeklyTask' });
  assert.equal(result.claimed, false);
  assert.equal(stub.localStore.apk_tw_weekly_claimed, undefined);
  assert.ok(
    !requested.some((url) => (url.includes('do=apply') || url.includes('do=draw')) && url.includes('id=9'))
  );
});

test('debug log retention hours removes old debug entries', async () => {
  const oldTimestamp = Date.now() - 2 * 60 * 60 * 1000;
  const stub = createChromeStub({
    cookies: [AUTH_COOKIE],
    sync: {
      notifications: false,
      weeklyTaskEnabled: false,
      debugMode: true,
      debugLogRetentionHours: 1
    },
    local: {
      apk_tw_debug_logs: [{ timestamp: oldTimestamp, category: 'signin', message: 'old entry', detail: null }]
    }
  });
  globalThis.fetch = async (url) => {
    if (String(url).includes('plugin.php')) return jsonResponse('{"message":"簽到成功"}');
    return jsonResponse('<input name="formhash" value="deadbeef">');
  };
  await loadBackground(stub);
  await sendMessage(stub, { action: 'manualSignIn' });
  const logs = await sendMessage(stub, { action: 'getDebugLogs' });
  assert.ok(logs.length >= 1);
  assert.ok(!logs.some((entry) => entry.message === 'old entry'));
});

test('login credentials are stored locally, reported without secrets, and can be cleared', async () => {
  const stub = createChromeStub({
    cookies: [AUTH_COOKIE],
    sync: { notifications: false, weeklyTaskEnabled: false }
  });
  await loadBackground(stub);
  const missing = await sendMessage(stub, { action: 'autoLogin' });
  assert.equal(missing.success, false);
  assert.equal(missing.errorCode, 'login_credentials_missing');

  const saved = await sendMessage(stub, {
    action: 'saveLoginCredentials',
    credentials: {
      username: 'alice',
      password: 'secret-password',
      questionId: '3',
      answer: 'Taipei',
      cookietime: true
    }
  });
  assert.equal(saved.success, true);
  assert.equal(saved.status.configured, true);
  assert.equal(saved.status.username, 'alice');
  assert.equal(saved.status.hasPassword, true);
  assert.equal(saved.status.hasAnswer, true);
  assert.equal(JSON.stringify(saved).includes('secret-password'), false);
  assert.equal(JSON.stringify(saved).includes('Taipei'), false);
  assert.equal(stub.localStore.apk_tw_login_credentials.password, 'secret-password');

  const status = await sendMessage(stub, { action: 'getLoginCredentialStatus' });
  assert.equal(status.configured, true);
  assert.equal(status.questionId, '3');

  const cleared = await sendMessage(stub, { action: 'clearLoginCredentials' });
  assert.equal(cleared.success, true);
  assert.equal(cleared.status.configured, false);
  assert.equal(stub.localStore.apk_tw_login_credentials, undefined);
});

test('auto login armed state is shared with the login page helper and limited to three submits', async () => {
  const stub = createChromeStub({
    cookies: [AUTH_COOKIE],
    sync: { notifications: false, weeklyTaskEnabled: false, debugMode: true }
  });
  await loadBackground(stub);
  await sendMessage(stub, {
    action: 'saveLoginCredentials',
    credentials: { username: 'alice', password: 'secret-password', questionId: '0', cookietime: true }
  });

  const idle = await sendMessage(stub, { action: 'getAutoLoginArmedState' });
  assert.equal(idle.armed, false);

  stub.localStore.apk_tw_auto_login_armed = {
    armed: true,
    tabId: 101,
    submitCount: 0,
    createdAt: Date.now(),
    expiresAt: Date.now() + 60_000
  };
  const armed = await sendMessage(stub, { action: 'getAutoLoginArmedState' });
  assert.equal(armed.armed, true);
  assert.equal(armed.credentials.username, 'alice');
  assert.equal(armed.credentials.password, 'secret-password');

  for (let i = 1; i <= 3; i++) {
    const res = await sendMessage(stub, {
      action: 'reportAutoLoginState',
      event: 'submitted',
      message: 'click login',
      detail: { checkboxChecked: true }
    });
    assert.equal(res.allow, true);
    assert.equal(stub.localStore.apk_tw_auto_login_armed.submitCount, i);
  }
  const fourth = await sendMessage(stub, {
    action: 'reportAutoLoginState',
    event: 'submitted',
    message: 'click login',
    detail: null
  });
  assert.equal(fourth.allow, false);

  const logs = await sendMessage(stub, { action: 'getDebugLogs' });
  assert.ok(logs.some((entry) => entry.category === 'login' && entry.message.includes('submitted')));

  stub.localStore.apk_tw_auto_login_armed = {
    armed: true,
    tabId: 101,
    submitCount: 0,
    createdAt: Date.now() - 120_000,
    expiresAt: Date.now() - 1
  };
  const expired = await sendMessage(stub, { action: 'getAutoLoginArmedState' });
  assert.equal(expired.armed, false);

  stub.localStore.apk_tw_auto_login_armed = {
    armed: true,
    tabId: 101,
    submitCount: 0,
    createdAt: Date.now(),
    expiresAt: Date.now() + 60_000
  };
  await sendMessage(stub, { action: 'clearLoginCredentials' });
  assert.equal(stub.localStore.apk_tw_auto_login_armed, undefined);
});

test('turnstile load failure is logged once per armed auto login attempt', async () => {
  const stub = createChromeStub({
    cookies: [AUTH_COOKIE],
    sync: { notifications: false, weeklyTaskEnabled: false, debugMode: true }
  });
  await loadBackground(stub);
  stub.localStore.apk_tw_auto_login_armed = {
    armed: true,
    tabId: 101,
    submitCount: 0,
    createdAt: Date.now(),
    expiresAt: Date.now() + 60_000
  };

  const first = await sendMessage(stub, {
    action: 'reportAutoLoginState',
    event: 'turnstile_failed',
    message: 'Cloudflare 驗證框載入失敗: 驗證框載入失敗，可能被廣告阻擋器擋住',
    detail: { turnstileMessage: '驗證框載入失敗，可能被廣告阻擋器擋住' }
  });
  assert.equal(first.success, true);
  await sendMessage(stub, {
    action: 'reportAutoLoginState',
    event: 'turnstile_failed',
    message: 'Cloudflare 驗證框載入失敗: again',
    detail: null
  });

  const logs = await sendMessage(stub, { action: 'getLogs' });
  const hits = logs.filter((entry) => entry.message.includes('Cloudflare 驗證框載入失敗'));
  assert.equal(hits.length, 1);
  assert.equal(hits[0].success, false);
  assert.equal(stub.localStore.apk_tw_auto_login_armed.turnstileFailLogged, true);
});

test('test notification and alarm rescheduling actions work', async () => {
  const stub = createChromeStub({
    cookies: [AUTH_COOKIE],
    sync: { notifications: false, signInTime: '09:30', weeklyTaskEnabled: false }
  });
  await loadBackground(stub);
  const before = stub.notifications.length;
  const tested = await sendMessage(stub, { action: 'testNotification' });
  assert.equal(tested.success, true);
  assert.equal(stub.notifications.length, before + 1);

  const rearmed = await sendMessage(stub, { action: 'rescheduleAlarms' });
  assert.equal(rearmed.success, true);
  assert.equal(typeof rearmed.nextAlarmTime, 'number');
});

test('resetWeeklyClaimState clears claimed state and weekly retry data', async () => {
  const stub = createChromeStub({
    cookies: [AUTH_COOKIE],
    sync: { notifications: false, weeklyTaskEnabled: false },
    local: {
      apk_tw_weekly_claimed: '2026-W52',
      apk_tw_weekly_last_result: { success: true },
      apk_tw_weekly_retry_state: { week: '2026-W52', attempts: 1 },
      apk_tw_next_weekly_retry: Date.now() + 60000,
      apk_tw_weekly_history: [{ week: '2026-W52', timestamp: 1, trigger: 'weekly' }]
    }
  });
  stub.alarms.set('weeklyRetry', { name: 'weeklyRetry', scheduledTime: Date.now() + 60000 });
  await loadBackground(stub);
  const res = await sendMessage(stub, { action: 'resetWeeklyClaimState' });
  assert.equal(res.success, true);
  assert.equal(stub.localStore.apk_tw_weekly_claimed, undefined);
  assert.equal(stub.localStore.apk_tw_weekly_last_result, undefined);
  assert.equal(stub.localStore.apk_tw_weekly_retry_state, undefined);
  assert.equal(stub.localStore.apk_tw_next_weekly_retry, undefined);
  assert.equal(stub.localStore.apk_tw_weekly_history.length, 1);
  assert.equal(stub.alarms.has('weeklyRetry'), false);
});

test('history, weekly history, backup and local data management actions work', async () => {
  const stub = createChromeStub({
    cookies: [AUTH_COOKIE],
    origins: ['https://apk.tw/*', 'https://example.com/*'],
    sync: {
      notifications: false,
      siteBaseUrl: 'https://example.com',
      signInTime: '09:00'
    },
    local: {
      apk_tw_history: [
        { date: '2026-12-22', timestamp: 1000, trigger: 'auto' },
        { date: '2026-12-23', timestamp: 2000, trigger: 'manual' }
      ],
      apk_tw_weekly_history: [
        { week: '2026-W51', timestamp: 1000, trigger: 'weekly' },
        { week: '2026-W52', timestamp: 2000, trigger: 'weekly' }
      ],
      apk_tw_auto_backup: { createdAt: 123, data: { settings: {} } },
      apk_tw_logs: [{ timestamp: 1000, message: 'old log', success: true }],
      apk_tw_debug_logs: [{ timestamp: 1000, category: 'debug', message: 'debug' }],
      apk_tw_signed_today: '2026-12-23',
      apk_tw_last_result: { success: true }
    }
  });
  await loadBackground(stub);

  const badDate = await sendMessage(stub, { action: 'removeHistoryEntry', date: 'bad' });
  assert.equal(badDate.success, false);
  const removedDate = await sendMessage(stub, {
    action: 'removeHistoryEntry',
    date: '2026-12-22'
  });
  assert.equal(removedDate.success, true);
  assert.equal(stub.localStore.apk_tw_history.length, 1);
  assert.equal(stub.localStore.apk_tw_history[0].date, '2026-12-23');
  assert.equal(await sendMessage(stub, { action: 'clearHistory' }), true);
  assert.equal(stub.localStore.apk_tw_history, undefined);

  const badWeek = await sendMessage(stub, {
    action: 'removeWeeklyHistoryEntry',
    week: 'nope'
  });
  assert.equal(badWeek.success, false);
  const removedWeek = await sendMessage(stub, {
    action: 'removeWeeklyHistoryEntry',
    week: '2026-W51'
  });
  assert.equal(removedWeek.success, true);
  assert.equal(stub.localStore.apk_tw_weekly_history.length, 1);
  assert.equal(await sendMessage(stub, { action: 'clearWeeklyHistory' }), true);
  assert.equal(stub.localStore.apk_tw_weekly_history, undefined);

  assert.equal(await sendMessage(stub, { action: 'clearAutoBackup' }), true);
  assert.equal(stub.localStore.apk_tw_auto_backup, undefined);

  const reset = await sendMessage(stub, { action: 'resetSettings' });
  assert.equal(reset.success, true);
  assert.equal(reset.settings.siteBaseUrl, 'https://apk.tw');
  assert.equal(reset.settings.signInTime, '00:03');

  stub.localStore.apk_tw_logs = [{ timestamp: 1, message: 'log', success: true }];
  stub.localStore.apk_tw_history = [{ date: '2026-12-23', timestamp: 1, trigger: 'manual' }];
  stub.localStore.apk_tw_weekly_history = [{ week: '2026-W52', timestamp: 1, trigger: 'weekly' }];
  stub.localStore.apk_tw_debug_logs = [{ timestamp: 1, category: 'debug', message: 'x' }];
  stub.localStore.apk_tw_signed_today = '2026-12-23';
  const cleared = await sendMessage(stub, { action: 'clearAllLocalData' });
  assert.equal(cleared.success, true);
  assert.equal(stub.localStore.apk_tw_logs, undefined);
  assert.equal(stub.localStore.apk_tw_history, undefined);
  assert.equal(stub.localStore.apk_tw_weekly_history, undefined);
  assert.equal(stub.localStore.apk_tw_debug_logs, undefined);
  assert.equal(stub.localStore.apk_tw_signed_today, undefined);
  assert.equal(stub.localStore.apk_tw_last_result, undefined);
});
