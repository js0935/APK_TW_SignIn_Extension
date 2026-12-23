// Pure helpers to sanitize raw HTML / JSON / HAR / text captures into safe test fixtures.
// Unlike redactText(), this keeps URL paths and non-sensitive query parameters so the
// parser can still be tested against realistic page structures.

const SENSITIVE_KEY_PATTERN =
  /(cookie|set-cookie|authorization|formhash|saltkey|password|passwd|secret|token|session|email|username|^uid$|^auth$|csrf)/i;

const SENSITIVE_HEADER_PATTERN =
  /^(cookie|set-cookie|authorization|proxy-authorization|user-agent|x-csrf-token|x-requested-with)$/i;

const SENSITIVE_INPUT_NAMES = new Set([
  'formhash',
  'auth',
  'saltkey',
  'token',
  'uid',
  'hash',
  'csrf',
  'seccodehash',
  'seccodemodid'
]);

function sanitizeText(text) {
  let value = String(text ?? '');
  value = value
    .replace(
      /(["']?(?:formhash|auth|token|saltkey|password|passwd|pwd|email|session|secret|uid|sid|hash|key|code|csrf)["']?\s*[:=]\s*["'])([^"']*)(["'])/gi,
      '$1REDACTED$3'
    )
    .replace(
      /(^|[?&;\s])([A-Za-z0-9_]*(?:formhash|auth|token|saltkey|password|passwd|pwd|email|session|secret|uid|sid|hash|key|code|csrf))\s*=\s*([^&;\s"']+)/gi,
      '$1$2=REDACTED'
    )
    .replace(/\b(cookie|set-cookie)\s*:\s*[^\r\n]+/gi, '$1: REDACTED')
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[redacted-email]')
    .replace(/\b[a-f0-9]{16,}\b/gi, 'REDACTED')
    .replace(/(https?:\/\/)[^/\s@]+@/gi, '$1REDACTED@');
  return value;
}

function sanitizeHtml(html) {
  let value = String(html ?? '');
  // Keep <script> tags (structure) but remove inline script bodies, which often contain tokens.
  value = value.replace(/(<script\b[^>]*>)([\s\S]*?)(<\/script>)/gi, (match, open, body, close) =>
    open.match(/\bsrc\s*=/i) ? match : `${open}/* redacted */${close}`
  );
  // Redact values of sensitive hidden inputs regardless of attribute order.
  value = value.replace(/<input\b[^>]*>/gi, (tag) => {
    const nameMatch = tag.match(/\bname\s*=\s*["']([^"']+)["']/i);
    if (!nameMatch || !SENSITIVE_INPUT_NAMES.has(nameMatch[1].toLowerCase())) return tag;
    return tag.replace(/\bvalue\s*=\s*(["'])[^"']*\1/i, 'value="REDACTED"');
  });
  return sanitizeText(value);
}

function sanitizeJsonValue(value, keyName = '') {
  if (value === null || value === undefined) return value;
  if (typeof value === 'string') {
    if (SENSITIVE_KEY_PATTERN.test(keyName)) return 'REDACTED';
    return sanitizeText(value);
  }
  if (typeof value === 'number' || typeof value === 'boolean') return value;
  if (Array.isArray(value)) return value.map((item) => sanitizeJsonValue(item));
  if (typeof value !== 'object') return value;

  const result = {};
  // HAR headers are [{ name: 'Cookie', value: '...' }].
  if (
    typeof value.name === 'string' &&
    SENSITIVE_HEADER_PATTERN.test(value.name.trim()) &&
    'value' in value
  ) {
    for (const [key, child] of Object.entries(value)) {
      result[key] = key === 'value' ? 'REDACTED' : sanitizeJsonValue(child, key);
    }
    return result;
  }
  for (const [key, child] of Object.entries(value)) {
    if (SENSITIVE_KEY_PATTERN.test(key)) {
      result[key] = 'REDACTED';
    } else if (key.toLowerCase() === 'useragent' || key.toLowerCase() === 'user-agent') {
      result[key] = 'REDACTED';
    } else {
      result[key] = sanitizeJsonValue(child, key);
    }
  }
  return result;
}

/**
 * Sanitizes a raw capture. Auto-detects JSON, HTML or plain text unless contentType is given.
 * @param {string} text raw fixture text
 * @param {{ contentType?: 'html' | 'json' | 'text' | 'auto' }} [options]
 * @returns {string}
 */
export function sanitizeFixtureText(text, { contentType = 'auto' } = {}) {
  const raw = String(text ?? '');
  let kind = contentType;
  if (kind === 'auto') {
    const trimmed = raw.trim();
    if (trimmed.startsWith('{') || trimmed.startsWith('[')) kind = 'json';
    else if (/<(?:!doctype|html|body|form|input|div|a\b)/i.test(raw)) kind = 'html';
    else kind = 'text';
  }
  if (kind === 'json') {
    try {
      const parsed = JSON.parse(raw);
      return JSON.stringify(sanitizeJsonValue(parsed), null, 2);
    } catch {
      return sanitizeText(raw);
    }
  }
  if (kind === 'html') return sanitizeHtml(raw);
  return sanitizeText(raw);
}
