// Pure helpers for the configured Discuz! site base URL and permissions.

export const DEFAULT_SITE_BASE_URL = 'https://apk.tw';
export const DEFAULT_SITE_ORIGIN = 'https://apk.tw';

/**
 * Normalizes a user supplied site base URL.
 * Returns null when the input is not a valid https URL without credentials.
 */
export function normalizeSiteBaseUrl(input) {
  const raw = String(input ?? '').trim();
  if (!raw) return DEFAULT_SITE_BASE_URL;
  const candidate = /^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `https://${raw}`;
  let url;
  try {
    url = new URL(candidate);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:') return null;
  if (url.username || url.password) return null;
  if (!url.hostname) return null;
  if (url.hostname !== 'localhost' && !url.hostname.includes('.')) return null;
  const pathname = url.pathname.replace(/\/+$/, '');
  return `${url.origin}${pathname === '/' ? '' : pathname}`;
}

export function isValidSiteBaseUrl(input) {
  return normalizeSiteBaseUrl(input) !== null;
}

export function resolveSiteBaseUrl(input) {
  return normalizeSiteBaseUrl(input) || DEFAULT_SITE_BASE_URL;
}

export function getSiteOrigin(input) {
  try {
    return new URL(resolveSiteBaseUrl(input)).origin;
  } catch {
    return DEFAULT_SITE_ORIGIN;
  }
}

export function getSiteHost(input) {
  try {
    return new URL(resolveSiteBaseUrl(input)).hostname;
  } catch {
    return 'apk.tw';
  }
}

export function buildSiteUrl(base, path = '') {
  const normalized = resolveSiteBaseUrl(base);
  const suffix = String(path ?? '');
  if (!suffix) return normalized;
  return `${normalized}${suffix.startsWith('/') ? suffix : `/${suffix}`}`;
}

export function sitePermissionPattern(base) {
  return `${getSiteOrigin(base)}/*`;
}

export function isDefaultSite(base) {
  return getSiteOrigin(base) === DEFAULT_SITE_ORIGIN;
}

export function cookieDomainMatches(cookieDomain, host) {
  const domain = String(cookieDomain || '')
    .trim()
    .replace(/^\./, '')
    .toLowerCase();
  const target = String(host || '')
    .trim()
    .replace(/^\./, '')
    .toLowerCase();
  if (!domain || !target) return false;
  return target === domain || target.endsWith(`.${domain}`);
}
