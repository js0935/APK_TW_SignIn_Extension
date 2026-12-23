import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_SIGN_IN_TIME,
  isValidTime,
  isValidScheduleTimeZone,
  parseTime,
  getTodayScheduledTime,
  getNextScheduledTime,
  getNextWeeklyScheduledTime,
  computeRetryDelayMs,
  isWithinQuietHours,
  isWeekend
} from '../lib/schedule.js';
import { TAIPEI_TIME_ZONE } from '../lib/time.js';

test('isValidTime validates HH:MM strictly', () => {
  assert.equal(isValidTime('00:03'), true);
  assert.equal(isValidTime('23:59'), true);
  assert.equal(isValidTime('24:00'), false);
  assert.equal(isValidTime('9:00'), false);
  assert.equal(isValidTime(''), false);
  assert.equal(isValidTime(undefined), false);
  assert.equal(isValidTime('ab:cd'), false);
});

test('parseTime returns null for invalid values', () => {
  assert.deepEqual(parseTime('07:05'), { hours: 7, minutes: 5 });
  assert.equal(parseTime('25:00'), null);
});

test('getNextScheduledTime returns today when time is still ahead', () => {
  const now = new Date(2026, 11, 23, 0, 0, 0);
  const next = getNextScheduledTime(now, '00:03');
  assert.equal(next.getFullYear(), 2026);
  assert.equal(next.getMonth(), 11);
  assert.equal(next.getDate(), 23);
  assert.equal(next.getHours(), 0);
  assert.equal(next.getMinutes(), 3);
  assert.equal(next.getSeconds(), 0);
});

test('getNextScheduledTime returns tomorrow when time already passed', () => {
  const now = new Date(2026, 11, 23, 14, 0, 0);
  const next = getNextScheduledTime(now, '00:03');
  assert.equal(next.getDate(), 24);
  assert.equal(next.getHours(), 0);
  assert.equal(next.getMinutes(), 3);
  assert.ok(next.getTime() > now.getTime());
});

test('getNextScheduledTime returns tomorrow when now equals the scheduled minute', () => {
  const now = new Date(2026, 11, 23, 0, 3, 0, 0);
  const next = getNextScheduledTime(now, '00:03');
  assert.equal(next.getDate(), 24);
});

test('getNextScheduledTime falls back to default for malformed time', () => {
  const now = new Date(2026, 11, 23, 12, 0, 0);
  const next = getNextScheduledTime(now, '');
  const [hours, minutes] = DEFAULT_SIGN_IN_TIME.split(':').map(Number);
  assert.equal(next.getHours(), hours);
  assert.equal(next.getMinutes(), minutes);
  assert.equal(next.getDate(), 24);
});

test('getTodayScheduledTime keeps today date', () => {
  const now = new Date(2026, 11, 23, 14, 0, 0);
  const target = getTodayScheduledTime(now, '09:30');
  assert.equal(target.getDate(), 23);
  assert.equal(target.getHours(), 9);
  assert.equal(target.getMinutes(), 30);
});

test('isValidScheduleTimeZone accepts only local and Asia/Taipei', () => {
  assert.equal(isValidScheduleTimeZone('local'), true);
  assert.equal(isValidScheduleTimeZone(TAIPEI_TIME_ZONE), true);
  assert.equal(isValidScheduleTimeZone('UTC'), false);
  assert.equal(isValidScheduleTimeZone(''), false);
});

test('Taipei schedule uses UTC+8 regardless of browser timezone', () => {
  // 2026-12-23 16:30 UTC is 2026-12-24 00:30 in Taipei.
  const now = new Date(Date.UTC(2026, 11, 23, 16, 30, 0));
  const next = getNextScheduledTime(now, '00:03', { timeZone: TAIPEI_TIME_ZONE });
  assert.equal(next.toISOString(), '2026-12-24T16:03:00.000Z'); // 2026-12-25 00:03 Taipei

  const target = getTodayScheduledTime(now, '00:03', { timeZone: TAIPEI_TIME_ZONE });
  assert.equal(target.toISOString(), '2026-12-23T16:03:00.000Z'); // 2026-12-24 00:03 Taipei
});

test('getNextWeeklyScheduledTime returns the next Monday in Taipei time', () => {
  // Wednesday 2026-12-23 10:00 Taipei (02:00 UTC) -> Monday 2026-12-28 00:10 Taipei.
  const now = new Date(Date.UTC(2026, 11, 23, 2, 0, 0));
  const next = getNextWeeklyScheduledTime(now, '00:10', { timeZone: TAIPEI_TIME_ZONE });
  assert.equal(next.toISOString(), '2026-12-27T16:10:00.000Z');

  // Monday 2026-12-28 00:05 Taipei -> same day 00:10.
  const mondayEarly = new Date(Date.UTC(2026, 11, 27, 16, 5, 0));
  const sameDay = getNextWeeklyScheduledTime(mondayEarly, '00:10', {
    timeZone: TAIPEI_TIME_ZONE
  });
  assert.equal(sameDay.toISOString(), '2026-12-27T16:10:00.000Z');

  // Monday 2026-12-28 00:10 Taipei -> following week.
  const mondayExact = new Date(Date.UTC(2026, 11, 27, 16, 10, 0));
  const following = getNextWeeklyScheduledTime(mondayExact, '00:10', {
    timeZone: TAIPEI_TIME_ZONE
  });
  assert.equal(following.toISOString(), '2027-01-03T16:10:00.000Z');
});

