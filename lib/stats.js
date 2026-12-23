// Pure statistics helpers (no chrome.* dependencies).

const pad2 = (value) => String(value).padStart(2, '0');

/**
 * Returns the YYYY-MM-DD key for `offsetDays` before the given YYYY-MM-DD key.
 * Uses UTC arithmetic so daylight-saving transitions cannot shift the calendar day.
 */
export function shiftDateKey(dateKey, offsetDays) {
  const [year, month, day] = String(dateKey).split('-').map(Number);
  const shifted = new Date(Date.UTC(year, month - 1, day) - offsetDays * 86400000);
  return `${shifted.getUTCFullYear()}-${pad2(shifted.getUTCMonth() + 1)}-${pad2(shifted.getUTCDate())}`;
}

/**
 * Computes streak / monthly / total statistics from the history array.
 * `todayKey` must be a YYYY-MM-DD key in the forum's timezone.
 */
export function computeStats(history, todayKey, recentLimit = 30) {
  const items = Array.isArray(history) ? history.filter((item) => item && typeof item.date === 'string') : [];
  const successDays = new Set(items.map((item) => item.date));

  let streak = 0;
  // If today is not signed yet, the streak may still be alive through yesterday.
  let offset = successDays.has(todayKey) ? 0 : 1;
  while (successDays.has(shiftDateKey(todayKey, offset))) {
    streak += 1;
    offset += 1;
  }

  const monthPrefix = `${todayKey.slice(0, 7)}-`;
  const thisMonth = [...successDays].filter((date) => date.startsWith(monthPrefix)).length;

  return {
    totalDays: successDays.size,
    streak,
    thisMonth,
    lastDate: items[0]?.date || null,
    recent: items.slice(0, recentLimit)
  };
}
