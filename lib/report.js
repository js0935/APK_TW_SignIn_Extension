// Pure reporting helpers: monthly calendar, monthly report, weekly statistics and CSV export.
import { getTaipeiDateKey } from './time.js';
import { isValidDateKey } from './schema.js';

const pad2 = (value) => String(value).padStart(2, '0');
const ISO_WEEK_PATTERN = /^(\d{4})-W(\d{2})$/;

function normalizeYearMonth(year, month) {
  const y = Number(year);
  const m = Number(month);
  if (!Number.isInteger(y) || y < 1970 || y > 9999 || !Number.isInteger(m) || m < 1 || m > 12) {
    throw new RangeError('Invalid year or month');
  }
  return { year: y, month: m };
}

function isoOrEmpty(timestamp) {
  const value = Number(timestamp);
  if (!Number.isFinite(value) || value <= 0) return '';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : date.toISOString();
}

function normalizeHistoryRows(history) {
  if (!Array.isArray(history)) return [];
  const byDate = new Map();
  for (const item of history) {
    if (!item || typeof item !== 'object' || !isValidDateKey(item.date)) continue;
    const existing = byDate.get(item.date);
    const timestamp = Number.isFinite(item.timestamp) ? item.timestamp : 0;
    if (!existing || timestamp > existing.timestamp) {
      byDate.set(item.date, {
        date: item.date,
        timestamp,
        trigger: typeof item.trigger === 'string' ? item.trigger.slice(0, 20) : ''
      });
    }
  }
  return [...byDate.values()].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}

export function csvEscape(value) {
  const text = value === null || value === undefined ? '' : String(value);
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function shiftDateKeyByDays(dateKey, delta) {
  const [year, month, day] = dateKey.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day + delta));
  return `${date.getUTCFullYear()}-${pad2(date.getUTCMonth() + 1)}-${pad2(date.getUTCDate())}`;
}

/**
 * Builds a compact recent-days heatmap for the options page.
 * Returns { days, todayKey, signedDays, successRate, cells: [{ date, signed, trigger, isToday }] }.
 */
export function buildHistoryHeatmap(history, days = 90, { todayKey = getTaipeiDateKey() } = {}) {
  const count = Math.min(366, Math.max(1, Math.round(Number(days) || 90)));
  const today = isValidDateKey(todayKey) ? todayKey : getTaipeiDateKey();
  const byDate = new Map(normalizeHistoryRows(history).map((row) => [row.date, row]));
  const cells = [];
  let signedDays = 0;
  for (let offset = count - 1; offset >= 0; offset--) {
    const date = shiftDateKeyByDays(today, -offset);
    const row = byDate.get(date);
    const signed = !!row;
    if (signed) signedDays += 1;
    cells.push({
      date,
      signed,
      trigger: row?.trigger || '',
      isToday: date === today
    });
  }
  return {
    days: count,
    todayKey: today,
    signedDays,
    successRate: Math.round((signedDays / count) * 100),
    cells
  };
}

/**
 * Builds a Monday-first month calendar grid for the given history.
 * Returns { monthKey, year, month, daysInMonth, signedCount, weeks } where each
 * cell is { date, day, inMonth, signed, trigger, isToday }.
 */
export function buildMonthCalendar(history, year, month, { todayKey = null } = {}) {
  const normalized = normalizeYearMonth(year, month);
  const y = normalized.year;
  const m = normalized.month;

  const signedByDate = new Map();
  for (const item of normalizeHistoryRows(history)) signedByDate.set(item.date, item);

  const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const firstWeekday = (new Date(Date.UTC(y, m - 1, 1)).getUTCDay() + 6) % 7; // Monday = 0
  const totalCells = Math.ceil((firstWeekday + daysInMonth) / 7) * 7;
  const firstCell = new Date(Date.UTC(y, m - 1, 1 - firstWeekday));
  const cells = [];
  let signedCount = 0;

  for (let index = 0; index < totalCells; index += 1) {
    const dayDate = new Date(firstCell.getTime() + index * 86400000);
    const date = `${dayDate.getUTCFullYear()}-${pad2(dayDate.getUTCMonth() + 1)}-${pad2(dayDate.getUTCDate())}`;
    const inMonth = dayDate.getUTCFullYear() === y && dayDate.getUTCMonth() === m - 1;
    const signedInfo = signedByDate.get(date);
    const signed = !!signedInfo;
    if (inMonth && signed) signedCount += 1;
    cells.push({
      date,
      day: dayDate.getUTCDate(),
      inMonth,
      signed,
      trigger: signedInfo?.trigger || null,
      isToday: typeof todayKey === 'string' && date === todayKey
    });
  }

  const weeks = [];
  for (let index = 0; index < cells.length; index += 7) weeks.push(cells.slice(index, index + 7));

  return {
    monthKey: `${y}-${pad2(m)}`,
    year: y,
    month: m,
    daysInMonth,
    signedCount,
    weeks
  };
}

