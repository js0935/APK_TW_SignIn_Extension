import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildHistoryHeatmap,
  buildMonthCalendar,
  buildMonthlyReport,
  computeWeeklyStats,
  csvEscape,
  historyToCsv,
  monthCalendarToCsv,
  shiftIsoWeekId,
  weeklyHistoryToCsv
} from '../lib/report.js';

test('buildMonthCalendar creates a Monday-first grid and marks signed/today cells', () => {
  const history = [
    { date: '2026-12-01', timestamp: 1000, trigger: 'auto' },
    { date: '2026-12-23', timestamp: 2000, trigger: 'manual' }
  ];
  const calendar = buildMonthCalendar(history, 2026, 12, { todayKey: '2026-12-23' });
  assert.equal(calendar.monthKey, '2026-12');
  assert.equal(calendar.daysInMonth, 31);
  assert.equal(calendar.signedCount, 2);
  assert.ok(calendar.weeks.length === 5);
  for (const week of calendar.weeks) assert.equal(week.length, 7);
  const flat = calendar.weeks.flat();
  assert.equal(flat[0].date, '2026-11-30');
  assert.equal(flat[0].inMonth, false);
  assert.equal(flat[1].date, '2026-12-01');
  assert.equal(flat[1].signed, true);
  assert.equal(flat[1].trigger, 'auto');
  const todayCell = flat.find((cell) => cell.date === '2026-12-23');
  assert.equal(todayCell.isToday, true);
  assert.equal(todayCell.signed, true);
  const lastCell = flat.find((cell) => cell.date === '2027-01-03');
  assert.equal(lastCell.inMonth, false);
  assert.equal(flat.filter((cell) => cell.inMonth).length, 31);
});

test('buildMonthCalendar rejects invalid months and tolerates bad history', () => {
  assert.throws(() => buildMonthCalendar([], 2026, 13), RangeError);
  assert.throws(() => buildMonthCalendar([], 2026, 0), RangeError);
  const calendar = buildMonthCalendar([{ date: 'bad' }, null, { date: '2026-02-30' }], 2026, 2);
  assert.equal(calendar.signedCount, 0);
  assert.equal(calendar.daysInMonth, 28);
  assert.equal(calendar.weeks.length, 5);
  assert.equal(calendar.weeks[0][0].date, '2026-01-26');
});

test('buildMonthlyReport counts elapsed days for the current month and all days for past months', () => {
  const history = [
    { date: '2026-12-01', trigger: 'auto' },
    { date: '2026-12-02', trigger: 'auto' },
    { date: '2026-12-23', trigger: 'manual' },
    { date: '2026-12-31', trigger: 'manual' }
  ];
  const current = buildMonthlyReport(history, 2026, 12, { todayKey: '2026-12-23' });
  assert.equal(current.trackedDays, 23);
  assert.equal(current.signedDays, 3);
  assert.equal(current.missedDays, 20);
  assert.equal(current.successRate, 13);
  assert.deepEqual(current.byTrigger, { auto: 2, manual: 1 });

  const past = buildMonthlyReport(history, 2026, 12, { todayKey: '2027-01-05' });
  assert.equal(past.trackedDays, 31);
  assert.equal(past.signedDays, 4);
  assert.equal(past.missedDays, 27);
  assert.equal(past.successRate, 13);
});

test('historyToCsv and weeklyHistoryToCsv sort ascending and escape fields', () => {
  assert.equal(csvEscape('a,b'), '"a,b"');
  assert.equal(csvEscape('say "hi"'), '"say ""hi"""');
  const csv = historyToCsv([
    { date: '2026-12-23', timestamp: Date.UTC(2026, 11, 23, 4, 0, 0), trigger: 'auto' },
    { date: '2026-12-22', timestamp: 0, trigger: 'man,ual' },
    { date: 'bad-date', timestamp: 1, trigger: 'x' }
  ]);
  assert.equal(
    csv,
    ['date,signedAt,trigger', '2026-12-22,,"man,ual"', '2026-12-23,2026-12-23T04:00:00.000Z,auto'].join('\n')
  );
  const weeklyCsv = weeklyHistoryToCsv([
    { week: '2026-W52', timestamp: Date.UTC(2026, 11, 21, 0, 0, 0), trigger: 'weekly' },
    { week: '2026-W51', timestamp: 0, trigger: 'auto' }
  ]);
  assert.equal(
    weeklyCsv,
    ['week,claimedAt,trigger', '2026-W51,,auto', '2026-W52,2026-12-21T00:00:00.000Z,weekly'].join('\n')
  );
});

