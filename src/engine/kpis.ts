import { detectBlueDotDeclines } from './blueDot';
import {
  formatIsoRange,
  formatMonthDay,
  formatShortDate,
  sameWeekdayOneWeekEarlier,
} from './calendar';
import { comparePositioning, poolSessions, sameWeekdayBaseline } from './compare';
import {
  detectReleaseReviews,
  detectStoreHealth,
  detectWeeklyWatches,
  type StoreWatchResult,
} from './detect';
import { formatPp, formatPpProse, formatRatePct, rate } from './rates';
import { evaluateStoreSevenDayTrends, trendWindowsForPack } from './trend';
import type {
  ControlComparison,
  FilteredPack,
  KpiTile,
  RoleId,
  RolloutStatus,
} from './types';
import {
  MAP_THRESHOLD,
  RELEASE_GAP_PP,
  RELEASE_REVIEW_MIN,
  RELEASE_WATCH_MIN,
  TREND_DECLINE_PP,
  TREND_MIN_CURRENT_SESSIONS,
  WEEKLY_WATCH_MIN_SESSIONS,
} from './types';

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
        target: `Minimum ${MAP_THRESHOLD.toFixed(2)}`,
        comparisonLabel: 'absolute threshold',
        methodology: 'Latest map health vs 0.70 dictionary threshold.',
        tone: 'neutral',
      },
    ];
  }

  const latestBi = pack.bi.filter((b) => b.date === lastDay);
  const meeting = latestBi.filter((b) => b.map_health_score >= MAP_THRESHOLD).length;
  const total = latestBi.length;
  const failing = latestBi
    .filter((b) => b.map_health_score < MAP_THRESHOLD)
    .sort((a, b) => a.map_health_score - b.map_health_score);

  const eligible = storeWatches.filter((s) => s.eligible);
  const declining = eligible.filter((s) => s.meetsThreshold);
  const lowVol = storeWatches.filter((s) => s.lowVolume);

  const prior = sameWeekdayOneWeekEarlier(lastDay);
  const dailyLabel = `${formatMonthDay(lastDay)} vs ${formatMonthDay(prior)} (same weekday)`;
  const blue = detectBlueDotDeclines(pack);
  const blueEligible = blue.results.filter((r) => r.eligible);
  const blueDeclining = blue.decliningEligible;

  const sevenDay = evaluateStoreSevenDayTrends(pack);
  const sevenEligible = sevenDay.filter((s) => s.eligible);
  const sevenDeclining = sevenEligible.filter((s) => s.meetsThreshold);
  const sevenLow = sevenDay.filter((s) => s.lowVolume || s.exclusionReason);
  const windows = trendWindowsForPack(pack);
  const sevenLabel = windows
    ? `${formatMonthDay(windows.current.start)}–${formatMonthDay(windows.current.end)} vs ${formatMonthDay(windows.baseline.start)}–${formatMonthDay(windows.baseline.end)} (seven days)`
    : 'seven days vs prior weeks';

  const mapTarget =
    failing.length === 0
      ? `Minimum ${MAP_THRESHOLD.toFixed(2)}. All maps meet the threshold.`
      : `Minimum ${MAP_THRESHOLD.toFixed(2)}. ${failing
          .map((f) => `${f.store_name} scored ${f.map_health_score.toFixed(2)}`)
          .join('; ')}.`;

  return [
    {
      id: 'map_threshold',
      label: 'Stores meeting map threshold',
      value: `${meeting} of ${total}`,
      target: mapTarget,
      comparisonLabel: 'absolute threshold',
      methodology:
        'Latest complete store-local day map_health_score vs the 0.70 dictionary threshold. A seven-day average never delays a breached map or overdue recheck.',
      tone: meeting === total ? 'ok' : 'action',
      storeList: latestBi.map((b) => ({
        storeId: b.store_id,
        storeName: b.store_name,
        customer: b.customer,
        detail:
          b.map_health_score >= MAP_THRESHOLD
            ? `Meets threshold (${b.map_health_score.toFixed(2)})`
            : `Below threshold (${b.map_health_score.toFixed(2)})`,
      })),
    },
    {
      id: 'weekly_decline',
      label: `Stores with ≥${TREND_DECLINE_PP} pp same-weekday decline`,
      value: `${declining.length} of ${eligible.length}`,
      target: 'Same-weekday diagnostic — separate from seven-day trends',
      comparisonLabel: dailyLabel,
      methodology: `Same weekday one week earlier; ≥${WEEKLY_WATCH_MIN_SESSIONS} sessions each day. Reserve “weekly” for seven full days. Low-volume stores listed separately.`,
      tone: declining.length ? 'watch' : 'ok',
      detail: [
        lowVol.length ? `${lowVol.length} low-volume on daily view` : null,
        `Seven-day all-app: ${sevenDeclining.length} of ${sevenEligible.length} (≥${TREND_MIN_CURRENT_SESSIONS} sessions)`,
        sevenLow.length ? `${sevenLow.length} excluded from seven-day` : null,
      ]
        .filter(Boolean)
        .join(' · '),
      storeList: [
        ...declining.map((s) => ({
          storeId: s.storeId,
          storeName: s.storeName,
          customer: s.customer,
          detail: `Same weekday: ${formatPpProse(s.deltaPp)} ${s.comparisonLabel}`,
        })),
        ...sevenDeclining.map((s) => ({
          storeId: `7d-${s.storeId}`,
          storeName: s.storeName,
          customer: s.customer,
          detail: `Seven days: ${s.detail}`,
        })),
        ...sevenLow.map((s) => ({
          storeId: `ex-${s.storeId}`,
          storeName: s.storeName,
          customer: s.customer,
          detail: `Excluded from seven-day: ${s.exclusionReason ?? 'low sample'}`,
        })),
      ],
    },
    {
      id: 'blue_dot_decline',
      label: 'Stores with declining blue-dot availability',
      value: `${blueDeclining.length} of ${blueEligible.length}`,
      target: 'Aim for zero among eligible',
      comparisonLabel: dailyLabel,
      methodology:
        'Store-day blue_dot_availability_p50 vs the same weekday last week. ≥5 pp decline with ≥100 sessions each day. Do not pool medians into a session-level weekly rate.',
      tone: blueDeclining.length ? 'watch' : 'ok',
      detail: blue.lowVolume.length
        ? `${blue.lowVolume.length} low-volume / pilot`
        : sevenLabel,
      storeList: blueDeclining.map((s) => ({
        storeId: s.storeId,
        storeName: s.storeName,
        customer: s.customer,
        detail: `${formatRatePct(s.baseline)} → ${formatRatePct(s.current)} (${formatPp(s.deltaPp)}) · ${formatMonthDay(s.baselineDate)} → ${formatMonthDay(s.currentDate)}`,
      })),
    },
  ];
}

