// Verifies that manifest.json and package.json versions match and that all
// files referenced by the manifest exist.
import { readFileSync, existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const manifest = JSON.parse(readFileSync(resolve(root, 'manifest.json'), 'utf8'));
const pkg = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8'));

const errors = [];

if (manifest.version !== pkg.version) {
  errors.push(`版本不一致: manifest.json=${manifest.version}, package.json=${pkg.version}`);
}

const referencedFiles = [
  manifest.background?.service_worker,
  manifest.action?.default_popup,
  manifest.options_ui?.page,
  ...(manifest.content_scripts || []).flatMap((entry) => entry.js || []),
  ...Object.values(manifest.icons || {}),
  ...Object.values(manifest.action?.default_icon || {})
].filter(Boolean);

for (const file of new Set(referencedFiles)) {
  if (!existsSync(resolve(root, file))) {
    errors.push(`manifest 參照的檔案不存在: ${file}`);
  }
}

const iconKeys = Object.keys(manifest.icons || {});
for (const size of ['16', '48', '128']) {
  if (!iconKeys.includes(size)) errors.push(`manifest.icons 缺少 ${size}px 圖示`);
}
for (const iconPath of [
  ...Object.values(manifest.icons || {}),
  ...Object.values(manifest.action?.default_icon || {})
]) {
  if (/\.(svg|webp)$/i.test(iconPath)) errors.push(`Chrome 不支援的圖示格式: ${iconPath}`);
}
if (manifest.permissions?.includes('activeTab')) {
  errors.push('manifest.permissions 含多餘的 activeTab');
}

if (!manifest.default_locale) {
  errors.push('manifest 缺少 default_locale');
} else {
  const localeDir = resolve(root, '_locales', manifest.default_locale, 'messages.json');
  if (!existsSync(localeDir))
    errors.push(`找不到預設語系檔: _locales/${manifest.default_locale}/messages.json`);
}

if (errors.length) {
  console.error('版本/Manifest 檢查失敗:');
  for (const error of errors) console.error(` - ${error}`);
  process.exit(1);
}

console.log(`版本檢查通過: v${manifest.version}`);
