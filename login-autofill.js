// Page-resident helper for the "auto login" flow.
// It only acts while the background has armed a login attempt, and keeps working
// even when the MV3 service worker is suspended while the user solves Turnstile.
(function () {
  'use strict';

  if (globalThis.__apkTwLoginAutofillLoaded) return;
  globalThis.__apkTwLoginAutofillLoaded = true;

  const ext = globalThis.browser ?? globalThis.chrome;
  const PREFIX = '[APK.TW]';
  const MAX_SUBMITS = 3;
  const TICK_MS = 300;
  const WATCH_LIMIT_MS = 15 * 60 * 1000;

  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  function send(message) {
    try {
      return Promise.resolve(ext.runtime.sendMessage(message)).catch(() => null);
    } catch {
      return Promise.resolve(null);
    }
  }

  function report(event, message, detail) {
    return send({ action: 'reportAutoLoginState', event, message, detail: detail || null });
  }

  function findForm() {
    return (
      document.querySelector('form[name="login"]') ||
      document.querySelector('form[id^="loginform_"]') ||
      document.querySelector('form[action*="loginsubmit=yes"]')
    );
  }

  function setValue(el, value) {
    if (!el) return;
    try {
      const proto =
        el instanceof globalThis.HTMLTextAreaElement
          ? globalThis.HTMLTextAreaElement.prototype
          : globalThis.HTMLInputElement.prototype;
      const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
      if (setter) setter.call(el, value);
      else el.value = value;
      el.dispatchEvent(new globalThis.Event('input', { bubbles: true }));
      el.dispatchEvent(new globalThis.Event('change', { bubbles: true }));
    } catch {
      try {
        el.value = value;
      } catch {
        /* ignore */
      }
    }
  }

  function isVisible(el) {
    if (!el) return false;
    try {
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return false;
      const style = globalThis.getComputedStyle(el);
      return style.display !== 'none' && style.visibility !== 'hidden';
    } catch {
      return false;
    }
  }

  function ensureCheckbox(form) {
    const checkbox = form.querySelector('input[name="cookietime"]');
    if (!checkbox) return { found: false, checked: false };
    if (!checkbox.checked) {
      try {
        checkbox.click();
      } catch {
        /* ignore */
      }
    }
    if (!checkbox.checked) {
      checkbox.checked = true;
      checkbox.dispatchEvent(new globalThis.Event('input', { bubbles: true }));
      checkbox.dispatchEvent(new globalThis.Event('change', { bubbles: true }));
    }
    return { found: true, checked: !!checkbox.checked };
  }

  function fillForm(form, credentials) {
    const userInput = form.querySelector('input[name="username"]');
    const passInput = form.querySelector('input[name="password"]');
    if (userInput && userInput.value !== credentials.username) {
      setValue(userInput, credentials.username);
    }
    if (passInput && passInput.value !== credentials.password) {
      setValue(passInput, credentials.password);
    }
    const question = form.querySelector('select[name="questionid"]');
    const questionId = String(credentials.questionId || '0');
    if (question && question.value !== questionId) {
      question.value = questionId;
      question.dispatchEvent(new globalThis.Event('change', { bubbles: true }));
    }
    const answerInput = form.querySelector('input[name="answer"]');
    if (answerInput && questionId !== '0' && credentials.answer) {
      if (answerInput.value !== credentials.answer) setValue(answerInput, credentials.answer);
    }
  }

  function turnstileToken(form) {
    const inForm = form.querySelector('input[name="cf-turnstile-response"]');
    if (inForm && inForm.value) return inForm.value;
    const anywhere = document.querySelector('input[name="cf-turnstile-response"]');
    return anywhere && anywhere.value ? anywhere.value : '';
  }

  function hasTurnstile(form) {
    return !!(
      form.querySelector('input[name="cf-turnstile-response"]') ||
      document.querySelector('.cf-turnstile, .cf-turnstile_box, iframe[src*="challenges.cloudflare.com"]')
    );
  }

  async function waitForArmed(timeoutMs = 30000) {
    const deadline = Date.now() + timeoutMs;
    for (;;) {
      const armed = await send({ action: 'getAutoLoginArmedState' });
      if (armed && armed.armed && armed.credentials) {
        if (armed.credentials.username && armed.credentials.password) return armed;
        return null;
      }
      if (Date.now() > deadline) return null;
      await sleep(500);
    }
  }

  function turnstileFailure() {
    const msgEl = document.querySelector('[id^="cf_turnstile_"][id$="_msg"]');
    const text = msgEl && isVisible(msgEl) ? (msgEl.textContent || '').trim() : '';
    const failedFlag = globalThis.__cfTurnstileFail === 1 || globalThis.__cfTurnstileFail === true;
    return { failed: !!text || failedFlag, text, msgEl };
  }

  async function run() {
    const armed = await waitForArmed();
    if (!armed) return;

    const expiresAt = Number(armed.expiresAt || 0) || Date.now() + WATCH_LIMIT_MS;
    if (Date.now() > expiresAt) {
      await report('expired', '自動登入狀態已過期');
      return;
    }

    let submitCount = Number(armed.submitCount || 0);
    if (submitCount >= MAX_SUBMITS) {
      await report('stopped', '已達自動送出上限，停止自動登入', { submitCount });
      return;
    }

    await report('start', '登入頁 helper 已啟動', {
      url: globalThis.location.href,
      submitCount
    });

    let lastStateKey = '';
    let lastRetryAt = 0;
    let retryCount = 0;
    while (Date.now() < expiresAt) {
      const form = findForm();
      if (!form) {
        await sleep(TICK_MS);
        continue;
      }

      fillForm(form, armed.credentials);
      const checkbox = ensureCheckbox(form);
      const token = turnstileToken(form);
      const turnstile = hasTurnstile(form);
      const seccode = form.querySelector('input[name="seccodeverify"]');
      const seccodeNeeded = !!(seccode && isVisible(seccode) && !seccode.value.trim());
      const failure = turnstile && !token ? turnstileFailure() : { failed: false, text: '', msgEl: null };

      const stateKey = [
        `checkbox=${checkbox.checked}`,
        `checkboxFound=${checkbox.found}`,
        `turnstile=${turnstile}`,
        `token=${!!token}`,
        `seccode=${seccodeNeeded}`,
        `tsFailed=${failure.failed}`
      ].join(' ');
      if (stateKey !== lastStateKey) {
        lastStateKey = stateKey;
        await report('state', `登入表單狀態: ${stateKey}`, {
          url: globalThis.location.href,
          checkboxFound: checkbox.found,
          checkboxChecked: checkbox.checked,
          hasTurnstile: turnstile,
          tokenReady: !!token,
          seccodeNeeded,
          turnstileFailed: failure.failed,
          turnstileMessage: failure.text.slice(0, 200)
        });
        if (failure.failed) {
          await report(
            'turnstile_failed',
            `Cloudflare 驗證框載入失敗: ${failure.text || 'cf-turnstile 未載入'}`,
            {
              url: globalThis.location.href,
              turnstileMessage: failure.text.slice(0, 200),
              retryCount
            }
          );
        }
      }

      if (failure.failed && failure.msgEl) {
        const retryLink = failure.msgEl.querySelector('a');
        if (retryLink && retryCount < 3 && Date.now() - lastRetryAt > 15000) {
          lastRetryAt = Date.now();
          retryCount += 1;
          await report('turnstile_retry', '嘗試重新載入 Cloudflare 驗證框', { retryCount });
          try {
            retryLink.click();
          } catch {
            /* ignore */
          }
        }
      }

      if (seccodeNeeded || (turnstile && !token)) {
        await sleep(TICK_MS);
        continue;
      }

      if (form.dataset.apkTwLoginSubmitted === '1') return;
      form.dataset.apkTwLoginSubmitted = '1';

      const permission = await report('submitted', '自動點擊登入按鈕', {
        checkboxChecked: ensureCheckbox(form).checked,
        tokenReady: !!token,
        seccodeNeeded
      });
      submitCount += 1;
      if (permission && permission.allow === false) {
        await report('stopped', '已達自動送出上限，停止自動登入', { submitCount });
        return;
      }

      ensureCheckbox(form);
      const button = form.querySelector(
        'button[name="loginsubmit"], button[type="submit"], input[type="submit"]'
      );
      try {
        if (button) button.click();
        else if (form.requestSubmit) form.requestSubmit();
        else form.submit();
      } catch (error) {
        await report('error', '點擊登入按鈕失敗', { error: error.message });
      }

      await sleep(1500);
      await report('after-submit', '已送出登入表單，等待頁面回應', {
        url: globalThis.location.href,
        submitCount
      });
      return;
    }

    await report('expired', '自動登入等待逾時');
  }

  function start() {
    run().catch((error) => {
      console.log(`${PREFIX} auto login helper failed: ${error.message}`);
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start, { once: true });
  } else {
    start();
  }
})();
