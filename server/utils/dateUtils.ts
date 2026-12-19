/**
 * Timezone-safe date-only (YYYY-MM-DD) helpers.
 * Prevents local-midnight Date objects returned by mysql2 (or UTC ISO strings)
 * from shifting backward or forward by a day when serialized.
 */

const DATE_ONLY_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/;

export function isValidDateOnly(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const trimmed = value.trim();
  const match = trimmed.match(DATE_ONLY_REGEX);
  if (!match) return false;
  const year = parseInt(match[1], 10);
  const month = parseInt(match[2], 10);
  const day = parseInt(match[3], 10);
  if (year < 1900 || year > 2199 || month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }
  // Validate exact calendar date (rejects Feb 30, Apr 31, etc.) using UTC arithmetic only
  const check = new Date(Date.UTC(year, month - 1, day));
  return (
    check.getUTCFullYear() === year &&
    check.getUTCMonth() === month - 1 &&
    check.getUTCDate() === day
  );
}

/**
 * Extracts a YYYY-MM-DD calendar date without applying UTC conversion to Date objects.
 * - For Date instances (e.g. mysql2 DATE parsed at local midnight), reads local Y/M/D directly.
 * - For strings ("2026-12-20" or "2026-12-20T00:00:00..."), extracts the leading YYYY-MM-DD directly.
 */
export function formatDateOnly(value: unknown): string {
  if (value === null || value === undefined || value === "") return "";
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return "";
    const y = value.getFullYear();
    const m = String(value.getMonth() + 1).padStart(2, "0");
    const d = String(value.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }
  const str = String(value).trim();
  const match = str.match(/^(\d{4}-\d{2}-\d{2})/);
  return match ? match[1] : "";
}

/**
 * Returns today's calendar date as YYYY-MM-DD in the given IANA timezone (or server local time).
 */
export function getLocalTodayDateOnly(timezone?: string): string {
  const now = new Date();
  if (timezone) {
    try {
      const formatter = new Intl.DateTimeFormat("en-CA", {
        timeZone: timezone,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      });
      const parts = formatter.formatToParts(now);
      const map: Record<string, string> = {};
      for (const p of parts) map[p.type] = p.value;
      if (map.year && map.month && map.day) {
        return `${map.year}-${map.month}-${map.day}`;
      }
    } catch {
      // Fallback to local calendar fields below
    }
  }
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}
