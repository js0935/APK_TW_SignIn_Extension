// Pure date/time helpers shared by the extension (no chrome.* dependencies).

export const TAIPEI_TIME_ZONE = 'Asia/Taipei';
// Asia/Taipei has no daylight saving time; the fixed offset keeps schedule math simple.
const TAIPEI_OFFSET_MINUTES = 8 * 60;

/**
 * Returns the calendar date parts of the given instant in the forum's timezone (Asia/Taipei).
 */
export function getTaipeiDateParts(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: TAIPEI_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).formatToParts(date);
  const pick = (type) => parts.find((p) => p.type === type)?.value;
  return {
    year: Number(pick('year')),
    month: Number(pick('month')),
    day: Number(pick('day'))
  };
}

/**
 * Returns the full calendar date/time parts of the given instant in Asia/Taipei.
 */
export function getTaipeiDateTimeParts(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: TAIPEI_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23'
  }).formatToParts(date);
  const pick = (type) => parts.find((p) => p.type === type)?.value;
  return {
    year: Number(pick('year')),
    month: Number(pick('month')),
    day: Number(pick('day')),
    hour: Number(pick('hour')),
    minute: Number(pick('minute')),
    second: Number(pick('second'))
  };
}

/**
 * Converts a Taipei wall-clock date/time into the corresponding UTC instant.
 */
export function taipeiDateTimeToDate(year, month, day, hours = 0, minutes = 0, seconds = 0) {
  return new Date(
    Date.UTC(year, month - 1, day, hours, minutes, seconds) - TAIPEI_OFFSET_MINUTES * 60 * 1000
  );
}

/**
 * Stable day key (YYYY-MM-DD) in Asia/Taipei, used to track "signed today".
 */
export function getTaipeiDateKey(date = new Date()) {
  const { year, month, day } = getTaipeiDateParts(date);
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/**
 * ISO-8601 week id (e.g. 2026-W53) for the Taipei calendar date.
 * Weeks start on Monday; week 1 is the week containing the first Thursday.
 */
export function getIsoWeekId(date = new Date()) {
  const { year, month, day } = getTaipeiDateParts(date);
  const target = new Date(Date.UTC(year, month - 1, day));
  const dayNumber = target.getUTCDay() || 7; // Monday = 1 ... Sunday = 7
  target.setUTCDate(target.getUTCDate() + 4 - dayNumber); // Thursday of this week
  const isoYear = target.getUTCFullYear();
  const yearStart = new Date(Date.UTC(isoYear, 0, 1));
  const week = Math.ceil(((target - yearStart) / 86400000 + 1) / 7);
  return `${isoYear}-W${String(week).padStart(2, '0')}`;
}
