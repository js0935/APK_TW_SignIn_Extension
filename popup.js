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
const LIVE_SYNC_KEYS = new Set([
  'apk_tw_logs',
  'apk_tw_history',
  'apk_tw_weekly_history',
  'apk_tw_signed_today',
  'apk_tw_last_sign_in',
  'apk_tw_last_result',
  'apk_tw_next_alarm',
  'apk_tw_next_reminder',
  'apk_tw_next_retry',
  'apk_tw_weekly_claimed',
  'apk_tw_weekly_last_result',
  'apk_tw_next_weekly_task',
  'apk_tw_next_weekly_retry',
  'apk_tw_weekly_retry_state',
  'apk_tw_site_change_state',
  'apk_tw_auto_backup',
  'apk_tw_backup_snapshot',
  'apk_tw_lock'
]);
const ACTION_BUTTON_IDS = ['check-status', 'manual-signin', 'claim-weekly', 'open-apk'];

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

class APKTwPopup {
  constructor() {
    this.el = {};
    this._loggedIn = false;
    this._actionInFlight = false;
    this._logs = [];
    this._logFilter = 'all';
    this._logQuery = '';
    this._syncTimer = null;
    this._themeSetting = 'system';
    this._themeMedia =
      typeof window.matchMedia === 'function' ? window.matchMedia('(prefers-color-scheme: dark)') : null;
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
    const ids = [
      'check-status',
      'manual-signin',
      'claim-weekly',
      'open-apk',
      'open-options',
      'permission-banner',
      'permission-message',
      'grant-permissions',
      'login-status',
      'signin-status',
      'weekly-status',
      'last-signin',
      'next-signin',
      'retry-row',
      'next-retry',
      'reminder-row',
      'next-reminder',
      'weekly-task-row',
      'next-weekly-task',
      'weekly-retry-row',
      'next-weekly-retry',
      'site-change-row',
      'site-change-status',
      'stat-streak',
      'stat-month',
      'stat-total',
      'auto-signin',
      'signin-time',
      'use-taipei-time',
      'notifications',
      'reminder-enabled',
      'reminder-time',
      'theme',
      'retry-on-failure',
      'retry-interval',
      'retry-max-attempts',
      'retry-backoff',
      'retry-cutoff-enabled',
      'retry-cutoff-time',
      'random-delay',
      'weekly-enabled',
      'weekly-task-id',
      'weekly-task-time',
      'quiet-hours-enabled',
      'quiet-hours-start',
      'quiet-hours-end',
      'log-retention-count',
      'history-retention-days',
      'auto-backup-enabled',
      'site-change-guard-enabled',
      'clear-site-guard',
      'content-script',
      'content-script-scope',
      'import-mode',
      'export-data',
      'import-data',
      'import-file',
      'backup-now',
      'restore-backup',
      'backup-info',
      'copy-diagnostics',
      'clear-logs',
      'log-filter',
      'log-search',
      'logs-container',
      'toast-container'
    ];
    for (const id of ids) {
      this.el[id.replace(/-(.)/g, (_, c) => c.toUpperCase())] = document.getElementById(id);
    }
  }

