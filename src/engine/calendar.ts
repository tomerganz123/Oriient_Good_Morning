import type { DayKind } from './types';

/** Parse YYYY-MM-DD as a local calendar date (no timezone shift). */
export function parseLocalDate(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function formatLocalDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function addDays(iso: string, days: number): string {
  const d = parseLocalDate(iso);
  d.setDate(d.getDate() + days);
  return formatLocalDate(d);
}

/** 0 = Sunday … 6 = Saturday (JS Date convention). */
export function dayOfWeek(iso: string): number {
  return parseLocalDate(iso).getDay();
}

export function dayName(iso: string): string {
  return ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][
    dayOfWeek(iso)
  ];
}

export function classifyDate(iso: string): {
  dayOfWeek: number;
  dayName: string;
  kind: DayKind;
  isWeekday: boolean;
  isSaturday: boolean;
  isSunday: boolean;
  isWeekend: boolean;
} {
  const dow = dayOfWeek(iso);
  const isSaturday = dow === 6;
  const isSunday = dow === 0;
  const isWeekend = isSaturday || isSunday;
  const isWeekday = !isWeekend;
  let kind: DayKind = 'weekday';
  if (isSaturday) kind = 'saturday';
  else if (isSunday) kind = 'sunday';
  return {
    dayOfWeek: dow,
    dayName: dayName(iso),
    kind,
    isWeekday,
    isSaturday,
    isSunday,
    isWeekend,
  };
}

export function sameWeekdayOneWeekEarlier(iso: string): string {
  return addDays(iso, -7);
}

/** Saturday and Sunday immediately before a Monday morning. */
export function weekendBeforeMonday(monday: string): {
  saturday: string;
  sunday: string;
  prevSaturday: string;
  prevSunday: string;
} {
  const sunday = addDays(monday, -1);
  const saturday = addDays(monday, -2);
  return {
    saturday,
    sunday,
    prevSaturday: addDays(saturday, -7),
    prevSunday: addDays(sunday, -7),
  };
}

export function isMonday(iso: string): boolean {
  return dayOfWeek(iso) === 1;
}

export function comparisonLabelForSameWeekday(iso: string): string {
  return `vs. ${formatShortDate(iso)}`;
}

/** e.g. 2026-11-29 → "Sun, Nov 29" */
export function formatShortDate(iso: string): string {
  const d = parseLocalDate(iso);
  const wd = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d.getDay()];
  const mon = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][
    d.getMonth()
  ];
  return `${wd}, ${mon} ${d.getDate()}`;
}

/** Compact month-day label, e.g. 2026-11-29 → "Nov 29". */
export function formatMonthDay(iso: string): string {
  const d = parseLocalDate(iso);
  const mon = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][
    d.getMonth()
  ];
  return `${mon} ${d.getDate()}`;
}

/** One date when start===end; otherwise an inclusive range. */
export function formatIsoRange(start: string, end: string): string {
  if (start === end) return start;
  return `${start}–${end}`;
}

export function formatShortDateRange(start: string, end: string): string {
  if (start === end) return formatShortDate(start);
  return `${formatShortDate(start)} – ${formatShortDate(end)}`;
}

/** “on Thu, Dec 3, compared with Thu, Nov 26” from the two compared record dates. */
export function formatComparedDays(current: string, baseline: string): string {
  return `on ${formatShortDate(current)}, compared with ${formatShortDate(baseline)}`;
}

/** Parse planned calendar dates from event text like "Map recheck due Dec 4." */
export function parsePlannedDateFromText(text: string, referenceYear: number): string | null {
  const iso = text.match(/(\d{4}-\d{2}-\d{2})/);
  if (iso) return iso[1];
  const m = text.match(
    /\b(?:due\s+)?((?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.?\s+\d{1,2})\b/i,
  );
  if (!m) return null;
  const parsed = new Date(`${m[1]}, ${referenceYear}`);
  if (Number.isNaN(parsed.getTime())) return null;
  return formatLocalDate(parsed);
}

export function comparisonLabelForPreviousWeekend(): string {
  return 'vs. previous weekend';
}

export function comparisonLabelForPreviousVersion(): string {
  return 'vs. previous app version';
}

/** All dates in pack strictly before morning, sorted ascending. */
export function datesBefore(morning: string, dates: string[]): string[] {
  return [...new Set(dates.filter((d) => d < morning))].sort();
}

export function lastCompleteDay(morning: string, availableDates: string[]): string | null {
  const before = datesBefore(morning, availableDates);
  return before.length ? before[before.length - 1] : null;
}

/** Inclusive list of YYYY-MM-DD from start through end. */
export function inclusiveDateRange(start: string, end: string): string[] {
  if (start > end) return [];
  const out: string[] = [];
  let cur = start;
  while (cur <= end) {
    out.push(cur);
    cur = addDays(cur, 1);
  }
  return out;
}

/** Seven complete local days ending on `end` (inclusive). */
export function sevenDayWindowEnding(end: string): {
  start: string;
  end: string;
  dates: string[];
} {
  const start = addDays(end, -(7 - 1));
  return { start, end, dates: inclusiveDateRange(start, end) };
}

/**
 * Complete weeks immediately before `currentStart` (non-overlapping).
 * Prefers `preferredWeeks` (3); falls back to `minWeeks` (2) for early replay.
 */
export function baselineWeeksBefore(
  currentStart: string,
  preferredWeeks = 3,
  minWeeks = 2,
  earliestAvailable?: string | null,
): { start: string; end: string; dates: string[]; weeks: number } | null {
  const end = addDays(currentStart, -1);
  for (let weeks = preferredWeeks; weeks >= minWeeks; weeks--) {
    const start = addDays(end, -(weeks * 7 - 1));
    if (earliestAvailable && start < earliestAvailable) continue;
    return { start, end, dates: inclusiveDateRange(start, end), weeks };
  }
  return null;
}
