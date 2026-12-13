import {
  classifyDate,
  comparisonLabelForPreviousVersion,
  comparisonLabelForSameWeekday,
  sameWeekdayOneWeekEarlier,
} from './calendar';
import { deltaPct, deltaPp, rate } from './rates';
import type {
  AlertKind,
  BiStoreDay,
  CalendarContextProvider,
  ComparisonResult,
  DayKind,
  FilteredPack,
  SessionDaily,
  VolumeComparison,
} from './types';
import { WEEKLY_WATCH_MIN_SESSIONS } from './types';

/** V1 stub — no holidays/hours/promos/medians in the pack. */
export const emptyCalendarContext: CalendarContextProvider = {
  holidaysFor: () => [],
  storeHoursFor: () => null,
  promotionsFor: () => [],
  weekdayMedianSessions: () => null,
};

export function poolSessions(
  rows: SessionDaily[],
): { sessions: number; positioned: number; walked: number; positionedWalked: number } {
  return rows.reduce(
    (a, r) => ({
      sessions: a.sessions + r.sessions,
      positioned: a.positioned + r.positioned_sessions,
      walked: a.walked + r.sessions_walked_100m,
      positionedWalked: a.positionedWalked + r.positioned_sessions_walked_100m,
    }),
    { sessions: 0, positioned: 0, walked: 0, positionedWalked: 0 },
  );
}

function period(dates: string[]): { start: string; end: string } {
  if (!dates.length) return { start: '', end: '' };
  const sorted = [...dates].sort();
  return { start: sorted[0], end: sorted[sorted.length - 1] };
}

function calendarClassForDates(dates: string[]): DayKind | 'mixed' {
  const kinds = new Set(dates.map((d) => classifyDate(d).kind));
  if (kinds.size === 1) return [...kinds][0];
  if ([...kinds].every((k) => k === 'saturday' || k === 'sunday' || k === 'weekend')) {
    return 'weekend';
  }
  return 'mixed';
}

export function comparePositioning(
  currentRows: SessionDaily[],
  baselineRows: SessionDaily[],
  comparisonLabel: string,
  minSessions = WEEKLY_WATCH_MIN_SESSIONS,
): ComparisonResult {
  const cur = poolSessions(currentRows);
  const base = poolSessions(baselineRows);
  const currentRate = rate(cur.positioned, cur.sessions);
  const baselineRate = rate(base.positioned, base.sessions);
  const curDates = [...new Set(currentRows.map((r) => r.date))];
  const baseDates = [...new Set(baselineRows.map((r) => r.date))];
  return {
    current: currentRate,
    baseline: baselineRate,
    deltaPp: deltaPp(currentRate.rate, baselineRate.rate),
    deltaPct: null,
    currentPeriod: period(curDates),
    baselinePeriod: period(baseDates),
    comparisonLabel,
    calendarClass: calendarClassForDates(curDates),
    sampleAdequate:
      cur.sessions >= minSessions && base.sessions >= minSessions,
  };
}

export function compareWalkPositioning(
  currentRows: SessionDaily[],
  baselineRows: SessionDaily[],
  comparisonLabel: string,
  minWalked = 50,
): ComparisonResult {
  const cur = poolSessions(currentRows);
  const base = poolSessions(baselineRows);
  const currentRate = rate(cur.positionedWalked, cur.walked);
  const baselineRate = rate(base.positionedWalked, base.walked);
  const curDates = [...new Set(currentRows.map((r) => r.date))];
  const baseDates = [...new Set(baselineRows.map((r) => r.date))];
  return {
    current: currentRate,
    baseline: baselineRate,
    deltaPp: deltaPp(currentRate.rate, baselineRate.rate),
    deltaPct: null,
    currentPeriod: period(curDates),
    baselinePeriod: period(baseDates),
    comparisonLabel,
    calendarClass: calendarClassForDates(curDates),
    sampleAdequate: cur.walked >= minWalked && base.walked >= minWalked,
  };
}

