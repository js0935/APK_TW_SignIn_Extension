import { getTaipeiDateKey, getIsoWeekId, TAIPEI_TIME_ZONE } from './lib/time.js';
import { computeStats, shiftDateKey } from './lib/stats.js';
import {
  DEFAULT_SIGN_IN_TIME,
  DEFAULT_REMINDER_TIME,
  DEFAULT_WEEKLY_TASK_TIME,
  DEFAULT_RETRY_CUTOFF_TIME,
  isValidTime,
  getNextScheduledTime,
  getTodayScheduledTime,
  getNextWeeklyScheduledTime,
  computeRetryDelayMs,
  isWithinQuietHours,
  isWeekend
} from './lib/schedule.js';
import {
  CURRENT_SCHEMA_VERSION,
  isValidDateKey,
  normalizeLogs,
  normalizeHistory,
  mergeLogs,
  mergeHistory,
  normalizeWeeklyHistory,
  mergeWeeklyHistory
} from './lib/schema.js';
import {
  classifySignInResponse,
  classifyWeeklyTaskView,
  classifyWeeklyActionResult,
  extractFormhash,
  extractWeeklyTaskIds,
  probeSignInHtml
} from './lib/parser.js';
import { computeWeeklyStats } from './lib/report.js';
import { buildDiagnosticsBundle, redactText, sanitizeDiagnosticValue } from './lib/diagnostics.js';
import {
  DEFAULT_SITE_BASE_URL,
  buildSiteUrl,
  cookieDomainMatches,
  getSiteHost,
  getSiteOrigin,
  isDefaultSite,
  isValidSiteBaseUrl,
  normalizeSiteBaseUrl,
  sitePermissionPattern
} from './lib/site.js';

const ext = globalThis.browser ?? globalThis.chrome;
const LOG_PREFIX = '[APK.TW]';
const DEBUG_LOG_LIMIT = 200;
const ALARM_NAME = 'dailySignIn';
const RETRY_ALARM = 'retrySignIn';
const REMINDER_ALARM = 'unsignedReminder';
const WEEKLY_ALARM = 'weeklyTask';
const WEEKLY_RETRY_ALARM = 'weeklyRetry';
const FORUM_PATH = '/forum.php';
const LOGIN_PATH = '/member.php?mod=logging&action=login';
const CUSTOM_CONTENT_SCRIPT_ID = 'apk-tw-custom-site';
const SITE_CHANGE_THRESHOLD = 3;
const AUTO_BACKUP_INTERVAL_MS = 7 * 24 * 60 * 60 * 1000;
const CONTEXT_MENUS = {
  MANUAL: 'apk-tw-manual-signin',
  STATUS: 'apk-tw-check-status',
  OPEN: 'apk-tw-open-forum'
};

const STORAGE_KEYS = {
  SETTINGS: 'apk_tw_settings',
  SCHEMA_VERSION: 'apk_tw_schema_version',
  LOGS: 'apk_tw_logs',
  SIGNED_TODAY: 'apk_tw_signed_today',
  WEEKLY_CLAIMED: 'apk_tw_weekly_claimed',
  WEEKLY_HISTORY: 'apk_tw_weekly_history',
  WEEKLY_LAST_RESULT: 'apk_tw_weekly_last_result',
  WEEKLY_RETRY_STATE: 'apk_tw_weekly_retry_state',
  NEXT_WEEKLY_RETRY: 'apk_tw_next_weekly_retry',
  NEXT_WEEKLY_TASK: 'apk_tw_next_weekly_task',
  LOCK: 'apk_tw_lock',
  LAST_SIGN_IN: 'apk_tw_last_sign_in',
  NEXT_ALARM: 'apk_tw_next_alarm',
  NEXT_REMINDER: 'apk_tw_next_reminder',
  SIGNIN_TAB: 'apk_tw_signin_tab',
  LAST_CONTENT_ATTEMPT: 'apk_tw_last_content_attempt',
  HISTORY: 'apk_tw_history',
  RETRY_STATE: 'apk_tw_retry_state',
  NEXT_RETRY: 'apk_tw_next_retry',
  LAST_LOGIN_TRIGGER: 'apk_tw_last_login_trigger',
  LAST_RESULT: 'apk_tw_last_result',
  REMINDER_NOTIFIED: 'apk_tw_reminder_notified',
  SITE_CHANGE_STATE: 'apk_tw_site_change_state',
  BACKUP_SNAPSHOT: 'apk_tw_backup_snapshot',
  AUTO_BACKUP: 'apk_tw_auto_backup',
  AUTO_BACKUPS: 'apk_tw_auto_backups',
  SITE_DATA: 'apk_tw_site_data',
  LOGIN_CREDENTIALS: 'apk_tw_login_credentials',
  DEBUG_LOGS: 'apk_tw_debug_logs'
};

const SITE_DATA_KEYS = [
  STORAGE_KEYS.LOGS,
  STORAGE_KEYS.SIGNED_TODAY,
  STORAGE_KEYS.WEEKLY_CLAIMED,
  STORAGE_KEYS.WEEKLY_HISTORY,
  STORAGE_KEYS.WEEKLY_LAST_RESULT,
  STORAGE_KEYS.WEEKLY_RETRY_STATE,
  STORAGE_KEYS.NEXT_WEEKLY_RETRY,
  STORAGE_KEYS.NEXT_WEEKLY_TASK,
  STORAGE_KEYS.LAST_SIGN_IN,
  STORAGE_KEYS.NEXT_ALARM,
  STORAGE_KEYS.NEXT_REMINDER,
  STORAGE_KEYS.LAST_CONTENT_ATTEMPT,
  STORAGE_KEYS.HISTORY,
  STORAGE_KEYS.RETRY_STATE,
  STORAGE_KEYS.NEXT_RETRY,
  STORAGE_KEYS.LAST_LOGIN_TRIGGER,
  STORAGE_KEYS.LAST_RESULT,
  STORAGE_KEYS.REMINDER_NOTIFIED,
  STORAGE_KEYS.SITE_CHANGE_STATE
];

const RETRYABLE_TRIGGERS = ['auto', 'startup', 'retry', 'login'];
const BADGE_COLORS = {
  success: '#2e7d32',
  warning: '#f9a825',
  error: '#c62828',
  idle: '#607d8b'
};

const DEFAULT_SETTINGS = {
  autoSignIn: true,
  signInTime: DEFAULT_SIGN_IN_TIME,
  useTaipeiTime: false,
  notifications: true,
  retryOnFailure: true,
  retryIntervalMinutes: 30,
  retryMaxAttempts: 3,
  retryBackoff: true,
  retryCutoffEnabled: true,
  retryCutoffTime: DEFAULT_RETRY_CUTOFF_TIME,
  randomDelayMinutes: 0,
  weeklyTaskEnabled: true,
  weeklyTaskId: '7',
  weeklyTaskAutoDetect: true,
  weeklyTaskTime: DEFAULT_WEEKLY_TASK_TIME,
  contentScriptSignIn: true,
  contentScriptScope: 'all',
  reminderEnabled: false,
  reminderTime: DEFAULT_REMINDER_TIME,
  theme: 'system',
  quietHoursEnabled: false,
  quietHoursStart: '23:00',
  quietHoursEnd: '08:00',
  logRetentionCount: 50,
  historyRetentionDays: 180,
  autoBackupEnabled: true,
  autoBackupRetentionCount: 3,
  skipWeekends: false,
  siteChangeGuardEnabled: true,
  debugMode: false,
  debugLogRetentionHours: 0,
  siteBaseUrl: DEFAULT_SITE_BASE_URL,
  signInButtonSelector: '#my_amupper',
  signInPluginPath: '/plugin.php?id=dsu_amupper:pper&infloat=1&ajax=1&formhash={formhash}',
  siteProfiles: []
};

const BOOLEAN_SETTING_KEYS = [
  'autoSignIn',
  'useTaipeiTime',
  'notifications',
  'retryOnFailure',
  'retryBackoff',
  'retryCutoffEnabled',
  'weeklyTaskEnabled',
  'weeklyTaskAutoDetect',
  'contentScriptSignIn',
  'reminderEnabled',
  'quietHoursEnabled',
  'autoBackupEnabled',
  'skipWeekends',
  'siteChangeGuardEnabled',
  'debugMode'
];

const INTEGER_SETTING_RANGES = {
  retryIntervalMinutes: [5, 180],
  retryMaxAttempts: [1, 10],
  randomDelayMinutes: [0, 60],
  logRetentionCount: [10, 500],
  historyRetentionDays: [30, 1095],
  debugLogRetentionHours: [0, 720],
  autoBackupRetentionCount: [1, 10]
};

const ENUM_SETTING_VALUES = {
  contentScriptScope: ['all', 'forum'],
  theme: ['system', 'light', 'dark']
};

const TIME_SETTING_LABELS = {
  signInTime: '簽到時間',
  reminderTime: '提醒時間',
  weeklyTaskTime: '每週任務時間',
  retryCutoffTime: '重試截止時間',
  quietHoursStart: '勿擾開始時間',
  quietHoursEnd: '勿擾結束時間'
};

const VERIFY_ATTEMPTS = 2;
const VERIFY_DELAY_MS = 1000;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function msg(key, fallback, ...substitutions) {
  try {
    const args = substitutions.length ? substitutions.map((value) => String(value)) : undefined;
    const localized = ext.i18n?.getMessage?.(key, args);
    if (localized) return localized;
  } catch {
    /* ignore i18n failures */
  }
  let text = fallback;
  substitutions.forEach((value, index) => {
    text = text.replace(new RegExp(`\\$${index + 1}`, 'g'), String(value));
  });
  return text;
}

async function fetchWithTimeout(url, options = {}, timeoutMs = 15000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      credentials: 'include',
      cache: 'no-store',
      ...options,
      signal: controller.signal
    });
  } finally {
    clearTimeout(timer);
  }
}

async function fetchWithRetry(url, options = {}, { timeoutMs = 15000, retries = 1 } = {}) {
  let lastError;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      return await fetchWithTimeout(url, options, timeoutMs);
    } catch (error) {
      lastError = error;
      if (attempt < retries) await sleep(1000 * (attempt + 1));
    }
  }
  throw lastError;
}

function normalizeSiteProfiles(raw, settings = {}) {
  const list = Array.isArray(raw) ? raw : [];
  const result = [];
  const seen = new Set();
  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const base = normalizeSiteBaseUrl(item.siteBaseUrl);
    if (!base || seen.has(base)) continue;
    seen.add(base);
    const taskId = String(item.weeklyTaskId ?? '').trim();
    result.push({
      id: String(item.id || `site-${base}`).slice(0, 120),
      name:
        String(item.name || base)
          .trim()
          .slice(0, 60) || base,
      siteBaseUrl: base,
      weeklyTaskId: /^\d{1,6}$/.test(taskId) ? taskId : '7',
      weeklyTaskAutoDetect:
        typeof item.weeklyTaskAutoDetect === 'boolean'
          ? item.weeklyTaskAutoDetect
          : settings.weeklyTaskAutoDetect !== false
    });
  }
  const activeBase = normalizeSiteBaseUrl(settings.siteBaseUrl) || DEFAULT_SITE_BASE_URL;
  if (!seen.has(activeBase)) {
    const taskId = String(settings.weeklyTaskId ?? '').trim();
    result.unshift({
      id: `site-${activeBase}`,
      name: activeBase.replace(/^https?:\/\//, ''),
      siteBaseUrl: activeBase,
      weeklyTaskId: /^\d{1,6}$/.test(taskId) ? taskId : '7',
      weeklyTaskAutoDetect: settings.weeklyTaskAutoDetect !== false
    });
  }
  return result;
}

function sanitizeSettings(input, base = DEFAULT_SETTINGS) {
  const result = { ...base };
  const source = input && typeof input === 'object' ? input : {};
  for (const key of BOOLEAN_SETTING_KEYS) {
    if (typeof source[key] === 'boolean') result[key] = source[key];
  }
  for (const key of Object.keys(TIME_SETTING_LABELS)) {
    if (isValidTime(source[key])) result[key] = source[key];
  }
  for (const [key, [min, max]] of Object.entries(INTEGER_SETTING_RANGES)) {
    const value = Number(source[key]);
    if (Number.isFinite(value)) {
      result[key] = Math.min(max, Math.max(min, Math.round(value)));
    }
  }
  for (const [key, allowed] of Object.entries(ENUM_SETTING_VALUES)) {
    if (allowed.includes(source[key])) result[key] = source[key];
  }
  if (source.weeklyTaskId !== undefined) {
    const id = String(source.weeklyTaskId).trim();
    if (/^\d{1,6}$/.test(id)) result.weeklyTaskId = id;
  }
  if (source.siteBaseUrl !== undefined) {
    const normalized = normalizeSiteBaseUrl(source.siteBaseUrl);
    if (normalized) result.siteBaseUrl = normalized;
  }
  if (typeof source.signInButtonSelector === 'string') {
    const selector = source.signInButtonSelector.trim();
    if (selector && selector.length <= 120) result.signInButtonSelector = selector;
  }
  if (typeof source.signInPluginPath === 'string') {
    const path = source.signInPluginPath.trim();
    if (path.startsWith('/') && path.includes('{formhash}') && path.length <= 300) {
      result.signInPluginPath = path;
    }
  }
  result.siteProfiles = normalizeSiteProfiles(
    source.siteProfiles !== undefined ? source.siteProfiles : base.siteProfiles,
    result
  );
  return result;
}

function getScheduleTimeZone(settings) {
  return settings?.useTaipeiTime ? TAIPEI_TIME_ZONE : 'local';
}

function sameJson(left, right) {
  try {
    return JSON.stringify(left) === JSON.stringify(right);
  } catch {
    return false;
  }
}

function redactSample(text) {
  return redactText(text, 240);
}

class APKTwBackground {
  constructor() {
    this._activeOp = null;
    this._notificationKinds = new Map();
    this._cookieListener = null;
    this._cookieListenerAttached = false;
    this._menuSync = Promise.resolve();
    this._siteSync = Promise.resolve();
    this.registerListeners();
    this.init();
  }

  registerListeners() {
    ext.runtime.onMessage.addListener((message, sender, sendResponse) => {
      this.handleMessage(message, sender, sendResponse);
      return true;
    });

    ext.runtime.onInstalled.addListener((details) => {
      const action = details.reason === 'install' ? '安裝' : '更新';
      console.log(`${LOG_PREFIX} 擴充${action}成功`);
      this.syncSiteIntegration().catch((error) => {
        console.warn(`${LOG_PREFIX} 同步站點整合失敗:`, error);
      });
    });

    ext.runtime.onStartup.addListener(() => {
      this.handleStartup().catch((error) => {
        console.error(`${LOG_PREFIX} 啟動檢查失敗:`, error);
      });
    });

    ext.commands?.onCommand?.addListener((command) => {
      if (command === 'manual-sign-in') {
        this.performAutoSignIn('manual').catch((error) => {
          console.error(`${LOG_PREFIX} 快捷鍵簽到失敗:`, error);
        });
      }
    });

    ext.contextMenus?.onClicked?.addListener((info) => {
      if (info.menuItemId === CONTEXT_MENUS.MANUAL) {
        this.performAutoSignIn('manual').catch((error) => {
          console.error(`${LOG_PREFIX} 右鍵簽到失敗:`, error);
        });
      } else if (info.menuItemId === CONTEXT_MENUS.STATUS) {
        this.handleContextStatus().catch((error) => {
          console.warn(`${LOG_PREFIX} 右鍵檢查狀態失敗:`, error);
        });
      } else if (info.menuItemId === CONTEXT_MENUS.OPEN) {
        this.openForum().catch(() => {});
      }
    });

    ext.notifications.onClicked.addListener((notificationId) => {
      this._notificationKinds.delete(notificationId);
      this.openForum().catch(() => {});
      this.clearNotification(notificationId);
    });

    ext.notifications.onButtonClicked?.addListener?.((notificationId, buttonIndex) => {
      const kind = this._notificationKinds.get(notificationId) || 'info';
      this._notificationKinds.delete(notificationId);
      this.clearNotification(notificationId);
      const actionable = kind === 'failure' || kind === 'reminder';
      if (actionable && buttonIndex === 0) {
        this.performAutoSignIn('manual').catch((error) => {
          console.error(`${LOG_PREFIX} 通知按鈕簽到失敗:`, error);
        });
      } else {
        this.openForum().catch(() => {});
      }
    });

    ext.alarms.onAlarm.addListener(async (alarm) => {
      if (alarm.name === ALARM_NAME) {
        try {
          await this.performAutoSignIn('auto');
        } catch (error) {
          console.error(`${LOG_PREFIX} 鬧鐘簽到失敗:`, error);
        } finally {
          await this.setupAlarms({ force: true });
        }
      } else if (alarm.name === RETRY_ALARM) {
        try {
          await ext.storage.local.remove(STORAGE_KEYS.NEXT_RETRY);
          await this.performAutoSignIn('retry');
        } catch (error) {
          console.error(`${LOG_PREFIX} 重試簽到失敗:`, error);
        }
      } else if (alarm.name === REMINDER_ALARM) {
        try {
          await this.handleReminderAlarm();
        } catch (error) {
          console.error(`${LOG_PREFIX} 未簽到提醒失敗:`, error);
        }
      } else if (alarm.name === WEEKLY_ALARM) {
        try {
          await this.handleWeeklyTaskAlarm();
        } catch (error) {
          console.error(`${LOG_PREFIX} 每週任務排程失敗:`, error);
        } finally {
          const settings = await this.getSettings();
          await this.setupWeeklyAlarm(settings, getScheduleTimeZone(settings));
        }
      } else if (alarm.name === WEEKLY_RETRY_ALARM) {
        try {
          await ext.storage.local.remove(STORAGE_KEYS.NEXT_WEEKLY_RETRY);
          await this.handleWeeklyRetryAlarm();
        } catch (error) {
          console.error(`${LOG_PREFIX} 每週任務重試失敗:`, error);
        }
      }
    });

    this._cookieListener = (changeInfo) => {
      this.handleCookieChange(changeInfo).catch((error) => {
        console.warn(`${LOG_PREFIX} 登入後自動簽到失敗:`, error);
      });
    };

    ext.permissions?.onAdded?.addListener?.(() => {
      this.handlePermissionsChanged().catch((error) => {
        console.warn(`${LOG_PREFIX} 處理權限變更失敗:`, error);
      });
    });
    ext.permissions?.onRemoved?.addListener?.(() => {
      this.handlePermissionsChanged().catch((error) => {
        console.warn(`${LOG_PREFIX} 處理權限變更失敗:`, error);
      });
    });
  }

