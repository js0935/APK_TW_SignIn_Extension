// Builds a Firefox MV3 package in dist/firefox and zips it for AMO.
// background.js is bundled into a classic event-page script because Firefox MV3
// does not support background.service_worker with ES module imports.
import { build } from 'esbuild';
import { cpSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { toFirefoxManifest } from './firefox-manifest.mjs';
import { buildZip } from './zip.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const manifest = JSON.parse(readFileSync(resolve(root, 'manifest.json'), 'utf8'));
const version = manifest.version;
const distDir = resolve(root, 'dist');
const stageDir = resolve(distDir, 'firefox');
const zipPath = resolve(distDir, `apk-tw-signin-extension-firefox-v${version}.zip`);

rmSync(stageDir, { recursive: true, force: true });
mkdirSync(stageDir, { recursive: true });

await build({
  entryPoints: [resolve(root, 'background.js')],
  bundle: true,
  format: 'iife',
  platform: 'browser',
  target: ['firefox140'],
  outfile: resolve(stageDir, 'background.bundle.js'),
  legalComments: 'none',
  logLevel: 'silent'
});

writeFileSync(
  resolve(stageDir, 'manifest.json'),
  `${JSON.stringify(toFirefoxManifest(manifest), null, 2)}\n`
);

for (const entry of [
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
]) {
  cpSync(resolve(root, entry), resolve(stageDir, entry), { recursive: true });
}

function collectFiles(target, out = []) {
  const info = statSync(target);
  if (info.isDirectory()) {
    for (const name of readdirSync(target).sort()) collectFiles(resolve(target, name), out);
  } else if (info.isFile()) {
    out.push(target);
  }
  return out;
}

const files = collectFiles(stageDir);
const entries = files.map((file) => ({
  name: relative(stageDir, file).split(sep).join('/'),
  data: readFileSync(file)
}));
const zip = buildZip(entries, zipPath);
writeFileSync(zipPath, zip);
console.log(`已建立 ${zipPath}（${files.length} 個檔案）`);