  bindEvents() {
    this.el.checkStatus.addEventListener('click', () => this.checkStatus());
    this.el.manualSignin.addEventListener('click', () => this.manualSignIn());
    this.el.claimWeekly.addEventListener('click', () => this.claimWeeklyTask());
    this.el.openApk.addEventListener('click', () => this.openAPKTw());
    this.el.openOptions.addEventListener('click', () => this.openOptionsPage());
    this.el.grantPermissions.addEventListener('click', () => this.grantPermissions());
    this.el.clearLogs.addEventListener('click', () => this.clearLogs());
    this.el.exportData.addEventListener('click', () => this.exportData());
    this.el.importData.addEventListener('click', () => this.el.importFile.click());
    this.el.importFile.addEventListener('change', () => this.importData());
    this.el.copyDiagnostics.addEventListener('click', () => this.copyDiagnostics());
    this.el.clearSiteGuard.addEventListener('click', () => this.clearSiteGuard());
    this.el.backupNow.addEventListener('click', () => this.backupNow());
    this.el.restoreBackup.addEventListener('click', () => this.restoreBackup());
    this.el.loginStatus.addEventListener('click', () => {
      if (!this._loggedIn) this.openLogin();
    });
    this.el.loginStatus.addEventListener('keydown', (event) => {
      if (!this._loggedIn && (event.key === 'Enter' || event.key === ' ')) {
        event.preventDefault();
        this.openLogin();
      }
    });

    const settingsInputs = [
      this.el.autoSignin,
      this.el.signinTime,
      this.el.useTaipeiTime,
      this.el.notifications,
      this.el.reminderEnabled,
      this.el.reminderTime,
      this.el.theme,
      this.el.retryOnFailure,
      this.el.retryInterval,
      this.el.retryMaxAttempts,
      this.el.retryBackoff,
      this.el.retryCutoffEnabled,
      this.el.retryCutoffTime,
      this.el.randomDelay,
      this.el.weeklyEnabled,
      this.el.weeklyTaskId,
      this.el.weeklyTaskTime,
      this.el.quietHoursEnabled,
      this.el.quietHoursStart,
      this.el.quietHoursEnd,
      this.el.logRetentionCount,
      this.el.historyRetentionDays,
      this.el.autoBackupEnabled,
      this.el.siteChangeGuardEnabled,
      this.el.contentScript,
      this.el.contentScriptScope
    ];
    for (const input of settingsInputs) {
      if (input) input.addEventListener('change', () => this.saveSettings());
    }

    this.el.logFilter.addEventListener('change', () => {
      this._logFilter = this.el.logFilter.value;
      this.renderLogs();
    });
    this.el.logSearch.addEventListener('input', () => {
      this._logQuery = this.el.logSearch.value.trim().toLowerCase();
      this.renderLogs();
    });

    this._themeMedia?.addEventListener?.('change', () => {
      if (this._themeSetting === 'system') this.applyTheme('system');
    });
  }

  bindLiveSync() {
    if (!ext.storage?.onChanged) return;
    ext.storage.onChanged.addListener((changes, areaName) => {
      const keys = Object.keys(changes || {});
      const relevant =
        areaName === 'sync' || (areaName === 'local' && keys.some((key) => LIVE_SYNC_KEYS.has(key)));
      if (!relevant) return;
      clearTimeout(this._syncTimer);
      this._syncTimer = setTimeout(() => {
        this.syncFromStorage();
      }, 180);
    });
  }

  async syncFromStorage() {
    try {
      const [settings, logs, stats, cached, backupInfo] = await Promise.all([
        this.getSettings(),
        this.getLogs(),
        this.sendMessage({ action: 'getStats' }),
        this.sendMessage({ action: 'getCachedStatus' }),
        this.sendMessage({ action: 'getBackupInfo' })
      ]);
      this.updateSettingsUI(settings);
      this.updateLogsUI(logs);
      if (stats && !stats.error) this.updateStatsUI(stats);
      if (cached && !cached.error) this.updateStatusUI(cached);
      if (backupInfo && !backupInfo.error) this.updateBackupInfoUI(backupInfo);
    } catch {
      /* ignore transient storage sync failures */
    }
  }

  setBusy(busy) {
    this._actionInFlight = busy;
    for (const id of ACTION_BUTTON_IDS) {
      const btn = this.el[id.replace(/-(.)/g, (_, c) => c.toUpperCase())];
      if (btn) btn.disabled = busy;
    }
  }

  async loadInitialData() {
    try {
      const [settings, logs, stats, backupInfo] = await Promise.all([
        this.getSettings(),
        this.getLogs(),
        this.sendMessage({ action: 'getStats' }),
        this.sendMessage({ action: 'getBackupInfo' })
      ]);
      this.updateSettingsUI(settings);
      this.updateLogsUI(logs);
      if (stats && !stats.error) this.updateStatsUI(stats);
      if (backupInfo && !backupInfo.error) this.updateBackupInfoUI(backupInfo);

      // 先顯示快取狀態，再非同步向網站即時驗證
      const cached = await this.sendMessage({ action: 'getCachedStatus' });
      if (cached && !cached.error) this.updateStatusUI(cached);

      await this.checkStatus();
    } catch (error) {
      this.showError(t('loadFailed', '載入數據失敗: $1', error.message));
    }
  }

  async loadStatsAndLogs() {
    const [logs, stats] = await Promise.all([this.getLogs(), this.sendMessage({ action: 'getStats' })]);
    this.updateLogsUI(logs);
    if (stats && !stats.error) this.updateStatsUI(stats);
  }

