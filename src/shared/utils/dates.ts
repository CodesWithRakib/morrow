/**
 * Timezone-aware local calendar date utilities.
 * All stored activity_date and note_date strings use local YYYY-MM-DD,
 * while instant timestamps use UTC ISO-8601.
 */

export type TimeFormatPreference = 'system' | '12h' | '24h';

export function pad2(value: number): string {
  return String(Math.trunc(value)).padStart(2, '0');
}

export function getDeviceTimezone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

export function formatUtcOffsetLabel(date: Date = new Date()): string {
  // JS getTimezoneOffset returns minutes behind UTC (e.g., Asia/Dhaka = -360).
  const totalMinutes = -date.getTimezoneOffset();
  const sign = totalMinutes >= 0 ? '+' : '-';
  const abs = Math.abs(totalMinutes);
  const hours = pad2(Math.floor(abs / 60));
  const mins = pad2(abs % 60);
  return `UTC${sign}${hours}:${mins}`;
}

export function getDeviceTimezoneSummary(date: Date = new Date()): {
  timezone: string;
  offsetLabel: string;
  formatted: string;
} {
  const timezone = getDeviceTimezone();
  const offsetLabel = formatUtcOffsetLabel(date);
  return {
    timezone,
    offsetLabel,
    formatted: `${timezone} (${offsetLabel})`,
  };
}

export function detectDeviceUses24Hour(): boolean {
  try {
    const resolved = Intl.DateTimeFormat(undefined, { hour: 'numeric' }).resolvedOptions() as {
      hourCycle?: string;
      hour12?: boolean;
    };
    if (resolved.hourCycle === 'h23' || resolved.hourCycle === 'h24') return true;
    if (resolved.hourCycle === 'h11' || resolved.hourCycle === 'h12') return false;
    if (typeof resolved.hour12 === 'boolean') return !resolved.hour12;

    const sample = new Date(2026, 0, 1, 14, 0, 0).toLocaleTimeString(undefined, {
      hour: 'numeric',
      minute: '2-digit',
    });
    return !/\b(am|pm)\b/i.test(sample);
  } catch {
    return false;
  }
}

export function resolveIs24Hour(preference: TimeFormatPreference = 'system'): boolean {
  if (preference === '24h') return true;
  if (preference === '12h') return false;
  return detectDeviceUses24Hour();
}

export function toLocalDateString(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = pad2(date.getMonth() + 1);
  const d = pad2(date.getDate());
  return `${y}-${m}-${d}`;
}

export function parseLocalDate(dateStr: string): Date {
  const parts = dateStr.split('-').map((p) => Number.parseInt(p, 10));
  const year = parts[0] ?? 1970;
  const month = (parts[1] ?? 1) - 1;
  const day = parts[2] ?? 1;
  return new Date(year, month, day, 12, 0, 0, 0);
}

export function addDays(dateStr: string, deltaDays: number): string {
  const d = parseLocalDate(dateStr);
  d.setDate(d.getDate() + deltaDays);
  return toLocalDateString(d);
}

export function startOfWeek(dateStr: string, weekStartsOn: 0 | 1 = 1): string {
  const d = parseLocalDate(dateStr);
  const day = d.getDay();
  const diff = (day - weekStartsOn + 7) % 7;
  d.setDate(d.getDate() - diff);
  return toLocalDateString(d);
}

export function endOfWeek(dateStr: string, weekStartsOn: 0 | 1 = 1): string {
  return addDays(startOfWeek(dateStr, weekStartsOn), 6);
}

export function getMonthGridDates(year: number, monthIndexZeroBased: number, weekStartsOn: 0 | 1 = 1): string[] {
  const firstOfMonth = new Date(year, monthIndexZeroBased, 1, 12, 0, 0);
  const firstStr = toLocalDateString(firstOfMonth);
  const gridStart = startOfWeek(firstStr, weekStartsOn);
  const dates: string[] = [];
  for (let i = 0; i < 42; i += 1) {
    dates.push(addDays(gridStart, i));
  }
  return dates;
}

export function formatDurationCompact(totalSeconds: number): string {
  const safe = Math.max(0, Math.round(totalSeconds));
  if (safe === 0) return '0m';
  if (safe < 60) return '< 1m';
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  if (hours === 0) return `${minutes}m`;
  if (minutes === 0) return `${hours}h`;
  return `${hours}h ${minutes}m`;
}

export function formatTimerClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const seconds = safe % 60;
  return `${pad2(hours)}:${pad2(minutes)}:${pad2(seconds)}`;
}

