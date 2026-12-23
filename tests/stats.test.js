import test from 'node:test';
import assert from 'node:assert/strict';
import { computeStats, shiftDateKey } from '../lib/stats.js';

test('shiftDateKey moves across month and year boundaries', () => {
  assert.equal(shiftDateKey('2027-01-01', 1), '2026-12-31');
  assert.equal(shiftDateKey('2026-03-01', 1), '2026-02-28');
  assert.equal(shiftDateKey('2028-03-01', 1), '2028-02-29');
  assert.equal(shiftDateKey('2026-12-31', 0), '2026-12-31');
});

test('computeStats counts streak including today', () => {
  const history = [{ date: '2026-12-23' }, { date: '2026-12-22' }, { date: '2026-12-21' }];
  const stats = computeStats(history, '2026-12-23');
  assert.equal(stats.streak, 3);
  assert.equal(stats.totalDays, 3);
  assert.equal(stats.thisMonth, 3);
  assert.equal(stats.lastDate, '2026-12-23');
});

test('computeStats keeps streak alive until today is over when yesterday was signed', () => {
  const history = [{ date: '2026-12-22' }, { date: '2026-12-21' }];
  const stats = computeStats(history, '2026-12-23');
  assert.equal(stats.streak, 2);
  assert.equal(stats.lastDate, '2026-12-22');
});

test('computeStats resets streak when a day is missed', () => {
  const history = [{ date: '2026-12-20' }, { date: '2026-12-19' }];
  const stats = computeStats(history, '2026-12-23');
  assert.equal(stats.streak, 0);
  assert.equal(stats.totalDays, 2);
});

test('computeStats handles year boundary and duplicates', () => {
  const history = [
    { date: '2027-01-01' },
    { date: '2026-12-31' },
    { date: '2026-12-31' },
    { date: '2026-12-30' }
  ];
  const stats = computeStats(history, '2027-01-01');
  assert.equal(stats.streak, 3);
  assert.equal(stats.totalDays, 3);
  assert.equal(stats.thisMonth, 1);
});

test('computeStats tolerates empty or invalid history', () => {
  assert.deepEqual(computeStats([], '2026-12-23'), {
    totalDays: 0,
    streak: 0,
    thisMonth: 0,
    lastDate: null,
    recent: []
  });
  assert.equal(computeStats(null, '2026-12-23').totalDays, 0);
});
