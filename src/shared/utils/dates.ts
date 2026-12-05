/**
 * Timezone-aware local calendar date utilities.
 * All stored activity_date and note_date strings use local YYYY-MM-DD,
 * while instant timestamps use UTC ISO-8601.
 */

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

export function formatTimeOfDay(isoString: string | null): string {
  if (!isoString) return '';
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString(undefined, {
    hour: 'numeric',
    minute: '2-digit',
  });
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
  if (hour < 12) return 'Good morning.';
  if (hour < 17) return 'Good afternoon.';
  return 'Good evening.';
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
