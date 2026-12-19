/**
 * Shared timezone-safe exam date/time utilities.
 *
 * Contract:
 * - Database stores exam timestamps (`start_at`, `end_at`) in UTC DATETIME (`YYYY-MM-DD HH:MM:SS`).
 * - Backend reads them as raw strings (`dateStrings: ["DATE", "DATETIME"]`) and serializes
 *   them as canonical ISO 8601 UTC strings (`YYYY-MM-DDTHH:MM:SS.000Z`).
 * - `<input type="datetime-local">` holds local wall-clock strings (`YYYY-MM-DDTHH:mm`).
 * - Submitting converts local wall-clock input into an offset-aware ISO 8601 string
 *   (e.g. `2026-12-20T14:30:00+03:30`) using the offset valid on that specific date (DST-safe).
 * - Display helpers ALWAYS format canonical UTC timestamps into the user's local timezone
 *   instead of slicing raw UTC strings.
 */

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function parseTimestamp(val?: string | null): Date | null {
  if (!val) return null;
  const raw = String(val).trim();
  if (!raw) return null;

  // Handle SQL UTC string "YYYY-MM-DD HH:MM:SS" safely as UTC
  if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}(:\d{2})?$/.test(raw)) {
    const normalized = raw.length === 16 ? `${raw.replace(" ", "T")}:00Z` : `${raw.replace(" ", "T")}Z`;
    const d = new Date(normalized);
    return isNaN(d.getTime()) ? null : d;
  }

  // Handle naive ISO "YYYY-MM-DDTHH:MM(:SS)?" safely as UTC
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/.test(raw)) {
    const normalized = raw.length === 16 ? `${raw}:00Z` : `${raw}Z`;
    const d = new Date(normalized);
    return isNaN(d.getTime()) ? null : d;
  }

  const d = new Date(raw);
  return isNaN(d.getTime()) ? null : d;
}

/**
 * Converts a canonical ISO timestamp (or SQL UTC DATETIME string) into
 * the exact `YYYY-MM-DDTHH:mm` value expected by `<input type="datetime-local">`.
 */
export function isoToLocalInput(iso?: string | null): string {
  const d = parseTimestamp(iso);
  if (!d) return "";
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}T${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

/**
 * Converts a `<input type="datetime-local">` value (`YYYY-MM-DDTHH:mm` or `:SS`)
 * into an explicit offset-aware ISO 8601 string (e.g. `2026-12-20T14:30:00+03:30`).
 * Preserves the exact selected wall-clock date/time and uses the browser timezone
 * offset applicable to that specific date/time (handles DST boundaries accurately).
 */
export function localInputToOffsetIso(val?: string | null): string | null {
  if (!val || !val.trim()) return null;
  const raw = val.trim();
  const m = raw.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/);
  if (!m) {
    const fallback = new Date(raw);
    return isNaN(fallback.getTime()) ? null : fallback.toISOString();
  }

  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  const hour = Number(m[4]);
  const minute = Number(m[5]);
  const second = Number(m[6] || 0);

  if (
    month < 1 || month > 12 ||
    day < 1 || day > 31 ||
    hour < 0 || hour > 23 ||
    minute < 0 || minute > 59 ||
    second < 0 || second > 59
  ) {
    return null;
  }

  const localDate = new Date(year, month - 1, day, hour, minute, second, 0);
  // Reject calendar rollovers (e.g. Feb 30 -> Mar 2)
  if (
    isNaN(localDate.getTime()) ||
    localDate.getFullYear() !== year ||
    localDate.getMonth() !== month - 1 ||
    localDate.getDate() !== day ||
    localDate.getHours() !== hour ||
    localDate.getMinutes() !== minute
  ) {
    return null;
  }

  // getTimezoneOffset() returns minutes behind UTC (e.g. -210 for UTC+03:30, +480 for UTC-08:00)
  const offsetMinutes = -localDate.getTimezoneOffset();
  const sign = offsetMinutes >= 0 ? "+" : "-";
  const absOffset = Math.abs(offsetMinutes);
  const offH = pad2(Math.floor(absOffset / 60));
  const offM = pad2(absOffset % 60);

  return `${pad2(year)}-${pad2(month)}-${pad2(day)}T${pad2(hour)}:${pad2(minute)}:${pad2(second)}${sign}${offH}:${offM}`;
}

/**
 * Formats a canonical ISO timestamp in the user's local timezone as `YYYY-MM-DD HH:mm`.
 */
export function formatLocalDateTime(val?: string | null): string {
  const d = parseTimestamp(val);
  if (!d) return "";
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

/**
 * Formats a canonical ISO timestamp in the user's local timezone as `YYYY-MM-DD`.
 */
export function formatLocalDate(val?: string | null): string {
  const d = parseTimestamp(val);
  if (!d) return "";
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

/**
 * Returns a human-readable label for the current browser timezone (e.g. `Asia/Tehran (UTC+03:30)`).
 */
export function getLocalTimezoneLabel(): string {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || "";
    const offsetMinutes = -new Date().getTimezoneOffset();
    const sign = offsetMinutes >= 0 ? "+" : "-";
    const abs = Math.abs(offsetMinutes);
    const utcLabel = `UTC${sign}${pad2(Math.floor(abs / 60))}:${pad2(abs % 60)}`;
    return tz ? `${tz} (${utcLabel})` : utcLabel;
  } catch {
    return "Local Time";
  }
}