  async handleCookieChange(changeInfo) {
    if (changeInfo.removed || !changeInfo.cookie) return;
    const settings = await this.getSettings();
    const host = getSiteHost(settings.siteBaseUrl);
    const cookie = changeInfo.cookie;
    if (!cookieDomainMatches(cookie.domain, host)) return;
    const isAuth = /(^|_)auth$/i.test(cookie.name) && !!cookie.value;
    const isUid =
      /(^|_)uid$/i.test(cookie.name) && /^\d+$/.test(cookie.value || '') && Number(cookie.value) > 0;
    if (!isAuth && !isUid) return;
    await this.handleLoginDetected();
  }

  async handlePermissionsChanged() {
    await this.syncCookieListener();
    await this.syncSiteIntegration();
    await this.updateBadge();
  }

  async init() {
    try {
      await this.migrateStorage();
      await this.cleanupOrphanTab();
      await this.applyRetention();
      await this.maybeCreateAutoBackup();
      await this.syncCookieListener();
      await this.syncSiteIntegration();
      await this.setupAlarms();
      await this.updateBadge();
    } catch (error) {
      console.error(`${LOG_PREFIX} 初始化失敗:`, error);
    }
  }

  async migrateStorage() {
    try {
      const data = await ext.storage.local.get([
        STORAGE_KEYS.SCHEMA_VERSION,
        STORAGE_KEYS.LOGS,
        STORAGE_KEYS.HISTORY,
        STORAGE_KEYS.WEEKLY_HISTORY
      ]);
      const version = Number(data[STORAGE_KEYS.SCHEMA_VERSION] || 1);
      if (version >= CURRENT_SCHEMA_VERSION) return;
      const patch = { [STORAGE_KEYS.SCHEMA_VERSION]: CURRENT_SCHEMA_VERSION };
      if (data[STORAGE_KEYS.LOGS] !== undefined) {
        patch[STORAGE_KEYS.LOGS] = normalizeLogs(data[STORAGE_KEYS.LOGS], 500);
      }
      if (data[STORAGE_KEYS.HISTORY] !== undefined) {
        patch[STORAGE_KEYS.HISTORY] = normalizeHistory(data[STORAGE_KEYS.HISTORY], 3650);
      }
      if (data[STORAGE_KEYS.WEEKLY_HISTORY] !== undefined) {
        patch[STORAGE_KEYS.WEEKLY_HISTORY] = normalizeWeeklyHistory(data[STORAGE_KEYS.WEEKLY_HISTORY], 520);
      }
      await ext.storage.local.set(patch);
      console.log(`${LOG_PREFIX} 資料結構已遷移至 schema ${CURRENT_SCHEMA_VERSION}`);
    } catch (error) {
      console.warn(`${LOG_PREFIX} 資料結構遷移失敗:`, error);
    }
  }

  async applyRetention() {
    try {
      const settings = await this.getSettings();
      const data = await ext.storage.local.get([
        STORAGE_KEYS.LOGS,
        STORAGE_KEYS.HISTORY,
        STORAGE_KEYS.WEEKLY_HISTORY
      ]);
      const cutoff = shiftDateKey(getTaipeiDateKey(), settings.historyRetentionDays - 1);
      const patch = {};
      if (data[STORAGE_KEYS.LOGS] !== undefined) {
        const logs = normalizeLogs(data[STORAGE_KEYS.LOGS], settings.logRetentionCount);
        if (!sameJson(logs, data[STORAGE_KEYS.LOGS])) patch[STORAGE_KEYS.LOGS] = logs;
      }
      if (data[STORAGE_KEYS.HISTORY] !== undefined) {
        const history = normalizeHistory(data[STORAGE_KEYS.HISTORY], settings.historyRetentionDays, cutoff);
        if (!sameJson(history, data[STORAGE_KEYS.HISTORY])) patch[STORAGE_KEYS.HISTORY] = history;
      }
      if (data[STORAGE_KEYS.WEEKLY_HISTORY] !== undefined) {
        const weekly = normalizeWeeklyHistory(data[STORAGE_KEYS.WEEKLY_HISTORY], 520);
        if (!sameJson(weekly, data[STORAGE_KEYS.WEEKLY_HISTORY])) patch[STORAGE_KEYS.WEEKLY_HISTORY] = weekly;
      }
      if (Object.keys(patch).length > 0) await ext.storage.local.set(patch);
    } catch (error) {
      console.warn(`${LOG_PREFIX} 套用資料保留設定失敗:`, error);
    }
  }

  async getAutoBackups() {
    try {
      const data = await ext.storage.local.get([STORAGE_KEYS.AUTO_BACKUPS, STORAGE_KEYS.AUTO_BACKUP]);
      let list = Array.isArray(data[STORAGE_KEYS.AUTO_BACKUPS]) ? data[STORAGE_KEYS.AUTO_BACKUPS] : [];
      if (list.length === 0 && data[STORAGE_KEYS.AUTO_BACKUP]?.data) {
        const legacy = data[STORAGE_KEYS.AUTO_BACKUP];
        const createdAt = Number(legacy.createdAt) || Date.now();
        list = [{ id: `legacy-${createdAt}`, createdAt, data: legacy.data }];
      }
      return list
        .filter((entry) => entry && entry.data && Number.isFinite(Number(entry.createdAt)))
        .map((entry) => ({
          id: String(entry.id || `${entry.createdAt}-legacy`),
          createdAt: Number(entry.createdAt),
          data: entry.data
        }))
        .sort((a, b) => b.createdAt - a.createdAt);
    } catch {
      return [];
    }
  }

  async getBackups() {
    const backups = await this.getAutoBackups();
    return backups.map((entry) => ({
      id: entry.id,
      createdAt: entry.createdAt,
      extensionVersion: entry.data?.extensionVersion || null,
      logCount: Array.isArray(entry.data?.logs) ? entry.data.logs.length : 0,
      historyCount: Array.isArray(entry.data?.history) ? entry.data.history.length : 0,
      weeklyHistoryCount: Array.isArray(entry.data?.weeklyHistory) ? entry.data.weeklyHistory.length : 0
    }));
  }

  async maybeCreateAutoBackup(force = false) {
    try {
      const settings = await this.getSettings();
      if (!settings.autoBackupEnabled && !force) return false;
      const backups = await this.getAutoBackups();
      const last = Number(backups[0]?.createdAt) || 0;
      if (!force && backups.length > 0 && Date.now() - last < AUTO_BACKUP_INTERVAL_MS) {
        return false;
      }
      const payload = await this.exportData();
      if (!payload || payload.error) return false;
      const createdAt = Date.now();
      const snapshot = {
        id: `${createdAt}-${Math.random().toString(36).slice(2, 8)}`,
        createdAt,
        data: payload
      };
      const limit = Math.max(1, Math.min(10, Number(settings.autoBackupRetentionCount) || 3));
      const next = [snapshot, ...backups].slice(0, limit);
      await ext.storage.local.set({ [STORAGE_KEYS.AUTO_BACKUPS]: next });
      await ext.storage.local.remove(STORAGE_KEYS.AUTO_BACKUP);
      return true;
    } catch (error) {
      console.warn(`${LOG_PREFIX} 自動備份失敗:`, error);
      return false;
    }
  }

  async hasCookiesPermission() {
    if (!ext.permissions?.contains) return true;
    try {
      return !!(await ext.permissions.contains({ permissions: ['cookies'] }));
    } catch {
      return false;
    }
  }

  async hasSiteHostPermission(base = DEFAULT_SITE_BASE_URL) {
    if (!ext.permissions?.contains) return true;
    try {
      return !!(await ext.permissions.contains({ origins: [sitePermissionPattern(base)] }));
    } catch {
      return false;
    }
  }

  async getPermissionStatus(settings = null) {
    const s = settings || (await this.getSettings());
    const [cookies, site] = await Promise.all([
      this.hasCookiesPermission(),
      this.hasSiteHostPermission(s.siteBaseUrl)
    ]);
    return {
      cookies,
      site,
      siteBaseUrl: s.siteBaseUrl,
      siteOrigin: getSiteOrigin(s.siteBaseUrl),
      needsCookiePermission: !cookies,
      needsSitePermission: !site
    };
  }

  async syncCookieListener() {
    const has = await this.hasCookiesPermission();
    const api = ext.cookies?.onChanged;
    if (!api?.addListener) return;
    try {
      if (has && !this._cookieListenerAttached && this._cookieListener) {
        api.addListener(this._cookieListener);
        this._cookieListenerAttached = true;
      } else if (!has && this._cookieListenerAttached && api.removeListener) {
        api.removeListener(this._cookieListener);
        this._cookieListenerAttached = false;
      }
    } catch (error) {
      console.warn(`${LOG_PREFIX} 同步 Cookie 監聽失敗:`, error);
    }
  }

  syncSiteIntegration(settings = null) {
    this._siteSync = (this._siteSync || Promise.resolve())
      .then(() => this._syncSiteIntegration(settings))
      .catch((error) => {
        console.warn(`${LOG_PREFIX} 同步站點整合失敗:`, error);
      });
    return this._siteSync;
  }

  async _syncSiteIntegration(settings = null) {
    const s = settings || (await this.getSettings());
    await this.createContextMenus(s);
    try {
      if (ext.scripting?.unregisterContentScripts) {
        await ext.scripting.unregisterContentScripts({ ids: [CUSTOM_CONTENT_SCRIPT_ID] }).catch(() => {});
      }
    } catch {
      /* ignore */
    }
    if (isDefaultSite(s.siteBaseUrl)) return;
    if (!(await this.hasSiteHostPermission(s.siteBaseUrl))) return;
    if (!ext.scripting?.registerContentScripts) return;
    try {
      await ext.scripting.registerContentScripts([
        {
          id: CUSTOM_CONTENT_SCRIPT_ID,
          matches: [sitePermissionPattern(s.siteBaseUrl)],
          js: ['zero-csp.js'],
          runAt: 'document_end'
        }
      ]);
    } catch (error) {
      console.warn(`${LOG_PREFIX} 註冊自訂站點內容腳本失敗:`, error);
    }
  }

  createContextMenus(settings = null) {
    this._menuSync = (this._menuSync || Promise.resolve())
      .then(() => this._createContextMenus(settings))
      .catch((error) => {
        console.warn(`${LOG_PREFIX} 建立右鍵選單失敗:`, error);
      });
    return this._menuSync;
  }

  async _createContextMenus(settings = null) {
    if (!ext.contextMenus?.create) return;
    try {
      const s = settings || (await this.getSettings());
      const common = {
        contexts: ['action', 'page'],
        documentUrlPatterns: [sitePermissionPattern(s.siteBaseUrl)]
      };
      await ext.contextMenus.removeAll();
      const create = (options) => {
        const reportError = (error) => {
          const message = error?.message || error || 'unknown error';
          console.warn(`${LOG_PREFIX} 建立右鍵選單項目失敗:`, message);
        };
        try {
          if (globalThis.browser?.runtime?.id) {
            const result = ext.contextMenus.create(options);
            if (result && typeof result.then === 'function') result.catch(reportError);
            return;
          }
          ext.contextMenus.create(options, () => {
            const lastError = ext.runtime.lastError;
            if (lastError) reportError(lastError);
          });
        } catch (error) {
          reportError(error);
        }
      };
      create({
        id: CONTEXT_MENUS.MANUAL,
        title: msg('menuManualSignIn', 'APK.TW：立即簽到'),
        ...common
      });
      create({
        id: CONTEXT_MENUS.STATUS,
        title: msg('menuCheckStatus', 'APK.TW：檢查簽到狀態'),
        ...common
      });
      create({
        id: CONTEXT_MENUS.OPEN,
        title: msg('menuOpenForum', 'APK.TW：開啟論壇'),
        ...common
      });
    } catch (error) {
      console.warn(`${LOG_PREFIX} 建立右鍵選單失敗:`, error);
    }
  }

  async handleContextStatus() {
    if (ext.action?.openPopup) {
      try {
        await ext.action.openPopup();
        return;
      } catch {
        /* openPopup is not always available; fall back to a notification */
      }
    }
    const status = await this.checkSignInStatus();
    let message;
    if (status.error) {
      message = status.error;
    } else if (status.needsSitePermission || status.needsCookiePermission) {
      message = status.message || msg('permissionRequired', '需要授予權限才能使用完整功能');
    } else if (!status.isLoggedIn) {
      message = msg('notifyNotLoggedIn', '未登入，無法簽到');
    } else if (status.isSignedIn) {
      message = msg('notifySignInAlready', '今日已簽到');
    } else {
      message = msg('notifyStatusNotSigned', '今日尚未簽到');
    }
    await this.notify(msg('notifyStatusTitle', 'APK.TW 簽到狀態'), message, { kind: 'info' });
  }

  async handleReminderAlarm() {
    const settings = await this.getSettings();
    if (!settings.reminderEnabled) return;
    if (!(await this.checkLoginStatus())) return;
    if (await this.isTodaySigned()) return;
    const today = getTaipeiDateKey();
    const data = await ext.storage.local.get(STORAGE_KEYS.REMINDER_NOTIFIED);
    if (data[STORAGE_KEYS.REMINDER_NOTIFIED] === today) return;
    await ext.storage.local.set({ [STORAGE_KEYS.REMINDER_NOTIFIED]: today });
    await this.notify(
      msg('notifyReminderTitle', 'APK.TW 尚未簽到'),
      msg('notifyReminderBody', '今日尚未簽到，請開啟擴充功能立即簽到。'),
      { kind: 'reminder' }
    );
  }

  // ---------------------------------------------------------------------------
  // Site change detection (F02)
  // ---------------------------------------------------------------------------

  async getSiteChangeState() {
    try {
      const data = await ext.storage.local.get(STORAGE_KEYS.SITE_CHANGE_STATE);
      return data[STORAGE_KEYS.SITE_CHANGE_STATE] || { count: 0, detected: false };
    } catch {
      return { count: 0, detected: false };
    }
  }

  async resetSiteChangeState() {
    const state = await this.getSiteChangeState();
    if ((state.count || 0) > 0 || state.detected) {
      await ext.storage.local.remove(STORAGE_KEYS.SITE_CHANGE_STATE);
      await this.updateBadge();
    }
  }

  async clearSiteChangeGuard({ log = true } = {}) {
    await ext.storage.local.remove(STORAGE_KEYS.SITE_CHANGE_STATE);
    await this.clearRetry();
    await this.clearWeeklyRetry();
    if (log) await this.addLog('已手動解除網站改版保護', true);
    await this.updateBadge();
    return { success: true };
  }

  async recordSiteChangeSignal(code, message) {
    try {
      const settings = await this.getSettings();
      if (!settings.siteChangeGuardEnabled) return;
      const state = await this.getSiteChangeState();
      if (state.detected) return;
      const count = (Number(state.count) || 0) + 1;
      const next = {
        count,
        lastAt: Date.now(),
        reason: code || 'unknown',
        sample: redactSample(message)
      };
      if (count >= SITE_CHANGE_THRESHOLD) {
        next.detected = true;
        next.detectedAt = Date.now();
        await ext.storage.local.set({ [STORAGE_KEYS.SITE_CHANGE_STATE]: next });
        await this.clearRetry();
        await this.clearWeeklyRetry();
        await this.addLog(
          `連續 ${count} 次無法辨識 APK.TW 頁面，已暫停自動簽到與重試（可能是網站改版）`,
          false
        );
        await this.notify(
          msg('notifySiteChangedTitle', 'APK.TW 網站可能已改版'),
          msg(
            'notifySiteChangedBody',
            '連續 $1 次無法辨識簽到頁面，已暫停自動重試。請查看診斷資訊或等待擴充功能更新。',
            count
          ),
          { kind: 'failure' }
        );
      } else {
        await ext.storage.local.set({ [STORAGE_KEYS.SITE_CHANGE_STATE]: next });
      }
      await this.debugLog('site-change', '無法辨識頁面訊號', {
        count,
        detected: !!next.detected,
        reason: next.reason,
        sample: next.sample
      });
      await this.updateBadge();
    } catch (error) {
      console.warn(`${LOG_PREFIX} 記錄網站改版訊號失敗:`, error);
    }
  }