function formatHourMinute(hour24: number, minute: number, is24Hour: boolean): string {
  const safeHour = ((Math.trunc(hour24) % 24) + 24) % 24;
  const safeMin = ((Math.trunc(minute) % 60) + 60) % 60;
  if (is24Hour) {
    return `${pad2(safeHour)}:${pad2(safeMin)}`;
  }
  const period = safeHour >= 12 ? 'PM' : 'AM';
  const hour12 = safeHour % 12 === 0 ? 12 : safeHour % 12;
  return `${hour12}:${pad2(safeMin)} ${period}`;
}

export function formatTimeOfDay(
  isoString: string | null,
  preference: TimeFormatPreference = 'system'
): string {
  if (!isoString) return '';
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return '';
  const is24Hour = resolveIs24Hour(preference);
  return formatHourMinute(d.getHours(), d.getMinutes(), is24Hour);
}

/**
 * Formats a persisted 24-hour 'HH:MM' wall-clock preference string (used by reminders
 * and quiet hours) into the user's preferred 12h or 24h display string without changing
 * how the time is persisted in SQLite/Supabase.
 */
export function formatClockTime(
  hhmm: string,
  preference: TimeFormatPreference = 'system'
): string {
  const match = /^(\d{1,2}):(\d{2})$/.exec(hhmm.trim());
  if (!match) return hhmm;
  const hour = Number.parseInt(match[1] ?? '0', 10);
  const minute = Number.parseInt(match[2] ?? '0', 10);
  if (!Number.isFinite(hour) || !Number.isFinite(minute) || hour > 23 || minute > 59) {
    return hhmm;
  }
  return formatHourMinute(hour, minute, resolveIs24Hour(preference));
}

export function parseClockTimeToDate(hhmm: string, baseDate: Date = new Date()): Date {
  const match = /^(\d{1,2}):(\d{2})$/.exec(hhmm.trim());
  const hour = match ? Number.parseInt(match[1] ?? '18', 10) : 18;
  const minute = match ? Number.parseInt(match[2] ?? '0', 10) : 0;
  const next = new Date(baseDate);
  next.setHours(Math.min(23, Math.max(0, hour)), Math.min(59, Math.max(0, minute)), 0, 0);
  return next;
}

export function formatDateToClockTime(date: Date): string {
  return `${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
}

export function formatDateHeading(dateStr: string, todayStr: string = toLocalDateString()): string {
  const d = parseLocalDate(dateStr);
  const formatted = d.toLocaleDateString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
  if (dateStr === todayStr) return `Today · ${formatted}`;
  if (dateStr === addDays(todayStr, -1)) return `Yesterday · ${formatted}`;
  return formatted;
}

export function formatFullDate(dateStr: string): string {
  const d = parseLocalDate(dateStr);
  return d.toLocaleDateString(undefined, {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });
}

export function getTimeGreeting(date: Date = new Date()): string {
  const hour = date.getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

function extractSafeFirstName(rawName?: string | null): string | null {
  if (!rawName) return null;
  const trimmed = rawName.trim().replace(/\s+/g, ' ');
  if (!trimmed) return null;
  // Never expose email addresses, generic placeholders, or technical identifiers
  if (trimmed.includes('@')) return null;
  if (/^morrow user$/i.test(trimmed)) return null;
  if (/^[0-9a-f]{8}-[0-9a-f-]{12,}$/i.test(trimmed)) return null;
  if (/^(user|usr|acct|id)[_-]?[0-9a-z]+$/i.test(trimmed)) return null;
  if (/^\d+$/.test(trimmed)) return null;

  const first = trimmed.split(' ')[0] ?? '';
  if (!first || first.length > 40 || !/[A-Za-z\u00C0-\u024F]/.test(first)) {
    return null;
  }
  return first;
}

export function formatPersonalizedGreeting(
  displayName?: string | null,
  date: Date = new Date()
): string {
  const base = getTimeGreeting(date);
  const safeName = extractSafeFirstName(displayName);
  return safeName ? `${base}, ${safeName}` : base;
}

export function combineLocalDateAndTimeToIso(dateStr: string, hhmm: string): string {
  const [yStr, mStr, dStr] = dateStr.split('-');
  const [hStr, minStr] = hhmm.split(':');
  const d = new Date(
    Number.parseInt(yStr ?? '1970', 10),
    Number.parseInt(mStr ?? '1', 10) - 1,
    Number.parseInt(dStr ?? '1', 10),
    Number.parseInt(hStr ?? '0', 10),
    Number.parseInt(minStr ?? '0', 10),
    0,
    0
  );
  return d.toISOString();
}
