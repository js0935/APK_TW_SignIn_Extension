import { getIsoWeekId, getTaipeiDateKey } from './lib/time.js';
import {
  buildHistoryHeatmap,
  buildMonthCalendar,
  buildMonthlyReport,
  computeWeeklyStats,
  historyToCsv,
  monthCalendarToCsv,
  weeklyHistoryToCsv
} from './lib/report.js';
import { getSiteOrigin, isValidSiteBaseUrl, sitePermissionPattern } from './lib/site.js';

const ext = globalThis.browser ?? globalThis.chrome;

const DATE_OPTIONS = { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' };
const DEFAULT_SETTINGS = {
  autoSignIn: true,
  signInTime: '00:03',
  useTaipeiTime: false,
  notifications: true,
  retryOnFailure: true,
  retryIntervalMinutes: 30,
  retryMaxAttempts: 3,
  retryBackoff: true,
  retryCutoffEnabled: true,
  retryCutoffTime: '23:30',
  randomDelayMinutes: 0,
  weeklyTaskEnabled: true,
  weeklyTaskId: '7',
  weeklyTaskAutoDetect: true,
  weeklyTaskTime: '00:10',
  contentScriptSignIn: true,
  contentScriptScope: 'all',
  reminderEnabled: false,
  reminderTime: '22:00',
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
  siteBaseUrl: 'https://apk.tw',
  signInButtonSelector: '#my_amupper',
  signInPluginPath: '/plugin.php?id=dsu_amupper:pper&infloat=1&ajax=1&formhash={formhash}'
};

const SETTING_FIELDS = [
  { id: 'site-base-url', key: 'siteBaseUrl', type: 'text' },
  { id: 'sign-in-button-selector', key: 'signInButtonSelector', type: 'text' },
  { id: 'sign-in-plugin-path', key: 'signInPluginPath', type: 'text' },
  { id: 'auto-signin', key: 'autoSignIn', type: 'checkbox' },
  { id: 'signin-time', key: 'signInTime', type: 'time' },
  { id: 'use-taipei-time', key: 'useTaipeiTime', type: 'checkbox' },
  { id: 'notifications', key: 'notifications', type: 'checkbox' },
  { id: 'reminder-enabled', key: 'reminderEnabled', type: 'checkbox' },
  { id: 'reminder-time', key: 'reminderTime', type: 'time' },
  { id: 'theme', key: 'theme', type: 'select' },
  { id: 'quiet-hours-enabled', key: 'quietHoursEnabled', type: 'checkbox' },
  { id: 'quiet-hours-start', key: 'quietHoursStart', type: 'time' },
  { id: 'quiet-hours-end', key: 'quietHoursEnd', type: 'time' },
  { id: 'retry-on-failure', key: 'retryOnFailure', type: 'checkbox' },
  { id: 'retry-interval', key: 'retryIntervalMinutes', type: 'number' },
  { id: 'retry-max-attempts', key: 'retryMaxAttempts', type: 'number' },
  { id: 'retry-backoff', key: 'retryBackoff', type: 'checkbox' },
  { id: 'retry-cutoff-enabled', key: 'retryCutoffEnabled', type: 'checkbox' },
  { id: 'retry-cutoff-time', key: 'retryCutoffTime', type: 'time' },
  { id: 'random-delay', key: 'randomDelayMinutes', type: 'number' },
  { id: 'weekly-enabled', key: 'weeklyTaskEnabled', type: 'checkbox' },
  { id: 'weekly-task-id', key: 'weeklyTaskId', type: 'text' },
  { id: 'weekly-task-auto-detect', key: 'weeklyTaskAutoDetect', type: 'checkbox' },
  { id: 'weekly-task-time', key: 'weeklyTaskTime', type: 'time' },
  { id: 'content-script', key: 'contentScriptSignIn', type: 'checkbox' },
  { id: 'content-script-scope', key: 'contentScriptScope', type: 'select' },
  { id: 'log-retention-count', key: 'logRetentionCount', type: 'number' },
  { id: 'history-retention-days', key: 'historyRetentionDays', type: 'number' },
  { id: 'auto-backup-enabled', key: 'autoBackupEnabled', type: 'checkbox' },
  { id: 'auto-backup-retention-count', key: 'autoBackupRetentionCount', type: 'number' },
  { id: 'skip-weekends', key: 'skipWeekends', type: 'checkbox' },
  { id: 'site-change-guard-enabled', key: 'siteChangeGuardEnabled', type: 'checkbox' },
  { id: 'debug-mode', key: 'debugMode', type: 'checkbox' },
  { id: 'debug-log-retention-hours', key: 'debugLogRetentionHours', type: 'number' }
];

const EXTRA_IDS = [
  'refresh-all',
  'open-forum',
  'opt-login-status',
  'opt-signin-status',
  'opt-weekly-status',
  'opt-last-signin',
  'opt-next-alarm',
  'opt-next-weekly-task',
  'opt-next-weekly-retry',
  'opt-site',
  'opt-cookie-permission',
  'opt-site-permission',
  'opt-version',
  'test-notification',
  'recheck-permissions',
  'rearm-alarms',
  'preview-diagnostics-bundle',
  'diagnostics-preview',
  'site-guard-banner',
  'clear-site-guard',
  'site-profile-select',
  'new-profile-name',
  'new-profile-url',
  'new-profile-task-id',
  'switch-site-profile',
  'add-site-profile',
  'delete-site-profile',
  'login-username',
  'login-password',
  'login-question-id',
  'login-answer',
  'login-cookietime',
  'save-login-credentials',
  'auto-login',
  'clear-login-credentials',
  'login-credential-status',
  'permission-banner',
  'permission-message',
  'grant-cookies',
  'grant-site',
  'prev-month',
  'next-month',
  'current-month',
  'calendar-month-label',
  'calendar-grid',
  'history-heatmap',
  'heatmap-summary',
  'report-signed',
  'report-tracked',
  'report-missed',
  'report-rate',
  'export-month-csv',
  'export-history-csv',
  'history-list',
  'clear-history',
  'weekly-history-list',
  'reset-weekly-claim',
  'clear-weekly-history',
  'opt-log-filter',
  'opt-log-search',
  'opt-logs-container',
  'refresh-logs',
  'clear-logs',
  'clear-auto-backup',
  'reset-settings',
  'clear-all-data',
  'weekly-total',
  'weekly-streak',
  'weekly-best',
  'weekly-month',
  'weekly-last',
  'weekly-recent',
  'export-weekly-csv',
  'backup-info',
  'backup-list',
  'backup-now',
  'restore-backup',
  'import-mode',
  'export-data',
  'import-data',
  'import-file',
  'copy-diagnostics-bundle',
  'download-diagnostics-bundle',
  'refresh-debug-logs',
  'clear-debug-logs',
  'export-debug-logs',
  'debug-log-filter',
  'debug-log-search',
  'debug-logs-container',
  'toast-container'
];

function t(key, fallback, ...substitutions) {
  try {
    if (typeof ext !== 'undefined' && ext.i18n?.getMessage) {
      const args = substitutions.length ? substitutions.map((value) => String(value)) : undefined;
      const message = ext.i18n.getMessage(key, args);
      if (message) return message;
    }
  } catch {
    /* ignore i18n failures */
  }
  let text = fallback ?? key;
  substitutions.forEach((value, index) => {
    text = text.replace(new RegExp(`\\$${index + 1}`, 'g'), String(value));
  });
  return text;
}

function camelCase(id) {
  return id.replace(/-(.)/g, (_, char) => char.toUpperCase());
}

const TRIGGER_KEYS = {
  auto: 'triggerAuto',
  manual: 'triggerManual',
  startup: 'triggerStartup',
  retry: 'triggerRetry',
  login: 'triggerLogin',
  content: 'triggerContent',
  weekly: 'triggerWeekly',
  'weekly-retry': 'triggerWeeklyRetry'
};

function triggerLabel(trigger) {
  const key = TRIGGER_KEYS[trigger];
  return key ? t(key, trigger || '-') : trigger || '-';
}

function downloadFile(filename, content, mimeType) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

class APKTwOptions {
  constructor() {
    this.el = {};
    this.history = [];
    this.weeklyHistory = [];
    this.logs = [];
    this.debugLogs = [];
    this.backups = [];
    this.profileState = { profiles: [], activeProfileId: null, activeSiteBaseUrl: '' };
    this._logFilter = 'all';
    this._logQuery = '';
    this._debugFilter = 'all';
    this._debugQuery = '';
    this._calendar = null;
    this._syncTimer = null;
    this._themeSetting = 'system';
    this._uiLocale = ext.i18n?.getUILanguage?.() || 'zh-TW';
    this._themeMedia =
      typeof window.matchMedia === 'function' ? window.matchMedia('(prefers-color-scheme: dark)') : null;
    const [year, month] = getTaipeiDateKey().split('-').map(Number);
    this.viewYear = year;
    this.viewMonth = month;
    this.applyTheme('system');
    this.applyI18n();
    this.init();
  }

  applyI18n() {
    for (const node of document.querySelectorAll('[data-i18n]')) {
      const key = node.getAttribute('data-i18n');
      node.textContent = t(key, node.textContent);
    }
    for (const node of document.querySelectorAll('[data-i18n-placeholder]')) {
      const key = node.getAttribute('data-i18n-placeholder');
      node.placeholder = t(key, node.placeholder);
    }
    for (const node of document.querySelectorAll('[data-i18n-aria-label]')) {
      const key = node.getAttribute('data-i18n-aria-label');
      node.setAttribute('aria-label', t(key, node.getAttribute('aria-label') || ''));
    }
  }

  applyTheme(setting) {
    this._themeSetting = ['light', 'dark'].includes(setting) ? setting : 'system';
    let resolved = this._themeSetting;
    if (resolved === 'system') {
      resolved = this._themeMedia && this._themeMedia.matches ? 'dark' : 'light';
    }
    document.documentElement.dataset.theme = resolved;
  }

  init() {
    this.cacheDOM();
    if (this.el.optVersion) {
      this.el.optVersion.textContent = ext.runtime.getManifest().version;
    }
    this.bindEvents();
    this.bindLiveSync();
    this.loadInitialData();
  }

  cacheDOM() {
    const ids = [...EXTRA_IDS, ...SETTING_FIELDS.map((field) => field.id)];
    for (const id of ids) this.el[camelCase(id)] = document.getElementById(id);
  }

  bindEvents() {
    this.el.refreshAll.addEventListener('click', () => this.refreshAll());
    this.el.openForum.addEventListener('click', () => this.openForum());
    this.el.clearSiteGuard.addEventListener('click', () => this.clearSiteGuard());
    this.el.switchSiteProfile.addEventListener('click', () => this.switchSiteProfile());
    this.el.addSiteProfile.addEventListener('click', () => this.addSiteProfile());
    this.el.deleteSiteProfile.addEventListener('click', () => this.deleteSiteProfile());
    this.el.saveLoginCredentials.addEventListener('click', () => this.saveLoginCredentials());
    this.el.autoLogin.addEventListener('click', () => this.autoLogin());
    this.el.clearLoginCredentials.addEventListener('click', () => this.clearLoginCredentials());
    this.el.grantCookies.addEventListener('click', () => this.requestCookiePermission());
    this.el.grantSite.addEventListener('click', () => this.requestSitePermission());
    this.el.testNotification.addEventListener('click', () => this.testNotification());
    this.el.recheckPermissions.addEventListener('click', () => this.recheckPermissions());
    this.el.rearmAlarms.addEventListener('click', () => this.rearmAlarms());
    this.el.previewDiagnosticsBundle.addEventListener('click', () => this.previewDiagnosticsBundle());
    this.el.prevMonth.addEventListener('click', () => this.changeMonth(-1));
    this.el.nextMonth.addEventListener('click', () => this.changeMonth(1));
    this.el.currentMonth.addEventListener('click', () => this.changeMonth(0));
    this.el.exportMonthCsv.addEventListener('click', () => this.exportMonthCsv());
    this.el.exportHistoryCsv.addEventListener('click', () => this.exportHistoryCsv());
    this.el.exportWeeklyCsv.addEventListener('click', () => this.exportWeeklyCsv());
    this.el.clearHistory.addEventListener('click', () => this.clearHistory());
    this.el.resetWeeklyClaim.addEventListener('click', () => this.resetWeeklyClaim());
    this.el.clearWeeklyHistory.addEventListener('click', () => this.clearWeeklyHistory());
    this.el.optLogFilter.addEventListener('change', () => {
      this._logFilter = this.el.optLogFilter.value;
      this.renderLogs();
    });
    this.el.optLogSearch.addEventListener('input', () => {
      this._logQuery = this.el.optLogSearch.value.trim().toLowerCase();
      this.renderLogs();
    });
    this.el.refreshLogs.addEventListener('click', () => this.refreshLogs());
    this.el.clearLogs.addEventListener('click', () => this.clearLogs());
    this.el.backupNow.addEventListener('click', () => this.backupNow());
    this.el.restoreBackup.addEventListener('click', () => this.restoreBackup());
    this.el.exportData.addEventListener('click', () => this.exportData());
    this.el.importData.addEventListener('click', () => this.el.importFile.click());
    this.el.importFile.addEventListener('change', () => this.importData());
    this.el.clearAutoBackup.addEventListener('click', () => this.clearAutoBackup());
    this.el.resetSettings.addEventListener('click', () => this.resetSettings());
    this.el.clearAllData.addEventListener('click', () => this.clearAllData());
    this.el.copyDiagnosticsBundle.addEventListener('click', () => this.copyDiagnosticsBundle());
    this.el.downloadDiagnosticsBundle.addEventListener('click', () => this.downloadDiagnosticsBundle());
    this.el.refreshDebugLogs.addEventListener('click', () => this.loadDebugLogs(true));
    this.el.clearDebugLogs.addEventListener('click', () => this.clearDebugLogs());
    this.el.exportDebugLogs.addEventListener('click', () => this.exportDebugLogs());
    this.el.debugLogFilter.addEventListener('change', () => {
      this._debugFilter = this.el.debugLogFilter.value;
      this.renderDebugLogs(this.debugLogs);
    });
    this.el.debugLogSearch.addEventListener('input', () => {
      this._debugQuery = this.el.debugLogSearch.value.trim().toLowerCase();
      this.renderDebugLogs(this.debugLogs);
    });

    for (const field of SETTING_FIELDS) {
      const input = this.el[camelCase(field.id)];
      if (input) input.addEventListener('change', () => this.saveSettings());
    }

    this._themeMedia?.addEventListener?.('change', () => {
      if (this._themeSetting === 'system') this.applyTheme('system');
    });
  }

  bindLiveSync() {
    if (!ext.storage?.onChanged) return;
    ext.storage.onChanged.addListener(() => {
      clearTimeout(this._syncTimer);
      this._syncTimer = setTimeout(() => this.refreshLive(), 220);
    });
  }

  async refreshAll() {
    await this.loadInitialData();
    this.showSuccess(t('refreshed', '已重新整理'));
  }

  async loadInitialData() {
    try {
      const [
        settings,
        history,
        weeklyHistory,
        logs,
        cached,
        backupInfo,
        debugLogs,
        profileState,
        loginStatus
      ] = await Promise.all([
        this.getSettings(),
        this.sendMessage({ action: 'getHistory' }),
        this.sendMessage({ action: 'getWeeklyHistory' }),
        this.sendMessage({ action: 'getLogs' }),
        this.sendMessage({ action: 'getCachedStatus' }),
        this.sendMessage({ action: 'getBackupInfo' }),
        this.sendMessage({ action: 'getDebugLogs' }),
        this.sendMessage({ action: 'getSiteProfiles' }),
        this.sendMessage({ action: 'getLoginCredentialStatus' })
      ]);
      this.history = Array.isArray(history) ? history : [];
      this.weeklyHistory = Array.isArray(weeklyHistory) ? weeklyHistory : [];
      this.logs = Array.isArray(logs) ? logs : [];
      if (profileState && !profileState.error) this.profileState = profileState;
      this.updateSettingsUI(settings);
      this.renderStatus(cached);
      this.updateBackupInfoUI(backupInfo);
      this.debugLogs = Array.isArray(debugLogs) ? debugLogs : [];
      this.renderDebugLogs(this.debugLogs);
      this.renderSiteProfiles();
      this.renderLoginCredentialStatus(loginStatus);
      this.renderHistory();
      this.renderHistoryList();
      this.renderWeeklyStats();
      this.renderWeeklyHistoryList();
      this.renderLogs();
    } catch (error) {
      this.showError(t('loadFailed', '載入數據失敗: $1', error.message));
    }
  }

  async refreshLive() {
    try {
      const [
        settings,
        history,
        weeklyHistory,
        logs,
        cached,
        backupInfo,
        debugLogs,
        profileState,
        loginStatus
      ] = await Promise.all([
        this.getSettings(),
        this.sendMessage({ action: 'getHistory' }),
        this.sendMessage({ action: 'getWeeklyHistory' }),
        this.sendMessage({ action: 'getLogs' }),
        this.sendMessage({ action: 'getCachedStatus' }),
        this.sendMessage({ action: 'getBackupInfo' }),
        this.sendMessage({ action: 'getDebugLogs' }),
        this.sendMessage({ action: 'getSiteProfiles' }),
        this.sendMessage({ action: 'getLoginCredentialStatus' })
      ]);
      this.updateSettingsUI(settings);
      if (Array.isArray(history)) this.history = history;
      if (Array.isArray(weeklyHistory)) this.weeklyHistory = weeklyHistory;
      if (Array.isArray(logs)) this.logs = logs;
      if (Array.isArray(debugLogs)) this.debugLogs = debugLogs;
      if (profileState && !profileState.error) this.profileState = profileState;
      this.renderStatus(cached);
      this.updateBackupInfoUI(backupInfo);
      this.renderDebugLogs(this.debugLogs);
      this.renderSiteProfiles();
      this.renderLoginCredentialStatus(loginStatus);
      this.renderHistory();
      this.renderHistoryList();
      this.renderWeeklyStats();
      this.renderWeeklyHistoryList();
      this.renderLogs();
    } catch {
      /* ignore transient refresh failures */
    }
  }

  collectSettings() {
    const settings = {};
    for (const field of SETTING_FIELDS) {
      const input = this.el[camelCase(field.id)];
      if (!input) continue;
      if (field.type === 'checkbox') settings[field.key] = input.checked;
      else if (field.type === 'number') settings[field.key] = Number(input.value);
      else if (field.type === 'text') settings[field.key] = String(input.value).trim();
      else settings[field.key] = input.value;
    }
    return settings;
  }

  updateSettingsUI(settings) {
    const s = { ...DEFAULT_SETTINGS, ...(settings || {}) };
    for (const field of SETTING_FIELDS) {
      const input = this.el[camelCase(field.id)];
      if (!input) continue;
      if (field.type === 'checkbox') input.checked = !!s[field.key];
      else input.value = String(s[field.key] ?? '');
    }
    this.applyTheme(s.theme);
  }

  async saveSettings() {
    try {
      const settings = this.collectSettings();
      const res = await this.sendMessage({ action: 'saveSettings', settings });
      if (!res || res.success === false) {
        this.showError(
          t('settingsSaveFailed', '保存設置失敗: $1', res?.error || t('unknownError', '未知錯誤'))
        );
        this.updateSettingsUI(await this.getSettings());
        return;
      }
      this.updateSettingsUI(res.settings || settings);
      this.showSuccess(t('settingsSaved', '設置已保存'));
      await this.refreshLive();
    } catch (error) {
      this.showError(t('settingsSaveFailed', '保存設置失敗: $1', error.message));
    }
  }

  formatTime(timestamp) {
    if (!timestamp) return t('notSet', '未設定');
    const date = new Date(timestamp);
    if (Number.isNaN(date.getTime())) return t('notSet', '未設定');
    return date.toLocaleString(this._uiLocale, DATE_OPTIONS);
  }

  renderStatus(data) {
    if (!data || data.error) return;
    const loggedIn = !!data.isLoggedIn;
    this.setStatus(
      this.el.optLoginStatus,
      loggedIn ? t('loggedIn', '已登入') : t('notLoggedInShort', '未登入'),
      loggedIn ? 'success' : 'error'
    );
    this.setStatus(
      this.el.optSigninStatus,
      !loggedIn
        ? t('notLoggedInShort', '未登入')
        : data.isSignedIn
          ? t('signedIn', '已簽到')
          : t('notSignedIn', '未簽到'),
      !loggedIn ? 'error' : data.isSignedIn ? 'success' : 'warning'
    );
    this.setStatus(
      this.el.optWeeklyStatus,
      !loggedIn
        ? t('notLoggedInShort', '未登入')
        : data.weeklyClaimed
          ? t('weeklyClaimed', '本週已領')
          : t('weeklyPending', '待領取'),
      !loggedIn ? 'error' : data.weeklyClaimed ? 'success' : 'warning'
    );
    this.setStatus(
      this.el.optLastSignin,
      data.lastSignInTime ? this.formatTime(data.lastSignInTime) : t('noRecord', '無記錄'),
      data.lastSignInTime ? 'info' : 'warning'
    );
    this.setStatus(
      this.el.optNextAlarm,
      data.nextAlarmTime ? this.formatTime(data.nextAlarmTime) : t('notSet', '未設定'),
      data.nextAlarmTime ? 'info' : 'warning'
    );
    this.setStatus(
      this.el.optNextWeeklyTask,
      data.nextWeeklyTaskTime ? this.formatTime(data.nextWeeklyTaskTime) : t('notSet', '未設定'),
      data.nextWeeklyTaskTime ? 'info' : 'warning'
    );
    this.setStatus(
      this.el.optNextWeeklyRetry,
      data.nextWeeklyRetryTime ? this.formatTime(data.nextWeeklyRetryTime) : t('notSet', '未設定'),
      data.nextWeeklyRetryTime ? 'warning' : 'info'
    );
    this.el.siteGuardBanner.classList.toggle('hidden', !data.siteChanged);
    this.setStatus(
      this.el.optSite,
      data.siteBaseUrl || t('defaultSiteUrl', 'https://apk.tw'),
      data.needsSitePermission ? 'warning' : 'info'
    );
    this.setStatus(
      this.el.optCookiePermission,
      data.cookiePermissionGranted ? t('permissionGranted', '已授予') : t('permissionNotGranted', '未授予'),
      data.cookiePermissionGranted ? 'success' : 'warning'
    );
    this.setStatus(
      this.el.optSitePermission,
      data.sitePermissionGranted ? t('permissionGranted', '已授予') : t('permissionNotGranted', '未授予'),
      data.sitePermissionGranted ? 'success' : 'warning'
    );
    this._status = data;
    const needsCookie = !!data.needsCookiePermission;
    const needsSite = !!data.needsSitePermission;
    const needsPermissions = needsCookie || needsSite;
    this.el.permissionBanner.classList.toggle('hidden', !needsPermissions);
    this.el.permissionMessage.textContent = needsPermissions
      ? data.message || t('permissionRequired', '需要授予權限才能使用完整功能')
      : '';
    this.el.grantCookies.classList.toggle('hidden', !needsCookie);
    this.el.grantSite.classList.toggle('hidden', !needsSite);
  }

  setStatus(element, text, kind) {
    if (!element) return;
    element.textContent = text;
    element.className = `status-value status-${kind}`;
  }

  changeMonth(delta) {
    if (delta === 0) {
      const [year, month] = getTaipeiDateKey().split('-').map(Number);
      this.viewYear = year;
      this.viewMonth = month;
    } else {
      let month = this.viewMonth + delta;
      let year = this.viewYear;
      while (month < 1) {
        month += 12;
        year -= 1;
      }
      while (month > 12) {
        month -= 12;
        year += 1;
      }
      this.viewYear = year;
      this.viewMonth = month;
    }
    this.renderHistory();
  }

  renderHistory() {
    const todayKey = getTaipeiDateKey();
    let calendar;
    let report;
    try {
      calendar = buildMonthCalendar(this.history, this.viewYear, this.viewMonth, { todayKey });
      report = buildMonthlyReport(this.history, this.viewYear, this.viewMonth, { todayKey });
    } catch {
      return;
    }
    this._calendar = calendar;
    this.el.calendarMonthLabel.textContent = new Intl.DateTimeFormat(this._uiLocale, {
      year: 'numeric',
      month: 'long',
      timeZone: 'UTC'
    }).format(new Date(Date.UTC(this.viewYear, this.viewMonth - 1, 15)));

    const grid = this.el.calendarGrid;
    grid.textContent = '';
    for (const cell of calendar.weeks.flat()) {
      const cellEl = document.createElement('div');
      cellEl.className =
        'cal-cell' +
        (cell.inMonth ? '' : ' out') +
        (cell.signed ? ' signed' : '') +
        (cell.isToday ? ' today' : '');
      cellEl.textContent = String(cell.day);
      cellEl.title = cell.trigger ? `${cell.date} · ${cell.trigger}` : cell.date;
      cellEl.dataset.date = cell.date;
      if (cell.isToday) cellEl.setAttribute('aria-current', 'date');
      grid.appendChild(cellEl);
    }
    this.el.reportSigned.textContent = String(report.signedDays);
    this.el.reportTracked.textContent = String(report.trackedDays);
    this.el.reportMissed.textContent = String(report.missedDays);
    this.el.reportRate.textContent = `${report.successRate}%`;
    this.renderHeatmap();
  }

  renderHeatmap() {
    const container = this.el.historyHeatmap;
    if (!container) return;
    const heatmap = buildHistoryHeatmap(this.history, 90, { todayKey: getTaipeiDateKey() });
    if (this.el.heatmapSummary) {
      this.el.heatmapSummary.textContent = t(
        'heatmapSummary',
        '近 $1 天簽到 $2 天（$3%）',
        heatmap.days,
        heatmap.signedDays,
        heatmap.successRate
      );
    }
    container.textContent = '';
    for (const cell of heatmap.cells) {
      const el = document.createElement('div');
      el.className = 'heatmap-cell' + (cell.signed ? ' signed' : '') + (cell.isToday ? ' today' : '');
      el.title = `${cell.date} · ${
        cell.signed ? triggerLabel(cell.trigger) : t('calendarLegendMissed', '未簽到')
      }`;
      el.dataset.date = cell.date;
      container.appendChild(el);
    }
  }

  renderWeeklyStats() {
    const stats = computeWeeklyStats(this.weeklyHistory, getIsoWeekId(), {
      monthKey: getTaipeiDateKey().slice(0, 7)
    });
    this.el.weeklyTotal.textContent = String(stats.totalWeeks);
    this.el.weeklyStreak.textContent = String(stats.currentStreak);
    this.el.weeklyBest.textContent = String(stats.bestStreak);
    this.el.weeklyMonth.textContent = String(stats.claimedThisMonth);
    this.el.weeklyLast.textContent = stats.lastClaimedWeek || t('noRecord', '無記錄');

    const container = this.el.weeklyRecent;
    container.textContent = '';
    for (const item of stats.recentWeeks) {
      const pill = document.createElement('div');
      pill.className =
        'weekly-pill' + (item.claimed ? ' claimed' : ' missed') + (item.isCurrent ? ' current' : '');
      pill.title = item.week;
      const week = document.createElement('strong');
      week.textContent = item.week.replace(/^\d{4}-/, '');
      const label = document.createElement('span');
      label.textContent = item.claimed ? t('weeklyCellClaimed', '已領') : t('weeklyCellMissed', '未領');
      pill.append(week, label);
      container.appendChild(pill);
    }
  }

  renderHistoryList() {
    const container = this.el.historyList;
    if (!container) return;
    container.textContent = '';
    const entries = [...this.history]
      .filter((entry) => entry && typeof entry.date === 'string')
      .sort((a, b) => String(b.date).localeCompare(String(a.date)))
      .slice(0, 120);
    if (entries.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'data-empty';
      empty.textContent = t('historyEmpty', '尚無簽到歷史');
      container.appendChild(empty);
      return;
    }
    for (const entry of entries) {
      const row = document.createElement('div');
      row.className = 'data-row';
      const main = document.createElement('div');
      main.className = 'data-row-main';
      const title = document.createElement('strong');
      title.textContent = entry.date;
      const meta = document.createElement('span');
      meta.className = 'data-row-meta';
      meta.textContent = `${triggerLabel(entry.trigger)} · ${this.formatTime(entry.timestamp)}`;
      main.append(title, meta);
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'btn btn-secondary';
      remove.textContent = t('btnDelete', '刪除');
      remove.addEventListener('click', () => this.deleteHistoryEntry(entry.date));
      row.append(main, remove);
      container.appendChild(row);
    }
  }

  renderWeeklyHistoryList() {
    const container = this.el.weeklyHistoryList;
    if (!container) return;
    container.textContent = '';
    const entries = [...this.weeklyHistory]
      .filter((entry) => entry && typeof entry.week === 'string')
      .sort((a, b) => String(b.week).localeCompare(String(a.week)))
      .slice(0, 120);
    if (entries.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'data-empty';
      empty.textContent = t('weeklyHistoryEmpty', '尚無每週領取歷史');
      container.appendChild(empty);
      return;
    }
    for (const entry of entries) {
      const row = document.createElement('div');
      row.className = 'data-row';
      const main = document.createElement('div');
      main.className = 'data-row-main';
      const title = document.createElement('strong');
      title.textContent = entry.week;
      const meta = document.createElement('span');
      meta.className = 'data-row-meta';
      meta.textContent = `${triggerLabel(entry.trigger)} · ${this.formatTime(entry.timestamp)}`;
      main.append(title, meta);
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'btn btn-secondary';
      remove.textContent = t('btnDelete', '刪除');
      remove.addEventListener('click', () => this.deleteWeeklyHistoryEntry(entry.week));
      row.append(main, remove);
      container.appendChild(row);
    }
  }

  renderLogs() {
    const container = this.el.optLogsContainer;
    if (!container) return;
    container.textContent = '';
    const filtered = [...this.logs]
      .filter((log) => {
        if (!log || typeof log !== 'object') return false;
        if (this._logFilter === 'success' && log.success !== true) return false;
        if (this._logFilter === 'error' && log.success === true) return false;
        if (this._logQuery) {
          const message = String(log.message ?? '').toLowerCase();
          if (!message.includes(this._logQuery)) return false;
        }
        return true;
      })
      .sort((a, b) => (Number(b.timestamp) || 0) - (Number(a.timestamp) || 0))
      .slice(0, 200);
    if (filtered.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'data-empty';
      empty.textContent =
        this.logs.length === 0 ? t('noLogs', '尚無日誌記錄') : t('noMatchingLogs', '沒有符合篩選條件的日誌');
      container.appendChild(empty);
      return;
    }
    for (const log of filtered) {
      const item = document.createElement('div');
      item.className = `log-item ${log.success === false ? 'error' : 'success'}`;
      const time = document.createElement('span');
      time.className = 'log-time';
      time.textContent = this.formatTime(log.timestamp);
      const message = document.createElement('span');
      message.className = 'log-message';
      message.textContent = String(log.message ?? '');
      item.append(time, message);
      container.appendChild(item);
    }
  }

  async deleteHistoryEntry(date) {
    try {
      const res = await this.sendMessage({ action: 'removeHistoryEntry', date });
      if (!res || res.success === false) {
        this.showError(
          t('historyEntryDeleteFailed', '刪除歷史記錄失敗: $1', res?.error || t('unknownError', '未知錯誤'))
        );
        return;
      }
      await this.refreshLive();
      this.showSuccess(t('historyEntryDeleted', '已刪除歷史記錄'));
    } catch (error) {
      this.showError(t('historyEntryDeleteFailed', '刪除歷史記錄失敗: $1', error.message));
    }
  }

  async deleteWeeklyHistoryEntry(week) {
    try {
      const res = await this.sendMessage({ action: 'removeWeeklyHistoryEntry', week });
      if (!res || res.success === false) {
        this.showError(
          t('weeklyEntryDeleteFailed', '刪除每週歷史失敗: $1', res?.error || t('unknownError', '未知錯誤'))
        );
        return;
      }
      await this.refreshLive();
      this.showSuccess(t('weeklyEntryDeleted', '已刪除每週歷史'));
    } catch (error) {
      this.showError(t('weeklyEntryDeleteFailed', '刪除每週歷史失敗: $1', error.message));
    }
  }

  async clearHistory() {
    if (!window.confirm(t('historyClearConfirm', '確定要清除所有簽到歷史嗎？'))) return;
    try {
      const res = await this.sendMessage({ action: 'clearHistory' });
      if (res === false) {
        this.showError(t('historyClearedFailed', '清除簽到歷史失敗'));
        return;
      }
      await this.refreshLive();
      this.showSuccess(t('historyCleared', '簽到歷史已清除'));
    } catch (error) {
      this.showError(t('historyClearedFailed', '清除簽到歷史失敗: $1', error.message));
    }
  }

  async resetWeeklyClaim() {
    if (
      !window.confirm(
        t('resetWeeklyClaimConfirm', '確定要重設本週領取狀態嗎？下次檢查或簽到時會重新向網站確認。')
      )
    ) {
      return;
    }
    try {
      const res = await this.sendMessage({ action: 'resetWeeklyClaimState' });
      if (!res || res.success === false) {
        this.showError(
          t('weeklyClaimResetFailed', '重設本週領取狀態失敗: $1', res?.error || t('unknownError', '未知錯誤'))
        );
        return;
      }
      await this.loadInitialData();
      this.showSuccess(t('weeklyClaimReset', '本週領取狀態已重設'));
    } catch (error) {
      this.showError(t('weeklyClaimResetFailed', '重設本週領取狀態失敗: $1', error.message));
    }
  }

  async clearWeeklyHistory() {
    if (!window.confirm(t('weeklyHistoryClearConfirm', '確定要清除所有每週歷史嗎？'))) return;
    try {
      const res = await this.sendMessage({ action: 'clearWeeklyHistory' });
      if (res === false) {
        this.showError(t('weeklyHistoryClearedFailed', '清除每週歷史失敗'));
        return;
      }
      await this.refreshLive();
      this.showSuccess(t('weeklyHistoryCleared', '每週歷史已清除'));
    } catch (error) {
      this.showError(t('weeklyHistoryClearedFailed', '清除每週歷史失敗: $1', error.message));
    }
  }

  async refreshLogs() {
    const logs = await this.sendMessage({ action: 'getLogs' });
    this.logs = Array.isArray(logs) ? logs : [];
    this.renderLogs();
    this.showSuccess(t('refreshed', '已重新整理'));
  }

  async clearLogs() {
    if (!window.confirm(t('logsClearConfirm', '確定要清除所有簽到日誌嗎？'))) return;
    try {
      const res = await this.sendMessage({ action: 'clearLogs' });
      if (res === false) {
        this.showError(t('clearLogsFailed', '清除日誌失敗'));
        return;
      }
      this.logs = [];
      this.renderLogs();
      this.showSuccess(t('logsCleared', '日誌已清除'));
    } catch {
      this.showError(t('clearLogsFailed', '清除日誌失敗'));
    }
  }

  async clearAutoBackup() {
    if (!window.confirm(t('autoBackupClearConfirm', '確定要清除自動備份嗎？'))) return;
    try {
      const res = await this.sendMessage({ action: 'clearAutoBackup' });
      if (res === false) {
        this.showError(t('autoBackupClearFailed', '清除自動備份失敗'));
        return;
      }
      await this.refreshLive();
      this.showSuccess(t('autoBackupCleared', '自動備份已清除'));
    } catch (error) {
      this.showError(t('autoBackupClearFailed', '清除自動備份失敗: $1', error.message));
    }
  }

  async resetSettings() {
    if (!window.confirm(t('resetSettingsConfirm', '確定要將所有設定重設為預設值嗎？'))) return;
    try {
      const res = await this.sendMessage({ action: 'resetSettings' });
      if (!res || res.success === false) {
        this.showError(
          t('resetSettingsFailed', '重設設定失敗: $1', res?.error || t('unknownError', '未知錯誤'))
        );
        return;
      }
      await this.loadInitialData();
      this.showSuccess(t('settingsReset', '設定已重設為預設值'));
    } catch (error) {
      this.showError(t('resetSettingsFailed', '重設設定失敗: $1', error.message));
    }
  }

  async clearAllData() {
    if (
      !window.confirm(
        t('clearAllDataConfirm', '確定要清除所有本機資料（日誌、歷史、備份、除錯日誌）嗎？設定不會被重設。')
      )
    ) {
      return;
    }
    try {
      const res = await this.sendMessage({ action: 'clearAllLocalData' });
      if (!res || res.success === false) {
        this.showError(
          t('clearAllDataFailed', '清除本機資料失敗: $1', res?.error || t('unknownError', '未知錯誤'))
        );
        return;
      }
      await this.loadInitialData();
      this.showSuccess(t('allDataCleared', '所有本機資料已清除'));
    } catch (error) {
      this.showError(t('clearAllDataFailed', '清除本機資料失敗: $1', error.message));
    }
  }

  renderDebugLogs(logs) {
    const container = this.el.debugLogsContainer;
    container.textContent = '';
    const source = Array.isArray(logs) ? logs : [];
    if (source.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'debug-empty';
      empty.textContent = t('debugLogsEmpty', '尚無除錯日誌（開啟 Debug 模式後才會記錄）');
      container.appendChild(empty);
      return;
    }
    const filtered = source.filter((entry) => {
      if (!entry || typeof entry !== 'object') return false;
      if (this._debugFilter !== 'all' && entry.category !== this._debugFilter) return false;
      if (this._debugQuery) {
        const haystack = `${entry.message ?? ''} ${JSON.stringify(entry.detail ?? '')}`.toLowerCase();
        if (!haystack.includes(this._debugQuery)) return false;
      }
      return true;
    });
    if (filtered.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'debug-empty';
      empty.textContent = t('debugLogsNoMatch', '沒有符合篩選條件的除錯日誌');
      container.appendChild(empty);
      return;
    }
    for (const entry of filtered) {
      const item = document.createElement('div');
      item.className = 'debug-item';
      const time = document.createElement('span');
      time.className = 'debug-time';
      time.textContent = this.formatTime(entry?.timestamp);
      const category = document.createElement('span');
      category.className = 'debug-category';
      category.textContent = `[${entry?.category || 'debug'}]`;
      item.append(time, category, document.createTextNode(String(entry?.message ?? '')));
      if (entry?.detail) {
        const detail = document.createElement('div');
        detail.style.color = 'var(--text-muted)';
        detail.textContent = JSON.stringify(entry.detail);
        item.appendChild(detail);
      }
      container.appendChild(item);
    }
  }

  async loadDebugLogs(showToast) {
    const logs = await this.sendMessage({ action: 'getDebugLogs' });
    this.debugLogs = Array.isArray(logs) ? logs : [];
    this.renderDebugLogs(this.debugLogs);
    if (showToast) this.showSuccess(t('refreshed', '已重新整理'));
  }

  exportDebugLogs() {
    try {
      const stamp = getTaipeiDateKey();
      downloadFile(
        `apk-tw-debug-logs-${stamp}.json`,
        JSON.stringify(this.debugLogs, null, 2),
        'application/json'
      );
      this.showSuccess(t('debugLogsExported', '已匯出除錯日誌'));
    } catch (error) {
      this.showError(t('debugLogsExportFailed', '匯出除錯日誌失敗: $1', error.message));
    }
  }

  async clearDebugLogs() {
    try {
      const res = await this.sendMessage({ action: 'clearDebugLogs' });
      if (res === false) {
        this.showError(t('clearDebugLogsFailed', '清除除錯日誌失敗'));
        return;
      }
      this.debugLogs = [];
      this.renderDebugLogs(this.debugLogs);
      this.showSuccess(t('debugLogsCleared', '除錯日誌已清除'));
    } catch (error) {
      console.warn(error);
      this.showError(t('clearDebugLogsFailed', '清除除錯日誌失敗'));
    }
  }

  async openForum() {
    try {
      const res = await this.sendMessage({ action: 'openForum' });
      if (res && res.success === false) {
        this.showError(t('openFailed', '打開網站失敗: $1', res.error));
      }
    } catch (error) {
      this.showError(t('openFailed', '打開網站失敗: $1', error.message));
    }
  }

  async testNotification() {
    try {
      const res = await this.sendMessage({ action: 'testNotification' });
      if (!res || res.success === false) {
        this.showError(t('notificationTestFailed', '測試通知失敗'));
        return;
      }
      this.showSuccess(t('notificationTestSent', '已發送測試通知'));
    } catch (error) {
      this.showError(t('notificationTestFailed', '測試通知失敗: $1', error.message));
    }
  }

  async recheckPermissions() {
    try {
      await this.sendMessage({ action: 'refreshPermissions' });
      await this.loadInitialData();
      this.showSuccess(t('permissionsRefreshed', '已重新檢查權限'));
    } catch (error) {
      this.showError(t('permissionRequestFailed', '要求權限失敗: $1', error.message));
    }
  }

  async rearmAlarms() {
    try {
      const res = await this.sendMessage({ action: 'rescheduleAlarms' });
      if (!res || res.success === false) {
        this.showError(
          t('alarmsRescheduleFailed', '重新排程鬧鐘失敗: $1', res?.error || t('unknownError', '未知錯誤'))
        );
        return;
      }
      await this.loadInitialData();
      this.showSuccess(t('alarmsRescheduled', '已重新排程鬧鐘'));
    } catch (error) {
      this.showError(t('alarmsRescheduleFailed', '重新排程鬧鐘失敗: $1', error.message));
    }
  }

  async previewDiagnosticsBundle() {
    try {
      const bundle = await this.fetchDiagnosticsBundle();
      this.el.diagnosticsPreview.textContent = JSON.stringify(bundle, null, 2);
      this.el.diagnosticsPreview.classList.remove('hidden');
      this.showSuccess(t('diagnosticsPreviewShown', '已產生去識別化診斷包預覽'));
    } catch (error) {
      this.showError(t('diagnosticsFailed', '取得診斷資訊失敗: $1', error.message));
    }
  }

  async requestCookiePermission() {
    try {
      const granted = await ext.permissions.request({ permissions: ['cookies'] });
      if (!granted) {
        this.showError(t('permissionDenied', '未授予所需權限'));
        return;
      }
      await this.sendMessage({ action: 'refreshPermissions' });
      await this.loadInitialData();
      this.showSuccess(t('permissionsGranted', '權限已授予'));
    } catch (error) {
      this.showError(t('permissionRequestFailed', '要求權限失敗: $1', error.message));
    }
  }

  async requestSitePermission() {
    const raw = this.el.siteBaseUrl.value;
    if (!isValidSiteBaseUrl(raw)) {
      this.showError(t('invalidSiteBaseUrl', '站點網址格式不正確（需為 https:// 開頭的網址）'));
      return;
    }
    const pattern = sitePermissionPattern(raw);
    const origin = getSiteOrigin(raw);
    if (origin === 'https://apk.tw') {
      this.showSuccess(t('permissionsGranted', '權限已授予'));
      return;
    }
    try {
      const granted = await ext.permissions.request({ origins: [pattern] });
      if (!granted) {
        this.showError(t('permissionDenied', '未授予所需權限'));
        return;
      }
      await this.sendMessage({ action: 'refreshPermissions' });
      await this.loadInitialData();
      this.showSuccess(t('permissionsGranted', '權限已授予'));
    } catch (error) {
      this.showError(t('permissionRequestFailed', '要求權限失敗: $1', error.message));
    }
  }

  renderSiteProfiles() {
    const select = this.el.siteProfileSelect;
    if (!select) return;
    const state = this.profileState || { profiles: [], activeProfileId: null };
    select.textContent = '';
    for (const profile of state.profiles || []) {
      const option = document.createElement('option');
      option.value = profile.id;
      option.textContent = `${profile.name} — ${profile.siteBaseUrl}`;
      select.appendChild(option);
    }
    if (state.activeProfileId) select.value = state.activeProfileId;
  }

  async addSiteProfile() {
    const name = this.el.newProfileName.value.trim();
    const siteBaseUrl = this.el.newProfileUrl.value.trim();
    const weeklyTaskId = this.el.newProfileTaskId.value.trim();
    if (!isValidSiteBaseUrl(siteBaseUrl)) {
      this.showError(t('invalidSiteBaseUrl', '站點網址格式不正確（需為 https:// 開頭的網址）'));
      return;
    }
    try {
      const res = await this.sendMessage({
        action: 'saveSiteProfile',
        profile: { name, siteBaseUrl, weeklyTaskId }
      });
      if (!res || res.success === false) {
        this.showError(
          t('profileSaveFailed', '儲存站點設定檔失敗: $1', res?.error || t('unknownError', '未知錯誤'))
        );
        return;
      }
      this.el.newProfileName.value = '';
      this.el.newProfileUrl.value = '';
      await this.loadInitialData();
      this.showSuccess(t('profileSaved', '已儲存站點設定檔'));
    } catch (error) {
      this.showError(t('profileSaveFailed', '儲存站點設定檔失敗: $1', error.message));
    }
  }

  async switchSiteProfile() {
    const id = this.el.siteProfileSelect.value;
    if (!id) return;
    try {
      const res = await this.sendMessage({ action: 'switchSiteProfile', id });
      if (!res || res.success === false) {
        this.showError(
          t('profileSwitchFailed', '切換站點失敗: $1', res?.error || t('unknownError', '未知錯誤'))
        );
        return;
      }
      await this.loadInitialData();
      this.showSuccess(t('profileSwitched', '已切換站點'));
    } catch (error) {
      this.showError(t('profileSwitchFailed', '切換站點失敗: $1', error.message));
    }
  }

  async deleteSiteProfile() {
    const id = this.el.siteProfileSelect.value;
    if (!id) return;
    if (!window.confirm(t('profileDeleteConfirm', '確定要刪除這個站點設定檔及其站點資料嗎？'))) {
      return;
    }
    try {
      const res = await this.sendMessage({ action: 'deleteSiteProfile', id });
      if (!res || res.success === false) {
        this.showError(
          t('profileDeleteFailed', '刪除站點設定檔失敗: $1', res?.error || t('unknownError', '未知錯誤'))
        );
        return;
      }
      await this.loadInitialData();
      this.showSuccess(t('profileDeleted', '已刪除站點設定檔'));
    } catch (error) {
      this.showError(t('profileDeleteFailed', '刪除站點設定檔失敗: $1', error.message));
    }
  }

  renderLoginCredentialStatus(status) {
    if (!status || status.error) return;
    this._loginStatus = status;
    if (this.el.loginUsername && !this.el.loginUsername.value) {
      this.el.loginUsername.value = status.username || '';
    }
    if (this.el.loginQuestionId) {
      this.el.loginQuestionId.value = String(status.questionId || '0');
    }
    if (this.el.loginCookietime) {
      this.el.loginCookietime.checked = status.cookietime !== false;
    }
    if (this.el.loginCredentialStatus) {
      this.el.loginCredentialStatus.textContent = status.configured
        ? t('loginCredentialsConfigured', '已設定帳號：$1（密碼已儲存）', status.username || '')
        : t('loginCredentialsNone', '尚未設定登入資料');
    }
  }

  async saveLoginCredentials() {
    const credentials = {
      username: this.el.loginUsername.value.trim(),
      password: this.el.loginPassword.value,
      questionId: this.el.loginQuestionId.value,
      answer: this.el.loginAnswer.value.trim(),
      cookietime: this.el.loginCookietime.checked
    };
    try {
      const res = await this.sendMessage({ action: 'saveLoginCredentials', credentials });
      if (!res || res.success === false) {
        this.showError(
          t('loginCredentialsSaveFailed', '儲存登入資料失敗: $1', res?.error || t('unknownError', '未知錯誤'))
        );
        return;
      }
      this.el.loginPassword.value = '';
      this.el.loginAnswer.value = '';
      this.renderLoginCredentialStatus(res.status);
      this.showSuccess(t('loginCredentialsSaved', '登入資料已儲存'));
    } catch (error) {
      this.showError(t('loginCredentialsSaveFailed', '儲存登入資料失敗: $1', error.message));
    }
  }

  async clearLoginCredentials() {
    if (!window.confirm(t('loginCredentialsClearConfirm', '確定要清除已儲存的登入帳號與密碼嗎？'))) {
      return;
    }
    try {
      const res = await this.sendMessage({ action: 'clearLoginCredentials' });
      if (!res || res.success === false) {
        this.showError(
          t(
            'loginCredentialsClearFailed',
            '清除登入資料失敗: $1',
            res?.error || t('unknownError', '未知錯誤')
          )
        );
        return;
      }
      this.el.loginUsername.value = '';
      this.el.loginPassword.value = '';
      this.el.loginAnswer.value = '';
      this.el.loginQuestionId.value = '0';
      this.el.loginCookietime.checked = true;
      this.renderLoginCredentialStatus(res.status);
      this.showSuccess(t('loginCredentialsCleared', '登入資料已清除'));
    } catch (error) {
      this.showError(t('loginCredentialsClearFailed', '清除登入資料失敗: $1', error.message));
    }
  }

  async autoLogin() {
    try {
      const username = this.el.loginUsername.value.trim();
      const password = this.el.loginPassword.value;
      const currentStatus = this._loginStatus || {};
      if (username && password) {
        const saveRes = await this.sendMessage({
          action: 'saveLoginCredentials',
          credentials: {
            username,
            password,
            questionId: this.el.loginQuestionId.value,
            answer: this.el.loginAnswer.value.trim(),
            cookietime: this.el.loginCookietime.checked
          }
        });
        if (!saveRes || saveRes.success === false) {
          this.showError(
            t(
              'loginCredentialsSaveFailed',
              '儲存登入資料失敗: $1',
              saveRes?.error || t('unknownError', '未知錯誤')
            )
          );
          return;
        }
        this.el.loginPassword.value = '';
        this.el.loginAnswer.value = '';
        this.renderLoginCredentialStatus(saveRes.status);
      } else if (!currentStatus.configured) {
        this.showError(t('loginCredentialsRequired', '請先輸入帳號與密碼並儲存登入資料'));
        return;
      }
      this.showSuccess(
        t('loginInProgress', '已開啟登入分頁，等待 Cloudflare 人機驗證後會自動勾選自動登錄並送出')
      );
      const res = await this.sendMessage({ action: 'autoLogin' });
      if (!res) {
        this.showError(t('loginFailed', '自動登入失敗: $1', t('unknownError', '未知錯誤')));
        return;
      }
      if (res.success) {
        this.showSuccess(
          res.alreadyLoggedIn ? t('loginAlreadyLoggedIn', '目前已是登入狀態') : t('loginSuccess', '登入成功')
        );
        await this.loadInitialData();
        return;
      }
      if (res.needsManualAction) {
        this.showError(
          t('loginNeedsManualAction', '已開啟登入分頁，請完成 Cloudflare 人機驗證後送出：$1', res.error || '')
        );
        return;
      }
      this.showError(t('loginFailed', '自動登入失敗: $1', res.error || t('unknownError', '未知錯誤')));
    } catch (error) {
      this.showError(t('loginFailed', '自動登入失敗: $1', error.message));
    }
  }

  async clearSiteGuard() {
    try {
      const res = await this.sendMessage({ action: 'clearSiteChangeGuard' });
      if (!res || res.success === false) {
        this.showError(
          t('clearSiteGuardFailed', '解除網站改版保護失敗: $1', res?.error || t('unknownError', '未知錯誤'))
        );
        return;
      }
      this.showSuccess(t('siteGuardCleared', '已解除網站改版保護'));
      await this.refreshLive();
    } catch (error) {
      this.showError(t('clearSiteGuardFailed', '解除網站改版保護失敗: $1', error.message));
    }
  }

  updateBackupInfoUI(info) {
    if (!this.el.backupInfo) return;
    this.backups = Array.isArray(info?.backups) ? info.backups : [];
    if (info && info.available && info.createdAt) {
      this.el.backupInfo.textContent = t('backupInfoAt', '上次自動備份：$1', this.formatTime(info.createdAt));
      if (this.el.restoreBackup) this.el.restoreBackup.disabled = false;
    } else {
      this.el.backupInfo.textContent = t('backupInfoNone', '尚無自動備份');
      if (this.el.restoreBackup) this.el.restoreBackup.disabled = true;
    }
    this.renderBackupList();
  }

  renderBackupList() {
    const container = this.el.backupList;
    if (!container) return;
    container.textContent = '';
    if (!Array.isArray(this.backups) || this.backups.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'data-empty';
      empty.textContent = t('backupEmpty', '尚無備份');
      container.appendChild(empty);
      return;
    }
    for (const backup of this.backups) {
      const row = document.createElement('div');
      row.className = 'data-row';
      const main = document.createElement('div');
      main.className = 'data-row-main';
      const title = document.createElement('strong');
      title.textContent = this.formatTime(backup.createdAt);
      const meta = document.createElement('span');
      meta.className = 'data-row-meta';
      meta.textContent = [
        backup.extensionVersion ? `v${backup.extensionVersion}` : null,
        t('backupLogCount', '日誌 $1 筆', backup.logCount ?? 0),
        t('backupHistoryCount', '歷史 $1 筆', backup.historyCount ?? 0),
        t('backupWeeklyCount', '每週 $1 筆', backup.weeklyHistoryCount ?? 0)
      ]
        .filter(Boolean)
        .join(' · ');
      main.append(title, meta);
      const actions = document.createElement('div');
      actions.className = 'buttons';
      actions.style.marginTop = '0';
      const restore = document.createElement('button');
      restore.type = 'button';
      restore.className = 'btn btn-secondary';
      restore.textContent = t('btnRestore', '還原');
      restore.addEventListener('click', () => this.restoreBackupById(backup.id));
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'btn btn-secondary';
      remove.textContent = t('btnDelete', '刪除');
      remove.addEventListener('click', () => this.deleteBackup(backup.id));
      actions.append(restore, remove);
      row.append(main, actions);
      container.appendChild(row);
    }
  }

  async restoreBackupById(backupId) {
    if (
      !window.confirm(t('restoreConfirm', '還原自動備份將覆蓋目前的設定、日誌與歷史記錄，確定要繼續嗎？'))
    ) {
      return;
    }
    try {
      const res = await this.sendMessage({ action: 'restoreAutoBackup', backupId });
      if (!res || res.success === false) {
        this.showError(t('restoreFailed', '還原備份失敗: $1', res?.error || t('unknownError', '未知錯誤')));
        return;
      }
      await this.loadInitialData();
      this.showSuccess(t('restoreDone', '已從自動備份還原'));
    } catch (error) {
      this.showError(t('restoreFailed', '還原備份失敗: $1', error.message));
    }
  }

  async deleteBackup(backupId) {
    if (!window.confirm(t('backupDeleteConfirm', '確定要刪除這份備份嗎？'))) return;
    try {
      const res = await this.sendMessage({ action: 'deleteAutoBackup', backupId });
      if (!res || res.success === false) {
        this.showError(
          t('backupDeleteFailed', '刪除備份失敗: $1', res?.error || t('unknownError', '未知錯誤'))
        );
        return;
      }
      await this.refreshLive();
      this.showSuccess(t('backupDeleted', '已刪除備份'));
    } catch (error) {
      this.showError(t('backupDeleteFailed', '刪除備份失敗: $1', error.message));
    }
  }

  async backupNow() {
    try {
      const res = await this.sendMessage({ action: 'backupNow' });
      if (!res || res.success === false) {
        this.showError(t('backupFailed', '備份失敗: $1', res?.error || t('unknownError', '未知錯誤')));
        return;
      }
      if (res.backup) this.updateBackupInfoUI(res.backup);
      this.showSuccess(t('backupDone', '已建立自動備份'));
    } catch (error) {
      this.showError(t('backupFailed', '備份失敗: $1', error.message));
    }
  }

  async restoreBackup() {
    if (
      !window.confirm(t('restoreConfirm', '還原自動備份將覆蓋目前的設定、日誌與歷史記錄，確定要繼續嗎？'))
    ) {
      return;
    }
    try {
      const res = await this.sendMessage({ action: 'restoreAutoBackup' });
      if (!res || res.success === false) {
        this.showError(t('restoreFailed', '還原備份失敗: $1', res?.error || t('unknownError', '未知錯誤')));
        return;
      }
      await this.loadInitialData();
      this.showSuccess(t('restoreDone', '已從自動備份還原'));
    } catch (error) {
      this.showError(t('restoreFailed', '還原備份失敗: $1', error.message));
    }
  }

  async exportData() {
    try {
      const data = await this.sendMessage({ action: 'exportData' });
      if (!data || data.error) {
        this.showError(t('exportFailed', '匯出失敗: $1', data?.error || t('unknownError', '未知錯誤')));
        return;
      }
      downloadFile(
        `apk-tw-signin-backup-${data.state?.signedToday || 'data'}.json`,
        JSON.stringify(data, null, 2),
        'application/json'
      );
      this.showSuccess(t('exported', '已匯出備份檔'));
    } catch (error) {
      this.showError(t('exportFailed', '匯出失敗: $1', error.message));
    }
  }

  async importData() {
    const file = this.el.importFile.files && this.el.importFile.files[0];
    this.el.importFile.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      let payload;
      try {
        payload = JSON.parse(text);
      } catch {
        this.showError(t('importInvalidJson', '匯入失敗: 檔案不是有效的 JSON'));
        return;
      }
      const mode = this.el.importMode.value === 'merge' ? 'merge' : 'replace';
      const confirmText =
        mode === 'merge'
          ? t('importConfirmMerge', '匯入資料將合併至現有的設定、日誌與歷史記錄，確定要繼續嗎？')
          : t('importConfirm', '匯入資料將覆蓋現有的設定、日誌與歷史記錄，確定要繼續嗎？');
      if (!window.confirm(confirmText)) return;
      const res = await this.sendMessage({ action: 'importData', data: payload, mode });
      if (!res || res.success === false) {
        this.showError(t('importFailed', '匯入失敗: $1', res?.error || t('unknownError', '未知錯誤')));
        return;
      }
      await this.loadInitialData();
      this.showSuccess(
        t(
          'importDone',
          '匯入完成（設定$1、日誌 $2 筆、歷史 $3 筆）',
          res.importedSettings ? '✓' : '－',
          res.importedLogs,
          res.importedHistory
        )
      );
    } catch (error) {
      this.showError(t('importFailed', '匯入失敗: $1', error.message));
    }
  }

  async fetchDiagnosticsBundle() {
    const bundle = await this.sendMessage({ action: 'exportDiagnosticsBundle' });
    if (!bundle || bundle.error) {
      throw new Error(bundle?.error || t('diagnosticsFetchFailed', '取得診斷資訊失敗'));
    }
    return bundle;
  }

  async copyDiagnosticsBundle() {
    try {
      const bundle = await this.fetchDiagnosticsBundle();
      const text = JSON.stringify(bundle, null, 2);
      try {
        await navigator.clipboard.writeText(text);
      } catch {
        const area = document.createElement('textarea');
        area.value = text;
        area.style.position = 'fixed';
        area.style.opacity = '0';
        document.body.appendChild(area);
        area.select();
        document.execCommand('copy');
        area.remove();
      }
      this.showSuccess(t('diagnosticsBundleCopied', '去識別化診斷包已複製到剪貼簿'));
    } catch (error) {
      this.showError(t('diagnosticsFailed', '複製診斷資訊失敗: $1', error.message));
    }
  }

  async downloadDiagnosticsBundle() {
    try {
      const bundle = await this.fetchDiagnosticsBundle();
      const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
      downloadFile(`apk-tw-diagnostics-${stamp}.json`, JSON.stringify(bundle, null, 2), 'application/json');
      this.showSuccess(t('diagnosticsBundleDownloaded', '已下載去識別化診斷包'));
    } catch (error) {
      this.showError(t('diagnosticsFailed', '複製診斷資訊失敗: $1', error.message));
    }
  }

  exportMonthCsv() {
    try {
      const calendar = this._calendar || buildMonthCalendar(this.history, this.viewYear, this.viewMonth);
      downloadFile(
        `apk-tw-history-${calendar.monthKey}.csv`,
        `\uFEFF${monthCalendarToCsv(calendar)}`,
        'text/csv;charset=utf-8'
      );
      this.showSuccess(t('historyExportDone', '已匯出 CSV 檔'));
    } catch (error) {
      this.showError(t('historyExportFailed', '匯出 CSV 失敗: $1', error.message));
    }
  }

  exportHistoryCsv() {
    try {
      downloadFile(
        `apk-tw-history-${getTaipeiDateKey()}.csv`,
        `\uFEFF${historyToCsv(this.history)}`,
        'text/csv;charset=utf-8'
      );
      this.showSuccess(t('historyExportDone', '已匯出 CSV 檔'));
    } catch (error) {
      this.showError(t('historyExportFailed', '匯出 CSV 失敗: $1', error.message));
    }
  }

  exportWeeklyCsv() {
    try {
      downloadFile(
        `apk-tw-weekly-history-${getTaipeiDateKey()}.csv`,
        `\uFEFF${weeklyHistoryToCsv(this.weeklyHistory)}`,
        'text/csv;charset=utf-8'
      );
      this.showSuccess(t('historyExportDone', '已匯出 CSV 檔'));
    } catch (error) {
      this.showError(t('historyExportFailed', '匯出 CSV 失敗: $1', error.message));
    }
  }

  showSuccess(message) {
    this.showNotification(message, 'success');
  }

  showError(message) {
    this.showNotification(message, 'error');
  }

  showNotification(message, type) {
    const container = this.el.toastContainer || document.body;
    const el = document.createElement('div');
    el.className = `toast toast-${type === 'success' ? 'success' : 'error'}`;
    el.setAttribute('role', type === 'success' ? 'status' : 'alert');
    el.textContent = message;
    container.appendChild(el);
    setTimeout(() => el.remove(), 3200);
  }

  sendMessage(message) {
    if (globalThis.browser?.runtime?.id) {
      return globalThis.browser.runtime
        .sendMessage(message)
        .catch((error) => ({ error: error?.message || String(error) }));
    }
    return new Promise((resolve) => {
      try {
        const maybe = ext.runtime.sendMessage(message, (res) => {
          const err = ext.runtime.lastError;
          resolve(err ? { error: err.message } : res);
        });
        if (maybe && typeof maybe.then === 'function') {
          maybe.then(
            (res) => resolve(res),
            (error) => resolve({ error: error?.message || String(error) })
          );
        }
      } catch (error) {
        resolve({ error: error?.message || String(error) });
      }
    });
  }

  async getSettings() {
    const res = await this.sendMessage({ action: 'getSettings' });
    if (!res || res.error) return { ...DEFAULT_SETTINGS };
    return { ...DEFAULT_SETTINGS, ...res };
  }
}

document.addEventListener('DOMContentLoaded', () => new APKTwOptions());
