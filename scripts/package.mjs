// Builds a Chrome Web Store / Edge ready zip in dist/.
import { mkdirSync, rmSync, writeFileSync, readdirSync, statSync, readFileSync } from 'node:fs';
import { resolve, dirname, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildZip } from './zip.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const manifest = JSON.parse(readFileSync(resolve(root, 'manifest.json'), 'utf8'));
const version = manifest.version;
const distDir = resolve(root, 'dist');
const zipPath = resolve(distDir, `apk-tw-signin-extension-v${version}.zip`);

const entriesToShip = [
  'manifest.json',
  'background.js',
  'zero-csp.js',
  'login-autofill.js',
  'popup.html',
  'popup.js',
  'options.html',
  'options.js',
  'lib',
  'icons',
  '_locales',
  'LICENSE',
  'README.md'
];

function collectFiles(target, out = []) {
  const info = statSync(target);
  if (info.isDirectory()) {
    for (const name of readdirSync(target).sort()) collectFiles(resolve(target, name), out);
  } else if (info.isFile()) {
    out.push(target);
  }
  return out;
}

const files = [];
for (const entry of entriesToShip) {
  collectFiles(resolve(root, entry), files);
}

const entries = files.map((file) => ({
  name: relative(root, file).split(sep).join('/'),
  data: readFileSync(file)
}));
const zip = buildZip(entries, zipPath);
rmSync(distDir, { recursive: true, force: true });
mkdirSync(distDir, { recursive: true });
writeFileSync(zipPath, zip);
console.log(`已建立 ${zipPath}（${files.length} 個檔案）`);
