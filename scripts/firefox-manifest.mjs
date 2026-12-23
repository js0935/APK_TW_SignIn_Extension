// Pure transform from the Chrome MV3 manifest to a Firefox MV3 manifest.

export const FIREFOX_ADDON_ID = 'apk-tw-signin@js0935.github.io';
export const FIREFOX_MIN_VERSION = '142.0';

export function toFirefoxManifest(manifest) {
  const copy = JSON.parse(JSON.stringify(manifest));
  copy.background = { scripts: ['background.bundle.js'] };
  if (Array.isArray(copy.content_scripts)) {
    copy.content_scripts = copy.content_scripts.map((entry) => {
      const next = { ...entry };
      delete next.world;
      return next;
    });
  }
  copy.browser_specific_settings = {
    gecko: {
      id: FIREFOX_ADDON_ID,
      strict_min_version: FIREFOX_MIN_VERSION,
      data_collection_permissions: { required: ['none'] }
    }
  };
  return copy;
}
