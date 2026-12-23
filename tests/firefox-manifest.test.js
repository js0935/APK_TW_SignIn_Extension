import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { toFirefoxManifest, FIREFOX_ADDON_ID } from '../scripts/firefox-manifest.mjs';

const root = resolve(import.meta.dirname, '..');

test('toFirefoxManifest converts service worker to bundled event page scripts', () => {
  const manifest = JSON.parse(readFileSync(resolve(root, 'manifest.json'), 'utf8'));
  const firefox = toFirefoxManifest(manifest);

  assert.deepEqual(firefox.background, { scripts: ['background.bundle.js'] });
  assert.equal(firefox.browser_specific_settings.gecko.id, FIREFOX_ADDON_ID);
  assert.ok(firefox.browser_specific_settings.gecko.strict_min_version);
  assert.deepEqual(firefox.browser_specific_settings.gecko.data_collection_permissions, {
    required: ['none']
  });
  assert.equal(firefox.content_scripts[0].world, undefined);
  assert.deepEqual(firefox.optional_permissions, manifest.optional_permissions);
  assert.deepEqual(firefox.optional_host_permissions, manifest.optional_host_permissions);
  assert.deepEqual(firefox.permissions, manifest.permissions);
  // The source manifest must not be mutated.
  assert.equal(manifest.background.service_worker, 'background.js');
});