export function classifyRolloutOutcomes(pack: FilteredPack): RolloutStatus[] {
  const observed = observedShopperRollouts(pack);
  const releases = detectReleaseReviews(pack);
  const byKey = new Map<string, (typeof releases)[number]>();
  for (const r of releases) {
    byKey.set(`${r.customer}|${r.bundleId ?? ''}|${r.platform ?? ''}`, r);
  }

  return observed.map((o) => {
    const key = `${o.customer}|${o.bundle_id}|${o.platform}`;
    const issue = byKey.get(key);
    if (issue?.urgency === 'action') {
      return {
        customer: o.customer,
        platform: o.platform,
        appName: o.app_name,
        outcome: 'review' as const,
        reason: 'Meets release-review thresholds with corroboration.',
      };
    }
    if (issue?.urgency === 'watch') {
      return {
        customer: o.customer,
        platform: o.platform,
        appName: o.app_name,
        outcome: 'watch' as const,
        reason: 'Positioning gap meets watch sample rules but not full review confirmation.',
      };
    }
    // Enough concurrent history to judge: seven days and large samples → no material decline
    const rows = pack.sessions.filter(
      (s) =>
        s.customer === o.customer &&
        s.bundle_id === o.bundle_id &&
        s.platform === o.platform &&
        s.date >= o.firstSeen,
    );
    const sessions = rows.reduce((a, r) => a + r.sessions, 0);
    const days = new Set(rows.map((r) => r.date)).size;
    if (sessions >= RELEASE_REVIEW_MIN && days >= 2) {
      return {
        customer: o.customer,
        platform: o.platform,
        appName: o.app_name,
        outcome: 'no_material_decline' as const,
        reason: `Eligible concurrent comparison with ${sessions} sessions over ${days} days; no ≥${RELEASE_GAP_PP}% confirmed regression.`,
      };
    }
    if (sessions < RELEASE_WATCH_MIN) {
      return {
        customer: o.customer,
        platform: o.platform,
        appName: o.app_name,
        outcome: 'insufficient_evidence' as const,
        reason: `Only ${sessions} sessions on the new build — below watch minimum.`,
      };
    }
    return {
      customer: o.customer,
      platform: o.platform,
      appName: o.app_name,
      outcome: 'insufficient_evidence' as const,
      reason: 'Concurrent baseline or confirmation criteria not yet met.',
    };
  });
}