/**
 * Builds a monthly summary. When `todayKey` falls inside the requested month,
 * only elapsed days are counted in trackedDays / missedDays / successRate.
 */
export function buildMonthlyReport(history, year, month, { todayKey = null } = {}) {
  const calendar = buildMonthCalendar(history, year, month, { todayKey });
  const { monthKey, daysInMonth } = calendar;
  const isCurrentMonth = typeof todayKey === 'string' && todayKey.startsWith(`${monthKey}-`);
  const cutoffDay = isCurrentMonth ? Number(todayKey.slice(8, 10)) || daysInMonth : daysInMonth;

  const signedDates = new Set();
  const byTrigger = {};
  for (const week of calendar.weeks) {
    for (const cell of week) {
      if (!cell.inMonth || !cell.signed) continue;
      const day = Number(cell.date.slice(8, 10));
      if (day > cutoffDay) continue;
      signedDates.add(cell.date);
      const trigger = cell.trigger || 'unknown';
      byTrigger[trigger] = (byTrigger[trigger] || 0) + 1;
    }
  }

  const trackedDays = cutoffDay;
  const signedDays = signedDates.size;
  const missedDays = Math.max(0, trackedDays - signedDays);
  const successRate = trackedDays > 0 ? Math.round((signedDays / trackedDays) * 100) : 0;

  return {
    monthKey,
    year: calendar.year,
    month: calendar.month,
    daysInMonth,
    trackedDays,
    signedDays,
    missedDays,
    successRate,
    byTrigger
  };
}

/** Exports daily history as CSV with ascending dates: date,signedAt,trigger. */
export function historyToCsv(history) {
  const lines = ['date,signedAt,trigger'];
  for (const item of normalizeHistoryRows(history)) {
    lines.push(
      [csvEscape(item.date), csvEscape(isoOrEmpty(item.timestamp)), csvEscape(item.trigger)].join(',')
    );
  }
  return lines.join('\n');
}

/** Exports weekly claim history as CSV: week,claimedAt,trigger. */
export function weeklyHistoryToCsv(weeklyHistory) {
  const byWeek = new Map();
  for (const item of Array.isArray(weeklyHistory) ? weeklyHistory : []) {
    if (!item || typeof item !== 'object' || !ISO_WEEK_PATTERN.test(item.week || '')) continue;
    const existing = byWeek.get(item.week);
    const timestamp = Number.isFinite(item.timestamp) ? item.timestamp : 0;
    if (!existing || timestamp > existing.timestamp) {
      byWeek.set(item.week, {
        week: item.week,
        timestamp,
        trigger: typeof item.trigger === 'string' ? item.trigger.slice(0, 20) : ''
      });
    }
  }
  const rows = [...byWeek.values()].sort((a, b) => (a.week < b.week ? -1 : a.week > b.week ? 1 : 0));
  const lines = ['week,claimedAt,trigger'];
  for (const item of rows) {
    lines.push(
      [csvEscape(item.week), csvEscape(isoOrEmpty(item.timestamp)), csvEscape(item.trigger)].join(',')
    );
  }
  return lines.join('\n');
}

/** Exports every day of a month calendar as CSV: date,signed,trigger. */
export function monthCalendarToCsv(calendar) {
  const lines = ['date,signed,trigger'];
  if (!calendar || !Array.isArray(calendar.weeks)) return lines.join('\n');
  for (const week of calendar.weeks) {
    for (const cell of Array.isArray(week) ? week : []) {
      if (!cell || !cell.inMonth) continue;
      lines.push(
        [csvEscape(cell.date), cell.signed ? 'true' : 'false', csvEscape(cell.trigger || '')].join(',')
      );
    }
  }
  return lines.join('\n');
}

