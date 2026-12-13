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
  const name = dayName(iso);
  return `vs. last ${name}`;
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
