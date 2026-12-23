import test from 'node:test';
import assert from 'node:assert/strict';
import { getTaipeiDateKey, getTaipeiDateParts, getIsoWeekId } from '../lib/time.js';

test('getTaipeiDateKey uses Asia/Taipei date, not UTC date', () => {
  assert.equal(getTaipeiDateKey(new Date('2026-12-22T16:30:00Z')), '2026-12-23');
  assert.equal(getTaipeiDateKey(new Date('2026-12-22T15:59:59Z')), '2026-12-22');
});

test('getTaipeiDateParts returns Taipei calendar parts', () => {
  assert.deepEqual(getTaipeiDateParts(new Date('2026-12-31T16:00:00Z')), {
    year: 2027,
    month: 1,
    day: 1
  });
});

test('getIsoWeekId handles year boundaries like ISO-8601', () => {
  // 2026-12-31 (Thursday) is in ISO week 2026-W53
  assert.equal(getIsoWeekId(new Date('2026-12-31T04:00:00Z')), '2026-W53');
  // 2027-01-01 (Friday, Taipei) is still ISO week 2026-W53
  assert.equal(getIsoWeekId(new Date('2027-01-01T04:00:00Z')), '2026-W53');
  // 2025-12-29 (Monday) already belongs to ISO week 2026-W01
  assert.equal(getIsoWeekId(new Date('2025-12-29T04:00:00Z')), '2026-W01');
  // 2026-01-01 (Thursday) is 2026-W01
  assert.equal(getIsoWeekId(new Date('2026-01-01T04:00:00Z')), '2026-W01');
});

test('getIsoWeekId switches week at Taipei Monday midnight', () => {
  // 2026-12-27 23:59:59 Taipei (Sunday) -> 2026-W52
  assert.equal(getIsoWeekId(new Date('2026-12-27T15:59:59Z')), '2026-W52');
  // 2026-12-28 00:00:00 Taipei (Monday) -> 2026-W53
  assert.equal(getIsoWeekId(new Date('2026-12-27T16:00:00Z')), '2026-W53');
});
