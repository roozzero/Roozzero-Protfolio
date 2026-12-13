export type SessionAvailabilityState =
  | "other_day"
  | "before_start"
  | "live"
  | "ended"
  | "cancelled"
  | "unscheduled";

export interface SessionAvailability {
  canJoin: boolean;
  state: SessionAvailabilityState;
  label: string;
  message: string;
  scheduledDate: string;
  scheduledTime: string;
  endTime: string;
  durationMinutes: number;
  timezone: string;
}

export const DEFAULT_ACADEMY_TIMEZONE =
  process.env.ACADEMY_TIMEZONE || "Asia/Tehran";

export function parseDurationMinutes(duration?: string | null): number {
  if (!duration) return 90;
  const raw = String(duration).trim().toLowerCase();
  if (!raw) return 90;

  let totalMinutes = 0;
  const hourMatch = raw.match(/(\d+(?:\.\d+)?)\s*(?:h|hr|hrs|hour|hours)/);
  const minMatch = raw.match(/(\d+(?:\.\d+)?)\s*(?:m|min|mins|minute|minutes)/);

  if (hourMatch) totalMinutes += Math.round(parseFloat(hourMatch[1]) * 60);
  if (minMatch) totalMinutes += Math.round(parseFloat(minMatch[1]));

  if (totalMinutes > 0) return Math.min(Math.max(totalMinutes, 15), 720);

  const numOnly = parseFloat(raw);
  if (!Number.isNaN(numOnly) && numOnly > 0) {
    return numOnly <= 12 ? Math.round(numOnly * 60) : Math.min(Math.round(numOnly), 720);
  }
  return 90;
}