test('monthCalendarToCsv exports all in-month days', () => {
  const calendar = buildMonthCalendar([{ date: '2026-02-10', trigger: 'auto' }], 2026, 2);
  const csv = monthCalendarToCsv(calendar);
  const lines = csv.split('\n');
  assert.equal(lines[0], 'date,signed,trigger');
  assert.equal(lines.length, 29);
  assert.ok(lines.includes('2026-02-10,true,auto'));
  assert.ok(lines.includes('2026-02-01,false,'));
});

test('shiftIsoWeekId handles ISO week-year boundaries', () => {
  assert.equal(shiftIsoWeekId('2026-W01', 0), '2026-W01');
  assert.equal(shiftIsoWeekId('2026-W02', -1), '2026-W01');
  assert.equal(shiftIsoWeekId('2025-W52', 1), '2026-W01');
  assert.equal(shiftIsoWeekId('2026-W01', -1), '2025-W52');
  assert.equal(shiftIsoWeekId('2026-W53', 1), '2027-W01');
  assert.equal(shiftIsoWeekId('2027-W01', -1), '2026-W53');
  assert.equal(shiftIsoWeekId('invalid', 1), null);
  assert.equal(shiftIsoWeekId('2026-W99', 0), null);
});

test('computeWeeklyStats computes streak, best streak, month count and recent weeks', () => {
  const history = [
    { week: '2026-W49', timestamp: Date.UTC(2026, 11, 2), trigger: 'auto' },
    { week: '2026-W50', timestamp: Date.UTC(2026, 11, 9), trigger: 'auto' },
    { week: '2026-W51', timestamp: Date.UTC(2026, 11, 16), trigger: 'weekly' },
    { week: '2026-W47', timestamp: Date.UTC(2026, 10, 18), trigger: 'auto' },
    { week: '2026-W46', timestamp: Date.UTC(2026, 10, 11), trigger: 'auto' },
    { week: 'bad', timestamp: 1 }
  ];
  const stats = computeWeeklyStats(history, '2026-W52', { recentCount: 5, monthKey: '2026-12' });
  assert.equal(stats.totalWeeks, 5);
  assert.equal(stats.currentStreak, 3);
  assert.equal(stats.bestStreak, 3);
  assert.equal(stats.claimedThisMonth, 3);
  assert.equal(stats.lastClaimedWeek, '2026-W51');
  assert.equal(stats.lastClaimedAt, Date.UTC(2026, 11, 16));
  assert.deepEqual(
    stats.recentWeeks.map((item) => item.week),
    ['2026-W48', '2026-W49', '2026-W50', '2026-W51', '2026-W52']
  );
  assert.deepEqual(
    stats.recentWeeks.map((item) => item.claimed),
    [false, true, true, true, false]
  );
  assert.equal(stats.recentWeeks[4].isCurrent, true);

  const claimedNow = computeWeeklyStats(
    [...history, { week: '2026-W52', timestamp: Date.UTC(2026, 11, 23) }],
    '2026-W52',
    { recentCount: 2, monthKey: '2026-12' }
  );
  assert.equal(claimedNow.currentStreak, 4);
  assert.equal(claimedNow.bestStreak, 4);
  assert.equal(claimedNow.recentWeeks.length, 2);

  const empty = computeWeeklyStats([], '2026-W52');
  assert.equal(empty.totalWeeks, 0);
  assert.equal(empty.currentStreak, 0);
  assert.equal(empty.lastClaimedWeek, null);
  assert.equal(empty.recentWeeks.length, 8);
});

test('buildHistoryHeatmap creates a recent-day grid and clamps invalid input', () => {
  const heatmap = buildHistoryHeatmap(
    [
      { date: '2026-12-23', timestamp: 1, trigger: 'manual' },
      { date: '2026-12-20', timestamp: 1, trigger: 'auto' }
    ],
    7,
    { todayKey: '2026-12-23' }
  );
  assert.equal(heatmap.days, 7);
  assert.equal(heatmap.cells.length, 7);
  assert.equal(heatmap.cells[0].date, '2026-12-17');
  assert.equal(heatmap.cells[6].date, '2026-12-23');
  assert.equal(heatmap.cells[6].signed, true);
  assert.equal(heatmap.cells[6].isToday, true);
  assert.equal(heatmap.signedDays, 2);
  assert.equal(heatmap.successRate, 29);

  const clamped = buildHistoryHeatmap([], 999, { todayKey: 'bad' });
  assert.equal(clamped.days, 366);
  assert.equal(clamped.cells.length, 366);
  assert.equal(clamped.signedDays, 0);
});
