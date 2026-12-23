import { getIsoWeekId, getTaipeiDateKey } from './lib/time.js';
import {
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
  siteChangeGuardEnabled: true,
  debugMode: false,
  siteBaseUrl: 'https://apk.tw'
};

const SETTING_FIELDS = [
  { id: 'site-base-url', key: 'siteBaseUrl', type: 'text' },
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
  { id: 'weekly-task-time', key: 'weeklyTaskTime', type: 'time' },
  { id: 'content-script', key: 'contentScriptSignIn', type: 'checkbox' },
  { id: 'content-script-scope', key: 'contentScriptScope', type: 'select' },
  { id: 'log-retention-count', key: 'logRetentionCount', type: 'number' },
  { id: 'history-retention-days', key: 'historyRetentionDays', type: 'number' },
  { id: 'auto-backup-enabled', key: 'autoBackupEnabled', type: 'checkbox' },
  { id: 'site-change-guard-enabled', key: 'siteChangeGuardEnabled', type: 'checkbox' },
  { id: 'debug-mode', key: 'debugMode', type: 'checkbox' }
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
  'site-guard-banner',
  'clear-site-guard',
  'permission-banner',
  'permission-message',
  'grant-cookies',
  'grant-site',
  'prev-month',
  'next-month',
  'current-month',
  'calendar-month-label',
  'calendar-grid',
  'report-signed',
  'report-tracked',
  'report-missed',
  'report-rate',
  'export-month-csv',
  'export-history-csv',
  'weekly-total',
  'weekly-streak',
  'weekly-best',
  'weekly-month',
  'weekly-last',
  'weekly-recent',
  'export-weekly-csv',
  'backup-info',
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
    this.el.grantCookies.addEventListener('click', () => this.requestCookiePermission());
    this.el.grantSite.addEventListener('click', () => this.requestSitePermission());
    this.el.prevMonth.addEventListener('click', () => this.changeMonth(-1));
    this.el.nextMonth.addEventListener('click', () => this.changeMonth(1));
    this.el.currentMonth.addEventListener('click', () => this.changeMonth(0));
    this.el.exportMonthCsv.addEventListener('click', () => this.exportMonthCsv());
    this.el.exportHistoryCsv.addEventListener('click', () => this.exportHistoryCsv());
    this.el.exportWeeklyCsv.addEventListener('click', () => this.exportWeeklyCsv());
    this.el.backupNow.addEventListener('click', () => this.backupNow());
    this.el.restoreBackup.addEventListener('click', () => this.restoreBackup());
    this.el.exportData.addEventListener('click', () => this.exportData());
    this.el.importData.addEventListener('click', () => this.el.importFile.click());
    this.el.importFile.addEventListener('change', () => this.importData());
    this.el.copyDiagnosticsBundle.addEventListener('click', () => this.copyDiagnosticsBundle());
    this.el.downloadDiagnosticsBundle.addEventListener('click', () => this.downloadDiagnosticsBundle());
    this.el.refreshDebugLogs.addEventListener('click', () => this.loadDebugLogs(true));
    this.el.clearDebugLogs.addEventListener('click', () => this.clearDebugLogs());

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
      const [settings, history, weeklyHistory, cached, backupInfo, debugLogs] = await Promise.all([
        this.getSettings(),
        this.sendMessage({ action: 'getHistory' }),
        this.sendMessage({ action: 'getWeeklyHistory' }),
        this.sendMessage({ action: 'getCachedStatus' }),
        this.sendMessage({ action: 'getBackupInfo' }),
        this.sendMessage({ action: 'getDebugLogs' })
      ]);
      this.history = Array.isArray(history) ? history : [];
      this.weeklyHistory = Array.isArray(weeklyHistory) ? weeklyHistory : [];
      this.updateSettingsUI(settings);
      this.renderStatus(cached);
      this.updateBackupInfoUI(backupInfo);
      this.renderDebugLogs(Array.isArray(debugLogs) ? debugLogs : []);
      this.renderHistory();
      this.renderWeeklyStats();
    } catch (error) {
      this.showError(t('loadFailed', '載入數據失敗: $1', error.message));
    }
  }

  async refreshLive() {
    try {
      const [settings, history, weeklyHistory, cached, backupInfo, debugLogs] = await Promise.all([
        this.getSettings(),
        this.sendMessage({ action: 'getHistory' }),
        this.sendMessage({ action: 'getWeeklyHistory' }),
        this.sendMessage({ action: 'getCachedStatus' }),
        this.sendMessage({ action: 'getBackupInfo' }),
        this.sendMessage({ action: 'getDebugLogs' })
      ]);
      this.updateSettingsUI(settings);
      if (Array.isArray(history)) this.history = history;
      if (Array.isArray(weeklyHistory)) this.weeklyHistory = weeklyHistory;
      this.renderStatus(cached);
      this.updateBackupInfoUI(backupInfo);
      this.renderDebugLogs(Array.isArray(debugLogs) ? debugLogs : []);
      this.renderHistory();
      this.renderWeeklyStats();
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

  renderDebugLogs(logs) {
    const container = this.el.debugLogsContainer;
    container.textContent = '';
    if (!Array.isArray(logs) || logs.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'debug-empty';
      empty.textContent = t('debugLogsEmpty', '尚無除錯日誌（開啟 Debug 模式後才會記錄）');
      container.appendChild(empty);
      return;
    }
    for (const entry of logs) {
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
    this.renderDebugLogs(Array.isArray(logs) ? logs : []);
    if (showToast) this.showSuccess(t('refreshed', '已重新整理'));
  }

  async clearDebugLogs() {
    try {
      const res = await this.sendMessage({ action: 'clearDebugLogs' });
      if (res === false) {
        this.showError(t('clearDebugLogsFailed', '清除除錯日誌失敗'));
        return;
      }
      this.renderDebugLogs([]);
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
    if (info && info.available && info.createdAt) {
      this.el.backupInfo.textContent = t('backupInfoAt', '上次自動備份：$1', this.formatTime(info.createdAt));
      if (this.el.restoreBackup) this.el.restoreBackup.disabled = false;
    } else {
      this.el.backupInfo.textContent = t('backupInfoNone', '尚無自動備份');
      if (this.el.restoreBackup) this.el.restoreBackup.disabled = true;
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
