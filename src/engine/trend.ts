import {
  baselineWeeksBefore,
  formatIsoRange,
  formatMonthDay,
  sevenDayWindowEnding,
} from './calendar';
import { comparePositioning, poolSessions } from './compare';
import { formatPp, formatRatePct } from './rates';
import type { FilteredPack, SessionDaily } from './types';
import {
  TREND_BASELINE_WEEKS,
  TREND_BASELINE_WEEKS_MIN,
  TREND_DECLINE_PP,
  TREND_MIN_CURRENT_SESSIONS,
  TREND_MIN_WEEKLY_AVG_SESSIONS,
} from './types';

export type TrendSegment = 'all_apps' | 'app_platform';

export interface SevenDayTrendResult {
  storeId: string;
  storeName: string;
  customer: string;
  segment: TrendSegment;
  appName: string | null;
  platform: string | null;
  currentSessions: number;
  baselineSessions: number;
  baselineWeeks: number;
  currentPeriod: { start: string; end: string };
  baselinePeriod: { start: string; end: string };
  deltaPp: number | null;
  currentRate: number | null;
  baselineRate: number | null;
  eligible: boolean;
  meetsThreshold: boolean;
  lowVolume: boolean;
  missingDays: number;
  zeroDays: number;
  volumeCollapse: boolean;
  exclusionReason: string | null;
  comparisonLabel: string;
  detail: string;
}

function shopperGo(appName: string): boolean {
  return /shopper|go/i.test(appName) && !/associate/i.test(appName);
}

function storeCoverage(
  pack: FilteredPack,
  storeId: string,
  dates: string[],
): { missingDays: number; zeroDays: number } {
  let missingDays = 0;
  let zeroDays = 0;
  for (const d of dates) {
    const sess = pack.sessions
      .filter((r) => r.date === d && r.store_id === storeId)
      .reduce((a, r) => a + r.sessions, 0);
    const hasBi = pack.bi.some((b) => b.date === d && b.store_id === storeId);
    if (sess > 0) continue;
    if (hasBi) zeroDays += 1;
    else missingDays += 1;
  }
  return { missingDays, zeroDays };
}

function evaluateOne(
  pack: FilteredPack,
  storeId: string,
  storeName: string,
  customer: string,
  segment: TrendSegment,
  appName: string | null,
  platform: string | null,
  currentDates: string[],
  baselineDates: string[],
  baselineWeeks: number,
  currentWindow: { start: string; end: string },
  baselineWindow: { start: string; end: string },
  rowFilter: (r: SessionDaily) => boolean,
): SevenDayTrendResult {
  const currentRows = pack.sessions.filter(
    (r) => currentDates.includes(r.date) && rowFilter(r),
  );
  const baselineRows = pack.sessions.filter(
    (r) => baselineDates.includes(r.date) && rowFilter(r),
  );
  const curPool = poolSessions(currentRows);
  const basePool = poolSessions(baselineRows);
  const cmp = comparePositioning(
    currentRows,
    baselineRows,
    `seven days ${formatIsoRange(currentWindow.start, currentWindow.end)} vs ${formatIsoRange(baselineWindow.start, baselineWindow.end)}`,
    TREND_MIN_CURRENT_SESSIONS,
  );
  const { missingDays, zeroDays } = storeCoverage(pack, storeId, currentDates);
  const weeklyAvg =
    baselineWeeks > 0 ? basePool.sessions / baselineWeeks : 0;
  const lowVolume =
    curPool.sessions < TREND_MIN_CURRENT_SESSIONS ||
    weeklyAvg < TREND_MIN_WEEKLY_AVG_SESSIONS;
  const volumeCollapse =
    basePool.sessions >= TREND_MIN_WEEKLY_AVG_SESSIONS * baselineWeeks &&
    curPool.sessions < TREND_MIN_CURRENT_SESSIONS * 0.25;
  const fullCoverage = missingDays === 0;
  const eligible =
    !lowVolume && fullCoverage && cmp.current.rate !== null && cmp.baseline.rate !== null;
  const meetsThreshold =
    eligible && cmp.deltaPp !== null && cmp.deltaPp <= -TREND_DECLINE_PP;

  let exclusionReason: string | null = null;
  if (missingDays > 0) {
    exclusionReason = `${missingDays} missing day${missingDays === 1 ? '' : 's'} in the seven-day window`;
  } else if (lowVolume) {
    exclusionReason = `${curPool.sessions} sessions in seven days (need ≥${TREND_MIN_CURRENT_SESSIONS}); baseline avg ${Math.round(weeklyAvg)}/week`;
  } else if (volumeCollapse) {
    exclusionReason = 'Severe volume collapse versus baseline weekly average';
  }

  const detail =
    cmp.deltaPp === null
      ? `Insufficient data · ${curPool.sessions} sessions`
      : `${formatRatePct(cmp.baseline.rate)} → ${formatRatePct(cmp.current.rate)} (${formatPp(cmp.deltaPp)}; ${formatMonthDay(currentWindow.start)}–${formatMonthDay(currentWindow.end)} vs ${formatMonthDay(baselineWindow.start)}–${formatMonthDay(baselineWindow.end)})`;

  return {
    storeId,
    storeName,
    customer,
    segment,
    appName,
    platform,
    currentSessions: curPool.sessions,
    baselineSessions: basePool.sessions,
    baselineWeeks,
    currentPeriod: currentWindow,
    baselinePeriod: baselineWindow,
    deltaPp: cmp.deltaPp,
    currentRate: cmp.current.rate,
    baselineRate: cmp.baseline.rate,
    eligible,
    meetsThreshold,
    lowVolume,
    missingDays,
    zeroDays,
    volumeCollapse,
    exclusionReason,
    comparisonLabel: cmp.comparisonLabel,
    detail,
  };
}