/** Shifts an ISO week id (e.g. 2026-W52) by deltaWeeks. Returns null for invalid input. */
export function shiftIsoWeekId(weekId, deltaWeeks = 0) {
  const match = ISO_WEEK_PATTERN.exec(String(weekId || ''));
  if (!match) return null;
  const year = Number(match[1]);
  const week = Number(match[2]);
  if (week < 1 || week > 53) return null;
  const delta = Number(deltaWeeks);
  if (!Number.isFinite(delta)) return null;
  const jan4 = new Date(Date.UTC(year, 0, 4));
  const jan4Dow = jan4.getUTCDay() || 7; // Monday = 1 ... Sunday = 7
  const week1Monday = new Date(jan4.getTime() - (jan4Dow - 1) * 86400000);
  const monday = new Date(week1Monday.getTime() + (week - 1 + Math.trunc(delta)) * 7 * 86400000);
  const dayNumber = monday.getUTCDay() || 7;
  const thursday = new Date(monday.getTime() + (4 - dayNumber) * 86400000);
  const isoYear = thursday.getUTCFullYear();
  const yearStart = new Date(Date.UTC(isoYear, 0, 1));
  const isoWeek = Math.ceil(((thursday - yearStart) / 86400000 + 1) / 7);
  return `${isoYear}-W${String(isoWeek).padStart(2, '0')}`;
}

/**
 * Computes weekly claim statistics from the weekly history.
 * `currentStreak` counts consecutive claimed weeks ending at the current week
 * (or the week before when the current week is still pending).
 */
export function computeWeeklyStats(weeklyHistory, currentWeekId, { recentCount = 8, monthKey = null } = {}) {
  const byWeek = new Map();
  for (const item of Array.isArray(weeklyHistory) ? weeklyHistory : []) {
    if (!item || typeof item !== 'object' || !ISO_WEEK_PATTERN.test(item.week || '')) continue;
    const existing = byWeek.get(item.week);
    const timestamp = Number.isFinite(item.timestamp) ? item.timestamp : 0;
    if (!existing || timestamp > existing.timestamp) {
      byWeek.set(item.week, { week: item.week, timestamp, trigger: item.trigger || null });
    }
  }
  const weeks = [...byWeek.keys()].sort();
  const weekSet = new Set(weeks);
  const current = ISO_WEEK_PATTERN.test(currentWeekId || '') ? currentWeekId : null;

  let currentStreak = 0;
  if (current) {
    let cursor = weekSet.has(current) ? current : shiftIsoWeekId(current, -1);
    while (cursor && weekSet.has(cursor)) {
      currentStreak += 1;
      cursor = shiftIsoWeekId(cursor, -1);
    }
  }

  let bestStreak = 0;
  let run = 0;
  for (let index = 0; index < weeks.length; index += 1) {
    if (index > 0 && shiftIsoWeekId(weeks[index - 1], 1) === weeks[index]) run += 1;
    else run = 1;
    if (run > bestStreak) bestStreak = run;
  }

  const month = typeof monthKey === 'string' && monthKey ? monthKey : getTaipeiDateKey();
  let claimedThisMonth = 0;
  for (const item of byWeek.values()) {
    const timestamp = Number(item.timestamp);
    if (Number.isFinite(timestamp) && timestamp > 0) {
      if (getTaipeiDateKey(new Date(timestamp)).startsWith(month)) claimedThisMonth += 1;
    }
  }

  const lastClaimedWeek = weeks.length ? weeks[weeks.length - 1] : null;
  const lastClaimedAt = lastClaimedWeek ? Number(byWeek.get(lastClaimedWeek).timestamp) || null : null;

  const recentWeeks = [];
  if (current) {
    const count = Math.max(1, Math.min(52, Math.floor(Number(recentCount) || 8)));
    for (let offset = count - 1; offset >= 0; offset -= 1) {
      const week = shiftIsoWeekId(current, -offset);
      if (week) recentWeeks.push({ week, claimed: weekSet.has(week), isCurrent: week === current });
    }
  }

  return {
    totalWeeks: weeks.length,
    currentStreak,
    bestStreak,
    claimedThisMonth,
    lastClaimedWeek,
    lastClaimedAt,
    recentWeeks
  };
}