  async checkStatus() {
    if (this._actionInFlight) return;
    const btn = this.el.checkStatus;
    const originalText = btn.textContent;
    try {
      this.setBusy(true);
      btn.textContent = t('checking', '檢查中...');
      this.appendSpinner(btn);

      const res = await this.sendMessage({ action: 'checkSignInStatus' });
      if (res && !res.error) {
        this.updateStatusUI(res);
      } else {
        this.showError(
          t('statusCheckFailed', '檢查狀態失敗: $1', res?.error || t('unknownError', '未知錯誤'))
        );
      }
    } catch (error) {
      this.showError(t('statusCheckFailed', '檢查狀態失敗: $1', error.message));
    } finally {
      btn.textContent = originalText;
      this.setBusy(false);
    }
  }

  async manualSignIn() {
    if (this._actionInFlight) return;
    const btn = this.el.manualSignin;
    const originalText = btn.textContent;
    try {
      this.setBusy(true);
      btn.textContent = t('signingIn', '簽到中...');
      this.appendSpinner(btn);

      const res = await this.sendMessage({ action: 'manualSignIn' });
      if (res && res.success) {
        let message = res.alreadySigned ? t('signedAlready', '今日已簽到') : t('signInSuccess', '簽到成功！');
        if (res.weekly && !res.weekly.claimed && res.weekly.error) {
          message += t('weeklyFailedSuffix', '（每週積分失敗：$1）', res.weekly.error);
        }
        this.showSuccess(message);
        await this.loadStatsAndLogs();
        const fresh = await this.sendMessage({ action: 'getCachedStatus' });
        if (fresh && !fresh.error) this.updateStatusUI(fresh);
      } else {
        this.showError(t('signInFailed', '簽到失敗: $1', res?.error || t('unknownError', '未知錯誤')));
        await this.loadStatsAndLogs();
      }
    } catch (error) {
      this.showError(t('signInFailed', '簽到失敗: $1', error.message));
    } finally {
      btn.textContent = originalText;
      this.setBusy(false);
    }
  }

  async clearLogs() {
    try {
      const res = await this.sendMessage({ action: 'clearLogs' });
      if (res === false) {
        this.showError(t('clearLogsFailed', '清除日誌失敗'));
        return;
      }
      this.updateLogsUI([]);
      this.showSuccess(t('logsCleared', '日誌已清除'));
    } catch (error) {
      this.showError(t('clearLogsFailed', '清除日誌失敗'));
    }
  }

  async openAPKTw() {
    try {
      const res = await this.sendMessage({ action: 'openForum' });
      if (res && res.success === false) {
        this.showError(t('openFailed', '打開網站失敗: $1', res.error));
        return;
      }
      window.close();
    } catch (error) {
      this.showError(t('openFailed', '打開網站失敗: $1', error.message));
    }
  }

  async openOptionsPage() {
    try {
      if (ext.runtime.openOptionsPage) {
        const maybe = ext.runtime.openOptionsPage();
        if (maybe && typeof maybe.then === 'function') await maybe;
        return;
      }
      await ext.tabs.create({ url: ext.runtime.getURL('options.html'), active: true });
    } catch (error) {
      this.showError(t('openFailed', '打開網站失敗: $1', error.message));
    }
  }

  async grantPermissions() {
    const status = this._status || {};
    const permissions = [];
    const origins = [];
    if (status.needsCookiePermission || !status.cookiePermissionGranted) {
      permissions.push('cookies');
    }
    if (status.needsSitePermission || !status.sitePermissionGranted) {
      const origin = status.siteOrigin || 'https://apk.tw';
      if (origin !== 'https://apk.tw') origins.push(`${origin}/*`);
    }
    if (!permissions.length && !origins.length) return;
    try {
      const granted = await ext.permissions.request({ permissions, origins });
      if (!granted) {
        this.showError(t('permissionDenied', '未授予所需權限'));
        return;
      }
      await this.sendMessage({ action: 'refreshPermissions' });
      await this.checkStatus();
      this.showSuccess(t('permissionsGranted', '權限已授予'));
    } catch (error) {
      this.showError(t('permissionRequestFailed', '要求權限失敗: $1', error.message));
    }
  }