export function trendWindowsForPack(pack: FilteredPack): {
  current: { start: string; end: string; dates: string[] };
  baseline: { start: string; end: string; dates: string[]; weeks: number };
} | null {
  const lastDay = pack.lastCompleteDay;
  if (!lastDay) return null;
  const current = sevenDayWindowEnding(lastDay);
  const earliest =
    [...new Set(pack.sessions.map((s) => s.date))].sort()[0] ?? '2026-11-09';
  const baseline = baselineWeeksBefore(
    current.start,
    TREND_BASELINE_WEEKS,
    TREND_BASELINE_WEEKS_MIN,
    earliest,
  );
  if (!baseline) return null;
  return { current, baseline };
}

/** All-app store health over seven days vs prior weeks. */
export function evaluateStoreSevenDayTrends(pack: FilteredPack): SevenDayTrendResult[] {
  const windows = trendWindowsForPack(pack);
  if (!windows) return [];
  const { current, baseline } = windows;
  const out: SevenDayTrendResult[] = [];
  for (const store of pack.stores) {
    out.push(
      evaluateOne(
        pack,
        store.store_id,
        store.store_name,
        store.customer,
        'all_apps',
        null,
        null,
        current.dates,
        baseline.dates,
        baseline.weeks,
        { start: current.start, end: current.end },
        { start: baseline.start, end: baseline.end },
        (r) => r.store_id === store.store_id,
      ),
    );
  }
  return out;
}

/** Shopper/Go app+platform segments per store over seven days. */
export function evaluateAppPlatformSevenDayTrends(
  pack: FilteredPack,
): SevenDayTrendResult[] {
  const windows = trendWindowsForPack(pack);
  if (!windows) return [];
  const { current, baseline } = windows;
  const keys = new Map<
    string,
    { storeId: string; storeName: string; customer: string; appName: string; platform: string }
  >();
  for (const r of pack.sessions) {
    if (!shopperGo(r.app_name)) continue;
    if (!current.dates.includes(r.date) && !baseline.dates.includes(r.date)) continue;
    const store = pack.stores.find((s) => s.store_id === r.store_id);
    if (!store) continue;
    const id = `${r.store_id}|${r.app_name}|${r.platform}`;
    if (!keys.has(id)) {
      keys.set(id, {
        storeId: r.store_id,
        storeName: store.store_name,
        customer: store.customer,
        appName: r.app_name,
        platform: r.platform,
      });
    }
  }
  const out: SevenDayTrendResult[] = [];
  for (const k of keys.values()) {
    out.push(
      evaluateOne(
        pack,
        k.storeId,
        k.storeName,
        k.customer,
        'app_platform',
        k.appName,
        k.platform,
        current.dates,
        baseline.dates,
        baseline.weeks,
        { start: current.start, end: current.end },
        { start: baseline.start, end: baseline.end },
        (r) =>
          r.store_id === k.storeId &&
          r.app_name === k.appName &&
          r.platform === k.platform,
      ),
    );
  }
  return out;
}
