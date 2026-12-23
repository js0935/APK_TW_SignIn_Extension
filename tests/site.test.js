import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_SITE_BASE_URL,
  normalizeSiteBaseUrl,
  isValidSiteBaseUrl,
  resolveSiteBaseUrl,
  getSiteOrigin,
  getSiteHost,
  buildSiteUrl,
  sitePermissionPattern,
  isDefaultSite,
  cookieDomainMatches
} from '../lib/site.js';

test('normalizeSiteBaseUrl normalizes https sites and rejects unsafe input', () => {
  assert.equal(normalizeSiteBaseUrl(''), DEFAULT_SITE_BASE_URL);
  assert.equal(normalizeSiteBaseUrl('https://apk.tw/'), 'https://apk.tw');
  assert.equal(normalizeSiteBaseUrl('apk.tw'), 'https://apk.tw');
  assert.equal(normalizeSiteBaseUrl('https://example.com/forum/'), 'https://example.com/forum');
  assert.equal(normalizeSiteBaseUrl('http://example.com'), null);
  assert.equal(normalizeSiteBaseUrl('https://user:pass@example.com'), null);
  assert.equal(normalizeSiteBaseUrl('javascript:alert(1)'), null);
  assert.equal(normalizeSiteBaseUrl('https://'), null);
  assert.equal(isValidSiteBaseUrl('https://example.com'), true);
  assert.equal(isValidSiteBaseUrl('not a url'), false);
});

test('site helpers build origins, hosts, URLs and permission patterns', () => {
  assert.equal(resolveSiteBaseUrl('bad'), DEFAULT_SITE_BASE_URL);
  assert.equal(getSiteOrigin('https://example.com/forum'), 'https://example.com');
  assert.equal(getSiteHost('https://example.com/forum'), 'example.com');
  assert.equal(
    buildSiteUrl('https://example.com/forum', '/forum.php'),
    'https://example.com/forum/forum.php'
  );
  assert.equal(buildSiteUrl('https://apk.tw', 'plugin.php'), 'https://apk.tw/plugin.php');
  assert.equal(sitePermissionPattern('https://example.com/forum'), 'https://example.com/*');
  assert.equal(isDefaultSite('https://apk.tw/'), true);
  assert.equal(isDefaultSite('https://example.com'), false);
});

test('cookieDomainMatches accepts parent domains only', () => {
  assert.equal(cookieDomainMatches('.apk.tw', 'apk.tw'), true);
  assert.equal(cookieDomainMatches('.apk.tw', 'www.apk.tw'), true);
  assert.equal(cookieDomainMatches('apk.tw', 'apk.tw'), true);
  assert.equal(cookieDomainMatches('.example.com', 'example.com'), true);
  assert.equal(cookieDomainMatches('.example.com', 'notexample.com'), false);
  assert.equal(cookieDomainMatches('', 'apk.tw'), false);
});
