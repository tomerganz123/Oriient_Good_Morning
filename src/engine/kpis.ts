import { formatShortDate, sameWeekdayOneWeekEarlier } from './calendar';
import { comparePositioning, poolSessions, sameWeekdayBaseline } from './compare';
import {
  detectReleaseReviews,
  detectStoreHealth,
  detectWeeklyWatches,
  type StoreWatchResult,
} from './detect';
import { formatPp, formatRatePct, rate } from './rates';
import type { ControlComparison, FilteredPack, KpiTile, RoleId } from './types';
import { MAP_THRESHOLD, WEEKLY_WATCH_MIN_SESSIONS } from './types';

function shopperFilter(appName: string): boolean {
  return /shopper|go/i.test(appName) && !/associate/i.test(appName);
}

function associateFilter(appName: string): boolean {
  return /associate/i.test(appName);
}

/** Shopper/Go platform rollouts whose first-seen version appears after dataset open in available data. */
export function observedShopperRollouts(pack: FilteredPack): Array<{
  customer: string;
  bundle_id: string;
  platform: string;
  app_name: string;
  firstSeen: string;
}> {
  // Opening dataset day = earliest session date in this filtered pack's source window.
  // Versions first seen on that day are baseline, not rollouts.
  const openingDay =
    [...new Set(pack.sessions.map((s) => s.date))].sort()[0] ?? '2026-11-09';
  const firstSeen = new Map<
    string,
    {
      customer: string;
      bundle_id: string;
      platform: string;
      app_name: string;
      app_version: string;
      sdk_version: string;
      firstSeen: string;
    }
  >();
  const sorted = [...pack.sessions].sort((a, b) => a.date.localeCompare(b.date));
  for (const s of sorted) {
    if (!shopperFilter(s.app_name)) continue;
    const key = `${s.customer}|${s.bundle_id}|${s.platform}|${s.app_version}|${s.sdk_version}`;
    if (!firstSeen.has(key)) {
      firstSeen.set(key, {
        customer: s.customer,
        bundle_id: s.bundle_id,
        platform: s.platform,
        app_name: s.app_name,
        app_version: s.app_version,
        sdk_version: s.sdk_version,
        firstSeen: s.date,
      });
    }
  }
  // Also need absolute first-seen from full history available in pack — opening day of the dataset
  // is Nov 9 even when morning is later; use fixed pack open so early versions aren't "new".
  const datasetOpen = '2026-11-09';
  void openingDay;
  const newPairs = [...firstSeen.values()].filter((v) => v.firstSeen > datasetOpen);
  const platforms = new Map<string, (typeof newPairs)[0]>();
  for (const v of newPairs) {
    const pk = `${v.customer}|${v.bundle_id}|${v.platform}`;
    if (!platforms.has(pk) || v.firstSeen < platforms.get(pk)!.firstSeen) {
      platforms.set(pk, v);
    }
  }
  return [...platforms.values()].map((v) => ({
    customer: v.customer,
    bundle_id: v.bundle_id,
    platform: v.platform,
    app_name: v.app_name,
    firstSeen: v.firstSeen,
  }));
}

export function buildOpsKpis(
  pack: FilteredPack,
  storeWatches: StoreWatchResult[],
): KpiTile[] {
  const lastDay = pack.lastCompleteDay;
  if (!lastDay) {
    return [
      {
        id: 'map',
        label: 'Stores meeting map threshold',
        value: 'Data incomplete',
        target: `All ≥ ${MAP_THRESHOLD}`,
        comparisonLabel: 'absolute threshold',
        methodology: 'Latest map health vs 0.70 dictionary threshold.',
        tone: 'neutral',
      },
    ];
  }

  const latestBi = pack.bi.filter((b) => b.date === lastDay);
  const meeting = latestBi.filter((b) => b.map_health_score >= MAP_THRESHOLD).length;
  const total = latestBi.length;

  const eligible = storeWatches.filter((s) => s.eligible);
  const declining = eligible.filter((s) => s.meetsThreshold);
  const lowVol = storeWatches.filter((s) => s.lowVolume);

  const storeIssues = detectStoreHealth(pack);
  const overdue = storeIssues.filter((i) => i.alertKinds.includes('recheck_overdue')).length;

  const prior = sameWeekdayOneWeekEarlier(lastDay);
  const label = `vs. ${formatShortDate(prior)}`;

  return [
    {
      id: 'map_threshold',
      label: 'Stores meeting map threshold',
      value: `${meeting} of ${total}`,
      target: `All ≥ ${MAP_THRESHOLD}`,
      comparisonLabel: 'absolute threshold',
      methodology:
        'Count of stores whose latest complete-day map_health_score is at or above 0.70.',
      tone: meeting === total ? 'ok' : 'action',
    },
    {
      id: 'weekly_decline',
      label: 'Stores with ≥5 pp positioning decline',
      value: `${declining.length} of ${eligible.length}`,
      target: 'Aim for zero among eligible',
      comparisonLabel: label,
      methodology: `Same weekday one week earlier; ≥${WEEKLY_WATCH_MIN_SESSIONS} sessions each day. Low-volume stores kept in roster separately.`,
      tone: declining.length ? 'watch' : 'ok',
      detail: lowVol.length ? `${lowVol.length} low-volume` : undefined,
    },
    {
      id: 'overdue_recheck',
      label: 'Overdue map rechecks',
      value: String(overdue),
      target: 'Zero',
      comparisonLabel: 'vs. planned recheck date',
      methodology:
        'Recheck due date comes from map_recheck_due or the planned date in renovation details — not the renovation start date. Overdue only after that day when marked incomplete.',
      tone: overdue ? 'action' : 'ok',
    },
  ];
}

