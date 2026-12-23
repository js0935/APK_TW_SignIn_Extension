(function () {
  'use strict';

  if (window.__apkTwSignerContentLoaded) return;
  window.__apkTwSignerContentLoaded = true;

  const ext = globalThis.browser ?? globalThis.chrome;
  const PREFIX = '[APK.TW]';
  // The actual sign-in plugin page is left to the user's own interaction.
  if (window.location.href.includes('plugin.php') && window.location.href.includes('dsu_amupper')) {
    return;
  }

  async function shouldRunOnThisPage() {
    try {
      const stored = await ext.storage.sync.get({ contentScriptScope: 'all' });
      if (stored.contentScriptScope === 'forum') {
        return /\/forum\.php$/i.test(window.location.pathname);
      }
    } catch {
      /* fall back to running on every APK.TW page */
    }
    return true;
  }

  function showToast(message, isError) {
    try {
      const el = document.createElement('div');
      el.textContent = message;
      el.style.cssText =
        'position:fixed;top:60px;right:16px;background:' +
        (isError ? '#c62828' : '#4CAF50') +
        ';color:#fff;' +
        'padding:10px 18px;border-radius:8px;font-size:14px;z-index:99999;' +
        'box-shadow:0 4px 12px rgba(0,0,0,.2);animation:fadeInOut 4s ease';
      (document.body || document.documentElement).appendChild(el);
      setTimeout(() => el.remove(), 4000);
    } catch {
      /* ignore */
    }
  }

  async function requestSignIn() {
    try {
      // All network/cookie work happens in the background service worker.
      const res = await ext.runtime.sendMessage({ action: 'contentScriptAutoSignIn' });
      if (!res || !res.attempted) return;
      if (res.success) {
        showToast(res.alreadySigned ? 'APK.TW：今日已簽到' : 'APK.TW：簽到成功', false);
      } else {
        console.log(`${PREFIX} 內容腳本簽到失敗: ${res.error || '未知錯誤'}`);
      }
    } catch (error) {
      // Extension context invalidated or service worker unavailable; stay silent.
      console.log(`${PREFIX} 無法聯繫背景服務: ${error.message}`);
    }
  }

  function injectKeyframes() {
    try {
      if (document.getElementById('apk-tw-signer-style')) return;
      const style = document.createElement('style');
      style.id = 'apk-tw-signer-style';
      style.textContent =
        '@keyframes fadeInOut{0%{opacity:0;transform:translateY(-10px)}15%{opacity:1;transform:translateY(0)}85%{opacity:1;transform:translateY(0)}100%{opacity:0;transform:translateY(-10px)}}';
      (document.head || document.documentElement).appendChild(style);
    } catch {
      /* ignore */
    }
  }

  async function start() {
    if (!(await shouldRunOnThisPage())) return;
    injectKeyframes();
    requestSignIn();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start, { once: true });
  } else {
    start();
  }
})();