  async openLogin() {
    try {
      const res = await this.sendMessage({ action: 'openLogin' });
      if (res && res.success === false) {
        this.showError(t('openLoginFailed', '開啟登入頁失敗: $1', res.error));
        return;
      }
      window.close();
    } catch (error) {
      this.showError(t('openLoginFailed', '開啟登入頁失敗: $1', error.message));
    }
  }

  async claimWeeklyTask() {
    if (this._actionInFlight) return;
    const btn = this.el.claimWeekly;
    const originalText = btn.textContent;
    try {
      this.setBusy(true);
      btn.textContent = t('claiming', '領取中...');
      this.appendSpinner(btn);

      const res = await this.sendMessage({ action: 'claimWeeklyTask' });
      if (res && res.claimed) {
        this.showSuccess(
          res.alreadyClaimed ? t('weeklyAlready', '本週已領取') : t('weeklySuccess', '每週積分領取成功！')
        );
      } else {
        this.showError(t('claimFailed', '領取失敗: $1', res?.error || t('unknownError', '未知錯誤')));
      }
      await this.loadStatsAndLogs();
      const fresh = await this.sendMessage({ action: 'getCachedStatus' });
      if (fresh && !fresh.error) this.updateStatusUI(fresh);
    } catch (error) {
      this.showError(t('claimFailed', '領取失敗: $1', error.message));
    } finally {
      btn.textContent = originalText;
      this.setBusy(false);
    }
  }

  collectSettings() {
    return {
      autoSignIn: this.el.autoSignin.checked,
      signInTime: this.el.signinTime.value,
      notifications: this.el.notifications.checked,
      retryOnFailure: this.el.retryOnFailure.checked,
      retryIntervalMinutes: Number(this.el.retryInterval.value),
      retryMaxAttempts: Number(this.el.retryMaxAttempts.value),
      retryBackoff: this.el.retryBackoff.checked,
      retryCutoffEnabled: this.el.retryCutoffEnabled.checked,
      retryCutoffTime: this.el.retryCutoffTime.value,
      randomDelayMinutes: Number(this.el.randomDelay.value),
      weeklyTaskEnabled: this.el.weeklyEnabled.checked,
      weeklyTaskId: this.el.weeklyTaskId.value.trim(),
      weeklyTaskTime: this.el.weeklyTaskTime.value,
      contentScriptSignIn: this.el.contentScript.checked,
      contentScriptScope: this.el.contentScriptScope.value,
      useTaipeiTime: this.el.useTaipeiTime.checked,
      reminderEnabled: this.el.reminderEnabled.checked,
      reminderTime: this.el.reminderTime.value,
      theme: this.el.theme.value,
      quietHoursEnabled: this.el.quietHoursEnabled.checked,
      quietHoursStart: this.el.quietHoursStart.value,
      quietHoursEnd: this.el.quietHoursEnd.value,
      logRetentionCount: Number(this.el.logRetentionCount.value),
      historyRetentionDays: Number(this.el.historyRetentionDays.value),
      autoBackupEnabled: this.el.autoBackupEnabled.checked,
      siteChangeGuardEnabled: this.el.siteChangeGuardEnabled.checked
    };
  }

  async saveSettings() {
    try {
      const settings = this.collectSettings();
      const res = await this.sendMessage({ action: 'saveSettings', settings });
      if (res && res.success === false) {
        this.showError(
          t('settingsSaveFailed', '保存設置失敗: $1', res.error || t('unknownError', '未知錯誤'))
        );
        const current = await this.getSettings();
        this.updateSettingsUI(current);
        return;
      }
      if (res && res.settings) this.updateSettingsUI(res.settings);
      this.showSuccess(t('settingsSaved', '設置已保存'));
      const cached = await this.sendMessage({ action: 'getCachedStatus' });
      if (cached && !cached.error) this.updateStatusUI(cached);
    } catch (error) {
      this.showError(t('settingsSaveFailed', '保存設置失敗: $1', error.message));
    }
  }