test('getNextWeeklyScheduledTime works in local timezone', () => {
  const now = new Date(2026, 11, 23, 12, 0, 0); // Wednesday local
  const next = getNextWeeklyScheduledTime(now, '09:00', { weekday: 1 });
  assert.equal(next.getDay(), 1);
  assert.equal(next.getHours(), 9);
  assert.equal(next.getMinutes(), 0);
  assert.ok(next.getTime() > now.getTime());
});

test('computeRetryDelayMs applies exponential backoff, cap and jitter', () => {
  assert.equal(computeRetryDelayMs({ attempt: 1, baseIntervalMinutes: 30, random: () => 0 }), 30 * 60000);
  assert.equal(computeRetryDelayMs({ attempt: 2, baseIntervalMinutes: 30, random: () => 0 }), 60 * 60000);
  assert.equal(computeRetryDelayMs({ attempt: 3, baseIntervalMinutes: 30, random: () => 0 }), 120 * 60000);
  assert.equal(computeRetryDelayMs({ attempt: 4, baseIntervalMinutes: 30, random: () => 0 }), 240 * 60000);
  assert.equal(computeRetryDelayMs({ attempt: 4, baseIntervalMinutes: 90, random: () => 0 }), 240 * 60000);
  assert.equal(
    computeRetryDelayMs({ attempt: 3, baseIntervalMinutes: 30, backoff: false, random: () => 0.5 }),
    30 * 60000
  );
  const jittered = computeRetryDelayMs({ attempt: 1, baseIntervalMinutes: 30, random: () => 1 });
  assert.equal(jittered, 33 * 60000);
});

test('isWithinQuietHours supports daytime and overnight ranges', () => {
  assert.equal(isWithinQuietHours(new Date(2026, 11, 23, 23, 30), '23:00', '08:00'), true);
  assert.equal(isWithinQuietHours(new Date(2026, 11, 23, 7, 59), '23:00', '08:00'), true);
  assert.equal(isWithinQuietHours(new Date(2026, 11, 23, 8, 0), '23:00', '08:00'), false);
  assert.equal(isWithinQuietHours(new Date(2026, 11, 23, 13, 0), '12:00', '14:00'), true);
  assert.equal(isWithinQuietHours(new Date(2026, 11, 23, 14, 0), '12:00', '14:00'), false);
  assert.equal(isWithinQuietHours(new Date(2026, 11, 23, 12, 0), '12:00', '12:00'), false);
  assert.equal(isWithinQuietHours(new Date(2026, 11, 23, 12, 0), 'bad', '14:00'), false);
});

test('isWeekend and skipWeekends move weekend slots to Monday', () => {
  const saturdayTaipei = new Date(Date.UTC(2026, 11, 26, 4, 0, 0)); // 12:00 Taipei Saturday
  assert.equal(isWeekend(saturdayTaipei, { timeZone: TAIPEI_TIME_ZONE }), true);
  const mondayTaipei = new Date(Date.UTC(2026, 11, 28, 4, 0, 0));
  assert.equal(isWeekend(mondayTaipei, { timeZone: TAIPEI_TIME_ZONE }), false);

  // Friday 2026-12-25 23:00 Taipei; next 00:03 slot is Saturday, skipped to Monday.
  const fridayLate = new Date(Date.UTC(2026, 11, 25, 15, 0, 0));
  const next = getNextScheduledTime(fridayLate, '00:03', {
    timeZone: TAIPEI_TIME_ZONE,
    skipWeekends: true
  });
  assert.equal(next.toISOString(), '2026-12-27T16:03:00.000Z');
});

test('Taipei schedule handles year boundary correctly', () => {
  // 2026-12-31 15:59 UTC is 2026-12-31 23:59 Taipei.
  const before = new Date(Date.UTC(2026, 11, 31, 15, 59, 0));
  const nextBefore = getNextScheduledTime(before, '00:03', { timeZone: TAIPEI_TIME_ZONE });
  assert.equal(nextBefore.toISOString(), '2026-12-31T16:03:00.000Z'); // 2027-01-01 00:03 Taipei

  // 2026-12-31 16:05 UTC is 2027-01-01 00:05 Taipei; today's slot already passed.
  const after = new Date(Date.UTC(2026, 11, 31, 16, 5, 0));
  const nextAfter = getNextScheduledTime(after, '00:03', { timeZone: TAIPEI_TIME_ZONE });
  assert.equal(nextAfter.toISOString(), '2027-01-01T16:03:00.000Z');
});