export function compareVolume(
  currentRows: SessionDaily[],
  baselineRows: SessionDaily[],
  comparisonLabel: string,
  opts?: { treatAsExpected?: boolean },
): VolumeComparison {
  const cur = poolSessions(currentRows).sessions;
  const base = poolSessions(baselineRows).sessions;
  const pct = deltaPct(cur, base);
  let alertKind: AlertKind = 'insufficient_evidence';
  if (cur === 0 && base === 0) {
    alertKind = 'insufficient_evidence';
  } else if (opts?.treatAsExpected) {
    alertKind = 'expected_usage';
  } else if (pct !== null && Math.abs(pct) >= 25 && base >= 50) {
    alertKind = 'unusual_traffic';
  } else {
    alertKind = 'expected_usage';
  }
  const curDates = [...new Set(currentRows.map((r) => r.date))];
  const baseDates = [...new Set(baselineRows.map((r) => r.date))];
  return {
    currentSessions: cur,
    baselineSessions: base,
    deltaPct: pct,
    currentPeriod: period(curDates),
    baselinePeriod: period(baseDates),
    comparisonLabel,
    alertKind,
  };
}

/** Same weekday one week earlier for a single day snapshot. */
export function sameWeekdayBaseline(
  pack: FilteredPack,
  day: string,
  filter: (r: SessionDaily) => boolean,
): { current: SessionDaily[]; baseline: SessionDaily[]; label: string } {
  const prior = sameWeekdayOneWeekEarlier(day);
  const current = pack.sessions.filter((r) => r.date === day && filter(r));
  const baseline = pack.sessions.filter((r) => r.date === prior && filter(r));
  return {
    current,
    baseline,
    label: comparisonLabelForSameWeekday(prior),
  };
}

export function sessionsOnDates(
  pack: FilteredPack,
  dates: string[],
  filter: (r: SessionDaily) => boolean = () => true,
): SessionDaily[] {
  const set = new Set(dates);
  return pack.sessions.filter((r) => set.has(r.date) && filter(r));
}

export function biOnDay(pack: FilteredPack, day: string, storeId?: string): BiStoreDay[] {
  return pack.bi.filter(
    (b) => b.date === day && (storeId === undefined || b.store_id === storeId),
  );
}

export function blueDotComparison(
  pack: FilteredPack,
  day: string,
  storeId: string,
): ComparisonResult | null {
  const prior = sameWeekdayOneWeekEarlier(day);
  const cur = pack.bi.find((b) => b.date === day && b.store_id === storeId);
  const base = pack.bi.find((b) => b.date === prior && b.store_id === storeId);
  if (!cur || !base) return null;
  return {
    current: rate(cur.blue_dot_availability_p50, 1),
    baseline: rate(base.blue_dot_availability_p50, 1),
    deltaPp: deltaPp(cur.blue_dot_availability_p50, base.blue_dot_availability_p50),
    deltaPct: null,
    currentPeriod: { start: day, end: day },
    baselinePeriod: { start: prior, end: prior },
    comparisonLabel: comparisonLabelForSameWeekday(day),
    calendarClass: classifyDate(day).kind,
    sampleAdequate: cur.sessions >= WEEKLY_WATCH_MIN_SESSIONS,
  };
}

export function mapHealthTrend(
  pack: FilteredPack,
  storeId: string,
  throughDay: string,
  lookback = 14,
): Array<{ date: string; score: number }> {
  return pack.bi
    .filter((b) => b.store_id === storeId && b.date <= throughDay)
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(-lookback)
    .map((b) => ({ date: b.date, score: b.map_health_score }));
}

/**
 * Supporting same-weekday history (earlier matching weekdays).
 * Used as expandable context only.
 */
export function supportingWeekdayHistory(
  pack: FilteredPack,
  day: string,
  filter: (r: SessionDaily) => boolean,
  maxWeeks = 4,
): ComparisonResult[] {
  const results: ComparisonResult[] = [];
  for (let w = 2; w <= maxWeeks; w++) {
    const prior = sameWeekdayOneWeekEarlier(day);
    // walk back additional weeks from day
    const histDay = (() => {
      let d = day;
      for (let i = 0; i < w; i++) d = sameWeekdayOneWeekEarlier(d);
      return d;
    })();
    void prior;
    const current = pack.sessions.filter((r) => r.date === day && filter(r));
    const baseline = pack.sessions.filter((r) => r.date === histDay && filter(r));
    if (!baseline.length) continue;
    results.push(
      comparePositioning(current, baseline, `vs. ${histDay}`, WEEKLY_WATCH_MIN_SESSIONS),
    );
  }
  return results;
}

export function releaseVersionLabel(): string {
  return comparisonLabelForPreviousVersion();
}