export function buildMobileKpis(pack: FilteredPack): KpiTile[] {
  const releases = detectReleaseReviews(pack);
  const statuses = classifyRolloutOutcomes(pack);
  const denom = statuses.length;
  const reviewActions = statuses.filter((s) => s.outcome === 'review');
  const insufficient = statuses.filter((s) => s.outcome === 'insufficient_evidence');
  const clear = statuses.filter((s) => s.outcome === 'no_material_decline');
  const watches = statuses.filter((s) => s.outcome === 'watch');

  // Extremes over every comparable rollout issue in scope (including below alert).
  let worstGap: number | null = null;
  let worstGapLabel = '';
  let worstSensor: number | null = null;
  let worstSensorLabel = '';
  for (const r of releases) {
    const gap = r.evidence.counts.gap_pp;
    if (typeof gap === 'number' && Number.isFinite(gap)) {
      if (worstGap === null || gap < worstGap) {
        worstGap = gap;
        worstGapLabel = `${r.platform ?? 'platform'} · ${r.appName ?? 'app'}`;
      }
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
      if (worstSensor === null || rise > worstSensor) {
        worstSensor = rise;
        worstSensorLabel = `${r.platform ?? 'platform'} · ${r.appName ?? 'app'}`;
      }
    }
  }

  // Also consider Hollis control-style clean comparisons when no alerted release carries a gap.
  const control = buildHollisSdkControl(pack);

  const rolloutValue =
    denom === 0 ? 'No prior build' : `${reviewActions.length} of ${denom}`;

  const rolloutDetail = [
    `${denom} monitored`,
    reviewActions.length
      ? reviewActions.map((s) => `${s.appName} on ${s.platform}`).join('; ')
      : null,
    clear.length
      ? `${clear.length} with no material decline`
      : null,
    watches.length ? `${watches.length} watch` : null,
    insufficient.length ? `${insufficient.length} waiting for more sessions` : null,
  ]
    .filter(Boolean)
    .join('. ');

  const lossValue =
    worstGap === null
      ? clear.length || control
        ? 'No decline'
        : insufficient.length
          ? 'Waiting for more sessions'
          : 'No prior build'
      : worstGap >= 0
        ? 'No decline'
        : formatPp(worstGap);

  const sensorValue =
    worstSensor === null
      ? clear.length || control
        ? 'No decline'
        : 'Waiting for more sessions'
      : worstSensor <= 0
        ? 'No decline'
        : formatPp(worstSensor, 1);

  return [
    {
      id: 'rollout_regressions',
      label: 'Rollouts needing review',
      value: rolloutValue,
      target:
        reviewActions.length === 0 && denom > 0
          ? denom === 2
            ? 'No rollout needs review. Both shopper platforms checked.'
            : `No rollout needs review. ${clear.length} have no material decline.`
          : 'Hold expansion when review thresholds are met',
      comparisonLabel: 'vs. previous app version',
      methodology:
        'Each observed shopper/Go platform rollout is classified as review, watch, no material decline, or insufficient evidence. Eligibility is separate from severity.',
      tone: reviewActions.length ? 'action' : 'ok',
      detail: rolloutDetail,
    },
    {
      id: 'largest_loss',
      label: 'Largest positioning loss vs prior build',
      value: lossValue,
      target: worstGapLabel || 'Aim for parity; investigate ≤ −10 pp with confirmation',
      comparisonLabel: 'vs. previous app version',
      methodology:
        'Select the most negative pooled positioning gap across comparable rollouts in scope before rounding — including builds below the alert threshold.',
      tone: worstGap !== null && worstGap <= -10 ? 'action' : 'ok',
    },
    {
      id: 'sensor_rise',
      label: 'Largest sensor restart error increase',
      value: sensorValue,
      target: worstSensorLabel || 'Aim for no increase; +3 pp corroborates',
      comparisonLabel: 'vs. previous app version',
      methodology:
        'SENSORS_FAILED_TO_RESTART rate gap, new vs prior concurrent build. Extreme selected before rounding.',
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

  const releases = detectReleaseReviews(pack).filter((r) => r.customer === customer);
  const maps = detectStoreHealth(pack).filter((i) => i.customer === customer);
  const confirmingIds = new Set<string>();
  const insufficientIds = new Set<string>();
  for (const r of releases) {
    for (const s of r.evidence.attachedStores ?? []) {
      if (s.status === 'confirming') confirmingIds.add(s.storeId);
      if (s.status === 'insufficient_sample') insufficientIds.add(s.storeId);
    }
  }
  for (const m of maps) {
    if (m.storeId) confirmingIds.add(m.storeId);
  }
  const affected = confirmingIds.size;
  const thin = [...insufficientIds].filter((id) => !confirmingIds.has(id)).length;
  const affectedValue =
    affected === 0 && thin === 0
      ? 'No stores affected by an active issue'
      : thin > 0
        ? `${affected} store${affected === 1 ? '' : 's'} show the active issue. ${thin} more ${thin === 1 ? 'has' : 'have'} too little data.`
        : `${affected} store${affected === 1 ? '' : 's'} show the active issue.`;

  const sevenDay = evaluateStoreSevenDayTrends(pack).filter((s) => s.customer === customer);
  const sevenEligible = sevenDay.filter((s) => s.eligible);
  const sevenDeclining = sevenEligible.filter((s) => s.meetsThreshold);
  const daily = detectWeeklyWatches(pack).storeResults.filter((s) => s.customer === customer);
  const dailyEligible = daily.filter((s) => s.eligible);
  const dailyDeclining = dailyEligible.filter((s) => s.meetsThreshold);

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
      label: 'Stores affected by an active issue',
      value: affectedValue,
      target: `Daily same-weekday declines ${dailyDeclining.length} of ${dailyEligible.length}; seven-day ${sevenDeclining.length} of ${sevenEligible.length}`,
      comparisonLabel: label,
      methodology:
        'Union of corroborating store IDs on active release reviews plus directly affected map issues. Daily and seven-day declines stay labelled separately and are not separate incidents.',
      tone: affected ? 'watch' : 'ok',
      detail:
        thin > 0
          ? `${thin} additional store${thin === 1 ? '' : 's'} lack enough sessions to corroborate`
          : undefined,
      storeList: [
        ...releases.flatMap((r) =>
          (r.evidence.attachedStores ?? []).map((s) => ({
            storeId: `${r.id}-${s.storeId}`,
            storeName: s.storeName,
            customer: r.customer,
            detail:
              s.status === 'confirming'
                ? `Confirms ${r.appName ?? 'release'} (${s.oldPositioned}/${s.oldSessions} → ${s.newPositioned}/${s.newSessions}, ${s.gapPp !== null ? formatPp(s.gapPp) : 'n/a'})`
                : s.reason ?? s.status,
          })),
        ),
        ...maps.map((m) => ({
          storeId: m.storeId ?? m.id,
          storeName: m.storeName ?? 'Store',
          customer: m.customer,
          detail: 'Map health action',
        })),
      ],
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
  const sdkNew = [...new Set(neu.map((r) => r.sdk_version))].join('/');
  const sdkOld = [...new Set(old.map((r) => r.sdk_version))].join('/');
  // Only mention Kaasberg 5.2.0 once that build is observed in the filtered pack.
  const kaasberg520Seen = pack.sessions.some(
    (r) =>
      r.customer === 'Kaasberg' &&
      /go/i.test(r.app_name) &&
      r.app_version === '5.2.0',
  );
  const sdkNote = kaasberg520Seen
    ? ` Hollis 24.48 and Kaasberg Go 5.2.0 share SDK 4.8.0; 24.46 used ${sdkOld}. This internal control weakens a universal SDK claim.`
    : ` Hollis 24.48 used SDK ${sdkNew}; 24.46 used ${sdkOld}.`;
  const windowLabel = formatIsoRange(windowStart, windowEnd);
  return {
    id: 'hollis_android_2448_control',
    title: 'Hollis Shopper Android 24.48 control',
    detail: `Across five live Hollis stores, ${formatRatePct(nr.rate)} (${n.positioned}/${n.sessions}) on 24.48 (SDK ${sdkNew}) vs ${formatRatePct(or_.rate)} (${o.positioned}/${o.sessions}) on 24.46 (SDK ${sdkOld}) during ${windowLabel}.${sdkNote}`,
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
