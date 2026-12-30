// Pure response/page parsing helpers for APK.TW (Discuz!) — no chrome.* dependencies.
// All classification is structured and defensive: explicit error/login phrases are
// checked before success phrases, and generic words are only used as a last resort.

export function stripHtml(html) {
  return String(html ?? '')
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#0*39;/gi, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

function removeScriptsAndStyles(html) {
  return String(html ?? '')
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ');
}

/**
 * Extracts the human-readable message from an AJAX response.
 * Supports plain text, JSON objects (Discuz ajaxreturn / message / msg / info)
 * and XML/CDATA responses.
 */
export function extractResponseText(rawText) {
  const raw = String(rawText ?? '').trim();
  if (!raw) return '';

  if (raw.startsWith('{') || raw.startsWith('[')) {
    try {
      const json = JSON.parse(raw);
      const strings = [];
      const visit = (value, depth = 0) => {
        if (depth > 4 || value === null || value === undefined) return;
        if (typeof value === 'string') {
          strings.push(value);
          return;
        }
        if (Array.isArray(value)) {
          value.forEach((item) => visit(item, depth + 1));
          return;
        }
        if (typeof value === 'object') {
          for (const key of [
            'message',
            'msg',
            'info',
            'showmsg',
            'error',
            'success',
            'content',
            'ajaxreturn'
          ]) {
            if (key in value) visit(value[key], depth + 1);
          }
        }
      };
      visit(json);
      if (strings.length) return stripHtml(strings.join(' '));
    } catch {
      /* not valid JSON, fall through */
    }
  }

  const cdata = [...raw.matchAll(/<!\[CDATA\[([\s\S]*?)\]\]>/g)].map((match) => match[1]);
  if (cdata.length) return stripHtml(cdata.join(' '));

  return stripHtml(raw);
}

export function extractFormhash(html) {
  const raw = String(html ?? '');
  const patterns = [
    /formhash=([a-f0-9]{6,})/i,
    /name=["']formhash["'][^>]*value=["']([a-f0-9]{6,})["']/i,
    /value=["']([a-f0-9]{6,})["'][^>]*name=["']formhash["']/i
  ];
  for (const pattern of patterns) {
    const match = raw.match(pattern);
    if (match) return match[1];
  }
  return '';
}

const SIGN_IN_ERROR_RULES = [
  {
    code: 'not_logged_in',
    patterns: [
      /請先登入/,
      /請先登錄/,
      /請重新登入/,
      /需要先登錄/,
      /尚未登錄/,
      /尚未登入/,
      /未登入/,
      /登錄/,
      /login required/i
    ]
  },
  {
    code: 'captcha',
    patterns: [/驗證碼/, /驗證失敗/, /驗證錯誤/, /校驗失敗/, /security code/i, /\bcaptcha\b/i]
  },
  {
    code: 'security_question',
    patterns: [/安全提問/, /安全問答/, /security question/i]
  },
  {
    code: 'rate_limited',
    patterns: [/請勿重複/, /操作太頻繁/, /過於頻繁/, /簽到太快/, /間隔時間/, /too many requests/i]
  },
  {
    code: 'server_error',
    patterns: [
      /系統錯誤/,
      /系統繁忙/,
      /系統忙碌/,
      /伺服器/,
      /資料庫/,
      /內部錯誤/,
      /維護中/,
      /服務不可用/,
      /稍後再試/,
      /service unavailable/i,
      /\b50[0234]\b/
    ]
  },
  {
    code: 'forbidden',
    patterns: [/非法/, /禁止/, /權限不足/, /沒有權限/, /denied/i, /expired/i, /過期/]
  },
  {
    code: 'error',
    patterns: [/失敗/, /錯誤/, /無效/, /未成功/, /沒有成功/, /未能/, /無法/]
  }
];
const SIGN_IN_SUCCESS = [/簽到成功/, /簽到完成/, /成功簽到/];
const SIGN_IN_ALREADY = [/已簽到/, /已經簽到/, /今日已簽/, /今天已簽/, /重複簽到/];
const SIGN_IN_ALREADY_EXPLICIT = [/已簽到/, /已經簽到/, /今日已簽/, /今天已簽/];

/**
 * Classifies a failed sign-in response into an actionable error code.
 * Returns { code, message } where code is one of:
 * not_logged_in | captcha | security_question | rate_limited | server_error | forbidden | error | unknown.
 */
export function classifySignInErrorText(rawText) {
  const text = extractResponseText(rawText);
  const message = text.slice(0, 160);
  for (const rule of SIGN_IN_ERROR_RULES) {
    if (rule.patterns.some((pattern) => pattern.test(text))) return { code: rule.code, message };
  }
  return { code: 'unknown', message };
}

/**
 * Classifies the response of the sign-in request (plugin.php?id=dsu_amupper:pper...).
 * Returns { status: 'success' | 'signed' | 'error' | 'unknown', code, message }.
 */
export function classifySignInResponse(rawText) {
  const text = extractResponseText(rawText);
  const message = text.slice(0, 160);
  const test = (patterns) => patterns.some((pattern) => pattern.test(text));

  // Explicit "already signed" phrases win over generic duplicate/rate-limit wording.
  if (test(SIGN_IN_ALREADY_EXPLICIT)) return { status: 'signed', code: 'already_signed', message };
  const errorRule = SIGN_IN_ERROR_RULES.find((rule) => rule.patterns.some((pattern) => pattern.test(text)));
  if (errorRule) {
    return { status: 'error', code: errorRule.code, message };
  }
  if (test(SIGN_IN_ALREADY)) return { status: 'signed', code: 'already_signed', message };
  if (test(SIGN_IN_SUCCESS)) return { status: 'success', code: 'success', message };
  if (/\b(succ|success|successfully)\b/i.test(text)) {
    return { status: 'success', code: 'success', message };
  }
  if (/\balready\b/i.test(text)) return { status: 'signed', code: 'already_signed', message };
  return { status: 'unknown', code: 'unknown', message };
}

/**
 * Extracts candidate Discuz! task IDs from a task list or task page HTML.
 * Returns unique numeric IDs in page order (max 20).
 */
export function extractWeeklyTaskIds(html) {
  const raw = String(html ?? '');
  const patterns = [
    /home\.php\?mod=task(?:&amp;|&)[^"'<>\s]*?id=(\d+)/gi,
    /mod=task(?:&amp;|&)[^"'<>\s]*?do=(?:view|apply|draw)[^"'<>\s]*?id=(\d+)/gi,
    /do=(?:view|apply|draw)(?:&amp;|&)[^"'<>\s]*?id=(\d+)/gi,
    /id=(\d+)(?:&amp;|&)[^"'<>\s]*?do=(?:view|apply|draw)/gi
  ];
  const ids = [];
  for (const pattern of patterns) {
    for (const match of raw.matchAll(pattern)) {
      const id = String(match[1] || '').trim();
      if (/^\d{1,6}$/.test(id) && !ids.includes(id)) ids.push(id);
    }
  }
  return ids.slice(0, 20);
}

function hasTaskActionLink(html, taskId) {
  const escaped = String(taskId).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const amp = '(?:&amp;|&)';
  const patterns = [
    new RegExp(`mod=task${amp}[^"'<>\\s]*do=(?:apply|draw)[^"'<>\\s]*${amp}id=${escaped}(?!\\d)`, 'i'),
    new RegExp(`mod=task${amp}[^"'<>\\s]*id=${escaped}(?!\\d)[^"'<>\\s]*${amp}do=(?:apply|draw)`, 'i'),
    new RegExp(`do=(?:apply|draw)${amp}id=${escaped}(?!\\d)`, 'i'),
    // Some Discuz! themes render the action link without repeating the task id
    // on the single-task view page (e.g. do=apply&formhash=...).
    new RegExp(`mod=task${amp}[^"'<>\\s]*do=(?:apply|draw)(?![^"'<>\\s]*${amp}id=\\d)`, 'i'),
    new RegExp(`(?:\\?|${amp})do=(?:apply|draw)(?![^"'<>\\s]*${amp}id=\\d)`, 'i')
  ];
  return patterns.some((pattern) => pattern.test(html));
}

const WEEKLY_LOGIN_REQUIRED = [/需要先登錄/, /請先登錄/, /請先登入/, /尚未登錄/, /請重新登入/];
const WEEKLY_CLAIMED = [
  /已領取/,
  /任務完成/,
  /任務[^。；;]{0,20}已完成/,
  /已經完成/,
  /已經領取/,
  /已獲得/,
  /已領過/
];

/**
 * Classifies home.php?mod=task&do=view&id=N.
 * Returns { status: 'available' | 'claimed' | 'login_required' | 'unknown', message }.
 */
export function classifyWeeklyTaskView(html, taskId = '7') {
  const raw = String(html ?? '');
  const text = stripHtml(raw);
  const message = text.slice(0, 160);
  const test = (patterns) => patterns.some((pattern) => pattern.test(text));

  if (test(WEEKLY_LOGIN_REQUIRED)) return { status: 'login_required', message };
  // An apply/draw action link is the strongest signal that the task is still claimable.
  if (hasTaskActionLink(removeScriptsAndStyles(raw), taskId)) {
    return { status: 'available', message };
  }
  if (test(WEEKLY_CLAIMED)) return { status: 'claimed', message };
  return { status: 'unknown', message };
}

const WEEKLY_ACTION_ALREADY = [/已經領取/, /已領取/, /已經完成/, /已完成/, /重複領取/, /已領過/];
const WEEKLY_ACTION_ERROR = [
  /尚未申請/,
  /沒有申請/,
  /未申請/,
  /未完成/,
  /對不起/,
  /失敗/,
  /錯誤/,
  /無效/,
  /不存在/,
  /不能重複/
];
const WEEKLY_ACTION_SUCCESS = [/領取成功/, /成功領取/, /恭喜/, /獲得/, /獎勵/, /積分/];

/**
 * Classifies the response of do=apply / do=draw.
 * Returns { status: 'success' | 'already' | 'login_required' | 'error' | 'unknown', message }.
 */
export function classifyWeeklyActionResult(rawText) {
  const text = extractResponseText(rawText);
  const message = text.slice(0, 160);
  const test = (patterns) => patterns.some((pattern) => pattern.test(text));

  if (test(WEEKLY_LOGIN_REQUIRED)) return { status: 'login_required', message };
  if (test(WEEKLY_ACTION_ALREADY)) return { status: 'already', message };
  if (test(WEEKLY_ACTION_ERROR)) return { status: 'error', message };
  if (test(WEEKLY_ACTION_SUCCESS)) return { status: 'success', message };
  if (/\b(succ|success|successfully)\b/i.test(text)) return { status: 'success', message };
  return { status: 'unknown', message };
}

function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function matchesSelector(html, selector) {
  const value = String(selector ?? '').trim();
  if (!value) return false;
  const idMatch = value.match(/^#([\w-]+)$/);
  if (idMatch) {
    return new RegExp(`id=["']${escapeRegExp(idMatch[1])}["']`, 'i').test(html);
  }
  const classMatch = value.match(/^([a-z][\w-]*)?\.([\w-]+)$/i);
  if (classMatch) {
    const tag = classMatch[1];
    const cls = escapeRegExp(classMatch[2]);
    if (tag) {
      return new RegExp(`<${tag}\\b[^>]*class=["'][^"']*\\b${cls}\\b`, 'i').test(html);
    }
    return new RegExp(`class=["'][^"']*\\b${cls}\\b`, 'i').test(html);
  }
  return false;
}

const SIGNED_PAGE_PATTERNS = [
  /已簽到/,
  /已經簽到/,
  /今日已簽/,
  /今天已簽/,
  /簽到成功/,
  /簽到完成/,
  /已签到/,
  /已经签到/,
  /今日已签/,
  /今天已签/
];
const SIGNED_BUTTON_ATTR_PATTERN =
  /\bdisabled\b|aria-disabled=["']true["']|display\s*:\s*none|visibility\s*:\s*hidden|\bhidden\b/i;

function getButtonTagPatterns(selector, isDefault) {
  const patterns = [];
  const value = String(selector ?? '').trim();
  const idMatch = value.match(/^#([\w-]+)$/);
  if (idMatch) {
    patterns.push(new RegExp(`<[a-z][\\w-]*\\b[^>]*\\bid=["']${escapeRegExp(idMatch[1])}["'][^>]*>`, 'gi'));
  } else {
    const classMatch = value.match(/^([a-z][\w-]*)?\.([\w-]+)$/i);
    if (classMatch) {
      const tag = classMatch[1] ? escapeRegExp(classMatch[1]) : '[a-z][\\w-]*';
      const cls = escapeRegExp(classMatch[2]);
      patterns.push(new RegExp(`<${tag}\\b[^>]*\\bclass=["'][^"']*\\b${cls}\\b[^"']*["'][^>]*>`, 'gi'));
    }
  }
  if (isDefault) {
    patterns.push(/<a\b[^>]*\bclass=["'][^"']*\bamupper\b[^"']*["'][^>]*>/gi);
  }
  return patterns;
}

function inspectSignInButton(html, selector, isDefault) {
  for (const pattern of getButtonTagPatterns(selector, isDefault)) {
    for (const match of html.matchAll(pattern)) {
      const tag = match[0];
      if (SIGNED_BUTTON_ATTR_PATTERN.test(tag)) return 'signed';
      const after = html.slice(match.index + tag.length, match.index + tag.length + 260);
      const snippet = after.split(/<\/a>|<\/button>|<\/div>|<\/span>/i)[0] || '';
      const text = stripHtml(snippet);
      if (SIGNED_PAGE_PATTERNS.some((item) => item.test(text))) return 'signed';
      if (/簽到|签到/.test(text)) return 'not_signed';
    }
  }
  return null;
}

/**
 * Best-effort non-destructive probe of forum.php HTML to tell whether the
 * sign-in button is still present. Returns 'signed' | 'not_signed' | 'unknown'.
 */
export function probeSignInHtml(html, selector = '#my_amupper') {
  const raw = String(html ?? '');
  if (!raw || raw.length < 50) return 'unknown';
  const noScripts = removeScriptsAndStyles(raw);
  const isDefault = !selector || selector === '#my_amupper';
  if (/(?:member\.php\?mod=logging(?:&amp;|&)action=login|id=["']loginform["'])/i.test(noScripts)) {
    return 'unknown';
  }

  const pageText = stripHtml(noScripts);
  if (SIGNED_PAGE_PATTERNS.some((item) => item.test(pageText))) return 'signed';

  const hasSignInButton =
    matchesSelector(noScripts, selector) ||
    (isDefault && /<a\b[^>]*\bclass=["'][^"']*\bamupper\b/i.test(noScripts));
  if (hasSignInButton) {
    const inspection = inspectSignInButton(noScripts, selector, isDefault);
    if (inspection === 'signed') return 'signed';
    return 'not_signed';
  }
  if (extractFormhash(noScripts)) {
    // Logged-in forum page without the sign-in button: likely already signed.
    return 'signed';
  }
  return 'unknown';
}
