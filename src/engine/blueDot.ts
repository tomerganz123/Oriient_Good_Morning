import { dayName, sameWeekdayOneWeekEarlier } from './calendar';
import { deltaPp, formatPpProse, formatRatePct } from './rates';
import type { FilteredPack } from './types';
import { WEEKLY_WATCH_MIN_SESSIONS, WEEKLY_WATCH_PP } from './types';

export interface BlueDotStoreResult {
  storeId: string;
  storeName: string;
  customer: string;
  eligible: boolean;
  lowVolume: boolean;
  missingBaseline: boolean;
  current: number | null;
  baseline: number | null;
  deltaPp: number | null;
  currentSessions: number;
  baselineSessions: number;
  currentDate: string;
  baselineDate: string;
  meetsThreshold: boolean;
}

/**
 * Weekly blue-dot availability decline vs same weekday −7 days.
 * Uses unrounded BI medians; never pools medians across stores/days.
 */
export function detectBlueDotDeclines(pack: FilteredPack): {
  results: BlueDotStoreResult[];
  decliningEligible: BlueDotStoreResult[];
  lowVolume: BlueDotStoreResult[];
} {
  const lastDay = pack.lastCompleteDay;
  if (!lastDay) return { results: [], decliningEligible: [], lowVolume: [] };

  const prior = sameWeekdayOneWeekEarlier(lastDay);
  const results: BlueDotStoreResult[] = [];

  for (const store of pack.stores) {
    const cur = pack.bi.find((b) => b.date === lastDay && b.store_id === store.store_id);
    const base = pack.bi.find((b) => b.date === prior && b.store_id === store.store_id);
    const currentSessions = cur?.sessions ?? 0;
    const baselineSessions = base?.sessions ?? 0;
    const missingBaseline = !base;
    const lowVolume =
      currentSessions < WEEKLY_WATCH_MIN_SESSIONS ||
      (!missingBaseline && baselineSessions < WEEKLY_WATCH_MIN_SESSIONS);
    const current = cur?.blue_dot_availability_p50 ?? null;
    const baseline = base?.blue_dot_availability_p50 ?? null;
    const dpp = deltaPp(current, baseline);
    const eligible = !missingBaseline && !lowVolume && current !== null && baseline !== null;
    // Exactly 5.0 qualifies; 4.99 does not (unrounded comparison).
    const meetsThreshold = eligible && dpp !== null && dpp <= -WEEKLY_WATCH_PP;

    results.push({
      storeId: store.store_id,
      storeName: store.store_name,
      customer: store.customer,
      eligible,
      lowVolume: !missingBaseline && lowVolume,
      missingBaseline,
      current,
      baseline,
      deltaPp: dpp,
      currentSessions,
      baselineSessions,
      currentDate: lastDay,
      baselineDate: prior,
      meetsThreshold,
    });
  }

  return {
    results,
    decliningEligible: results.filter((r) => r.meetsThreshold),
    lowVolume: results.filter((r) => r.lowVolume),
  };
}

export function blueDotPlainLanguage(r: BlueDotStoreResult): string | null {
  if (r.current === null || r.baseline === null || r.deltaPp === null) return null;
  const weekday = dayName(r.baselineDate);
  return `In a typical session, the blue dot was reliable for ${formatRatePct(r.current)}, ${formatPpProse(r.deltaPp)} from ${formatRatePct(r.baseline)} last ${weekday}.`;
}
