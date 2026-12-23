// Pure helpers to redact sensitive data and build a shareable (de-identified) diagnostics bundle.

const SENSITIVE_KEYS = new Set([
  'useragent',
  'username',
  'user',
  'uid',
  'email',
  'cookie',
  'cookies',
  'auth',
  'token',
  'formhash',
  'password',
  'passwd',
  'pwd',
  'secret',
  'session',
  'sessionid',
  'authorization'
]);

const SENSITIVE_KEY_PATTERN =
  /(cookie|formhash|password|passwd|secret|token|session|authorization|email|username|^auth$|^uid$)/i;

const SAFE_DIAGNOSTIC_KEYS = new Set([
  'notLoggedIn',
  'cookiePermissionGranted',
  'sitePermissionGranted',
  'needsCookiePermission',
  'needsSitePermission'
]);

/**
 * Removes credentials, e-mails, long hex tokens and URL query strings from text.
 */
export function redactText(text, maxLength = 500) {
  let value = String(text ?? '');
  value = value
    .replace(
      /\b(formhash|cookie|token|auth|password|passwd|pwd|email|session|secret|uid)=([^\s&"']+)/gi,
      '$1=[redacted]'
    )
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[redacted-email]')
    .replace(/\b[a-f0-9]{16,}\b/gi, '[redacted]')
    .replace(/(https?:\/\/[^\s?#"']+)\?[^\s"']*/gi, '$1?[redacted]');
  const limit = Number(maxLength);
  if (Number.isFinite(limit) && limit > 0 && value.length > limit) {
    value = `${value.slice(0, limit)}...`;
  }
  return value;
}

/**
 * Recursively sanitizes a diagnostic value for sharing. Sensitive keys and the
 * raw `userAgent` are dropped; strings are passed through `redactText`.
 */
export function sanitizeDiagnosticValue(value, depth = 0, seen = new WeakSet()) {
  if (value === null || value === undefined) return value;
  const type = typeof value;
  if (type === 'string') return redactText(value, 1000);
  if (type === 'number' || type === 'boolean') return value;
  if (type !== 'object') return undefined;
  if (depth >= 6) return '[truncated]';
  if (seen.has(value)) return '[circular]';
  seen.add(value);

  if (Array.isArray(value)) {
    const list = value.slice(0, 500).map((item) => sanitizeDiagnosticValue(item, depth + 1, seen));
    seen.delete(value);
    return list;
  }

  const result = {};
  for (const [key, child] of Object.entries(value)) {
    if (SENSITIVE_KEYS.has(key.toLowerCase())) continue;
    if (!SAFE_DIAGNOSTIC_KEYS.has(key) && SENSITIVE_KEY_PATTERN.test(key)) continue;
    const sanitized = sanitizeDiagnosticValue(child, depth + 1, seen);
    if (sanitized !== undefined) result[key] = sanitized;
  }
  seen.delete(value);
  return result;
}

/**
 * Builds the JSON payload copied/downloaded by the options page and popup.
 */
export function buildDiagnosticsBundle({
  diagnostics,
  logs = [],
  debugLogs = [],
  generatedAt = new Date().toISOString()
} = {}) {
  const timestamp = generatedAt instanceof Date ? generatedAt.toISOString() : String(generatedAt);
  return {
    schema: 1,
    kind: 'apk-tw-diagnostics-bundle',
    generatedAt: timestamp,
    diagnostics: sanitizeDiagnosticValue(diagnostics || {}),
    logs: (Array.isArray(logs) ? logs : []).slice(0, 200).map((log) => ({
      timestamp: Number.isFinite(log?.timestamp) ? log.timestamp : 0,
      message: redactText(log?.message ?? '', 300),
      success: log?.success !== false
    })),
    debugLogs: (Array.isArray(debugLogs) ? debugLogs : []).slice(0, 500).map((entry) => ({
      timestamp: Number.isFinite(entry?.timestamp) ? entry.timestamp : 0,
      category: redactText(entry?.category ?? '', 60),
      message: redactText(entry?.message ?? '', 300),
      detail:
        entry?.detail === null || entry?.detail === undefined ? null : sanitizeDiagnosticValue(entry.detail)
    }))
  };
}
