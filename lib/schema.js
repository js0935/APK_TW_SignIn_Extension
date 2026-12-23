// Pure normalization / merge helpers for stored data and backups.

export const CURRENT_SCHEMA_VERSION = 2;
export const DEFAULT_LOG_LIMIT = 50;
export const DEFAULT_HISTORY_LIMIT = 180;

export function isValidDateKey(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

function normalizeLimit(limit, fallback) {
  const value = Number(limit);
  return Number.isFinite(value) && value > 0 ? Math.floor(value) : fallback;
}

export function normalizeLogs(logs, limit = DEFAULT_LOG_LIMIT) {
  const max = normalizeLimit(limit, DEFAULT_LOG_LIMIT);
  if (!Array.isArray(logs)) return [];
  return logs
    .filter((item) => item && typeof item === 'object' && typeof item.message === 'string')
    .map((item) => ({
      timestamp: Number.isFinite(item.timestamp) ? item.timestamp : 0,
      message: item.message.slice(0, 500),
      success: item.success !== false
    }))
    .sort((a, b) => b.timestamp - a.timestamp)
    .slice(0, max);
}

export function normalizeHistory(history, limit = DEFAULT_HISTORY_LIMIT, cutoffDateKey = null) {
  const max = normalizeLimit(limit, DEFAULT_HISTORY_LIMIT);
  if (!Array.isArray(history)) return [];
  const cutoff = isValidDateKey(cutoffDateKey) ? cutoffDateKey : null;
  const byDate = new Map();
  for (const item of history) {
    if (!item || typeof item !== 'object' || !isValidDateKey(item.date)) continue;
    if (cutoff && item.date < cutoff) continue;
    const entry = {
      date: item.date,
      timestamp: Number.isFinite(item.timestamp) ? item.timestamp : Date.parse(`${item.date}T00:00:00Z`) || 0,
      trigger: typeof item.trigger === 'string' ? item.trigger.slice(0, 20) : 'import'
    };
    const existing = byDate.get(entry.date);
    if (!existing || entry.timestamp > existing.timestamp) byDate.set(entry.date, entry);
  }
  return [...byDate.values()].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0)).slice(0, max);
}

export function mergeLogs(existing, incoming, limit = DEFAULT_LOG_LIMIT) {
  const max = normalizeLimit(limit, DEFAULT_LOG_LIMIT);
  const merged = new Map();
  for (const item of [
    ...(Array.isArray(existing) ? existing : []),
    ...(Array.isArray(incoming) ? incoming : [])
  ]) {
    if (!item || typeof item !== 'object' || typeof item.message !== 'string') continue;
    const entry = {
      timestamp: Number.isFinite(item.timestamp) ? item.timestamp : 0,
      message: item.message.slice(0, 500),
      success: item.success !== false
    };
    merged.set(`${entry.timestamp}|${entry.message}|${entry.success}`, entry);
  }
  return [...merged.values()].sort((a, b) => b.timestamp - a.timestamp).slice(0, max);
}

export function mergeHistory(existing, incoming, limit = DEFAULT_HISTORY_LIMIT) {
  const max = normalizeLimit(limit, DEFAULT_HISTORY_LIMIT);
  const merged = new Map();
  const add = (list) => {
    for (const item of Array.isArray(list) ? list : []) {
      if (!item || typeof item !== 'object' || !isValidDateKey(item.date)) continue;
      const entry = {
        date: item.date,
        timestamp: Number.isFinite(item.timestamp)
          ? item.timestamp
          : Date.parse(`${item.date}T00:00:00Z`) || 0,
        trigger: typeof item.trigger === 'string' ? item.trigger.slice(0, 20) : 'import'
      };
      const current = merged.get(entry.date);
      if (!current || entry.timestamp > current.timestamp) merged.set(entry.date, entry);
    }
  };
  add(existing);
  add(incoming);
  return [...merged.values()].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0)).slice(0, max);
}

export function normalizeWeeklyHistory(history, limit = 260) {
  const max = normalizeLimit(limit, 260);
  if (!Array.isArray(history)) return [];
  const byWeek = new Map();
  for (const item of history) {
    if (!item || typeof item !== 'object' || !/^\d{4}-W\d{2}$/.test(item.week || '')) continue;
    const entry = {
      week: item.week,
      timestamp: Number.isFinite(item.timestamp) ? item.timestamp : 0,
      trigger: typeof item.trigger === 'string' ? item.trigger.slice(0, 20) : 'auto'
    };
    const current = byWeek.get(entry.week);
    if (!current || entry.timestamp > current.timestamp) byWeek.set(entry.week, entry);
  }
  return [...byWeek.values()].sort((a, b) => (a.week < b.week ? 1 : a.week > b.week ? -1 : 0)).slice(0, max);
}

export function mergeWeeklyHistory(existing, incoming, limit = 260) {
  return normalizeWeeklyHistory([...(existing || []), ...(incoming || [])], limit);
}
