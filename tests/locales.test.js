import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '..');
const LOCALES_DIR = resolve(ROOT, '_locales');

function loadLocale(locale) {
  return JSON.parse(readFileSync(resolve(LOCALES_DIR, locale, 'messages.json'), 'utf8'));
}

const locales = readdirSync(LOCALES_DIR).filter((name) =>
  existsSync(resolve(LOCALES_DIR, name, 'messages.json'))
);
const defaultLocale = 'zh_TW';
const defaultMessages = loadLocale(defaultLocale);
const allMessages = Object.fromEntries(locales.map((locale) => [locale, loadLocale(locale)]));

test('all locales define the same message keys and valid entries', () => {
  const expectedKeys = Object.keys(defaultMessages).sort();
  for (const locale of locales) {
    const messages = allMessages[locale];
    assert.deepEqual(Object.keys(messages).sort(), expectedKeys, `key mismatch in ${locale}`);
    for (const [key, entry] of Object.entries(messages)) {
      assert.equal(typeof entry.message, 'string', `${locale}.${key}.message must be a string`);
      assert.ok(entry.message.trim().length > 0, `${locale}.${key}.message must not be empty`);
    }
  }
});

test('placeholder declarations match $PLACEHOLDER$ usage in every locale', () => {
  for (const locale of locales) {
    for (const [key, entry] of Object.entries(allMessages[locale])) {
      const declared = new Set(Object.keys(entry.placeholders || {}).map((name) => name.toUpperCase()));
      const used = new Set(
        [...entry.message.matchAll(/\$([A-Za-z0-9_]+)\$/g)].map((match) => match[1].toUpperCase())
      );
      assert.deepEqual([...used].sort(), [...declared].sort(), `placeholder mismatch ${locale}.${key}`);
      for (const [name, placeholder] of Object.entries(entry.placeholders || {})) {
        assert.ok(
          /^\$\d+$/.test(placeholder.content || ''),
          `placeholder ${locale}.${key}.${name} must reference $N`
        );
      }
    }
  }
});

test('HTML i18n attributes and manifest messages exist in all locales', () => {
  const usedKeys = new Set();
  for (const file of ['popup.html', 'options.html']) {
    const html = readFileSync(resolve(ROOT, file), 'utf8');
    for (const match of html.matchAll(/data-i18n(?:-placeholder|-aria-label)?="([^"]+)"/g)) {
      usedKeys.add(match[1]);
    }
  }
  const manifest = readFileSync(resolve(ROOT, 'manifest.json'), 'utf8');
  for (const match of manifest.matchAll(/__MSG_([A-Za-z0-9_]+)__/g)) {
    usedKeys.add(match[1]);
  }
  assert.ok(usedKeys.size > 0);
  for (const locale of locales) {
    for (const key of usedKeys) {
      assert.ok(allMessages[locale][key], `missing i18n key ${key} in ${locale}`);
    }
  }
});

test('script t() lookups exist in all locales', () => {
  const usedKeys = new Set();
  for (const file of ['popup.js', 'options.js']) {
    const source = readFileSync(resolve(ROOT, file), 'utf8');
    for (const match of source.matchAll(/\bt\(\s*'([A-Za-z0-9_]+)'/g)) {
      usedKeys.add(match[1]);
    }
  }
  assert.ok(usedKeys.size > 0);
  for (const locale of locales) {
    for (const key of usedKeys) {
      assert.ok(allMessages[locale][key], `missing script i18n key ${key} in ${locale}`);
    }
  }
});