  async exportData() {
    try {
      const data = await this.sendMessage({ action: 'exportData' });
      if (!data || data.error) {
        this.showError(t('exportFailed', '匯出失敗: $1', data?.error || t('unknownError', '未知錯誤')));
        return;
      }
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `apk-tw-signin-backup-${data.state?.signedToday || 'data'}.json`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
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
      const settings = await this.getSettings();
      this.updateSettingsUI(settings);
      await this.loadStatsAndLogs();
      const [cached, backupInfo] = await Promise.all([
        this.sendMessage({ action: 'getCachedStatus' }),
        this.sendMessage({ action: 'getBackupInfo' })
      ]);
      if (cached && !cached.error) this.updateStatusUI(cached);
      if (backupInfo && !backupInfo.error) this.updateBackupInfoUI(backupInfo);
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
      await this.loadStatsAndLogs();
      const cached = await this.sendMessage({ action: 'getCachedStatus' });
      if (cached && !cached.error) this.updateStatusUI(cached);
    } catch (error) {
      this.showError(t('clearSiteGuardFailed', '解除網站改版保護失敗: $1', error.message));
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
      const settings = await this.getSettings();
      this.updateSettingsUI(settings);
      await this.loadStatsAndLogs();
      const [cached, backupInfo] = await Promise.all([
        this.sendMessage({ action: 'getCachedStatus' }),
        this.sendMessage({ action: 'getBackupInfo' })
      ]);
      if (cached && !cached.error) this.updateStatusUI(cached);
      if (backupInfo && !backupInfo.error) this.updateBackupInfoUI(backupInfo);
      this.showSuccess(t('restoreDone', '已從自動備份還原'));
    } catch (error) {
      this.showError(t('restoreFailed', '還原備份失敗: $1', error.message));
    }
  }

  async copyDiagnostics() {
    try {
      const bundle = await this.sendMessage({ action: 'exportDiagnosticsBundle' });
      if (!bundle || bundle.error) {
        this.showError(bundle?.error || t('diagnosticsFetchFailed', '取得診斷資訊失敗'));
        return;
      }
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
      this.showSuccess(t('diagnosticsCopied', '診斷資訊已複製到剪貼簿'));
    } catch (error) {
      this.showError(t('diagnosticsFailed', '複製診斷資訊失敗: $1', error.message));
    }
  }