  // ---------------------------------------------------------------------------
  // Badge
  // ---------------------------------------------------------------------------

  async updateBadge() {
    try {
      if (!ext.action?.setBadgeText) return;
      let text = '';
      let color = BADGE_COLORS.idle;
      let title = 'APK.TW 自動簽到';

      const siteChange = await this.getSiteChangeState();
      if (siteChange?.detected) {
        text = '!';
        color = BADGE_COLORS.error;
        title = 'APK.TW：網站可能已改版，請查看診斷資訊或更新擴充功能';
      } else if (this._activeOp) {
        text = '…';
        color = BADGE_COLORS.warning;
        title = 'APK.TW 簽到作業進行中';
      } else {
        const permission = await this.getPermissionStatus();
        if (!permission.site) {
          text = '!';
          color = BADGE_COLORS.idle;
          title = 'APK.TW：請授予站點存取權限';
        } else if (!permission.cookies) {
          text = '!';
          color = BADGE_COLORS.idle;
          title = 'APK.TW：請授予 Cookie 權限';
        } else {
          const [signedToday, loggedIn, lastResult] = await Promise.all([
            this.isTodaySigned(),
            this.checkLoginStatus(),
            ext.storage.local.get(STORAGE_KEYS.LAST_RESULT).then((d) => d[STORAGE_KEYS.LAST_RESULT] || null)
          ]);
          if (!loggedIn) {
            text = '!';
            color = BADGE_COLORS.idle;
            title = 'APK.TW：請先登入';
          } else if (signedToday) {
            text = '✓';
            color = BADGE_COLORS.success;
            title = 'APK.TW：今日已簽到';
          } else if (lastResult && lastResult.success === false) {
            text = '!';
            color = BADGE_COLORS.error;
            title = `APK.TW：簽到失敗（${lastResult.message || '未知錯誤'}）`;
          } else {
            text = '…';
            color = BADGE_COLORS.warning;
            title = 'APK.TW：今日尚未簽到';
          }
        }
      }

      await ext.action.setBadgeText({ text });
      await ext.action.setBadgeBackgroundColor({ color });
      await ext.action.setTitle({ title });
    } catch (error) {
      console.warn(`${LOG_PREFIX} 更新徽章失敗:`, error);
    }
  }

  async handleLoginDetected() {
    const settings = await this.getSettings();
    if (!settings.autoSignIn) return;
    if (!(await this.hasCookiesPermission()) || !(await this.hasSiteHostPermission(settings.siteBaseUrl))) {
      return;
    }
    if (await this.isTodaySigned()) return;
    if (this._activeOp) return;
    const data = await ext.storage.local.get(STORAGE_KEYS.LAST_LOGIN_TRIGGER);
    const now = Date.now();
    if (now - (data[STORAGE_KEYS.LAST_LOGIN_TRIGGER] || 0) < 5000) return;
    await ext.storage.local.set({ [STORAGE_KEYS.LAST_LOGIN_TRIGGER]: now });
    await this.performAutoSignIn('login');
  }

  async cleanupOrphanTab() {
    try {
      const data = await ext.storage.local.get(STORAGE_KEYS.SIGNIN_TAB);
      const tabId = data[STORAGE_KEYS.SIGNIN_TAB];
      if (typeof tabId === 'number') {
        try {
          await ext.tabs.remove(tabId);
        } catch {
          /* tab already gone */
        }
      }
      await ext.storage.local.remove(STORAGE_KEYS.SIGNIN_TAB);
    } catch (error) {
      console.warn(`${LOG_PREFIX} 清理殘留分頁失敗:`, error);
    }
  }

  // ---------------------------------------------------------------------------
  // Scheduling
  // ---------------------------------------------------------------------------

  async setupAlarms({ force = false } = {}) {
    try {
      const settings = await this.getSettings();
      const timeZone = getScheduleTimeZone(settings);
      const now = new Date();
      let when = null;

      if (!force) {
        const existing = await ext.alarms.get(ALARM_NAME);
        if (existing && existing.scheduledTime > now.getTime()) {
          when = existing.scheduledTime;
          await ext.storage.local.set({ [STORAGE_KEYS.NEXT_ALARM]: when });
        }
      }
      if (when === null) {
        await ext.alarms.clear(ALARM_NAME);
        const next = getNextScheduledTime(now, settings.signInTime, {
          timeZone,
          skipWeekends: !!settings.skipWeekends
        });
        const jitterMinutes = Math.max(0, Number(settings.randomDelayMinutes) || 0);
        const jitterMs = jitterMinutes > 0 ? Math.floor(Math.random() * jitterMinutes * 60) * 1000 : 0;
        when = next.getTime() + jitterMs;
        await ext.alarms.create(ALARM_NAME, { when });
        await ext.storage.local.set({ [STORAGE_KEYS.NEXT_ALARM]: when });
        console.log(`${LOG_PREFIX} 下次簽到時間: ${new Date(when).toLocaleString()}`);
      }

      await this.setupReminderAlarm(settings, timeZone, now);
      await this.setupWeeklyAlarm(settings, timeZone, now);
      return when;
    } catch (error) {
      console.error(`${LOG_PREFIX} 定時任務設置失敗:`, error);
      return null;
    }
  }

  async setupReminderAlarm(settings, timeZone, now = new Date()) {
    await ext.alarms.clear(REMINDER_ALARM);
    if (!settings.reminderEnabled) {
      await ext.storage.local.remove(STORAGE_KEYS.NEXT_REMINDER);
      return;
    }
    const next = getNextScheduledTime(now, settings.reminderTime, {
      timeZone,
      skipWeekends: !!settings.skipWeekends
    });
    const when = next.getTime();
    await ext.alarms.create(REMINDER_ALARM, { when });
    await ext.storage.local.set({ [STORAGE_KEYS.NEXT_REMINDER]: when });
  }

  async setupWeeklyAlarm(settings, timeZone, now = new Date()) {
    await ext.alarms.clear(WEEKLY_ALARM);
    if (!settings.weeklyTaskEnabled || !settings.autoSignIn) {
      await ext.storage.local.remove(STORAGE_KEYS.NEXT_WEEKLY_TASK);
      return;
    }
    const next = getNextWeeklyScheduledTime(now, settings.weeklyTaskTime, {
      timeZone,
      weekday: 1
    });
    const when = next.getTime();
    await ext.alarms.create(WEEKLY_ALARM, { when });
    await ext.storage.local.set({ [STORAGE_KEYS.NEXT_WEEKLY_TASK]: when });
  }

  async handleStartup() {
    await this.setupAlarms();
    const settings = await this.getSettings();
    if (!settings.autoSignIn) return;
    if (settings.skipWeekends && isWeekend(new Date(), { timeZone: getScheduleTimeZone(settings) })) {
      return;
    }
    if (await this.isTodaySigned()) return;
    const now = new Date();
    const todayTarget = getTodayScheduledTime(now, settings.signInTime, {
      timeZone: getScheduleTimeZone(settings)
    });
    if (now.getTime() >= todayTarget.getTime()) {
      await this.performAutoSignIn('startup');
    }
  }

  // ---------------------------------------------------------------------------
  // Locking (in-memory mutex + persistent storage lock across SW restarts)
  // ---------------------------------------------------------------------------

  async acquireLock(owner, ttlMs = 180000) {
    if (this._activeOp) return false;
    this._activeOp = owner; // synchronous reservation within this worker
    try {
      const now = Date.now();
      const data = await ext.storage.local.get(STORAGE_KEYS.LOCK);
      const existing = data[STORAGE_KEYS.LOCK];
      if (existing && existing.expiresAt > now && existing.owner !== owner) {
        this._activeOp = null;
        return false;
      }
      await ext.storage.local.set({
        [STORAGE_KEYS.LOCK]: { owner, expiresAt: now + ttlMs }
      });
      await this.updateBadge();
      return true;
    } catch (error) {
      this._activeOp = null;
      return false;
    }
  }

  async releaseLock(owner) {
    if (this._activeOp === owner) this._activeOp = null;
    try {
      const data = await ext.storage.local.get(STORAGE_KEYS.LOCK);
      if (data[STORAGE_KEYS.LOCK]?.owner === owner) {
        await ext.storage.local.remove(STORAGE_KEYS.LOCK);
      }
    } catch (error) {
      console.warn(`${LOG_PREFIX} 釋放鎖失敗:`, error);
    }
    await this.updateBadge();
  }

  // ---------------------------------------------------------------------------
  // Sign-in flow
  // ---------------------------------------------------------------------------

  /**
   * Tries to trigger the real sign-in button inside a hidden tab, once.
   * Returns { signed, clicked }. Callers must verify the final state via fetch.
   */
  async signInViaTab() {
    let tab;
    let clicked = false;
    try {
      const settings = await this.getSettings();
      const selector = settings.signInButtonSelector || '#my_amupper';
      const forumUrl = buildSiteUrl(settings.siteBaseUrl, FORUM_PATH);
      tab = await ext.tabs.create({ url: forumUrl, active: false });
      if (tab?.id) {
        await ext.storage.local.set({ [STORAGE_KEYS.SIGNIN_TAB]: tab.id }).catch(() => {});
      }

      for (let i = 0; i < 12; i++) {
        await sleep(1000);
        if (await this.isTodaySigned()) return { signed: true, clicked };

        let state = null;
        try {
          const results = await ext.scripting.executeScript({
            target: { tabId: tab.id },
            func: (buttonSelector) => {
              if (!document.body) return { loading: true, ready: false, hasBtn: false, hasFh: false };
              let btn;
              try {
                btn = document.querySelector(buttonSelector);
              } catch {
                btn = document.getElementById('my_amupper');
              }
              const fh = document.querySelector('input[name="formhash"]');
              let btnInactive = false;
              if (btn) {
                const style = window.getComputedStyle(btn);
                btnInactive =
                  btn.disabled === true ||
                  btn.getAttribute('aria-disabled') === 'true' ||
                  /(?:^|\s)(?:disabled|signed|done|checked)(?:\s|$)/i.test(String(btn.className || '')) ||
                  style.display === 'none' ||
                  style.visibility === 'hidden';
              }
              const pageText = document.body?.innerText || '';
              const signedMarker =
                btnInactive ||
                /已簽到|已經簽到|今日已簽|今天已簽|簽到成功|簽到完成|已签到|已经签到|今日已签|今天已签/.test(
                  pageText
                );
              return {
                loading: false,
                ready: document.readyState !== 'loading',
                hasBtn: !!btn,
                hasFh: !!(fh && fh.value),
                signedMarker
              };
            },
            args: [selector]
          });
          state = results[0]?.result || null;
        } catch {
          continue; // tab navigating or not ready yet
        }

        if (!state || state.loading) continue;
        if (!state.ready && !state.hasBtn) continue;
        if (state.signedMarker) return { signed: true, clicked };

        if (state.hasBtn && state.hasFh && !clicked) {
          clicked = true;
          try {
            await ext.scripting.executeScript({
              target: { tabId: tab.id },
              func: (buttonSelector) => {
                let btn;
                try {
                  btn = document.querySelector(buttonSelector);
                } catch {
                  btn = document.getElementById('my_amupper');
                }
                if (btn) {
                  btn.click();
                  return true;
                }
                return false;
              },
              args: [selector]
            });
          } catch {
            /* ignore */
          }
          // Wait for the click's request to settle (button disappears) before the tab
          // is closed; closing too early would abort the in-flight request.
          for (let j = 0; j < 8; j++) {
            await sleep(1000);
            if (await this.isTodaySigned()) return { signed: true, clicked };
            try {
              const results = await ext.scripting.executeScript({
                target: { tabId: tab.id },
                func: (buttonSelector) => {
                  try {
                    return !!document.querySelector(buttonSelector);
                  } catch {
                    return !!document.getElementById('my_amupper');
                  }
                },
                args: [selector]
              });
              if (results[0]?.result === false) break;
            } catch {
              break; // navigating or tab closed
            }
          }
        }
        // Whether we clicked or the button is absent, stop polling and let fetch decide.
        break;
      }

      return { signed: false, clicked };
    } catch (error) {
      return { signed: false, clicked, error: error.message };
    } finally {
      if (tab?.id) {
        try {
          await ext.tabs.remove(tab.id);
        } catch {
          /* already closed */
        }
      }
      await ext.storage.local.remove(STORAGE_KEYS.SIGNIN_TAB).catch(() => {});
    }
  }

  /**
   * Authoritative sign-in request through the service worker fetch (not throttled by tab timers).
   * Returns { status: 'success' | 'signed' | 'error' | 'network' | 'unknown', code, message }.
   */
  async fetchCheckSignIn({ recordSiteChange = true } = {}) {
    try {
      const settings = await this.getSettings();
      const base = settings.siteBaseUrl;
      const forumUrl = buildSiteUrl(base, FORUM_PATH);
      const htmlRes = await fetchWithRetry(forumUrl, {}, { timeoutMs: 15000, retries: 1 });
      if (!htmlRes.ok) {
        return { status: 'network', code: 'http_error', message: `HTTP ${htmlRes.status}` };
      }
      const html = await htmlRes.text();
      const formhash = extractFormhash(html);
      if (!formhash) {
        console.log(`${LOG_PREFIX} fetch 無法取得 formhash`);
        const missing = {
          status: 'unknown',
          code: 'missing_formhash',
          message: '找不到表單驗證碼（formhash）'
        };
        if (recordSiteChange) await this.recordSiteChangeSignal(missing.code, missing.message);
        return missing;
      }

      const pluginPath = (
        settings.signInPluginPath || '/plugin.php?id=dsu_amupper:pper&infloat=1&ajax=1&formhash={formhash}'
      ).replace('{formhash}', encodeURIComponent(formhash));
      const url = buildSiteUrl(base, pluginPath);
      const res = await fetchWithRetry(url, {}, { timeoutMs: 15000, retries: 1 });
      if (!res.ok) {
        return { status: 'network', code: 'http_error', message: `HTTP ${res.status}` };
      }
      const text = await res.text();
      const verdict = classifySignInResponse(text);
      if (verdict.status === 'success') {
        await this.markTodaySigned();
        await this.resetSiteChangeState();
        console.log(`${LOG_PREFIX} fetch 簽到成功`);
        return verdict;
      }
      if (verdict.status === 'signed') {
        await this.markTodaySigned();
        await this.resetSiteChangeState();
        console.log(`${LOG_PREFIX} fetch 已簽到`);
        return verdict;
      }
      if (verdict.status === 'error') {
        // The endpoint returned a recognizable Discuz! error message, so the page structure is intact.
        await this.resetSiteChangeState();
      } else if (verdict.status === 'unknown') {
        if (recordSiteChange) {
          await this.recordSiteChangeSignal(verdict.code || 'unknown', verdict.message);
        }
      }
      console.log(
        `${LOG_PREFIX} fetch 回應 (${verdict.status}/${verdict.code || 'unknown'}):`,
        verdict.message.slice(0, 120)
      );
      if (verdict.status === 'unknown') {
        return {
          ...verdict,
          snippet: redactText(text, 160),
          responseLength: text.length
        };
      }
      return verdict;
    } catch (error) {
      const timedOut = error?.name === 'AbortError';
      console.log(`${LOG_PREFIX} fetch 失敗:`, error.message);
      return {
        status: 'network',
        code: timedOut ? 'timeout' : 'network_error',
        message: timedOut ? '連線逾時' : error.message
      };
    }
  }

  /**
   * Non-destructive probe of forum.php: is the sign-in button still present?
   * Returns 'signed' | 'not_signed' | 'unknown'. Never mutates server state.
   */
  async probeSignInState() {
    try {
      const settings = await this.getSettings();
      const res = await fetchWithTimeout(buildSiteUrl(settings.siteBaseUrl, FORUM_PATH), {}, 8000);
      if (!res.ok) return 'unknown';
      const html = await res.text();
      return probeSignInHtml(html, settings.signInButtonSelector);
    } catch {
      return 'unknown';
    }
  }

  /**
   * F01: after the sign-in endpoint reports success, confirm on forum.php that
   * the sign-in button actually disappeared before declaring success.
   */
  async verifySignInAfterAttempt() {
    let state = 'unknown';
    for (let attempt = 0; attempt < VERIFY_ATTEMPTS; attempt++) {
      if (attempt > 0) await sleep(VERIFY_DELAY_MS);
      state = await this.probeSignInState();
      if (state === 'signed') return { state, verified: true };
    }
    return { state, verified: state === 'not_signed' ? false : null };
  }

  describeSignInFailure(result) {
    const code = result?.code || 'unknown';
    const detail = String(result?.message || '').slice(0, 120);
    switch (code) {
      case 'not_logged_in':
        return { errorCode: code, error: '未登入，無法簽到', notLoggedIn: true };
      case 'captcha':
        return {
          errorCode: code,
          error: '需要輸入驗證碼，請至 APK.TW 手動完成簽到',
          manualActionRequired: true
        };
      case 'security_question':
        return {
          errorCode: code,
          error: '需要回答安全提問，請至 APK.TW 手動完成簽到',
          manualActionRequired: true
        };
      case 'rate_limited':
        return { errorCode: code, error: '操作過於頻繁，請稍後再試' };
      case 'server_error':
        return { errorCode: code, error: '網站伺服器異常，請稍後再試' };
      case 'forbidden':
        return { errorCode: code, error: '請求遭網站拒絕（表單可能已過期），請稍後再試' };
      case 'error':
        return { errorCode: code, error: `簽到失敗：${detail || '網站回應錯誤'}` };
      default:
        return {
          errorCode: code,
          error: detail ? `簽到失敗：${detail}` : '簽到無結果'
        };
    }
  }