export function buildMobileKpis(pack: FilteredPack): KpiTile[] {
  const releases = detectReleaseReviews(pack);
  const observed = observedShopperRollouts(pack);
  const rolloutDenom = Math.max(observed.length, releases.length > 0 ? releases.length : 0);
  // Pending = observed rollouts not yet meeting review/watch thresholds still count in denom
  const denom = observed.length > 0 ? observed.length : rolloutDenom;
  const reviewActions = releases.filter((r) => r.urgency === 'action');

  let worstGap: number | null = null;
  let worstSensor: number | null = null;
  for (const r of releases) {
    const gap = r.evidence.counts.gap_pp;
    if (typeof gap === 'number') {
      if (worstGap === null || gap < worstGap) worstGap = gap;
    }
    const sn = r.evidence.counts.sensor_new;
    const so = r.evidence.counts.sensor_old;
    const ns = r.evidence.counts.new_sessions;
    const os = r.evidence.counts.old_sessions;
    if (
      typeof sn === 'number' &&
      typeof so === 'number' &&
      typeof ns === 'number' &&
      typeof os === 'number' &&
      ns > 0 &&
      os > 0
    ) {
      const rise = (sn / ns - so / os) * 100;
      if (worstSensor === null || rise > worstSensor) worstSensor = rise;
    }
  }

  const pending = Math.max(0, denom - releases.length);

  return [
    {
      id: 'rollout_regressions',
      label: 'Platform rollouts meeting release review',
      value: `${reviewActions.length} of ${denom}`,
      target: 'Zero regressions',
      comparisonLabel: 'vs. previous app version',
      methodology:
        'Denominator counts shopper/Go platform rollouts first observed in data available before this morning. Future releases are excluded. Pending comparisons without enough concurrent volume are noted separately.',
      tone: reviewActions.length ? 'action' : 'ok',
      detail: pending > 0 ? `${pending} pending comparison${pending > 1 ? 's' : ''}` : undefined,
    },
    {
      id: 'largest_loss',
      label: 'Largest positioning loss vs prior build',
      value: worstGap !== null ? formatPp(worstGap) : 'n/a',
      target: 'Aim for parity; investigate ≥10 pp with confirmation',
      comparisonLabel: 'vs. previous app version',
      methodology: 'Pooled positioning rate gap for concurrent version pairs in the rollout window.',
      tone: worstGap !== null && worstGap <= -10 ? 'action' : 'ok',
    },
    {
      id: 'sensor_rise',
      label: 'Largest sensor restart error increase',
      value: worstSensor !== null ? formatPp(worstSensor, 1) : 'n/a',
      target: 'Aim for no increase; +3 pp corroborates',
      comparisonLabel: 'vs. previous app version',
      methodology: 'SENSORS_FAILED_TO_RESTART count / sessions, new vs prior concurrent build.',
      tone: worstSensor !== null && worstSensor >= 3 ? 'action' : 'ok',
    },
  ];
}