  updateStatusUI(data) {
    this._status = data;
    const loggedIn = !!data.isLoggedIn;
    this._loggedIn = loggedIn;

    const loginStatus = this.el.loginStatus;
    loginStatus.textContent = loggedIn ? t('loggedIn', '已登入') : t('notLoggedIn', '未登入（點此登入）');
    loginStatus.className = `status-value status-${loggedIn ? 'success' : 'error'}`;
    if (loggedIn) {
      loginStatus.removeAttribute('role');
      loginStatus.removeAttribute('tabindex');
      loginStatus.style.cursor = '';
    } else {
      loginStatus.setAttribute('role', 'button');
      loginStatus.setAttribute('tabindex', '0');
      loginStatus.style.cursor = 'pointer';
    }

    const signInStatus = this.el.signinStatus;
    if (!loggedIn) {
      signInStatus.textContent = t('notLoggedInShort', '未登入');
      signInStatus.className = 'status-value status-error';
    } else if (data.isSignedIn) {
      signInStatus.textContent = t('signedIn', '已簽到');
      signInStatus.className = 'status-value status-success';
    } else if (data.verified && data.signedState === 'not_signed') {
      signInStatus.textContent = t('notSignedIn', '未簽到');
      signInStatus.className = 'status-value status-warning';
    } else if (data.lastResult && data.lastResult.success === false) {
      signInStatus.textContent = t('notSignedFailed', '未簽到（上次失敗）');
      signInStatus.className = 'status-value status-error';
    } else if (data.verified === false && data.cached !== true) {
      signInStatus.textContent = t('notSignedUnverified', '未簽到（無法驗證）');
      signInStatus.className = 'status-value status-warning';
    } else {
      signInStatus.textContent = t('notSignedIn', '未簽到');
      signInStatus.className = 'status-value status-warning';
    }

    const weeklyStatus = this.el.weeklyStatus;
    if (!loggedIn) {
      weeklyStatus.textContent = t('notLoggedInShort', '未登入');
      weeklyStatus.className = 'status-value status-error';
    } else if (data.weeklyClaimed) {
      weeklyStatus.textContent = t('weeklyClaimed', '本週已領');
      weeklyStatus.className = 'status-value status-success';
    } else {
      weeklyStatus.textContent = t('weeklyPending', '待領取');
      weeklyStatus.className = 'status-value status-warning';
    }

    const lastSignIn = this.el.lastSignin;
    if (data.lastSignInTime) {
      lastSignIn.textContent = new Date(data.lastSignInTime).toLocaleString('zh-TW', DATE_OPTIONS);
      lastSignIn.className = 'status-value status-info';
    } else {
      lastSignIn.textContent = t('noRecord', '無記錄');
      lastSignIn.className = 'status-value status-warning';
    }

    const nextSignIn = this.el.nextSignin;
    if (data.nextAlarmTime) {
      nextSignIn.textContent = new Date(data.nextAlarmTime).toLocaleString('zh-TW', DATE_OPTIONS);
      nextSignIn.className = 'status-value status-info';
    } else {
      nextSignIn.textContent = data.busy ? t('calculating', '計算中...') : t('notSet', '未設定');
      nextSignIn.className = 'status-value status-warning';
    }

    const retryRow = this.el.retryRow;
    const nextRetry = this.el.nextRetry;
    if (retryRow && nextRetry) {
      if (data.nextRetryTime) {
        retryRow.classList.remove('hidden');
        nextRetry.textContent = new Date(data.nextRetryTime).toLocaleString('zh-TW', DATE_OPTIONS);
      } else {
        retryRow.classList.add('hidden');
      }
    }

    const reminderRow = this.el.reminderRow;
    const nextReminder = this.el.nextReminder;
    if (reminderRow && nextReminder) {
      if (data.nextReminderTime) {
        reminderRow.classList.remove('hidden');
        nextReminder.textContent = new Date(data.nextReminderTime).toLocaleString('zh-TW', DATE_OPTIONS);
      } else {
        reminderRow.classList.add('hidden');
      }
    }

    const weeklyTaskRow = this.el.weeklyTaskRow;
    const nextWeeklyTask = this.el.nextWeeklyTask;
    if (weeklyTaskRow && nextWeeklyTask) {
      if (data.nextWeeklyTaskTime) {
        weeklyTaskRow.classList.remove('hidden');
        nextWeeklyTask.textContent = new Date(data.nextWeeklyTaskTime).toLocaleString('zh-TW', DATE_OPTIONS);
      } else {
        weeklyTaskRow.classList.add('hidden');
      }
    }

    const weeklyRetryRow = this.el.weeklyRetryRow;
    const nextWeeklyRetry = this.el.nextWeeklyRetry;
    if (weeklyRetryRow && nextWeeklyRetry) {
      if (data.nextWeeklyRetryTime) {
        weeklyRetryRow.classList.remove('hidden');
        nextWeeklyRetry.textContent = new Date(data.nextWeeklyRetryTime).toLocaleString(
          'zh-TW',
          DATE_OPTIONS
        );
      } else {
        weeklyRetryRow.classList.add('hidden');
      }
    }

    const siteChangeRow = this.el.siteChangeRow;
    if (siteChangeRow) {
      siteChangeRow.classList.toggle('hidden', !data.siteChanged);
    }

    const needsPermissions = !!(data.needsCookiePermission || data.needsSitePermission);
    if (this.el.permissionBanner) {
      this.el.permissionBanner.classList.toggle('hidden', !needsPermissions);
      if (this.el.permissionMessage) {
        this.el.permissionMessage.textContent = needsPermissions
          ? data.message || t('permissionRequired', '需要授予權限才能使用完整功能')
          : '';
      }
      if (this.el.grantPermissions) {
        this.el.grantPermissions.textContent = data.needsSitePermission
          ? t('btnGrantSitePermission', '授予站點權限')
          : t('btnGrantCookies', '授予 Cookie 權限');
      }
    }
  }

  updateBackupInfoUI(info) {
    if (!this.el.backupInfo) return;
    if (info && info.available && info.createdAt) {
      this.el.backupInfo.textContent = t(
        'backupInfoAt',
        '上次自動備份：$1',
        new Date(info.createdAt).toLocaleString('zh-TW', DATE_OPTIONS)
      );
      if (this.el.restoreBackup) this.el.restoreBackup.disabled = false;
    } else {
      this.el.backupInfo.textContent = t('backupInfoNone', '尚無自動備份');
      if (this.el.restoreBackup) this.el.restoreBackup.disabled = true;
    }
  }

  updateStatsUI(stats) {
    this.el.statStreak.textContent = String(stats.streak ?? 0);
    this.el.statMonth.textContent = String(stats.thisMonth ?? 0);
    this.el.statTotal.textContent = String(stats.totalDays ?? 0);
  }

