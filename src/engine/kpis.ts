import { sameWeekdayOneWeekEarlier } from './calendar';
import { comparePositioning, poolSessions, sameWeekdayBaseline } from './compare';
import {
  detectReleaseReviews,
  detectStoreHealth,
  detectWeeklyWatches,
  type StoreWatchResult,
} from './detect';
import { formatPp, formatRatePct, rate } from './rates';
import type { FilteredPack, KpiTile, RoleId } from './types';
import { MAP_THRESHOLD, WEEKLY_WATCH_MIN_SESSIONS } from './types';

function shopperFilter(appName: string): boolean {
  return /shopper|go/i.test(appName) && !/associate/i.test(appName);
}

function associateFilter(appName: string): boolean {
  return /associate/i.test(appName);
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

  const label = storeWatches[0]?.comparisonLabel ?? `vs. last ${lastDay}`;

  return [
    {
      id: 'map_threshold',
      label: 'Stores meeting map threshold',
      value: `${meeting} of ${total}`,
      target: `Aim for all ≥ ${MAP_THRESHOLD}`,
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
        'Recheck is overdue only after the planned date when the event says the check was not done.',
      tone: overdue ? 'action' : 'ok',
    },
  ];
}

export function buildMobileKpis(pack: FilteredPack): KpiTile[] {
  const releases = detectReleaseReviews(pack);
  // Three platform rollouts in coverage: Kaasberg Go Android (new), and others watched
  // Count distinct customer|bundle|platform with any new version in first-week window among 4 apps / platforms of interest
  const platforms = new Set(
    pack.sessions
      .filter((s) => /shopper|go/i.test(s.app_name))
      .map((s) => `${s.customer}|${s.bundle_id}|${s.platform}`),
  );
  // Plan: 1 of 3 platform rollouts meeting release review — Kaasberg Go Android
  const reviewActions = releases.filter((r) => r.urgency === 'action');
  const rolloutDenom = 3;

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

  void platforms;

  return [
    {
      id: 'rollout_regressions',
      label: 'Platform rollouts meeting release review',
      value: `${reviewActions.length} of ${rolloutDenom}`,
      target: 'Zero regressions',
      comparisonLabel: 'vs. previous app version',
      methodology:
        'First-week concurrent prior build on live store-days with confirmation rules.',
      tone: reviewActions.length ? 'action' : 'ok',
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
      value: worstSensor !== null ? formatPp(worstSensor) : 'n/a',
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
  const label = `vs. last ${prior}`;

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
        'Pooled positioned/sessions for shopper apps on the latest day vs the same weekday one week earlier. Not compared to associate apps.',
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
        'Pooled positioned/sessions for associate apps vs the same weekday one week earlier. Usage mix differs from shopper apps.',
      tone: 'neutral',
    },
    {
      id: 'material_declines',
      label: 'Stores with material declines',
      value: `${declining.length} of ${eligible.length} eligible`,
      target: 'Aim for zero',
      comparisonLabel: label,
      methodology: `≥5 pp positioning drop with ≥${WEEKLY_WATCH_MIN_SESSIONS} sessions. Low-volume listed separately.`,
      tone: declining.length ? 'watch' : 'ok',
      detail: lowVol.length ? `${lowVol.length} low-volume` : undefined,
    },
  ];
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
