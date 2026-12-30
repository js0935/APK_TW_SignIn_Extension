// Prints the release notes for one version from CHANGELOG.md.
// Usage: node scripts/release-notes.mjs 2.2.7 > release-notes.md
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const version = String(process.argv[2] || '').replace(/^v/, '');
if (!/^\d+\.\d+\.\d+$/.test(version)) {
  console.error('Usage: node scripts/release-notes.mjs <version>  (example: 2.2.7)');
  process.exit(1);
}

const changelog = readFileSync(resolve(root, 'CHANGELOG.md'), 'utf8');
const lines = changelog.split(/\r?\n/);
const startIndex = lines.findIndex((line) => line.trim().startsWith(`## [${version}]`));
if (startIndex < 0) {
  console.error(`CHANGELOG.md has no section for ${version}`);
  process.exit(1);
}
let endIndex = lines.length;
for (let i = startIndex + 1; i < lines.length; i++) {
  if (/^##\s+\[/.test(lines[i])) {
    endIndex = i;
    break;
  }
}

const body = lines
  .slice(startIndex + 1, endIndex)
  .join('\n')
  .trim();
const notes = `## 更新說明 v${version}

${body}

**完整變更**: https://github.com/js0935/APK_TW_SignIn_Extension/compare/v${previousVersion(version)}...v${version}
`;

function previousVersion(current) {
  // Previous released version = the next CHANGELOG section heading below this one.
  for (let i = endIndex; i < lines.length; i++) {
    const match = /^##\s+\[(\d+\.\d+\.\d+)\]/.exec(lines[i].trim());
    if (match) return match[1];
  }
  return current;
}

process.stdout.write(notes);