  updateSettingsUI(settings) {
    const s = { ...DEFAULT_SETTINGS, ...(settings || {}) };
    this.el.autoSignin.checked = !!s.autoSignIn;
    this.el.signinTime.value = s.signInTime;
    this.el.useTaipeiTime.checked = !!s.useTaipeiTime;
    this.el.notifications.checked = !!s.notifications;
    this.el.reminderEnabled.checked = !!s.reminderEnabled;
    this.el.reminderTime.value = s.reminderTime;
    this.el.theme.value = s.theme;
    this.el.retryOnFailure.checked = !!s.retryOnFailure;
    this.el.retryInterval.value = String(s.retryIntervalMinutes);
    this.el.retryMaxAttempts.value = String(s.retryMaxAttempts);
    this.el.retryBackoff.checked = !!s.retryBackoff;
    this.el.retryCutoffEnabled.checked = !!s.retryCutoffEnabled;
    this.el.retryCutoffTime.value = s.retryCutoffTime;
    this.el.randomDelay.value = String(s.randomDelayMinutes);
    this.el.weeklyEnabled.checked = !!s.weeklyTaskEnabled;
    this.el.weeklyTaskId.value = String(s.weeklyTaskId);
    this.el.weeklyTaskTime.value = s.weeklyTaskTime;
    this.el.quietHoursEnabled.checked = !!s.quietHoursEnabled;
    this.el.quietHoursStart.value = s.quietHoursStart;
    this.el.quietHoursEnd.value = s.quietHoursEnd;
    this.el.logRetentionCount.value = String(s.logRetentionCount);
    this.el.historyRetentionDays.value = String(s.historyRetentionDays);
    this.el.autoBackupEnabled.checked = !!s.autoBackupEnabled;
    this.el.siteChangeGuardEnabled.checked = !!s.siteChangeGuardEnabled;
    this.el.contentScript.checked = !!s.contentScriptSignIn;
    this.el.contentScriptScope.value = s.contentScriptScope;
    this.applyTheme(s.theme);
  }

  updateLogsUI(logs) {
    this._logs = Array.isArray(logs) ? logs : [];
    this.renderLogs();
  }

  renderLogs() {
    const container = this.el.logsContainer;
    container.textContent = '';
    if (this._logs.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'log-item';
      empty.textContent = t('noLogs', '暫無日誌記錄');
      container.appendChild(empty);
      return;
    }
    const filtered = this._logs.filter((log) => {
      const isError = log.success === false;
      if (this._logFilter === 'success' && isError) return false;
      if (this._logFilter === 'error' && !isError) return false;
      if (
        this._logQuery &&
        !String(log.message ?? '')
          .toLowerCase()
          .includes(this._logQuery)
      ) {
        return false;
      }
      return true;
    });
    if (filtered.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'log-item';
      empty.textContent = t('noMatchingLogs', '沒有符合篩選條件的日誌');
      container.appendChild(empty);
      return;
    }
    const timeOptions = { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' };
    for (const log of filtered) {
      const item = document.createElement('div');
      item.className = log.success === false ? 'log-item log-item-error' : 'log-item';
      const time = document.createElement('span');
      time.className = 'log-time';
      time.textContent = new Date(log.timestamp).toLocaleString('zh-TW', timeOptions);
      item.appendChild(time);
      item.appendChild(document.createTextNode(` ${String(log.message ?? '')}`));
      container.appendChild(item);
    }
  }

  appendSpinner(btn) {
    const spinner = document.createElement('span');
    spinner.className = 'loading';
    spinner.setAttribute('aria-hidden', 'true');
    btn.appendChild(spinner);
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
    setTimeout(() => {
      el.style.animation = 'slideUp 0.3s ease';
      setTimeout(() => el.remove(), 300);
    }, 3000);
  }

  sendMessage(msg) {
    if (globalThis.browser?.runtime?.id) {
      return globalThis.browser.runtime
        .sendMessage(msg)
        .catch((error) => ({ error: error?.message || String(error) }));
    }
    return new Promise((resolve) => {
      try {
        const maybe = ext.runtime.sendMessage(msg, (res) => {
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

  async getLogs() {
    const res = await this.sendMessage({ action: 'getLogs' });
    return Array.isArray(res) ? res : [];
  }
}

document.addEventListener('DOMContentLoaded', () => new APKTwPopup());
