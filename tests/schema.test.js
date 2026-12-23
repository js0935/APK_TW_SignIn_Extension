import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CURRENT_SCHEMA_VERSION,
  isValidDateKey,
  normalizeLogs,
  normalizeHistory,
  mergeLogs,
  mergeHistory,
  normalizeWeeklyHistory,
  mergeWeeklyHistory
} from '../lib/schema.js';

test('schema version and date key validation', () => {
  assert.equal(CURRENT_SCHEMA_VERSION, 2);
  assert.equal(isValidDateKey('2026-12-23'), true);
  assert.equal(isValidDateKey('2026-02-30'), false);
  assert.equal(isValidDateKey('20261223'), false);
});

test('normalizeLogs clamps, sorts and limits entries', () => {
  const logs = normalizeLogs(
    [
      { timestamp: 100, message: 'a', success: true },
      { timestamp: 300, message: 'x'.repeat(600), success: false },
      { timestamp: 200, message: 'b' },
      { message: 123 },
      null
    ],
    2
  );
  assert.equal(logs.length, 2);
  assert.equal(logs[0].timestamp, 300);
  assert.equal(logs[0].success, false);
  assert.equal(logs[0].message.length, 500);
  assert.equal(logs[1].message, 'b');
  assert.equal(logs[1].success, true);
});

test('normalizeHistory deduplicates dates, sorts newest first and applies cutoff', () => {
  const history = normalizeHistory(
    [
      { date: '2026-12-20', timestamp: 100, trigger: 'auto' },
      { date: '2026-12-22', timestamp: 100, trigger: 'auto' },
      { date: '2026-12-22', timestamp: 300, trigger: 'manual' },
      { date: 'bad', timestamp: 1 },
      { date: '2026-12-21', timestamp: 200, trigger: 'startup' }
    ],
    10,
    '2026-12-21'
  );
  assert.deepEqual(
    history.map((item) => item.date),
    ['2026-12-22', '2026-12-21']
  );
  assert.equal(history[0].trigger, 'manual');
});

test('mergeLogs removes duplicates and mergeHistory combines by date', () => {
  const logs = mergeLogs(
    [{ timestamp: 1, message: 'a', success: true }],
    [
      { timestamp: 1, message: 'a', success: true },
      { timestamp: 2, message: 'b', success: false }
    ],
    10
  );
  assert.equal(logs.length, 2);
  assert.equal(logs[0].message, 'b');

  const history = mergeHistory(
    [
      { date: '2026-12-20', timestamp: 1, trigger: 'auto' },
      { date: '2026-12-21', timestamp: 1, trigger: 'auto' }
    ],
    [
      { date: '2026-12-21', timestamp: 2, trigger: 'manual' },
      { date: '2026-12-22', timestamp: 3, trigger: 'import' }
    ],
    10
  );
  assert.equal(history.length, 3);
  assert.equal(history[0].date, '2026-12-22');
  assert.equal(history.find((item) => item.date === '2026-12-21').trigger, 'manual');
});

test('weekly history normalization and merging', () => {
  const normalized = normalizeWeeklyHistory([
    { week: '2026-W51', timestamp: 1, trigger: 'auto' },
    { week: '2026-W52', timestamp: 2, trigger: 'auto' },
    { week: 'bad', timestamp: 3 }
  ]);
  assert.equal(normalized.length, 2);
  assert.equal(normalized[0].week, '2026-W52');

  const merged = mergeWeeklyHistory(normalized, [
    { week: '2026-W52', timestamp: 5, trigger: 'manual' },
    { week: '2026-W53', timestamp: 6, trigger: 'weekly-auto' }
  ]);
  assert.equal(merged.length, 3);
  assert.equal(merged[0].week, '2026-W53');
  assert.equal(merged.find((item) => item.week === '2026-W52').trigger, 'manual');
});
