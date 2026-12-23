// CLI: node scripts/sanitize-fixture.mjs <input|-> [output] [--html|--json|--text|--auto]
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { sanitizeFixtureText } from '../lib/fixture-sanitizer.js';

const args = process.argv.slice(2);
const flags = new Set(args.filter((arg) => arg.startsWith('--')));
const positional = args.filter((arg) => !arg.startsWith('--'));
const input = positional[0];
if (!input) {
  console.error('用法: node scripts/sanitize-fixture.mjs <input|-> [output] [--html|--json|--text|--auto]');
  process.exit(1);
}

const contentType = flags.has('--html')
  ? 'html'
  : flags.has('--json')
    ? 'json'
    : flags.has('--text')
      ? 'text'
      : 'auto';

const raw = input === '-' ? readFileSync(0, 'utf8') : readFileSync(resolve(input), 'utf8');
const sanitized = sanitizeFixtureText(raw, { contentType });
if (positional[1]) {
  writeFileSync(resolve(positional[1]), sanitized);
  console.log(`已寫入去識別化 fixture: ${resolve(positional[1])}`);
} else {
  process.stdout.write(sanitized);
}