  async signInViaAPI() {
    // 先嘗試隱藏分頁 DOM 點擊，再由 fetch 做權威判定
    const tabAttempt = await this.signInViaTab();
    let baseResult;
    if (tabAttempt.signed) {
      baseResult = { success: true, message: '簽到成功' };
    } else {
      if (!(await this.checkLoginStatus())) {
        return { success: false, errorCode: 'not_logged_in', error: '未登入，無法簽到', notLoggedIn: true };
      }

      const result = await this.fetchCheckSignIn();
      if (result.status === 'success') {
        baseResult = { success: true, message: '簽到成功' };
      } else if (result.status === 'signed') {
        baseResult = tabAttempt.clicked
          ? { success: true, message: '簽到成功' }
          : { success: true, alreadySigned: true, message: '今日已簽到' };
      } else if (result.status === 'error') {
        return { success: false, ...this.describeSignInFailure(result) };
      } else if (result.status === 'network') {
        return {
          success: false,
          network: true,
          errorCode: result.code === 'timeout' ? 'timeout' : 'network_error',
          error: '簽到失敗：連線逾時或網路異常'
        };
      } else if (result.code === 'missing_formhash') {
        return {
          success: false,
          errorCode: 'missing_formhash',
          error: '找不到表單驗證碼（formhash），網站可能已改版或需要重新登入'
        };
      } else if (result.status === 'unknown') {
        // The endpoint may return an empty/unknown body when the account is
        // already signed in (or the plugin response format changed). Probe the
        // forum page before declaring failure.
        const unknownVerification = await this.verifySignInAfterAttempt();
        if (unknownVerification.state === 'signed') {
          await this.resetSiteChangeState();
          return {
            success: true,
            alreadySigned: true,
            message: '今日已簽到',
            verified: true,
            tabClicked: tabAttempt.clicked || undefined
          };
        } else {
          return {
            success: false,
            errorCode: 'unknown',
            error: result.message ? `簽到失敗：${result.message}` : '簽到無結果',
            responseLength: result.responseLength ?? null,
            responseSnippet: result.snippet || undefined
          };
        }
      } else {
        return {
          success: false,
          errorCode: 'unknown',
          error: result.message ? `簽到失敗：${result.message}` : '簽到無結果'
        };
      }
    }

    const verification = await this.verifySignInAfterAttempt();
    if (verification.state === 'not_signed') {
      // Some Discuz! themes keep a disabled/stale sign-in button in forum.php
      // after a successful sign-in. Ask the endpoint once more before failing.
      const reconfirm = await this.fetchCheckSignIn();
      if (reconfirm.status === 'success' || reconfirm.status === 'signed') {
        return {
          ...baseResult,
          verified: true,
          verifiedBy: 'endpoint',
          tabClicked: tabAttempt.clicked || undefined
        };
      }
      return {
        success: false,
        errorCode: 'verification_failed',
        verified: false,
        error: '簽到回應成功，但驗證未生效，請稍後再試'
      };
    }
    return {
      ...baseResult,
      verified: verification.state === 'signed' ? true : null,
      tabClicked: tabAttempt.clicked || undefined
    };
  }

  // ---------------------------------------------------------------------------
  // Weekly task (Discuz! task id=7)
  // ---------------------------------------------------------------------------

  weeklyTaskUrl(action = 'view', formhash = '', taskId = '7', siteBaseUrl = DEFAULT_SITE_BASE_URL) {
    const base = buildSiteUrl(
      siteBaseUrl,
      `/home.php?mod=task&do=${action}&id=${encodeURIComponent(taskId)}`
    );
    return formhash ? `${base}&formhash=${encodeURIComponent(formhash)}` : base;
  }

  async detectWeeklyTaskId(fallbackTaskId, siteBaseUrl) {
    try {
      // Always prefer the configured task ID first when it is valid and
      // recognizable. The task list can contain daily/other tasks whose
      // "claimed" state must not be mistaken for the weekly reward task.
      if (/^\d{1,6}$/.test(String(fallbackTaskId ?? ''))) {
        const configuredRes = await fetchWithTimeout(
          this.weeklyTaskUrl('view', '', String(fallbackTaskId), siteBaseUrl),
          {},
          8000
        );
        if (configuredRes.ok) {
          const configuredView = classifyWeeklyTaskView(await configuredRes.text(), String(fallbackTaskId));
          if (
            configuredView.status === 'available' ||
            configuredView.status === 'claimed' ||
            configuredView.status === 'login_required'
          ) {
            return String(fallbackTaskId);
          }
        }
      }

      const listRes = await fetchWithTimeout(buildSiteUrl(siteBaseUrl, '/home.php?mod=task'), {}, 8000);
      if (!listRes.ok) return fallbackTaskId;
      const ids = extractWeeklyTaskIds(await listRes.text());
      const candidates = ids.filter((id) => id !== String(fallbackTaskId));
      if (candidates.length === 0) return fallbackTaskId;
      // Only accept a detected candidate when it is actually claimable. Never
      // auto-select another already-claimed task.
      for (const id of candidates.slice(0, 6)) {
        try {
          const viewRes = await fetchWithTimeout(this.weeklyTaskUrl('view', '', id, siteBaseUrl), {}, 8000);
          if (!viewRes.ok) continue;
          const view = classifyWeeklyTaskView(await viewRes.text(), id);
          if (view.status === 'available') return id;
        } catch {
          /* try next candidate */
        }
      }
    } catch {
      /* fall back to the configured task id */
    }
    return fallbackTaskId;
  }

  async _claimWeeklyTask(taskId = '7', trigger = 'auto') {
    const settings = await this.getSettings();
    const siteBaseUrl = settings.siteBaseUrl;
    if (await this.isWeeklyTaskClaimed()) {
      console.log(`${LOG_PREFIX} 本週已領取每週積分`);
      return { claimed: true, alreadyClaimed: true };
    }
    if (!(await this.checkLoginStatus())) {
      return { claimed: false, notLoggedIn: true, error: '未登入' };
    }
    let resolvedTaskId = taskId;
    if (settings.weeklyTaskAutoDetect) {
      resolvedTaskId = await this.detectWeeklyTaskId(taskId, siteBaseUrl);
      if (resolvedTaskId !== taskId) {
        await this.debugLog('weekly', `自動偵測每週任務 ID: ${resolvedTaskId}`, {
          configured: taskId,
          detected: resolvedTaskId
        });
      }
    }
    try {
      const viewRes = await fetchWithRetry(
        this.weeklyTaskUrl('view', '', resolvedTaskId, siteBaseUrl),
        {},
        { timeoutMs: 15000, retries: 1 }
      );
      if (!viewRes.ok) return { claimed: false, error: `HTTP ${viewRes.status}` };
      const viewText = await viewRes.text();
      const view = classifyWeeklyTaskView(viewText, resolvedTaskId);

      if (view.status === 'login_required') {
        return { claimed: false, notLoggedIn: true, error: '未登入' };
      }
      if (view.status === 'claimed') {
        await this.markWeeklyTaskClaimed(trigger);
        console.log(`${LOG_PREFIX} 每週積分已領取（頁面確認）`);
        return { claimed: true, alreadyClaimed: true };
      }

      const formhash = extractFormhash(viewText);
      if (!formhash) {
        console.log(`${LOG_PREFIX} 每週積分：無法取得 formhash`);
        return { claimed: false, error: '無法取得 formhash' };
      }

      const applyRes = await fetchWithRetry(
        this.weeklyTaskUrl('apply', formhash, resolvedTaskId, siteBaseUrl),
        {},
        { timeoutMs: 15000, retries: 1 }
      );
      const applyVerdict = classifyWeeklyActionResult(await applyRes.text());
      if (applyVerdict.status === 'login_required') {
        return { claimed: false, notLoggedIn: true, error: '未登入' };
      }
      // 已申請過或回應不明時仍嘗試 draw（冪等）
      console.log(
        `${LOG_PREFIX} 每週任務申請回應 (${applyVerdict.status}):`,
        applyVerdict.message.slice(0, 100)
      );

      const drawRes = await fetchWithRetry(
        this.weeklyTaskUrl('draw', formhash, resolvedTaskId, siteBaseUrl),
        {},
        { timeoutMs: 15000, retries: 1 }
      );
      const drawVerdict = classifyWeeklyActionResult(await drawRes.text());
      if (drawVerdict.status === 'login_required') {
        return { claimed: false, notLoggedIn: true, error: '未登入' };
      }
      if (drawVerdict.status === 'success' || drawVerdict.status === 'already') {
        await this.markWeeklyTaskClaimed(trigger);
        console.log(`${LOG_PREFIX} 每週積分已領取 (${drawVerdict.status})`);
        return { claimed: true };
      }

      // 以任務頁狀態再確認一次
      try {
        const checkRes = await fetchWithRetry(
          this.weeklyTaskUrl('view', '', resolvedTaskId, siteBaseUrl),
          {},
          { timeoutMs: 15000, retries: 1 }
        );
        if (checkRes.ok) {
          const check = classifyWeeklyTaskView(await checkRes.text(), resolvedTaskId);
          if (check.status === 'claimed') {
            await this.markWeeklyTaskClaimed(trigger);
            console.log(`${LOG_PREFIX} 每週積分已領取（頁面再次確認）`);
            return { claimed: true };
          }
        }
      } catch {
        /* ignore verification failure */
      }

      console.log(
        `${LOG_PREFIX} 每週積分領取失敗 (${drawVerdict.status}):`,
        drawVerdict.message.slice(0, 120)
      );
      return {
        claimed: false,
        error: drawVerdict.status === 'error' ? drawVerdict.message.slice(0, 60) || '領取失敗' : '領取無結果'
      };
    } catch (error) {
      const message = error.name === 'AbortError' ? '連線逾時' : error.message;
      console.log(`${LOG_PREFIX} 每週積分領取失敗:`, message);
      return { claimed: false, error: message };
    }
  }

  async recordWeeklyResult(trigger, result) {
    try {
      await ext.storage.local.set({
        [STORAGE_KEYS.WEEKLY_LAST_RESULT]: {
          success: !!result.claimed,
          alreadyClaimed: !!result.alreadyClaimed,
          error: result.claimed ? null : result.error || '未知錯誤',
          trigger,
          timestamp: Date.now()
        }
      });
    } catch (error) {
      console.warn(`${LOG_PREFIX} 記錄每週任務結果失敗:`, error);
    }
  }

  async ensureWeeklyClaimed(taskId = '7', { autoRetry = false, trigger = 'manual' } = {}) {
    if (await this.isWeeklyTaskClaimed()) {
      await this.clearWeeklyRetry();
      return { claimed: true, alreadyClaimed: true };
    }
    const result = await this._claimWeeklyTask(taskId, trigger);
    await this.recordWeeklyResult(trigger, result);
    if (result.claimed) {
      await this.clearWeeklyRetry();
      if (!result.alreadyClaimed) await this.addLog('每週積分領取成功', true);
    } else {
      if (result.error) await this.addLog(`每週積分領取失敗: ${result.error}`, false);
      if (autoRetry) await this.scheduleWeeklyRetry(trigger, result);
      else if (result.notLoggedIn) await this.clearWeeklyRetry();
    }
    return result;
  }

  async claimWeeklyTask() {
    const owner = `weekly-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    if (!(await this.acquireLock(owner))) {
      return { claimed: false, busy: true, error: '簽到或領取作業進行中，請稍候' };
    }
    try {
      const settings = await this.getSettings();
      const permission = await this.getPermissionStatus(settings);
      if (!permission.cookies || !permission.site) {
        return {
          claimed: false,
          errorCode: !permission.site ? 'site_permission_required' : 'cookie_permission_required',
          error: !permission.site
            ? msg('sitePermissionRequiredError', '需要授予站點存取權限才能執行簽到')
            : msg('cookiePermissionRequiredError', '需要授予 Cookie 權限才能執行簽到')
        };
      }
      return await this.ensureWeeklyClaimed(settings.weeklyTaskId, {
        autoRetry: false,
        trigger: 'manual'
      });
    } finally {
      await this.releaseLock(owner);
    }
  }

  async clearWeeklyRetry() {
    try {
      await ext.alarms.clear(WEEKLY_RETRY_ALARM);
      await ext.storage.local.remove([STORAGE_KEYS.WEEKLY_RETRY_STATE, STORAGE_KEYS.NEXT_WEEKLY_RETRY]);
    } catch (error) {
      console.warn(`${LOG_PREFIX} 清除每週任務重試排程失敗:`, error);
    }
  }

  async scheduleWeeklyRetry(trigger, result) {
    try {
      const settings = await this.getSettings();
      if (!settings.retryOnFailure || !settings.autoSignIn || !settings.weeklyTaskEnabled) return;
      if (result?.notLoggedIn) {
        await this.clearWeeklyRetry();
        return;
      }
      const timeZone = getScheduleTimeZone(settings);
      const now = new Date();
      const week = getIsoWeekId(now);
      const data = await ext.storage.local.get(STORAGE_KEYS.WEEKLY_RETRY_STATE);
      let state = data[STORAGE_KEYS.WEEKLY_RETRY_STATE];
      if (!state || state.week !== week) state = { week, attempts: 0 };
      if (state.attempts >= settings.retryMaxAttempts) {
        console.log(`${LOG_PREFIX} 已達每週任務重試上限 (${settings.retryMaxAttempts})，停止重試`);
        await this.clearWeeklyRetry();
        return;
      }
      state.attempts += 1;
      const delayMs = computeRetryDelayMs({
        attempt: state.attempts,
        baseIntervalMinutes: settings.retryIntervalMinutes,
        backoff: settings.retryBackoff
      });
      const when = now.getTime() + delayMs;
      if (settings.retryCutoffEnabled) {
        const cutoff = getTodayScheduledTime(now, settings.retryCutoffTime, { timeZone }).getTime();
        if (now.getTime() >= cutoff || when >= cutoff) {
          console.log(`${LOG_PREFIX} 每週任務重試將超過今日截止時間 (${settings.retryCutoffTime})，停止重試`);
          await this.clearWeeklyRetry();
          return;
        }
      }
      if (getIsoWeekId(new Date(when)) !== week) {
        console.log(`${LOG_PREFIX} 每週任務重試將跨週，交由下週排程處理`);
        await this.clearWeeklyRetry();
        return;
      }
      await ext.alarms.clear(WEEKLY_RETRY_ALARM);
      await ext.alarms.create(WEEKLY_RETRY_ALARM, { when });
      await ext.storage.local.set({
        [STORAGE_KEYS.WEEKLY_RETRY_STATE]: state,
        [STORAGE_KEYS.NEXT_WEEKLY_RETRY]: when
      });
      console.log(
        `${LOG_PREFIX} 將於 ${new Date(when).toLocaleString()} 重試每週任務（第 ${state.attempts}/${settings.retryMaxAttempts} 次，來源 ${trigger}）`
      );
    } catch (error) {
      console.warn(`${LOG_PREFIX} 安排每週任務重試失敗:`, error);
    }
  }

  async runWeeklyTaskAttempt(trigger) {
    const settings = await this.getSettings();
    if (!settings.weeklyTaskEnabled || !settings.autoSignIn) return { skipped: true };
    const siteChange = await this.getSiteChangeState();
    if (siteChange?.detected) return { skipped: true, siteChanged: true };
    if (await this.isWeeklyTaskClaimed()) {
      await this.clearWeeklyRetry();
      return { claimed: true, alreadyClaimed: true };
    }
    const permission = await this.getPermissionStatus(settings);
    if (!permission.cookies || !permission.site) {
      return { skipped: true, permissionRequired: true };
    }
    if (!(await this.checkLoginStatus(settings))) return { skipped: true, notLoggedIn: true };
    const owner = `weekly-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    if (!(await this.acquireLock(owner))) return { busy: true };
    let result;
    try {
      result = await this.ensureWeeklyClaimed(settings.weeklyTaskId, {
        autoRetry: true,
        trigger
      });
    } finally {
      await this.releaseLock(owner);
    }
    if (!result.claimed && !result.notLoggedIn) {
      const retryData = await ext.storage.local.get(STORAGE_KEYS.NEXT_WEEKLY_RETRY);
      if (!retryData[STORAGE_KEYS.NEXT_WEEKLY_RETRY]) {
        await this.notify(
          msg('notifyWeeklyTaskFailedTitle', 'APK.TW 每週積分領取失敗'),
          result.error || msg('unknownError', '未知錯誤'),
          { kind: 'failure' }
        );
      }
    }
    await this.debugLog('weekly', `trigger=${trigger} claimed=${!!result.claimed}`, {
      alreadyClaimed: !!result.alreadyClaimed,
      error: result.error || null,
      notLoggedIn: !!result.notLoggedIn
    });
    await this.updateBadge();
    return result;
  }

  async handleWeeklyTaskAlarm() {
    return this.runWeeklyTaskAttempt('weekly');
  }

  async handleWeeklyRetryAlarm() {
    const settings = await this.getSettings();
    if (!settings.retryOnFailure) return { skipped: true };
    return this.runWeeklyTaskAttempt('weekly-retry');
  }

  // ---------------------------------------------------------------------------
  // Login / status
  // ---------------------------------------------------------------------------