export function parseTimeToMinutes(timeStr?: string | null): { hours: number; minutes: number; formatted: string } | null {
  if (!timeStr) return null;
  const cleaned = String(timeStr).trim();
  const match = cleaned.match(/^(\d{1,2}):(\d{2})(?::\d{2})?\s*(AM|PM)?$/i);
  if (!match) return null;

  let hours = parseInt(match[1], 10);
  const minutes = parseInt(match[2], 10);
  const meridiem = match[3]?.toUpperCase();

  if (minutes < 0 || minutes > 59) return null;
  if (meridiem) {
    if (hours < 1 || hours > 12) return null;
    if (meridiem === "PM" && hours !== 12) hours += 12;
    if (meridiem === "AM" && hours === 12) hours = 0;
  } else if (hours < 0 || hours > 23) {
    return null;
  }

  const formatted = `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
  return { hours, minutes, formatted };
}

function normalizeDateYmd(dateVal?: string | Date | null): string | null {
  if (!dateVal) return null;
  if (dateVal instanceof Date && !Number.isNaN(dateVal.getTime())) {
    const y = dateVal.getFullYear();
    const m = String(dateVal.getMonth() + 1).padStart(2, "0");
    const d = String(dateVal.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }
  const str = String(dateVal).trim();
  const match = str.match(/^(\d{4}-\d{2}-\d{2})/);
  return match ? match[1] : null;
}

function getNowInTimezone(timezone: string, nowDate: Date = new Date()): { dateYmd: string; minutesOfDay: number; resolvedTimezone: string } {
  let resolvedTz = timezone || DEFAULT_ACADEMY_TIMEZONE;
  try {
    const formatter = new Intl.DateTimeFormat("en-CA", {
      timeZone: resolvedTz,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false
    });
    const parts = formatter.formatToParts(nowDate);
    const map: Record<string, string> = {};
    for (const p of parts) map[p.type] = p.value;
    const hour = parseInt(map.hour || "0", 10) % 24;
    const minute = parseInt(map.minute || "0", 10);
    return {
      dateYmd: `${map.year}-${map.month}-${map.day}`,
      minutesOfDay: hour * 60 + minute,
      resolvedTimezone: resolvedTz
    };
  } catch {
    resolvedTz = "UTC";
    return {
      dateYmd: nowDate.toISOString().slice(0, 10),
      minutesOfDay: nowDate.getUTCHours() * 60 + nowDate.getUTCMinutes(),
      resolvedTimezone: resolvedTz
    };
  }
}

function formatMinutes(totalMinutes: number): string {
  const normalized = ((totalMinutes % 1440) + 1440) % 1440;
  const h = Math.floor(normalized / 60);
  const m = normalized % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

export function evaluateSessionAvailability(
  session: {
    date?: string | Date | null;
    time?: string | null;
    duration?: string | null;
    status?: string | null;
    timezone?: string | null;
  },
  nowDate: Date = new Date()
): SessionAvailability {
  const status = String(session.status || "Scheduled").trim();
  const scheduledDate = normalizeDateYmd(session.date);
  const parsedTime = parseTimeToMinutes(session.time);
  const durationMinutes = parseDurationMinutes(session.duration);
  const tz = session.timezone || DEFAULT_ACADEMY_TIMEZONE;
  const nowInTz = getNowInTimezone(tz, nowDate);

  if (status === "Cancelled") {
    return {
      canJoin: false,
      state: "cancelled",
      label: "Cancelled",
      message: "This class session has been cancelled.",
      scheduledDate: scheduledDate || "",
      scheduledTime: parsedTime?.formatted || String(session.time || ""),
      endTime: parsedTime ? formatMinutes(parsedTime.hours * 60 + parsedTime.minutes + durationMinutes) : "",
      durationMinutes,
      timezone: nowInTz.resolvedTimezone
    };
  }

  if (status === "Completed") {
    return {
      canJoin: false,
      state: "ended",
      label: "Session Ended",
      message: "This class session has already ended.",
      scheduledDate: scheduledDate || "",
      scheduledTime: parsedTime?.formatted || String(session.time || ""),
      endTime: parsedTime ? formatMinutes(parsedTime.hours * 60 + parsedTime.minutes + durationMinutes) : "",
      durationMinutes,
      timezone: nowInTz.resolvedTimezone
    };
  }

  if (!scheduledDate || !parsedTime) {
    return {
      canJoin: false,
      state: "unscheduled",
      label: "Not Scheduled",
      message: "Your class is not scheduled for today.",
      scheduledDate: scheduledDate || "",
      scheduledTime: String(session.time || ""),
      endTime: "",
      durationMinutes,
      timezone: nowInTz.resolvedTimezone
    };
  }

  const startMinutes = parsedTime.hours * 60 + parsedTime.minutes;
  const endMinutes = startMinutes + durationMinutes;
  const endTime = formatMinutes(endMinutes);

  if (scheduledDate < nowInTz.dateYmd) {
    if (endMinutes >= 1440) {
      const schedUtc = Date.UTC(
        parseInt(scheduledDate.slice(0, 4), 10),
        parseInt(scheduledDate.slice(5, 7), 10) - 1,
        parseInt(scheduledDate.slice(8, 10), 10)
      );
      const nowUtc = Date.UTC(
        parseInt(nowInTz.dateYmd.slice(0, 4), 10),
        parseInt(nowInTz.dateYmd.slice(5, 7), 10) - 1,
        parseInt(nowInTz.dateYmd.slice(8, 10), 10)
      );
      const dayDiff = Math.round((nowUtc - schedUtc) / 86400000);
      if (dayDiff === 1 && nowInTz.minutesOfDay <= endMinutes - 1440) {
        return {
          canJoin: true,
          state: "live",
          label: "Live Now",
          message: `Class is live until ${endTime}.`,
          scheduledDate,
          scheduledTime: parsedTime.formatted,
          endTime,
          durationMinutes,
          timezone: nowInTz.resolvedTimezone
        };
      }
    }
    return {
      canJoin: false,
      state: "ended",
      label: "Session Ended",
      message: "This class session has already ended.",
      scheduledDate,
      scheduledTime: parsedTime.formatted,
      endTime,
      durationMinutes,
      timezone: nowInTz.resolvedTimezone
    };
  }

  if (scheduledDate > nowInTz.dateYmd) {
    return {
      canJoin: false,
      state: "other_day",
      label: "Not Today",
      message: "Your class is not scheduled for today.",
      scheduledDate,
      scheduledTime: parsedTime.formatted,
      endTime,
      durationMinutes,
      timezone: nowInTz.resolvedTimezone
    };
  }

  // Scheduled date matches today in academy timezone
  if (nowInTz.minutesOfDay < startMinutes) {
    return {
      canJoin: false,
      state: "before_start",
      label: `Starts at ${parsedTime.formatted}`,
      message: `Class starts today at ${parsedTime.formatted} (${nowInTz.resolvedTimezone}).`,
      scheduledDate,
      scheduledTime: parsedTime.formatted,
      endTime,
      durationMinutes,
      timezone: nowInTz.resolvedTimezone
    };
  }

  if (nowInTz.minutesOfDay > endMinutes) {
    return {
      canJoin: false,
      state: "ended",
      label: "Session Ended",
      message: `This class session ended at ${endTime}.`,
      scheduledDate,
      scheduledTime: parsedTime.formatted,
      endTime,
      durationMinutes,
      timezone: nowInTz.resolvedTimezone
    };
  }

  return {
    canJoin: true,
    state: "live",
    label: "Live Now",
    message: `Class is live until ${endTime}.`,
    scheduledDate,
    scheduledTime: parsedTime.formatted,
    endTime,
    durationMinutes,
    timezone: nowInTz.resolvedTimezone
  };
}
