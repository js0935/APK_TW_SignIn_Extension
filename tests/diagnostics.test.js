import test from 'node:test';
import assert from 'node:assert/strict';
import { buildDiagnosticsBundle, redactText, sanitizeDiagnosticValue } from '../lib/diagnostics.js';

test('redactText removes credentials, e-mails, long hex tokens and URL queries', () => {
  const input =
    'GET https://apk.tw/plugin.php?id=dsu_amupper&formhash=abc123&cookie=xyz user@example.com token=deadbeefdeadbeefdeadbeef';
  const output = redactText(input);
  assert.ok(!output.includes('abc123'));
  assert.ok(!output.includes('xyz'));
  assert.ok(!output.includes('user@example.com'));
  assert.ok(!output.includes('deadbeefdeadbeefdeadbeef'));
  assert.ok(output.includes('[redacted-email]'));
  assert.ok(output.includes('https://apk.tw/plugin.php?[redacted]'));
  assert.equal(redactText('formhash=abc&x=1'), 'formhash=[redacted]&x=1');
  assert.equal(redactText('abcdef', 3), 'abc...');
  assert.equal(redactText(null), '');
});

test('sanitizeDiagnosticValue drops userAgent and sensitive keys recursively', () => {
  const input = {
    extensionVersion: '1.6.0',
    userAgent: 'Mozilla/5.0 Secret',
    nested: {
      cookie: 'secret-cookie',
      email: 'someone@example.com',
      formhash: 'abcdef1234567890',
      notLoggedIn: true,
      cookiePermissionGranted: true,
      sitePermissionGranted: false,
      sample: 'formhash=abc&token=xyz',
      list: [{ token: 'hidden', message: 'ok' }]
    },
    settings: { autoSignIn: true, weeklyTaskId: '7' }
  };
  const sanitized = sanitizeDiagnosticValue(input);
  assert.equal(sanitized.extensionVersion, '1.6.0');
  assert.equal('userAgent' in sanitized, false);
  assert.equal('cookie' in sanitized.nested, false);
  assert.equal('email' in sanitized.nested, false);
  assert.equal('formhash' in sanitized.nested, false);
  assert.equal(sanitized.nested.notLoggedIn, true);
  assert.equal(sanitized.nested.cookiePermissionGranted, true);
  assert.equal(sanitized.nested.sitePermissionGranted, false);
  assert.equal(sanitized.nested.sample, 'formhash=[redacted]&token=[redacted]');
  assert.equal('token' in sanitized.nested.list[0], false);
  assert.equal(sanitized.nested.list[0].message, 'ok');
  assert.deepEqual(sanitized.settings, { autoSignIn: true, weeklyTaskId: '7' });

  const circular = {};
  circular.self = circular;
  assert.equal(sanitizeDiagnosticValue(circular).self, '[circular]');
});

test('buildDiagnosticsBundle sanitizes diagnostics, logs and debug logs', () => {
  const bundle = buildDiagnosticsBundle({
    generatedAt: new Date('2026-12-23T12:00:00.000Z'),
    diagnostics: {
      extensionVersion: '1.6.0',
      userAgent: 'Raw UA',
      status: { message: 'ok' }
    },
    logs: [
      { timestamp: 123, message: 'cookie=secret formhash=abc', success: false },
      { timestamp: 'bad', message: 42, success: true }
    ],
    debugLogs: [
      {
        timestamp: 456,
        category: 'signin',
        message: 'auth=xyz',
        detail: { formhash: 'abc', errorCode: null, message: 'user@example.com' }
      }
    ]
  });
  assert.equal(bundle.schema, 1);
  assert.equal(bundle.kind, 'apk-tw-diagnostics-bundle');
  assert.equal(bundle.generatedAt, '2026-12-23T12:00:00.000Z');
  assert.equal('userAgent' in bundle.diagnostics, false);
  assert.equal(bundle.diagnostics.status.message, 'ok');
  assert.equal(bundle.logs[0].message, 'cookie=[redacted] formhash=[redacted]');
  assert.equal(bundle.logs[0].success, false);
  assert.equal(bundle.logs[1].timestamp, 0);
  assert.equal(bundle.logs[1].message, '42');
  assert.equal(bundle.debugLogs[0].message, 'auth=[redacted]');
  assert.equal('formhash' in bundle.debugLogs[0].detail, false);
  assert.equal(bundle.debugLogs[0].detail.errorCode, null);
  assert.equal(bundle.debugLogs[0].detail.message, '[redacted-email]');

  const empty = buildDiagnosticsBundle();
  assert.deepEqual(empty.logs, []);
  assert.deepEqual(empty.debugLogs, []);
  assert.deepEqual(empty.diagnostics, {});
  assert.ok(empty.generatedAt);
});