  hasAuthCookie(cookies) {
    if (!Array.isArray(cookies)) return false;
    // Discuz! auth cookie ends with "_auth" (or is literally "auth"); uid cookie is numeric and > 0 when logged in.
    const hasAuth = cookies.some(
      (c) => /(^|_)auth$/i.test(c.name) && typeof c.value === 'string' && c.value.length > 0
    );
    if (hasAuth) return true;
    return cookies.some(
      (c) => /(^|_)uid$/i.test(c.name) && /^\d+$/.test(c.value || '') && Number(c.value) > 0
    );
  }

  async getSiteCookies(settings = null) {
    if (!(await this.hasCookiesPermission())) return [];
    const s = settings || (await this.getSettings());
    if (!(await this.hasSiteHostPermission(s.siteBaseUrl))) return [];
    try {
      return await ext.cookies.getAll({ url: `${getSiteOrigin(s.siteBaseUrl)}/` });
    } catch {
      return [];
    }
  }

  async checkLoginStatus(settings = null) {
    const cookies = await this.getSiteCookies(settings);
    return this.hasAuthCookie(cookies);
  }

  async openTab(url) {
    try {
      await ext.tabs.create({ url, active: true });
      return { success: true };
    } catch (error) {
      return { success: false, error: error.message };
    }
  }

  async openForum() {
    const settings = await this.getSettings();
    return this.openTab(buildSiteUrl(settings.siteBaseUrl, FORUM_PATH));
  }

  async openLoginPage() {
    const settings = await this.getSettings();
    return this.openTab(buildSiteUrl(settings.siteBaseUrl, LOGIN_PATH));
  }

  async getLoginCredentials() {
    try {
      const data = await ext.storage.local.get(STORAGE_KEYS.LOGIN_CREDENTIALS);
      const record = data[STORAGE_KEYS.LOGIN_CREDENTIALS];
      return record && typeof record === 'object' ? record : null;
    } catch {
      return null;
    }
  }

  async getLoginCredentialStatus() {
    const record = await this.getLoginCredentials();
    return {
      configured: !!(record && record.username && record.password),
      username: record?.username || '',
      hasPassword: !!(record && record.password),
      questionId: String(record?.questionId || '0'),
      hasAnswer: !!(record && record.answer),
      cookietime: record?.cookietime !== false
    };
  }

  async saveLoginCredentials(input) {
    try {
      const existing = await this.getLoginCredentials();
      const username = String(input?.username ?? existing?.username ?? '').trim();
      const password = String(input?.password ?? '') || existing?.password || '';
      const questionIdRaw = String(input?.questionId ?? existing?.questionId ?? '0');
      const questionId = /^[0-7]$/.test(questionIdRaw) ? questionIdRaw : '0';
      const answer =
        String(input?.answer ?? '').trim() ||
        (questionId !== '0' && String(existing?.questionId || '0') === questionId
          ? existing?.answer || ''
          : '');
      if (!username || !password) {
        return { success: false, error: '請輸入帳號與密碼' };
      }
      if (questionId !== '0' && !answer) {
        return { success: false, error: '已選擇安全提問，請輸入答案' };
      }
      const record = {
        username,
        password,
        questionId,
        answer,
        cookietime: input?.cookietime !== false,
        updatedAt: Date.now()
      };
      await ext.storage.local.set({ [STORAGE_KEYS.LOGIN_CREDENTIALS]: record });
      return { success: true, status: await this.getLoginCredentialStatus() };
    } catch (error) {
      return { success: false, error: error.message };
    }
  }

  async clearLoginCredentials() {
    try {
      await ext.storage.local.remove(STORAGE_KEYS.LOGIN_CREDENTIALS);
      return { success: true, status: await this.getLoginCredentialStatus() };
    } catch (error) {
      return { success: false, error: error.message };
    }
  }

  async autoLogin() {
    const credentials = await this.getLoginCredentials();
    if (!credentials || !credentials.username || !credentials.password) {
      await this.debugLog('login', '自動登入失敗: 尚未儲存帳號密碼', {
        hasUsername: !!credentials?.username,
        hasPassword: !!credentials?.password
      });
      return {
        success: false,
        errorCode: 'login_credentials_missing',
        error: '尚未設定登入帳號與密碼'
      };
    }
    const settings = await this.getSettings();
    if (!(await this.hasCookiesPermission()) || !(await this.hasSiteHostPermission(settings.siteBaseUrl))) {
      await this.debugLog('login', '自動登入失敗: 缺少權限', {});
      return {
        success: false,
        errorCode: 'permission_required',
        error: '需要授予 Cookie 與站點權限才能自動登入'
      };
    }
    let tab;
    let submitted = false;
    let submittedAt = 0;
    let sawTurnstile = false;
    let lastState = null;
    try {
      tab = await ext.tabs.create({
        url: buildSiteUrl(settings.siteBaseUrl, LOGIN_PATH),
        active: true
      });
      const tabId = tab.id;
      for (let i = 0; i < 120; i++) {
        await sleep(1000);
        let tabUrl = '';
        try {
          if (ext.tabs?.get) {
            const info = await ext.tabs.get(tabId);
            tabUrl = info?.url || '';
          }
        } catch {
          /* tab may be navigating */
        }
        const onLoginPage = /member\.php\?mod=logging/i.test(tabUrl);
        const loggedIn = await this.checkLoginStatus(settings);
        if (loggedIn && !onLoginPage) {
          await this.debugLog('login', '自動登入成功', { tabId, url: tabUrl });
          return { success: true, tabId, message: '登入成功' };
        }
        if (submitted && Date.now() - submittedAt > 15000) break;
        let state = null;
        try {
          const results = await ext.scripting.executeScript({
            target: { tabId },
            func: (cred) => {
              const form = document.querySelector('form[name="login"], form[id^="loginform_"]');
              if (!form) {
                return {
                  formFound: false,
                  url: globalThis.location.href,
                  alreadyLoggedIn: /\/forum\.php$/i.test(globalThis.location.pathname)
                };
              }
              const setVal = (el, value) => {
                if (!el) return;
                const proto =
                  el instanceof globalThis.HTMLTextAreaElement
                    ? globalThis.HTMLTextAreaElement.prototype
                    : globalThis.HTMLInputElement.prototype;
                const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
                if (setter) setter.call(el, value);
                else el.value = value;
                el.dispatchEvent(new globalThis.Event('input', { bubbles: true }));
                el.dispatchEvent(new globalThis.Event('change', { bubbles: true }));
              };
              const userInput = form.querySelector('input[name="username"]');
              const passInput = form.querySelector('input[name="password"]');
              if (userInput && !userInput.value) setVal(userInput, cred.username);
              if (passInput && !passInput.value) setVal(passInput, cred.password);
              const question = form.querySelector('select[name="questionid"]');
              if (question) {
                question.value = String(cred.questionId || '0');
                question.dispatchEvent(new globalThis.Event('change', { bubbles: true }));
              }
              const answerInput = form.querySelector('input[name="answer"]');
              if (answerInput && cred.questionId !== '0' && cred.answer) {
                setVal(answerInput, cred.answer);
              }
              const cookieCheckbox = form.querySelector('input[name="cookietime"]');
              let checkboxChecked = false;
              if (cookieCheckbox) {
                if (!cookieCheckbox.checked) cookieCheckbox.click();
                else cookieCheckbox.dispatchEvent(new globalThis.Event('change', { bubbles: true }));
                checkboxChecked = cookieCheckbox.checked;
              }
              const turnstileInput = form.querySelector('input[name="cf-turnstile-response"]');
              const turnstileWidget = form.querySelector(
                '.cf-turnstile_box, iframe[src*="challenges.cloudflare.com"]'
              );
              const hasTurnstile = !!(turnstileInput || turnstileWidget);
              const tokenReady = !hasTurnstile || !!(turnstileInput && turnstileInput.value);
              const submitForm = () => {
                if (form.dataset.apkTwAutoLoginSubmitted === '1') return false;
                form.dataset.apkTwAutoLoginSubmitted = '1';
                const btn = form.querySelector(
                  'button[name="loginsubmit"], button[type="submit"], input[type="submit"]'
                );
                if (btn) btn.click();
                else if (form.requestSubmit) form.requestSubmit();
                return true;
              };
              let submittedNow = false;
              if (tokenReady) {
                submittedNow = submitForm();
              } else if (form.dataset.apkTwAutoLogin !== '1') {
                form.dataset.apkTwAutoLogin = '1';
                let attempts = 0;
                const timer = globalThis.setInterval(() => {
                  attempts += 1;
                  const token = form.querySelector('input[name="cf-turnstile-response"]')?.value;
                  if (token) {
                    const checkbox = form.querySelector('input[name="cookietime"]');
                    if (checkbox && !checkbox.checked) checkbox.click();
                    globalThis.clearInterval(timer);
                    submitForm();
                  } else if (attempts > 1200) {
                    globalThis.clearInterval(timer);
                  }
                }, 500);
              }
              return {
                formFound: true,
                checkboxChecked,
                hasTurnstile,
                tokenReady,
                submitted: submittedNow
              };
            },
            args: [credentials]
          });
          state = results[0]?.result || null;
        } catch (error) {
          if (i === 0 || i % 10 === 0) {
            await this.debugLog('login', '注入登入腳本失敗', {
              tabId,
              url: tabUrl,
              error: error.message
            });
          }
          continue;
        }
        if (!state || !state.formFound) {
          if (state?.alreadyLoggedIn && loggedIn) {
            await this.debugLog('login', '自動登入成功', { tabId, url: state.url });
            return { success: true, tabId, message: '登入成功' };
          }
          if (i === 0 || i % 10 === 0) {
            await this.debugLog('login', '等待登入表單', {
              tabId,
              url: tabUrl || state?.url || ''
            });
          }
          continue;
        }
        lastState = state;
        if (state.hasTurnstile) sawTurnstile = true;
        if (state.submitted && !submitted) {
          submitted = true;
          submittedAt = Date.now();
        }
        if (i === 0 || state.submitted || (state.tokenReady && !submitted)) {
          await this.debugLog(
            'login',
            `表單狀態 checkbox=${state.checkboxChecked} turnstile=${state.hasTurnstile} token=${state.tokenReady} submitted=${state.submitted}`,
            { tabId }
          );
        }
      }
      await this.debugLog('login', '自動登入未完成', {
        tabId,
        submitted,
        sawTurnstile,
        lastState
      });
      return {
        success: false,
        needsManualAction: true,
        tabId,
        errorCode: submitted ? 'login_incomplete' : sawTurnstile ? 'turnstile_required' : 'login_incomplete',
        error: submitted
          ? '已送出登入表單但未完成登入，請確認帳號密碼或驗證碼'
          : sawTurnstile
            ? '請在登入分頁完成 Cloudflare 人機驗證，完成後會自動送出登入表單'
            : '登入未完成，請確認帳號密碼或驗證碼'
      };
    } catch (error) {
      await this.debugLog('login', '自動登入失敗', { error: error.message });
      return { success: false, error: error.message };
    }
  }

