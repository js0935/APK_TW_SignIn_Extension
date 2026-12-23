// Pure scheduling helpers (no chrome.* dependencies).
import { TAIPEI_TIME_ZONE, getTaipeiDateTimeParts, taipeiDateTimeToDate } from './time.js';

export const DEFAULT_SIGN_IN_TIME = '00:03';
export const DEFAULT_REMINDER_TIME = '22:00';
export const DEFAULT_WEEKLY_TASK_TIME = '00:10';
export const DEFAULT_RETRY_CUTOFF_TIME = '23:30';
export const SIGN_IN_TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

export function isValidTime(value) {
  return typeof value === 'string' && SIGN_IN_TIME_PATTERN.test(value);
}

export function parseTime(value) {
  if (!isValidTime(value)) return null;
  const [hours, minutes] = value.split(':').map(Number);
  return { hours, minutes };
}

export function isValidScheduleTimeZone(value) {
  return value === 'local' || value === TAIPEI_TIME_ZONE;
}

export function isWeekend(date, { timeZone = 'local' } = {}) {
  const target = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(target.getTime())) return false;
  if (timeZone === TAIPEI_TIME_ZONE) {
    const parts = getTaipeiDateTimeParts(target);
    const weekday = new Date(Date.UTC(parts.year, parts.month - 1, parts.day)).getUTCDay();
    return weekday === 0 || weekday === 6;
  }
  const weekday = target.getDay();
  return weekday === 0 || weekday === 6;
}

function getTaipeiTodayScheduledTime(now, parsed) {
  const parts = getTaipeiDateTimeParts(now);
  return taipeiDateTimeToDate(parts.year, parts.month, parts.day, parsed.hours, parsed.minutes);
}

/**
 * Today's scheduled occurrence.
 * By default the browser's local timezone is used; pass `timeZone: 'Asia/Taipei'`
 * to align the schedule with the forum's fixed UTC+8 calendar instead.
 */
export function getTodayScheduledTime(now, timeStr, { timeZone = 'local' } = {}) {
  const parsed = parseTime(timeStr) || parseTime(DEFAULT_SIGN_IN_TIME);
  if (timeZone === TAIPEI_TIME_ZONE) return getTaipeiTodayScheduledTime(now, parsed);
  const target = new Date(now.getTime());
  target.setHours(parsed.hours, parsed.minutes, 0, 0);
  return target;
}

/**
 * Next scheduled occurrence strictly after `now`.
 * If today's time has already passed (or is exactly now), returns tomorrow's occurrence.
 */
export function getNextScheduledTime(now, timeStr, { timeZone = 'local', skipWeekends = false } = {}) {
  const parsed = parseTime(timeStr) || parseTime(DEFAULT_SIGN_IN_TIME);
  let candidate;
  if (timeZone === TAIPEI_TIME_ZONE) {
    const target = getTaipeiTodayScheduledTime(now, parsed);
    if (target.getTime() <= now.getTime()) {
      const parts = getTaipeiDateTimeParts(now);
      const tomorrow = new Date(Date.UTC(parts.year, parts.month - 1, parts.day + 1));
      candidate = taipeiDateTimeToDate(
        tomorrow.getUTCFullYear(),
        tomorrow.getUTCMonth() + 1,
        tomorrow.getUTCDate(),
        parsed.hours,
        parsed.minutes
      );
    } else {
      candidate = target;
    }
  } else {
    const target = getTodayScheduledTime(now, timeStr, { timeZone });
    if (target.getTime() <= now.getTime()) target.setDate(target.getDate() + 1);
    candidate = target;
  }
  if (skipWeekends) {
    for (let i = 0; i < 7 && isWeekend(candidate, { timeZone }); i++) {
      candidate = getNextScheduledTime(candidate, timeStr, { timeZone, skipWeekends: false });
    }
  }
  return candidate;
}

/**
 * Next occurrence of a weekday (1 = Monday ... 7 = Sunday) at `timeStr`, strictly after `now`.
 */
export function getNextWeeklyScheduledTime(now, timeStr, { timeZone = 'local', weekday = 1 } = {}) {
  const parsed = parseTime(timeStr) || parseTime(DEFAULT_WEEKLY_TASK_TIME);
  const targetWeekday = ((((Math.floor(weekday) - 1) % 7) + 7) % 7) + 1;

  if (timeZone === TAIPEI_TIME_ZONE) {
    const parts = getTaipeiDateTimeParts(now);
    const todayUtc = Date.UTC(parts.year, parts.month - 1, parts.day);
    const todayWeekday = new Date(todayUtc).getUTCDay() || 7;
    const delta = (targetWeekday - todayWeekday + 7) % 7;
    let candidateUtc = todayUtc + delta * 86400000;
    let candidateDate = new Date(candidateUtc);
    let candidate = taipeiDateTimeToDate(
      candidateDate.getUTCFullYear(),
      candidateDate.getUTCMonth() + 1,
      candidateDate.getUTCDate(),
      parsed.hours,
      parsed.minutes
    );
    if (candidate.getTime() <= now.getTime()) {
      candidateUtc += 7 * 86400000;
      candidateDate = new Date(candidateUtc);
      candidate = taipeiDateTimeToDate(
        candidateDate.getUTCFullYear(),
        candidateDate.getUTCMonth() + 1,
        candidateDate.getUTCDate(),
        parsed.hours,
        parsed.minutes
      );
    }
    return candidate;
  }

  const candidate = getTodayScheduledTime(now, timeStr, { timeZone });
  const todayWeekday = candidate.getDay() || 7;
  const delta = (targetWeekday - todayWeekday + 7) % 7;
  candidate.setDate(candidate.getDate() + delta);
  if (candidate.getTime() <= now.getTime()) candidate.setDate(candidate.getDate() + 7);
  return candidate;
}

/**
 * Exponential backoff (optional) with up to 10% positive jitter.
 * Attempt 1 uses the configured base interval; attempt 2 doubles it, etc.
 */
export function computeRetryDelayMs({
  attempt,
  baseIntervalMinutes,
  backoff = true,
  random = Math.random,
  maxDelayMinutes = 240
} = {}) {
  const safeBase = Math.max(1, Number(baseIntervalMinutes) || 30);
  const safeAttempt = Math.max(1, Math.floor(Number(attempt) || 1));
  const safeMax = Math.max(safeBase, Number(maxDelayMinutes) || 240);
  let minutes = safeBase;
  if (backoff) {
    minutes = Math.min(safeMax, safeBase * 2 ** Math.min(safeAttempt - 1, 10));
  }
  const jitter = backoff ? minutes * 0.1 * Math.min(1, Math.max(0, Number(random()) || 0)) : 0;
  return Math.round((minutes + jitter) * 60 * 1000);
}

/**
 * Returns true when the local time of `date` falls inside [start, end).
 * Ranges that cross midnight (e.g. 23:00–08:00) are supported.
 */
export function isWithinQuietHours(date, start, end) {
  const startTime = parseTime(start);
  const endTime = parseTime(end);
  if (!startTime || !endTime) return false;
  const startMinutes = startTime.hours * 60 + startTime.minutes;
  const endMinutes = endTime.hours * 60 + endTime.minutes;
  if (startMinutes === endMinutes) return false;
  const current = date.getHours() * 60 + date.getMinutes();
  if (startMinutes < endMinutes) {
    return current >= startMinutes && current < endMinutes;
  }
  return current >= startMinutes || current < endMinutes;
}