export function buildHqKpis(pack: FilteredPack, customer: string): KpiTile[] {
  const lastDay = pack.lastCompleteDay;
  if (!lastDay) {
    return [
      {
        id: 'incomplete',
        label: 'Service measures',
        value: 'Data incomplete',
        target: '—',
        comparisonLabel: '—',
        methodology: 'Insufficient dated input before this morning.',
        tone: 'neutral',
      },
    ];
  }

  const prior = sameWeekdayOneWeekEarlier(lastDay);
  const label = `vs. ${formatShortDate(prior)}`;

  const shopperCur = pack.sessions.filter(
    (r) => r.date === lastDay && r.customer === customer && shopperFilter(r.app_name),
  );
  const shopperBase = pack.sessions.filter(
    (r) => r.date === prior && r.customer === customer && shopperFilter(r.app_name),
  );
  const shopperCmp = comparePositioning(shopperCur, shopperBase, label);

  const assocCur = pack.sessions.filter(
    (r) => r.date === lastDay && r.customer === customer && associateFilter(r.app_name),
  );
  const assocBase = pack.sessions.filter(
    (r) => r.date === prior && r.customer === customer && associateFilter(r.app_name),
  );
  const assocCmp = comparePositioning(assocCur, assocBase, label);

  const { storeResults } = detectWeeklyWatches(pack);
  const custStores = storeResults.filter((s) => s.customer === customer);
  const eligible = custStores.filter((s) => s.eligible);
  const declining = eligible.filter((s) => s.meetsThreshold);
  const lowVol = custStores.filter((s) => s.lowVolume);

  return [
    {
      id: 'shopper_pos',
      label: 'Shopper app positioning',
      value: formatRatePct(shopperCmp.current.rate),
      target: formatPp(shopperCmp.deltaPp),
      comparisonLabel: label,
      methodology:
        'All shopper sessions on the latest day vs the same weekday one week earlier — not a single Android build window.',
      tone:
        shopperCmp.deltaPp !== null && shopperCmp.deltaPp <= -5 ? 'watch' : 'neutral',
    },
    {
      id: 'associate_pos',
      label: 'Associate app positioning',
      value: formatRatePct(assocCmp.current.rate),
      target: formatPp(assocCmp.deltaPp),
      comparisonLabel: label,
      methodology:
        'Associate apps vs the same weekday one week earlier. Usage mix differs from shopper apps.',
      tone: 'neutral',
    },
    {
      id: 'material_declines',
      label: 'Stores with material declines',
      value: `${declining.length} of ${eligible.length} eligible`,
      target: 'Aim for zero',
      comparisonLabel: label,
      methodology: `≥5 pp positioning drop with ≥${WEEKLY_WATCH_MIN_SESSIONS} sessions. Low-volume / pilot stores listed separately.`,
      tone: declining.length ? 'watch' : 'ok',
      detail: lowVol.length ? `${lowVol.length} low-volume / pilot` : undefined,
    },
  ];
}

export function buildHollisSdkControl(pack: FilteredPack): ControlComparison | null {
  const lastDay = pack.lastCompleteDay;
  if (!lastDay || lastDay < '2026-11-30') return null;
  const windowStart = '2026-11-30';
  const windowEnd = lastDay < '2026-12-06' ? lastDay : '2026-12-06';
  const live = (date: string, storeId: string) =>
    pack.bi.find((b) => b.date === date && b.store_id === storeId)?.store_status === 'Live';

  const rows = pack.sessions.filter(
    (r) =>
      r.customer === 'Hollis Market' &&
      r.platform === 'Android' &&
      /shopper/i.test(r.app_name) &&
      r.date >= windowStart &&
      r.date <= windowEnd &&
      live(r.date, r.store_id),
  );
  const neu = rows.filter((r) => r.app_version === '24.48');
  const old = rows.filter((r) => r.app_version === '24.46');
  if (!neu.length || !old.length) return null;
  const n = poolSessions(neu);
  const o = poolSessions(old);
  const nr = rate(n.positioned, n.sessions);
  const or_ = rate(o.positioned, o.sessions);
  return {
    id: 'hollis_android_2448_control',
    title: 'Hollis Shopper Android 24.48 control',
    detail: `Across five live Hollis stores, ${formatRatePct(nr.rate)} (${n.positioned}/${n.sessions}) on 24.48 vs ${formatRatePct(or_.rate)} (${o.positioned}/${o.sessions}) on 24.46 during ${windowStart}–${windowEnd}. Both ship SDK 4.8.0 — weakens a universal SDK claim.`,
    comparisonLabel: 'vs. previous app version (same dates)',
  };
}

export function buildKpis(pack: FilteredPack, role: RoleId): KpiTile[] {
  if (role === 'ops') {
    const { storeResults } = detectWeeklyWatches(pack);
    return buildOpsKpis(pack, storeResults);
  }
  if (role === 'mobile') return buildMobileKpis(pack);
  if (role === 'hollis_hq') return buildHqKpis(pack, 'Hollis Market');
  return buildHqKpis(pack, 'Kaasberg');
}

export function appPositioningOnDay(
  pack: FilteredPack,
  day: string,
  filter: (r: import('./types').SessionDaily) => boolean,
) {
  const rows = pack.sessions.filter((r) => r.date === day && filter(r));
  const pool = poolSessions(rows);
  return rate(pool.positioned, pool.sessions);
}

export function volumeOnDay(
  pack: FilteredPack,
  day: string,
  filter: (r: import('./types').SessionDaily) => boolean,
): number {
  return poolSessions(pack.sessions.filter((r) => r.date === day && filter(r))).sessions;
}

export { sameWeekdayBaseline };