  async performAutoSignIn(trigger = 'auto') {
    const owner = `${trigger}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    if (!(await this.acquireLock(owner))) {
      return { success: false, busy: true, error: '簽到或領取作業進行中，請稍候' };
    }
    try {
      return await this._performAutoSignIn(trigger);
    } catch (error) {
      const message = `簽到失敗: ${error.message}`;
      console.error(`${LOG_PREFIX} ${message}`, error);
      await this.addLog(message, false);
      await this.notify(msg('notifySignInFailedTitle', 'APK.TW 簽到失敗'), message, {
        kind: 'failure'
      });
      return { success: false, error: error.message };
    } finally {
      await this.releaseLock(owner);
    }
  }

  async _performAutoSignIn(trigger) {
    const settings = await this.getSettings();
    if (RETRYABLE_TRIGGERS.includes(trigger) && !settings.autoSignIn) {
      return { success: false, error: '自動簽到已關閉' };
    }
    if (
      settings.skipWeekends &&
      trigger !== 'manual' &&
      isWeekend(new Date(), { timeZone: getScheduleTimeZone(settings) })
    ) {
      return { success: false, skipped: true, error: '週末略過自動簽到' };
    }
    const permission = await this.getPermissionStatus(settings);
    if (!permission.cookies || !permission.site) {
      const error = !permission.site
        ? msg('sitePermissionRequiredError', '需要授予站點存取權限才能執行簽到')
        : msg('cookiePermissionRequiredError', '需要授予 Cookie 權限才能執行簽到');
      const permissionResult = {
        success: false,
        error,
        errorCode: !permission.site ? 'site_permission_required' : 'cookie_permission_required',
        permissionRequired: true
      };
      await this.addLog(`簽到失敗: ${error}`, false);
      await this.recordResult(trigger, permissionResult);
      if (trigger !== 'content') {
        await this.notify(msg('notifySignInFailedTitle', 'APK.TW 簽到失敗'), error, { kind: 'failure' });
      }
      await this.updateBadge();
      return permissionResult;
    }
    if (trigger !== 'manual') {
      const siteChange = await this.getSiteChangeState();
      if (siteChange?.detected) {
        return {
          success: false,
          siteChanged: true,
          errorCode: 'site_changed',
          error: msg(
            'siteChangedError',
            'APK.TW 網站可能已改版，已暫停自動簽到；請至進階設定或診斷資訊確認後解除保護'
          )
        };
      }
    }

    let result = null;
    let weeklyResult = null;

    if (await this.isTodaySigned()) {
      // storage 顯示已簽到，仍向網站驗證真實狀態（避免舊版誤標）
      const verify = await this.fetchCheckSignIn({ recordSiteChange: false });
      if (verify.status === 'signed' || verify.status === 'success') {
        result =
          verify.status === 'success'
            ? { success: true, message: '簽到成功', verified: true }
            : { success: true, alreadySigned: true, message: '今日已簽到', verified: true };
      } else if (verify.status === 'network') {
        result = {
          success: false,
          network: true,
          errorCode: verify.code || verify.status,
          error: '無法連線至 APK.TW 驗證簽到狀態，請稍後再試',
          responseLength: verify.responseLength ?? null,
          responseSnippet: verify.snippet || undefined
        };
      } else if (verify.status === 'unknown') {
        const probe = await this.probeSignInState();
        await this.debugLog('signin', `verify-existing status=unknown probe=${probe}`, {
          code: verify.code || null,
          responseLength: verify.responseLength ?? null,
          responseSnippet: verify.snippet || null
        });
        if (probe === 'not_signed') {
          console.warn(`${LOG_PREFIX} storage 標記已簽到但頁面顯示未簽到，清除標記重新簽到`);
          await ext.storage.local.remove(STORAGE_KEYS.SIGNED_TODAY);
        } else {
          // Endpoint returned an empty/unknown body (common when already signed),
          // but the forum page confirms signed (or is inconclusive). Keep the local
          // signed state instead of failing and scheduling pointless retries.
          if (probe === 'signed') await this.resetSiteChangeState();
          result = {
            success: true,
            alreadySigned: true,
            message: '今日已簽到',
            verified: probe === 'signed' ? true : null,
            responseLength: verify.responseLength ?? null,
            responseSnippet: verify.snippet || undefined
          };
        }
      } else {
        console.warn(
          `${LOG_PREFIX} storage 標記已簽到但驗證失敗 (${verify.status}/${verify.code})，清除標記重新簽到`
        );
        await ext.storage.local.remove(STORAGE_KEYS.SIGNED_TODAY);
      }
    }

    if (!result) {
      if (!(await this.checkLoginStatus())) {
        const message = '未登入，無法簽到';
        result = { success: false, error: message, notLoggedIn: true };
      } else {
        result = await this.signInViaAPI();
        if (result.success) await this.markTodaySigned();
      }
    }

    // 每週積分：無論本次新簽或已簽都嘗試（冪等），失敗時獨立排程重試
    if (result.success && settings.weeklyTaskEnabled) {
      weeklyResult = await this.ensureWeeklyClaimed(settings.weeklyTaskId, {
        autoRetry: true,
        trigger
      });
    } else if (result.success && !settings.weeklyTaskEnabled) {
      await this.clearWeeklyRetry();
    }

    const logMessage = result.success
      ? result.alreadySigned
        ? '今日已簽到'
        : '簽到成功'
      : `簽到失敗: ${result.error || '未知錯誤'}`;
    await this.addLog(logMessage, !!result.success);
    await this.recordResult(trigger, result);
    await this.debugLog('signin', `trigger=${trigger} success=${!!result.success}`, {
      errorCode: result.errorCode || null,
      verified: typeof result.verified === 'boolean' ? result.verified : null,
      alreadySigned: !!result.alreadySigned,
      notLoggedIn: !!result.notLoggedIn,
      verifiedBy: result.verifiedBy || null,
      responseLength: result.responseLength ?? null,
      responseSnippet: result.responseSnippet || null,
      weekly: weeklyResult ? { claimed: !!weeklyResult.claimed, error: weeklyResult.error || null } : null
    });

    if (trigger !== 'content') {
      if (result.success) {
        let message = result.alreadySigned
          ? msg('notifySignInAlready', '今日已簽到')
          : msg('notifySignInSuccess', '簽到成功！');
        if (weeklyResult?.claimed) {
          message += weeklyResult.alreadyClaimed
            ? msg('notifyWeeklyAlready', '（每週積分本週已領）')
            : msg('notifyWeeklyClaimed', '（每週積分已領取）');
        } else if (weeklyResult && !weeklyResult.claimed) {
          message += msg(
            'notifyWeeklyFailed',
            '（每週積分領取失敗：$1）',
            weeklyResult.error || msg('unknownError', '未知錯誤')
          );
        }
        await this.notify(msg('notifySignInTitle', 'APK.TW 自動簽到'), message, {
          kind: 'success'
        });
      } else {
        await this.notify(
          msg('notifySignInFailedTitle', 'APK.TW 簽到失敗'),
          result.error || msg('unknownError', '未知錯誤'),
          { kind: 'failure' }
        );
      }
    }

    if (result.success) {
      await this.clearRetry();
    } else if (RETRYABLE_TRIGGERS.includes(trigger)) {
      const siteChange = await this.getSiteChangeState();
      if (siteChange?.detected) {
        await this.clearRetry();
      } else {
        await this.scheduleRetry(trigger, result);
      }
    }

    await this.updateBadge();
    return { ...result, weekly: weeklyResult || undefined };
  }

  async handleContentScriptSignIn() {
    if (await this.isTodaySigned()) return { attempted: false };
    if (this._activeOp) return { attempted: false, busy: true };
    const settings = await this.getSettings();
    if (!settings.contentScriptSignIn || !settings.autoSignIn) return { attempted: false };
    if (!(await this.hasCookiesPermission()) || !(await this.hasSiteHostPermission(settings.siteBaseUrl))) {
      return { attempted: false };
    }
    if (!(await this.checkLoginStatus(settings))) return { attempted: false };
    // Throttle page-triggered retries so browsing while the site is failing doesn't spam logs/requests.
    const data = await ext.storage.local.get(STORAGE_KEYS.LAST_CONTENT_ATTEMPT);
    const lastAttempt = data[STORAGE_KEYS.LAST_CONTENT_ATTEMPT] || 0;
    if (Date.now() - lastAttempt < 10 * 60 * 1000) return { attempted: false };
    await ext.storage.local.set({ [STORAGE_KEYS.LAST_CONTENT_ATTEMPT]: Date.now() });
    const result = await this.performAutoSignIn('content');
    if (result.busy) return { attempted: false, busy: true };
    return { ...result, attempted: true };
  }

  // ---------------------------------------------------------------------------
  // State helpers
  // ---------------------------------------------------------------------------

  async isTodaySigned() {
    const data = await ext.storage.local.get(STORAGE_KEYS.SIGNED_TODAY);
    return data[STORAGE_KEYS.SIGNED_TODAY] === getTaipeiDateKey();
  }

  async markTodaySigned() {
    const today = getTaipeiDateKey();
    const data = await ext.storage.local.get(STORAGE_KEYS.SIGNED_TODAY);
    const patch = { [STORAGE_KEYS.SIGNED_TODAY]: today };
    if (data[STORAGE_KEYS.SIGNED_TODAY] !== today) {
      patch[STORAGE_KEYS.LAST_SIGN_IN] = Date.now();
    }
    await ext.storage.local.set(patch);
  }

  async isWeeklyTaskClaimed() {
    const data = await ext.storage.local.get(STORAGE_KEYS.WEEKLY_CLAIMED);
    return data[STORAGE_KEYS.WEEKLY_CLAIMED] === getIsoWeekId();
  }

  async markWeeklyTaskClaimed(trigger = 'auto') {
    const week = getIsoWeekId();
    await ext.storage.local.set({ [STORAGE_KEYS.WEEKLY_CLAIMED]: week });
    try {
      const data = await ext.storage.local.get({ [STORAGE_KEYS.WEEKLY_HISTORY]: [] });
      const history = normalizeWeeklyHistory(data[STORAGE_KEYS.WEEKLY_HISTORY]);
      if (!history.some((item) => item.week === week)) {
        history.unshift({ week, timestamp: Date.now(), trigger });
        await ext.storage.local.set({ [STORAGE_KEYS.WEEKLY_HISTORY]: history.slice(0, 520) });
      }
    } catch (error) {
      console.warn(`${LOG_PREFIX} 記錄每週任務歷史失敗:`, error);
    }
  }

  async getWeeklyHistory() {
    try {
      const data = await ext.storage.local.get({ [STORAGE_KEYS.WEEKLY_HISTORY]: [] });
      return normalizeWeeklyHistory(data[STORAGE_KEYS.WEEKLY_HISTORY]);
    } catch {
      return [];
    }
  }

  async clearWeeklyHistory() {
    try {
      await ext.storage.local.remove(STORAGE_KEYS.WEEKLY_HISTORY);
      return true;
    } catch {
      return false;
    }
  }

  async resetWeeklyClaimState() {
    try {
      await ext.alarms.clear(WEEKLY_RETRY_ALARM);
      await ext.storage.local.remove([
        STORAGE_KEYS.WEEKLY_CLAIMED,
        STORAGE_KEYS.WEEKLY_LAST_RESULT,
        STORAGE_KEYS.WEEKLY_RETRY_STATE,
        STORAGE_KEYS.NEXT_WEEKLY_RETRY
      ]);
      await this.updateBadge();
      return { success: true };
    } catch (error) {
      return { success: false, error: error.message };
    }
  }

  async removeWeeklyHistoryEntry(week) {
    const value = String(week ?? '').trim();
    if (!/^\d{4}-W\d{2}$/.test(value)) {
      return { success: false, error: '週次格式不正確' };
    }
    try {
      const history = await this.getWeeklyHistory();
      const next = history.filter((entry) => entry?.week !== value);
      if (next.length === history.length) {
        return { success: false, error: '找不到指定週次記錄' };
      }
      if (next.length > 0) {
        await ext.storage.local.set({ [STORAGE_KEYS.WEEKLY_HISTORY]: next });
      } else {
        await ext.storage.local.remove(STORAGE_KEYS.WEEKLY_HISTORY);
      }
      return { success: true, remaining: next.length };
    } catch (error) {
      return { success: false, error: error.message };
    }
  }

  // ---------------------------------------------------------------------------
  // Retry policy, history & statistics
  // ---------------------------------------------------------------------------

  async clearRetry() {
    try {
      await ext.alarms.clear(RETRY_ALARM);
      await ext.storage.local.remove([STORAGE_KEYS.RETRY_STATE, STORAGE_KEYS.NEXT_RETRY]);
    } catch (error) {
      console.warn(`${LOG_PREFIX} 清除重試排程失敗:`, error);
    }
  }

  async scheduleRetry(trigger, result) {
    try {
      const settings = await this.getSettings();
      if (!settings.retryOnFailure || !settings.autoSignIn) return;
      if (result?.notLoggedIn || result?.manualActionRequired) {
        // 未登入由 cookie 監聽補簽；驗證碼/安全提問需使用者手動處理，重試無效
        await this.clearRetry();
        return;
      }
      const timeZone = getScheduleTimeZone(settings);
      const now = new Date();
      const today = getTaipeiDateKey(now);
      const data = await ext.storage.local.get(STORAGE_KEYS.RETRY_STATE);
      let state = data[STORAGE_KEYS.RETRY_STATE];
      if (!state || state.date !== today) state = { date: today, attempts: 0 };
      if (state.attempts >= settings.retryMaxAttempts) {
        console.log(`${LOG_PREFIX} 已達今日重試上限 (${settings.retryMaxAttempts})，停止重試`);
        await this.clearRetry();
        return;
      }
      state.attempts += 1;
      const delayMs = computeRetryDelayMs({
        attempt: state.attempts,
        baseIntervalMinutes: settings.retryIntervalMinutes,
        backoff: settings.retryBackoff
      });
      const when = now.getTime() + delayMs;
      if (settings.retryCutoffEnabled) {
        const cutoff = getTodayScheduledTime(now, settings.retryCutoffTime, { timeZone }).getTime();
        if (now.getTime() >= cutoff || when >= cutoff) {
          console.log(`${LOG_PREFIX} 下次重試將超過今日截止時間 (${settings.retryCutoffTime})，停止重試`);
          await this.clearRetry();
          await this.debugLog('retry', '下次重試將超過今日截止時間，停止重試', {
            cutoffTime: settings.retryCutoffTime,
            attempt: state.attempts
          });
          return;
        }
      }
      await ext.alarms.clear(RETRY_ALARM);
      await ext.alarms.create(RETRY_ALARM, { when });
      await ext.storage.local.set({
        [STORAGE_KEYS.RETRY_STATE]: state,
        [STORAGE_KEYS.NEXT_RETRY]: when
      });
      await this.debugLog('retry', '已安排重試', {
        attempt: state.attempts,
        maxAttempts: settings.retryMaxAttempts,
        backoff: !!settings.retryBackoff,
        delayMs,
        when
      });
      console.log(
        `${LOG_PREFIX} 將於 ${new Date(when).toLocaleString()} 重試簽到（第 ${state.attempts}/${settings.retryMaxAttempts} 次，來源 ${trigger}）`
      );
    } catch (error) {
      console.warn(`${LOG_PREFIX} 安排重試失敗:`, error);
    }
  }

  async recordResult(trigger, result) {
    try {
      const now = Date.now();
      const message = result.success
        ? result.alreadySigned
          ? '今日已簽到'
          : '簽到成功'
        : result.error || '未知錯誤';
      await ext.storage.local.set({
        [STORAGE_KEYS.LAST_RESULT]: {
          success: !!result.success,
          message,
          trigger,
          timestamp: now,
          errorCode: result.errorCode || null,
          verified: typeof result.verified === 'boolean' ? result.verified : null,
          notLoggedIn: !!result.notLoggedIn,
          manualActionRequired: !!result.manualActionRequired
        }
      });
      if (!result.success) return;
      const history = await this.getHistory();
      const today = getTaipeiDateKey();
      if (!history.some((item) => item && item.date === today)) {
        history.unshift({
          date: today,
          timestamp: now,
          trigger: result.alreadySigned ? 'already' : trigger
        });
        const settings = await this.getSettings();
        const trimmed = normalizeHistory(
          history,
          settings.historyRetentionDays,
          shiftDateKey(today, settings.historyRetentionDays - 1)
        );
        await ext.storage.local.set({ [STORAGE_KEYS.HISTORY]: trimmed });
      }
    } catch (error) {
      console.warn(`${LOG_PREFIX} 記錄簽到結果失敗:`, error);
    }
  }

  async getHistory() {
    try {
      const data = await ext.storage.local.get({ [STORAGE_KEYS.HISTORY]: [] });
      return Array.isArray(data[STORAGE_KEYS.HISTORY]) ? data[STORAGE_KEYS.HISTORY] : [];
    } catch {
      return [];
    }
  }

  async clearHistory() {
    try {
      await ext.storage.local.remove(STORAGE_KEYS.HISTORY);
      return true;
    } catch {
      return false;
    }
  }

  async removeHistoryEntry(date) {
    const value = String(date ?? '').trim();
    if (!isValidDateKey(value)) {
      return { success: false, error: '日期格式不正確' };
    }
    try {
      const history = await this.getHistory();
      const next = history.filter((entry) => entry?.date !== value);
      if (next.length === history.length) {
        return { success: false, error: '找不到指定日期記錄' };
      }
      if (next.length > 0) {
        await ext.storage.local.set({ [STORAGE_KEYS.HISTORY]: next });
      } else {
        await ext.storage.local.remove(STORAGE_KEYS.HISTORY);
      }
      return { success: true, remaining: next.length };
    } catch (error) {
      return { success: false, error: error.message };
    }
  }

  async getStats() {
    const [history, weeklyHistory] = await Promise.all([this.getHistory(), this.getWeeklyHistory()]);
    return {
      ...computeStats(history, getTaipeiDateKey()),
      weekly: computeWeeklyStats(weeklyHistory, getIsoWeekId())
    };
  }

  async getWeeklyStats() {
    const weeklyHistory = await this.getWeeklyHistory();
    return computeWeeklyStats(weeklyHistory, getIsoWeekId());
  }

  async debugLog(category, message, detail = null) {
    try {
      const settings = await this.getSettings();
      if (!settings.debugMode) return;
      const data = await ext.storage.local.get({ [STORAGE_KEYS.DEBUG_LOGS]: [] });
      let logs = Array.isArray(data[STORAGE_KEYS.DEBUG_LOGS]) ? data[STORAGE_KEYS.DEBUG_LOGS] : [];
      const retentionHours = Math.max(0, Number(settings.debugLogRetentionHours) || 0);
      if (retentionHours > 0) {
        const cutoff = Date.now() - retentionHours * 60 * 60 * 1000;
        logs = logs.filter((entry) => !entry?.timestamp || Number(entry.timestamp) >= cutoff);
      }
      logs.unshift({
        timestamp: Date.now(),
        category: String(category || 'debug').slice(0, 40),
        message: redactText(message, 300),
        detail: detail === null || detail === undefined ? null : sanitizeDiagnosticValue(detail)
      });
      if (logs.length > DEBUG_LOG_LIMIT) logs.length = DEBUG_LOG_LIMIT;
      await ext.storage.local.set({ [STORAGE_KEYS.DEBUG_LOGS]: logs });
    } catch (error) {
      console.warn(`${LOG_PREFIX} 寫入除錯日誌失敗:`, error);
    }
  }

  async getDebugLogs() {
    try {
      const data = await ext.storage.local.get({ [STORAGE_KEYS.DEBUG_LOGS]: [] });
      return Array.isArray(data[STORAGE_KEYS.DEBUG_LOGS]) ? data[STORAGE_KEYS.DEBUG_LOGS] : [];
    } catch {
      return [];
    }
  }

  async clearDebugLogs() {
    try {
      await ext.storage.local.remove(STORAGE_KEYS.DEBUG_LOGS);
      return true;
    } catch {
      return false;
    }
  }

  async exportDiagnosticsBundle() {
    try {
      const [diagnostics, logs, debugLogs] = await Promise.all([
        this.getDiagnostics(),
        this.getLogs(),
        this.getDebugLogs()
      ]);
      if (!diagnostics || diagnostics.error) {
        return { error: diagnostics?.error || '取得診斷資訊失敗' };
      }
      return buildDiagnosticsBundle({ diagnostics, logs, debugLogs });
    } catch (error) {
      return { error: `建立診斷包失敗: ${error.message}` };
    }
  }

  async getDiagnostics() {
    try {
      const [
        settings,
        logs,
        status,
        state,
        alarm,
        retryAlarm,
        weeklyAlarm,
        weeklyRetryAlarm,
        lockData,
        backupData,
        debugLogs
      ] = await Promise.all([
        this.getSettings(),
        this.getLogs(),
        this.getCachedStatus(),
        ext.storage.local.get([
          STORAGE_KEYS.NEXT_RETRY,
          STORAGE_KEYS.NEXT_REMINDER,
          STORAGE_KEYS.LAST_RESULT,
          STORAGE_KEYS.RETRY_STATE,
          STORAGE_KEYS.WEEKLY_LAST_RESULT,
          STORAGE_KEYS.WEEKLY_RETRY_STATE,
          STORAGE_KEYS.NEXT_WEEKLY_RETRY,
          STORAGE_KEYS.NEXT_WEEKLY_TASK,
          STORAGE_KEYS.SITE_CHANGE_STATE,
          STORAGE_KEYS.SCHEMA_VERSION
        ]),
        ext.alarms.get(ALARM_NAME),
        ext.alarms.get(RETRY_ALARM),
        ext.alarms.get(WEEKLY_ALARM),
        ext.alarms.get(WEEKLY_RETRY_ALARM),
        ext.storage.local.get(STORAGE_KEYS.LOCK),
        ext.storage.local.get(STORAGE_KEYS.AUTO_BACKUP),
        this.getDebugLogs()
      ]);
      const lock = lockData[STORAGE_KEYS.LOCK];
      const backup = backupData[STORAGE_KEYS.AUTO_BACKUP];
      const permission = await this.getPermissionStatus(settings);
      return {
        extensionVersion: ext.runtime.getManifest().version,
        userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : '',
        timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        scheduleTimeZone: getScheduleTimeZone(settings),
        taipeiDate: getTaipeiDateKey(),
        isoWeek: getIsoWeekId(),
        schemaVersion: Number(state[STORAGE_KEYS.SCHEMA_VERSION] || 1),
        siteBaseUrl: settings.siteBaseUrl,
        cookiePermissionGranted: permission.cookies,
        sitePermissionGranted: permission.site,
        settings,
        status,
        lastResult: state[STORAGE_KEYS.LAST_RESULT] || null,
        nextAlarmTime: alarm?.scheduledTime || null,
        nextRetryTime: retryAlarm?.scheduledTime || state[STORAGE_KEYS.NEXT_RETRY] || null,
        nextReminderTime: state[STORAGE_KEYS.NEXT_REMINDER] || null,
        retryState: state[STORAGE_KEYS.RETRY_STATE] || null,
        weeklyLastResult: state[STORAGE_KEYS.WEEKLY_LAST_RESULT] || null,
        weeklyRetryState: state[STORAGE_KEYS.WEEKLY_RETRY_STATE] || null,
        nextWeeklyTaskTime: state[STORAGE_KEYS.NEXT_WEEKLY_TASK] || weeklyAlarm?.scheduledTime || null,
        nextWeeklyRetryTime: state[STORAGE_KEYS.NEXT_WEEKLY_RETRY] || weeklyRetryAlarm?.scheduledTime || null,
        siteChange: state[STORAGE_KEYS.SITE_CHANGE_STATE] || { count: 0, detected: false },
        autoBackupAt: backup?.createdAt || null,
        lockActive: !!(lock && lock.expiresAt > Date.now()),
        logCount: logs.length,
        debugMode: !!settings.debugMode,
        debugLogCount: debugLogs.length
      };
    } catch (error) {
      return { error: `取得診斷資訊失敗: ${error.message}` };
    }
  }

  async exportData() {
    try {
      const [settings, logs, history, weeklyHistory, local, siteDataStore] = await Promise.all([
        this.getSettings(),
        this.getLogs(),
        this.getHistory(),
        this.getWeeklyHistory(),
        ext.storage.local.get([
          STORAGE_KEYS.SIGNED_TODAY,
          STORAGE_KEYS.WEEKLY_CLAIMED,
          STORAGE_KEYS.LAST_SIGN_IN,
          STORAGE_KEYS.LAST_RESULT,
          STORAGE_KEYS.WEEKLY_LAST_RESULT
        ]),
        ext.storage.local.get(STORAGE_KEYS.SITE_DATA)
      ]);
      return {
        schema: CURRENT_SCHEMA_VERSION,
        extensionVersion: ext.runtime.getManifest().version,
        exportedAt: new Date().toISOString(),
        settings,
        logs,
        history,
        weeklyHistory,
        siteData:
          siteDataStore[STORAGE_KEYS.SITE_DATA] && typeof siteDataStore[STORAGE_KEYS.SITE_DATA] === 'object'
            ? siteDataStore[STORAGE_KEYS.SITE_DATA]
            : {},
        state: {
          signedToday: local[STORAGE_KEYS.SIGNED_TODAY] || null,
          weeklyClaimed: local[STORAGE_KEYS.WEEKLY_CLAIMED] || null,
          lastSignIn: local[STORAGE_KEYS.LAST_SIGN_IN] || null,
          lastResult: local[STORAGE_KEYS.LAST_RESULT] || null,
          weeklyLastResult: local[STORAGE_KEYS.WEEKLY_LAST_RESULT] || null
        }
      };
    } catch (error) {
      return { error: `匯出失敗: ${error.message}` };
    }
  }

  async importData(payload, { mode = 'replace' } = {}) {
    try {
      if (!payload || typeof payload !== 'object') {
        return { success: false, error: '匯入資料格式不正確' };
      }
      const merge = mode === 'merge';
      const warnings = [];
      let processedAny = false;
      let importedSettings = false;
      let importedLogs = 0;
      let importedHistory = 0;
      let importedWeeklyHistory = 0;
      let effectiveSettings = await this.getSettings();

      if (payload.settings && typeof payload.settings === 'object') {
        const next = sanitizeSettings({ ...effectiveSettings, ...payload.settings }, DEFAULT_SETTINGS);
        await ext.storage.sync.set(next);
        effectiveSettings = next;
        await this.setupAlarms({ force: true });
        importedSettings = true;
        processedAny = true;
      }

      if (Array.isArray(payload.logs)) {
        const incoming = normalizeLogs(payload.logs, effectiveSettings.logRetentionCount);
        if (incoming.length) {
          processedAny = true;
          if (merge) {
            const existing = await this.getLogs();
            const existingCount = normalizeLogs(existing, effectiveSettings.logRetentionCount).length;
            const merged = mergeLogs(existing, incoming, effectiveSettings.logRetentionCount);
            importedLogs = Math.max(0, merged.length - existingCount);
            await ext.storage.local.set({ [STORAGE_KEYS.LOGS]: merged });
          } else {
            await ext.storage.local.set({ [STORAGE_KEYS.LOGS]: incoming });
            importedLogs = incoming.length;
          }
        }
      }

      if (Array.isArray(payload.history)) {
        const incoming = normalizeHistory(payload.history, effectiveSettings.historyRetentionDays);
        if (incoming.length) {
          processedAny = true;
          if (merge) {
            const existing = await this.getHistory();
            const existingCount = normalizeHistory(existing, effectiveSettings.historyRetentionDays).length;
            const merged = mergeHistory(existing, incoming, effectiveSettings.historyRetentionDays);
            importedHistory = Math.max(0, merged.length - existingCount);
            await ext.storage.local.set({ [STORAGE_KEYS.HISTORY]: merged });
          } else {
            await ext.storage.local.set({ [STORAGE_KEYS.HISTORY]: incoming });
            importedHistory = incoming.length;
          }
        }
      }

      if (Array.isArray(payload.weeklyHistory)) {
        const incoming = normalizeWeeklyHistory(payload.weeklyHistory, 520);
        if (incoming.length) {
          processedAny = true;
          if (merge) {
            const existing = await this.getWeeklyHistory();
            const merged = mergeWeeklyHistory(existing, incoming, 520);
            importedWeeklyHistory = Math.max(0, merged.length - existing.length);
            await ext.storage.local.set({ [STORAGE_KEYS.WEEKLY_HISTORY]: merged });
          } else {
            await ext.storage.local.set({ [STORAGE_KEYS.WEEKLY_HISTORY]: incoming });
            importedWeeklyHistory = incoming.length;
          }
        }
      }

      if (payload.siteData && typeof payload.siteData === 'object' && !Array.isArray(payload.siteData)) {
        processedAny = true;
        if (merge) {
          const stored = await ext.storage.local.get(STORAGE_KEYS.SITE_DATA);
          const existing =
            stored[STORAGE_KEYS.SITE_DATA] && typeof stored[STORAGE_KEYS.SITE_DATA] === 'object'
              ? stored[STORAGE_KEYS.SITE_DATA]
              : {};
          await ext.storage.local.set({
            [STORAGE_KEYS.SITE_DATA]: { ...existing, ...payload.siteData }
          });
        } else {
          await ext.storage.local.set({ [STORAGE_KEYS.SITE_DATA]: payload.siteData });
        }
      }

      if (!processedAny) {
        return { success: false, error: '找不到可匯入的設定、日誌或歷史記錄' };
      }

      await this.updateBadge();
      return {
        success: true,
        mode: merge ? 'merge' : 'replace',
        importedSettings,
        importedLogs,
        importedHistory,
        importedWeeklyHistory,
        warnings
      };
    } catch (error) {
      return { success: false, error: `匯入失敗: ${error.message}` };
    }
  }

  async getBackupInfo() {
    try {
      const backups = await this.getBackups();
      if (backups.length === 0) {
        return { available: false, createdAt: null, backups: [] };
      }
      const latest = backups[0];
      return {
        available: true,
        createdAt: latest.createdAt,
        extensionVersion: latest.extensionVersion,
        logCount: latest.logCount,
        historyCount: latest.historyCount,
        weeklyHistoryCount: latest.weeklyHistoryCount,
        backups
      };
    } catch (error) {
      return { available: false, error: error.message, backups: [] };
    }
  }

  async backupNow() {
    const created = await this.maybeCreateAutoBackup(true);
    if (!created) return { success: false, error: '備份失敗，請稍後再試' };
    return { success: true, backup: await this.getBackupInfo() };
  }

  async restoreAutoBackup(backupId = null) {
    try {
      const backups = await this.getAutoBackups();
      const backup = backupId ? backups.find((entry) => entry.id === backupId) : backups[0];
      if (!backup?.data) return { success: false, error: '找不到可還原的自動備份' };
      const result = await this.importData(backup.data, { mode: 'replace' });
      if (result.success) {
        await this.addLog('已從自動備份還原資料', true);
        await this.applyRetention();
      }
      return { ...result, backupId: backup.id };
    } catch (error) {
      return { success: false, error: `還原備份失敗: ${error.message}` };
    }
  }

  async deleteAutoBackup(backupId) {
    const id = String(backupId ?? '').trim();
    if (!id) return { success: false, error: '缺少備份 ID' };
    try {
      const backups = await this.getAutoBackups();
      const next = backups.filter((entry) => entry.id !== id);
      if (next.length === backups.length) {
        return { success: false, error: '找不到指定備份' };
      }
      if (next.length > 0) {
        await ext.storage.local.set({ [STORAGE_KEYS.AUTO_BACKUPS]: next });
      } else {
        await ext.storage.local.remove([STORAGE_KEYS.AUTO_BACKUPS, STORAGE_KEYS.AUTO_BACKUP]);
      }
      return { success: true, remaining: next.length };
    } catch (error) {
      return { success: false, error: error.message };
    }
  }

  async clearAutoBackup() {
    try {
      await ext.storage.local.remove([
        STORAGE_KEYS.AUTO_BACKUP,
        STORAGE_KEYS.AUTO_BACKUPS,
        STORAGE_KEYS.BACKUP_SNAPSHOT
      ]);
      return true;
    } catch {
      return false;
    }
  }

  async resetSettings() {
    return this.saveSettings({ ...DEFAULT_SETTINGS });
  }

  async clearAllLocalData() {
    try {
      await this.clearRetry();
      await this.clearWeeklyRetry();
      await ext.storage.local.remove([
        STORAGE_KEYS.LOGS,
        STORAGE_KEYS.SIGNED_TODAY,
        STORAGE_KEYS.WEEKLY_CLAIMED,
        STORAGE_KEYS.WEEKLY_HISTORY,
        STORAGE_KEYS.WEEKLY_LAST_RESULT,
        STORAGE_KEYS.WEEKLY_RETRY_STATE,
        STORAGE_KEYS.NEXT_WEEKLY_RETRY,
        STORAGE_KEYS.NEXT_WEEKLY_TASK,
        STORAGE_KEYS.LAST_SIGN_IN,
        STORAGE_KEYS.NEXT_ALARM,
        STORAGE_KEYS.NEXT_REMINDER,
        STORAGE_KEYS.LAST_CONTENT_ATTEMPT,
        STORAGE_KEYS.HISTORY,
        STORAGE_KEYS.RETRY_STATE,
        STORAGE_KEYS.NEXT_RETRY,
        STORAGE_KEYS.LAST_LOGIN_TRIGGER,
        STORAGE_KEYS.LAST_RESULT,
        STORAGE_KEYS.REMINDER_NOTIFIED,
        STORAGE_KEYS.SITE_CHANGE_STATE,
        STORAGE_KEYS.BACKUP_SNAPSHOT,
        STORAGE_KEYS.AUTO_BACKUP,
        STORAGE_KEYS.AUTO_BACKUPS,
        STORAGE_KEYS.SITE_DATA,
        STORAGE_KEYS.LOGIN_CREDENTIALS,
        STORAGE_KEYS.DEBUG_LOGS
      ]);
      await this.setupAlarms();
      await this.updateBadge();
      return { success: true };
    } catch (error) {
      return { success: false, error: error.message };
    }
  }

  // ---------------------------------------------------------------------------
  // Messaging
  // ---------------------------------------------------------------------------

  handleMessage(message, sender, sendResponse) {
    if (!message || !message.action) {
      sendResponse({ error: '未知消息' });
      return true;
    }

    const handler = {
      getSettings: () => this.getSettings(),
      getLogs: () => this.getLogs(),
      clearLogs: () => this.clearLogs(),
      saveSettings: () => this.saveSettings(message.settings),
      checkSignInStatus: () => this.checkSignInStatus(),
      getCachedStatus: () => this.getCachedStatus(),
      manualSignIn: () => this.performAutoSignIn('manual'),
      executeAutoSignIn: () => this.performAutoSignIn('manual'),
      claimWeeklyTask: () => this.claimWeeklyTask(),
      contentScriptAutoSignIn: () => this.handleContentScriptSignIn(),
      getStats: () => this.getStats(),
      getHistory: () => this.getHistory(),
      getWeeklyHistory: () => this.getWeeklyHistory(),
      getWeeklyStats: () => this.getWeeklyStats(),
      getDebugLogs: () => this.getDebugLogs(),
      clearDebugLogs: () => this.clearDebugLogs(),
      exportDiagnosticsBundle: () => this.exportDiagnosticsBundle(),
      getDiagnostics: () => this.getDiagnostics(),
      clearSiteChangeGuard: () => this.clearSiteChangeGuard(),
      getBackupInfo: () => this.getBackupInfo(),
      getBackups: () => this.getBackups(),
      backupNow: () => this.backupNow(),
      restoreAutoBackup: () => this.restoreAutoBackup(message.backupId),
      deleteAutoBackup: () => this.deleteAutoBackup(message.backupId),
      getSiteProfiles: () => this.getSiteProfiles(),
      saveSiteProfile: () => this.saveSiteProfile(message.profile),
      switchSiteProfile: () => this.switchSiteProfile(message.id),
      deleteSiteProfile: () => this.deleteSiteProfile(message.id),
      clearHistory: () => this.clearHistory(),
      removeHistoryEntry: () => this.removeHistoryEntry(message.date),
      clearWeeklyHistory: () => this.clearWeeklyHistory(),
      resetWeeklyClaimState: () => this.resetWeeklyClaimState(),
      removeWeeklyHistoryEntry: () => this.removeWeeklyHistoryEntry(message.week),
      clearAutoBackup: () => this.clearAutoBackup(),
      resetSettings: () => this.resetSettings(),
      clearAllLocalData: () => this.clearAllLocalData(),
      exportData: () => this.exportData(),
      importData: () => this.importData(message.data, { mode: message.mode }),
      getPermissionStatus: () => this.getPermissionStatus(),
      getLoginCredentialStatus: () => this.getLoginCredentialStatus(),
      saveLoginCredentials: () => this.saveLoginCredentials(message.credentials),
      clearLoginCredentials: () => this.clearLoginCredentials(),
      autoLogin: () => this.autoLogin(),
      refreshPermissions: async () => {
        await this.handlePermissionsChanged();
        return { success: true, permissions: await this.getPermissionStatus() };
      },
      testNotification: () => this.sendTestNotification(),
      rescheduleAlarms: () => this.rescheduleAlarms(),
      openLogin: () => this.openLoginPage(),
      openForum: () => this.openForum()
    };

    const fn = handler[message.action];
    if (fn) {
      Promise.resolve()
        .then(fn)
        .then((result) => sendResponse(result))
        .catch((error) => sendResponse({ error: error.message }));
    } else {
      sendResponse({ error: '未知消息動作' });
    }
    return true;
  }

  async getCachedStatus() {
    try {
      const [settings, signedToday, weeklyClaimed, siteChange, state] = await Promise.all([
        this.getSettings(),
        this.isTodaySigned(),
        this.isWeeklyTaskClaimed(),
        this.getSiteChangeState(),
        ext.storage.local.get([
          STORAGE_KEYS.LAST_SIGN_IN,
          STORAGE_KEYS.NEXT_ALARM,
          STORAGE_KEYS.NEXT_REMINDER,
          STORAGE_KEYS.LAST_RESULT,
          STORAGE_KEYS.NEXT_RETRY,
          STORAGE_KEYS.WEEKLY_LAST_RESULT,
          STORAGE_KEYS.NEXT_WEEKLY_TASK,
          STORAGE_KEYS.NEXT_WEEKLY_RETRY
        ])
      ]);
      const permission = await this.getPermissionStatus(settings);
      const hasAuthCookie =
        permission.cookies && permission.site ? await this.checkLoginStatus(settings) : false;
      let message;
      if (!permission.site) {
        message = msg('sitePermissionRequired', '請授予站點存取權限');
      } else if (!permission.cookies) {
        message = msg('cookiePermissionRequired', '請授予 Cookie 權限');
      } else {
        message = !hasAuthCookie ? '請先登入' : signedToday ? '今日已簽到' : '可簽到';
      }
      return {
        isLoggedIn: hasAuthCookie,
        isSignedIn: signedToday,
        signedState: 'unknown',
        verified: false,
        weeklyClaimed,
        canSignIn: hasAuthCookie && !signedToday,
        needsCookiePermission: permission.needsCookiePermission,
        needsSitePermission: permission.needsSitePermission,
        cookiePermissionGranted: permission.cookies,
        sitePermissionGranted: permission.site,
        siteBaseUrl: settings.siteBaseUrl,
        siteOrigin: permission.siteOrigin,
        lastSignInTime: state[STORAGE_KEYS.LAST_SIGN_IN] || null,
        nextAlarmTime: state[STORAGE_KEYS.NEXT_ALARM] || null,
        nextReminderTime: state[STORAGE_KEYS.NEXT_REMINDER] || null,
        nextRetryTime: state[STORAGE_KEYS.NEXT_RETRY] || null,
        nextWeeklyTaskTime: state[STORAGE_KEYS.NEXT_WEEKLY_TASK] || null,
        nextWeeklyRetryTime: state[STORAGE_KEYS.NEXT_WEEKLY_RETRY] || null,
        weeklyLastResult: state[STORAGE_KEYS.WEEKLY_LAST_RESULT] || null,
        siteChanged: !!siteChange?.detected,
        siteChangeCount: Number(siteChange?.count) || 0,
        lastResult: state[STORAGE_KEYS.LAST_RESULT] || null,
        busy: !!this._activeOp,
        cached: true,
        message
      };
    } catch (error) {
      return { error: `檢查狀態失敗: ${error.message}` };
    }
  }

  async checkSignInStatus() {
    try {
      const settings = await this.getSettings();
      const [signedToday, permission] = await Promise.all([
        this.isTodaySigned(),
        this.getPermissionStatus(settings)
      ]);
      const cookies = permission.cookies && permission.site ? await this.getSiteCookies(settings) : [];
      const hasAuthCookie = this.hasAuthCookie(cookies);

      let weeklyClaimed = await this.isWeeklyTaskClaimed();
      let signedState = 'unknown';

      if (hasAuthCookie && permission.cookies && permission.site) {
        const weeklyViewPromise =
          weeklyClaimed || !settings.weeklyTaskEnabled
            ? Promise.resolve(null)
            : fetchWithTimeout(
                this.weeklyTaskUrl('view', '', settings.weeklyTaskId, settings.siteBaseUrl),
                {},
                6000
              )
                .then(async (res) =>
                  res.ok ? classifyWeeklyTaskView(await res.text(), settings.weeklyTaskId) : null
                )
                .catch(() => null);

        const [probe, weeklyView] = await Promise.all([this.probeSignInState(), weeklyViewPromise]);
        signedState = probe;

        if (weeklyView && weeklyView.status === 'claimed') {
          await this.markWeeklyTaskClaimed();
          weeklyClaimed = true;
        }
      }

      let effectiveSigned = signedToday;
      if (signedState === 'signed' && !signedToday) {
        await this.markTodaySigned();
        effectiveSigned = true;
      } else if (signedState === 'not_signed' && signedToday) {
        // Some Discuz! themes keep a stale sign-in button after signing in.
        // Trust the local signed marker and report the state as unverified instead
        // of falsely showing "未簽到" until the next sign-in attempt verifies it.
        signedState = 'unknown';
        effectiveSigned = true;
      }

      const [state, siteChange] = await Promise.all([
        ext.storage.local.get([
          STORAGE_KEYS.LAST_SIGN_IN,
          STORAGE_KEYS.NEXT_ALARM,
          STORAGE_KEYS.NEXT_REMINDER,
          STORAGE_KEYS.LAST_RESULT,
          STORAGE_KEYS.NEXT_RETRY,
          STORAGE_KEYS.WEEKLY_LAST_RESULT,
          STORAGE_KEYS.NEXT_WEEKLY_TASK,
          STORAGE_KEYS.NEXT_WEEKLY_RETRY
        ]),
        this.getSiteChangeState()
      ]);

      let message;
      if (!permission.site) {
        message = msg('sitePermissionRequired', '請授予站點存取權限');
      } else if (!permission.cookies) {
        message = msg('cookiePermissionRequired', '請授予 Cookie 權限');
      } else if (!hasAuthCookie) {
        message = '請先登入';
      } else if (effectiveSigned) {
        message = '今日已簽到';
      } else {
        message = signedState === 'not_signed' ? '可簽到' : '可簽到（狀態未驗證）';
      }

      return {
        isLoggedIn: hasAuthCookie,
        isSignedIn: effectiveSigned,
        signedState,
        verified: signedState !== 'unknown',
        weeklyClaimed,
        canSignIn: hasAuthCookie && !effectiveSigned,
        needsCookiePermission: permission.needsCookiePermission,
        needsSitePermission: permission.needsSitePermission,
        cookiePermissionGranted: permission.cookies,
        sitePermissionGranted: permission.site,
        siteBaseUrl: settings.siteBaseUrl,
        siteOrigin: permission.siteOrigin,
        lastSignInTime: state[STORAGE_KEYS.LAST_SIGN_IN] || null,
        nextAlarmTime: state[STORAGE_KEYS.NEXT_ALARM] || null,
        nextReminderTime: state[STORAGE_KEYS.NEXT_REMINDER] || null,
        nextRetryTime: state[STORAGE_KEYS.NEXT_RETRY] || null,
        nextWeeklyTaskTime: state[STORAGE_KEYS.NEXT_WEEKLY_TASK] || null,
        nextWeeklyRetryTime: state[STORAGE_KEYS.NEXT_WEEKLY_RETRY] || null,
        weeklyLastResult: state[STORAGE_KEYS.WEEKLY_LAST_RESULT] || null,
        siteChanged: !!siteChange?.detected,
        siteChangeCount: Number(siteChange?.count) || 0,
        lastResult: state[STORAGE_KEYS.LAST_RESULT] || null,
        busy: !!this._activeOp,
        message
      };
    } catch (error) {
      return { error: `檢查狀態失敗: ${error.message}` };
    }
  }

  // ---------------------------------------------------------------------------
  // Settings / logs / notifications
  // ---------------------------------------------------------------------------

  async getSettings() {
    try {
      const stored = await ext.storage.sync.get(DEFAULT_SETTINGS);
      return sanitizeSettings(stored, DEFAULT_SETTINGS);
    } catch {
      return { ...DEFAULT_SETTINGS };
    }
  }

  async snapshotSiteData(siteBaseUrl) {
    const base = normalizeSiteBaseUrl(siteBaseUrl) || DEFAULT_SITE_BASE_URL;
    try {
      const [active, stored] = await Promise.all([
        ext.storage.local.get(SITE_DATA_KEYS),
        ext.storage.local.get(STORAGE_KEYS.SITE_DATA)
      ]);
      const map =
        stored[STORAGE_KEYS.SITE_DATA] && typeof stored[STORAGE_KEYS.SITE_DATA] === 'object'
          ? { ...stored[STORAGE_KEYS.SITE_DATA] }
          : {};
      map[base] = active;
      await ext.storage.local.set({ [STORAGE_KEYS.SITE_DATA]: map });
    } catch (error) {
      console.warn(`${LOG_PREFIX} 儲存站點資料快照失敗:`, error);
    }
  }

  async restoreSiteData(siteBaseUrl) {
    const base = normalizeSiteBaseUrl(siteBaseUrl) || DEFAULT_SITE_BASE_URL;
    try {
      const stored = await ext.storage.local.get(STORAGE_KEYS.SITE_DATA);
      const map =
        stored[STORAGE_KEYS.SITE_DATA] && typeof stored[STORAGE_KEYS.SITE_DATA] === 'object'
          ? stored[STORAGE_KEYS.SITE_DATA]
          : {};
      const data = map[base];
      await ext.storage.local.remove(SITE_DATA_KEYS);
      if (data && typeof data === 'object') await ext.storage.local.set(data);
    } catch (error) {
      console.warn(`${LOG_PREFIX} 還原站點資料失敗:`, error);
    }
  }

  async getSiteProfiles() {
    const settings = await this.getSettings();
    const profiles = normalizeSiteProfiles(settings.siteProfiles, settings);
    const active = profiles.find((profile) => profile.siteBaseUrl === settings.siteBaseUrl);
    return {
      activeSiteBaseUrl: settings.siteBaseUrl,
      activeProfileId: active?.id || null,
      profiles
    };
  }

  async saveSiteProfile(profile) {
    try {
      const current = await this.getSettings();
      const base = normalizeSiteBaseUrl(profile?.siteBaseUrl);
      if (!base) {
        return { success: false, error: '站點網址格式不正確（需為 https:// 開頭的網址）' };
      }
      const rawTask = String(profile?.weeklyTaskId ?? '').trim();
      if (rawTask && !/^\d{1,6}$/.test(rawTask)) {
        return { success: false, error: '每週任務 ID 格式不正確（需為 1–6 位數字）' };
      }
      const profiles = normalizeSiteProfiles(current.siteProfiles, current);
      const id = String(profile?.id || '').trim();
      let index = id ? profiles.findIndex((entry) => entry.id === id) : -1;
      if (index < 0) index = profiles.findIndex((entry) => entry.siteBaseUrl === base);
      const existing = index >= 0 ? profiles[index] : null;
      const entry = {
        id: existing?.id || id || `site-${base}`,
        name:
          String(profile?.name ?? existing?.name ?? base.replace(/^https?:\/\//, ''))
            .trim()
            .slice(0, 60) || base,
        siteBaseUrl: base,
        weeklyTaskId: rawTask || existing?.weeklyTaskId || current.weeklyTaskId || '7',
        weeklyTaskAutoDetect:
          typeof profile?.weeklyTaskAutoDetect === 'boolean'
            ? profile.weeklyTaskAutoDetect
            : (existing?.weeklyTaskAutoDetect ?? current.weeklyTaskAutoDetect !== false)
      };
      if (index >= 0) profiles[index] = entry;
      else profiles.push(entry);
      const patch = { ...current, siteProfiles: profiles };
      if (base === current.siteBaseUrl) {
        patch.weeklyTaskId = entry.weeklyTaskId;
        patch.weeklyTaskAutoDetect = entry.weeklyTaskAutoDetect;
      }
      const next = sanitizeSettings(patch, current);
      await ext.storage.sync.set(next);
      return { success: true, settings: next, ...(await this.getSiteProfiles()) };
    } catch (error) {
      return { success: false, error: error.message };
    }
  }

  async switchSiteProfile(id) {
    try {
      const current = await this.getSettings();
      const profiles = normalizeSiteProfiles(current.siteProfiles, current);
      const updatedProfiles = profiles.map((profile) =>
        profile.siteBaseUrl === current.siteBaseUrl
          ? {
              ...profile,
              weeklyTaskId: current.weeklyTaskId,
              weeklyTaskAutoDetect: current.weeklyTaskAutoDetect
            }
          : profile
      );
      const key = String(id ?? '').trim();
      const target =
        updatedProfiles.find((profile) => profile.id === key) ||
        updatedProfiles.find((profile) => profile.siteBaseUrl === normalizeSiteBaseUrl(key));
      if (!target) return { success: false, error: '找不到指定站點設定檔' };
      const next = sanitizeSettings(
        {
          ...current,
          siteProfiles: updatedProfiles,
          siteBaseUrl: target.siteBaseUrl,
          weeklyTaskId: target.weeklyTaskId,
          weeklyTaskAutoDetect: target.weeklyTaskAutoDetect
        },
        current
      );
      const siteChanged = next.siteBaseUrl !== current.siteBaseUrl;
      if (siteChanged) {
        await this.snapshotSiteData(current.siteBaseUrl);
        await ext.alarms.clear(RETRY_ALARM);
        await ext.alarms.clear(WEEKLY_RETRY_ALARM);
        await this.restoreSiteData(next.siteBaseUrl);
      }
      await ext.storage.sync.set(next);
      await this.setupAlarms({ force: true });
      if (siteChanged) await this.syncSiteIntegration(next);
      await this.updateBadge();
      return {
        success: true,
        settings: next,
        siteChanged,
        ...(await this.getSiteProfiles())
      };
    } catch (error) {
      return { success: false, error: error.message };
    }
  }

  async deleteSiteProfile(id) {
    try {
      const current = await this.getSettings();
      const profiles = normalizeSiteProfiles(current.siteProfiles, current);
      const target = profiles.find((profile) => profile.id === id);
      if (!target) return { success: false, error: '找不到指定站點設定檔' };
      if (target.siteBaseUrl === current.siteBaseUrl) {
        return { success: false, error: '無法刪除目前使用中的站點，請先切換到其他站點' };
      }
      const nextProfiles = profiles.filter((profile) => profile.id !== id);
      const next = sanitizeSettings({ ...current, siteProfiles: nextProfiles }, current);
      await ext.storage.sync.set(next);
      const stored = await ext.storage.local.get(STORAGE_KEYS.SITE_DATA);
      const map =
        stored[STORAGE_KEYS.SITE_DATA] && typeof stored[STORAGE_KEYS.SITE_DATA] === 'object'
          ? { ...stored[STORAGE_KEYS.SITE_DATA] }
          : {};
      if (target.siteBaseUrl in map) {
        delete map[target.siteBaseUrl];
        if (Object.keys(map).length > 0) {
          await ext.storage.local.set({ [STORAGE_KEYS.SITE_DATA]: map });
        } else {
          await ext.storage.local.remove(STORAGE_KEYS.SITE_DATA);
        }
      }
      return { success: true, settings: next, ...(await this.getSiteProfiles()) };
    } catch (error) {
      return { success: false, error: error.message };
    }
  }

  async saveSettings(settings) {
    try {
      const current = await this.getSettings();
      if (settings && typeof settings === 'object') {
        for (const [key, label] of Object.entries(TIME_SETTING_LABELS)) {
          if (key in settings && !isValidTime(settings[key])) {
            return { success: false, error: `${label}格式不正確（需為 HH:MM）` };
          }
        }
        if ('siteBaseUrl' in settings && !isValidSiteBaseUrl(settings.siteBaseUrl)) {
          return { success: false, error: '站點網址格式不正確（需為 https:// 開頭的網址）' };
        }
        if ('signInButtonSelector' in settings) {
          const selector = String(settings.signInButtonSelector ?? '').trim();
          if (!selector || selector.length > 120) {
            return { success: false, error: '簽到按鈕選擇器格式不正確' };
          }
        }
        if ('signInPluginPath' in settings) {
          const path = String(settings.signInPluginPath ?? '').trim();
          if (!path.startsWith('/') || !path.includes('{formhash}') || path.length > 300) {
            return {
              success: false,
              error: '簽到外掛路徑格式不正確（需以 / 開頭並包含 {formhash}）'
            };
          }
        }
      }
      const next = sanitizeSettings({ ...current, ...(settings || {}) }, current);
      await ext.storage.sync.set(next);
      const siteChanged = next.siteBaseUrl !== current.siteBaseUrl;
      if (siteChanged) {
        await this.snapshotSiteData(current.siteBaseUrl);
        await ext.alarms.clear(RETRY_ALARM);
        await ext.alarms.clear(WEEKLY_RETRY_ALARM);
        await this.restoreSiteData(next.siteBaseUrl);
      }
      if (!next.autoSignIn) {
        await this.clearRetry();
        await this.clearWeeklyRetry();
      } else if (!next.weeklyTaskEnabled) {
        await this.clearWeeklyRetry();
      }
      const retentionChanged =
        next.logRetentionCount !== current.logRetentionCount ||
        next.historyRetentionDays !== current.historyRetentionDays;
      await this.setupAlarms({ force: true });
      if (retentionChanged) await this.applyRetention();
      if (siteChanged) {
        await this.syncSiteIntegration(next);
        await this.updateBadge();
      }
      return { success: true, settings: next };
    } catch (error) {
      return { success: false, error: error.message };
    }
  }

  clearNotification(notificationId) {
    try {
      const result = ext.notifications?.clear?.(notificationId);
      if (result && typeof result.then === 'function') result.catch(() => {});
    } catch {
      /* ignore */
    }
  }

  async sendTestNotification() {
    const ok = await this.notify(
      msg('notifyTestTitle', 'APK.TW 測試通知'),
      msg('notifyTestBody', '通知功能正常'),
      { kind: 'info', force: true }
    );
    return { success: !!ok };
  }

  async rescheduleAlarms() {
    try {
      const when = await this.setupAlarms({ force: true });
      const data = await ext.storage.local.get([
        STORAGE_KEYS.NEXT_ALARM,
        STORAGE_KEYS.NEXT_REMINDER,
        STORAGE_KEYS.NEXT_WEEKLY_TASK
      ]);
      return {
        success: true,
        nextAlarmTime: data[STORAGE_KEYS.NEXT_ALARM] || when || null,
        nextReminderTime: data[STORAGE_KEYS.NEXT_REMINDER] || null,
        nextWeeklyTaskTime: data[STORAGE_KEYS.NEXT_WEEKLY_TASK] || null
      };
    } catch (error) {
      return { success: false, error: error.message };
    }
  }

  async notify(title, message, { kind = 'info', force = false } = {}) {
    try {
      const settings = await this.getSettings();
      if (!force && !settings.notifications) return false;
      if (
        !force &&
        settings.quietHoursEnabled &&
        isWithinQuietHours(new Date(), settings.quietHoursStart, settings.quietHoursEnd)
      ) {
        console.log(`${LOG_PREFIX} 勿擾時段內，略過通知: ${title}`);
        return false;
      }
      const actionable = kind === 'failure' || kind === 'reminder';
      const buttons = actionable
        ? [{ title: msg('notifyBtnSignIn', '立即簽到') }, { title: msg('notifyBtnOpenForum', '開啟論壇') }]
        : [{ title: msg('notifyBtnOpenForum', '開啟論壇') }];
      const id = await ext.notifications.create({
        type: 'basic',
        iconUrl: ext.runtime.getURL('icons/icon48.png'),
        title,
        message: String(message || ''),
        priority: actionable ? 2 : 1,
        requireInteraction: actionable,
        buttons
      });
      if (id) {
        this._notificationKinds.set(id, kind);
        if (this._notificationKinds.size > 20) {
          const oldest = this._notificationKinds.keys().next().value;
          this._notificationKinds.delete(oldest);
        }
      }
      return true;
    } catch (error) {
      console.warn(`${LOG_PREFIX} 通知失敗:`, error);
      return false;
    }
  }

  async addLog(message, success = true) {
    try {
      const logs = await this.getLogs();
      logs.unshift({ timestamp: Date.now(), message, success: !!success });
      const settings = await this.getSettings();
      const limit = Math.max(1, Number(settings.logRetentionCount) || 50);
      if (logs.length > limit) logs.length = limit;
      await ext.storage.local.set({ [STORAGE_KEYS.LOGS]: logs });
      if (settings.debugMode) await this.debugLog('log', message, { success: !!success });
    } catch (error) {
      console.error(`${LOG_PREFIX} 添加日誌失敗:`, error);
    }
  }

  async getLogs() {
    try {
      const data = await ext.storage.local.get({ [STORAGE_KEYS.LOGS]: [] });
      return data[STORAGE_KEYS.LOGS] || [];
    } catch {
      return [];
    }
  }

  async clearLogs() {
    try {
      await ext.storage.local.remove(STORAGE_KEYS.LOGS);
      return true;
    } catch {
      return false;
    }
  }
}

new APKTwBackground();
