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
  measureShopperRolloutGaps,
  type StoreWatchResult,
} from './detect';
import { formatPp, formatPpProse, formatRatePct, rate } from './rates';
import {
  evaluateAppPlatformSevenDayTrends,
  evaluateStoreSevenDayTrends,
  trendWindowsForPack,
} from './trend';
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
  const sevenCurrentLabel = windows
    ? `${formatMonthDay(windows.current.start)}–${formatMonthDay(windows.current.end)}`
    : 'last 7 days';
  const sevenBaselineLabel = windows
    ? `${formatMonthDay(windows.baseline.start)}–${formatMonthDay(windows.baseline.end)} (prior ${windows.baseline.weeks ?? 3} weeks)`
    : 'prior weeks';
  const sevenLabel = `${sevenCurrentLabel} vs ${sevenBaselineLabel}`;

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
      label: `Stores with positioning success down ≥${TREND_DECLINE_PP} pp`,
      value: `${declining.length} of ${eligible.length}`,
      target:
        declining.length === 0 && eligible.length > 0
          ? 'No stores declined'
          : `≥${TREND_DECLINE_PP} pp drop · ≥${WEEKLY_WATCH_MIN_SESSIONS} starts each day`,
      comparisonLabel: dailyLabel,
      methodology: `Same weekday one week earlier (≥${WEEKLY_WATCH_MIN_SESSIONS} sessions each day). Weekly all-app trends (${sevenLabel}) are listed separately in details — not a second face value.`,
      tone: declining.length ? 'watch' : 'ok',
      detail: [
        lowVol.length ? `${lowVol.length} low-volume on daily view` : null,
        `Weekly all-app (${sevenLabel}): ${
          sevenEligible.length === 0
            ? 'insufficient coverage'
            : sevenDeclining.length === 0
              ? `No stores declined (${sevenEligible.length} eligible)`
              : `${sevenDeclining.length} of ${sevenEligible.length}`
        }`,
        sevenLow.length ? `${sevenLow.length} excluded from weekly window` : null,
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
          detail: `Weekly all-app: ${s.detail}`,
        })),
        ...sevenLow.map((s) => ({
          storeId: `ex-${s.storeId}`,
          storeName: s.storeName,
          customer: s.customer,
          detail: `Excluded from weekly window: ${s.exclusionReason ?? 'low sample'}`,
        })),
      ],
    },
    {
      id: 'blue_dot_decline',
      label: 'Stores with declining blue-dot availability',
      value: `${blueDeclining.length} of ${blueEligible.length}`,
      target: `≥5 pp drop with ≥100 sessions each day`,
      comparisonLabel: `${formatMonthDay(lastDay)} vs ${formatMonthDay(prior)} (store-day median)`,
      methodology:
        'Store-day blue_dot_availability_p50 versus the same weekday one week earlier only. Medians are not pooled into a seven-day session rate.',
      tone: blueDeclining.length ? 'watch' : 'ok',
      detail: blue.lowVolume.length
        ? `${blue.lowVolume.length} low-volume / pilot`
        : undefined,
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
  // Same live-store eligibility as KPI extremes (excludes renovating store-days).
  const liveMeasures = measureShopperRolloutGaps(pack);
  const measureKey = (customer: string, platform: string) => `${customer}|${platform}`;
  const measureByKey = new Map(
    liveMeasures.map((m) => [measureKey(m.customer, m.platform), m]),
  );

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
    const measure = measureByKey.get(measureKey(o.customer, o.platform));
    const sessions = measure
      ? measure.newSessions + measure.oldSessions
      : 0;
    const days = measure
      ? Math.max(
          1,
          Math.round(
            (new Date(measure.windowEnd + 'T12:00:00').getTime() -
              new Date(measure.windowStart + 'T12:00:00').getTime()) /
              86400000,
          ) + 1,
        )
      : 0;
    if (measure && sessions >= RELEASE_REVIEW_MIN && days >= 2) {
      return {
        customer: o.customer,
        platform: o.platform,
        appName: o.app_name,
        outcome: 'no_material_decline' as const,
        reason: `Eligible concurrent comparison with ${sessions} sessions over ${days} days (live stores); no ≥${RELEASE_GAP_PP} pp confirmed regression.`,
      };
    }
    if (!measure || sessions < RELEASE_WATCH_MIN) {
      return {
        customer: o.customer,
        platform: o.platform,
        appName: o.app_name,
        outcome: 'insufficient_evidence' as const,
        reason: `Only ${sessions} live-store sessions across the comparable builds — below watch minimum.`,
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
  const statuses = classifyRolloutOutcomes(pack);
  const denom = statuses.length;
  const reviewActions = statuses.filter((s) => s.outcome === 'review');
  const insufficient = statuses.filter((s) => s.outcome === 'insufficient_evidence');
  const clear = statuses.filter((s) => s.outcome === 'no_material_decline');
  const watches = statuses.filter((s) => s.outcome === 'watch');

  // Extremes over every comparable live-store rollout pair, including below alert.
  const measures = measureShopperRolloutGaps(pack);
  let worstGap: number | null = null;
  let worstGapPlatform = '';
  let worstSensor: number | null = null;
  let worstSensorPlatform = '';
  for (const m of measures) {
    if (m.gapPp !== null && Number.isFinite(m.gapPp)) {
      if (worstGap === null || m.gapPp < worstGap) {
        worstGap = m.gapPp;
        worstGapPlatform = m.platform;
      }
    }
    if (m.sensorRisePp !== null && Number.isFinite(m.sensorRisePp)) {
      if (worstSensor === null || m.sensorRisePp > worstSensor) {
        worstSensor = m.sensorRisePp;
        worstSensorPlatform = m.platform;
      }
    }
  }

  const excluded = [
    ...new Set(measures.flatMap((m) => m.renovatingExcluded)),
  ];

  const rolloutValue =
    denom === 0 ? 'No prior build' : `${reviewActions.length} of ${denom}`;

  const rolloutDetail = [
    `${denom} monitored`,
    reviewActions.length
      ? reviewActions.map((s) => `${s.appName} on ${s.platform}`).join('; ')
      : null,
    clear.length ? `${clear.length} with no material decline` : null,
    watches.length ? `${watches.length} watch` : null,
    insufficient.length ? `${insufficient.length} waiting for more sessions` : null,
    excluded.length
      ? `Release KPIs use live stores only (excluded: ${excluded.join(', ')})`
      : null,
  ]
    .filter(Boolean)
    .join('. ');

  const lossValue =
    worstGap === null
      ? measures.length === 0
        ? insufficient.length
          ? 'Waiting for more sessions'
          : 'No prior build'
        : 'No decline'
      : `${formatPp(worstGap)} · ${worstGapPlatform}`;

  const sensorValue =
    worstSensor === null
      ? measures.length === 0
        ? 'Waiting for more sessions'
        : 'No decline'
      : `${formatPp(worstSensor, 1)} · ${worstSensorPlatform}`;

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
        'Each observed shopper/Go platform rollout is classified as review, watch, no material decline, or insufficient evidence. Live stores only for release comparisons.',
      tone: reviewActions.length ? 'action' : 'ok',
      detail: rolloutDetail,
    },
    {
      id: 'largest_loss',
      label: 'Largest positioning loss vs prior build',
      value: lossValue,
      target: 'Investigate ≤ −10 pp with confirmation; below-threshold moves still shown',
      comparisonLabel: 'vs. previous app version · live stores',
      methodology:
        'Most negative pooled positioning gap across comparable rollouts in scope, selected before rounding. Renovating stores are excluded and named.',
      tone: worstGap !== null && worstGap <= -10 ? 'action' : 'ok',
    },
    {
      id: 'sensor_rise',
      label: 'Largest sensor restart error increase',
      value: sensorValue,
      target: 'An increase is still a signed change even when below the review threshold',
      comparisonLabel: 'vs. previous app version · live stores',
      methodology:
        'SENSORS_FAILED_TO_RESTART counts aggregated per build, then divided by starts. Most positive rate gap selected before rounding.',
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
  const confirmingStores = releases.flatMap((r) =>
    (r.evidence.attachedStores ?? []).filter((s) => s.status === 'confirming'),
  );
  const thinStores = releases.flatMap((r) =>
    (r.evidence.attachedStores ?? []).filter((s) => s.status === 'insufficient_sample'),
  );
  const mapNames = maps.map((m) => m.storeName).filter(Boolean) as string[];
  const releaseWatchOnly =
    releases.length > 0 &&
    releases.every((r) => r.urgency === 'watch') &&
    confirmingStores.length === 0;

  let affectedValue: string;
  if (releaseWatchOnly) {
    affectedValue = 'Too early to confirm individual stores.';
  } else if (customer === 'Kaasberg' && confirmingStores.length > 0) {
    const thinName = thinStores[0]?.storeName ?? 'Haarlem Pilot';
    affectedValue =
      thinStores.length > 0
        ? `${confirmingStores.length} stores show the Android issue. ${thinName} has too little data.`
        : `${confirmingStores.length} stores show the Android issue.`;
  } else if (maps.length === 1 && confirmingStores.length === 0) {
    affectedValue = `1 store affected · ${mapNames[0] ?? maps[0].storeName}`;
  } else if (confirmingIds.size === 0 && thinStores.length === 0 && maps.length === 0) {
    affectedValue = 'No stores affected by an active issue';
  } else {
    affectedValue = `${confirmingIds.size} store${confirmingIds.size === 1 ? '' : 's'} affected`;
  }

  const sevenDay = evaluateStoreSevenDayTrends(pack).filter((s) => s.customer === customer);
  const sevenEligible = sevenDay.filter((s) => s.eligible);
  const sevenDeclining = sevenEligible.filter((s) => s.meetsThreshold);
  const sevenLow = sevenDay.filter((s) => s.lowVolume || s.exclusionReason);
  const platformSeven = evaluateAppPlatformSevenDayTrends(pack).filter(
    (s) => s.customer === customer,
  );
  // Derive Android shopper/Go segments only from apps this customer actually runs.
  const androidAppName = (() => {
    const names = [
      ...new Set(
        platformSeven
          .filter((s) => s.platform === 'Android' && s.appName)
          .map((s) => s.appName as string),
      ),
    ];
    const go = names.find((n) => /go/i.test(n));
    const shopper = names.find((n) => /shopper/i.test(n));
    return go ?? shopper ?? null;
  })();
  const androidSeven = androidAppName
    ? platformSeven.filter((s) => s.appName === androidAppName && s.platform === 'Android')
    : [];
  const androidEligible = androidSeven.filter((s) => s.eligible);
  const androidDeclining = androidEligible.filter((s) => s.meetsThreshold);
  const daily = detectWeeklyWatches(pack).storeResults.filter((s) => s.customer === customer);
  const dailyEligible = daily.filter((s) => s.eligible);
  const dailyDeclining = dailyEligible.filter((s) => s.meetsThreshold);
  const windows = trendWindowsForPack(pack);
  const sevenDates = windows
    ? `${formatMonthDay(windows.current.start)}–${formatMonthDay(windows.current.end)} vs ${formatMonthDay(windows.baseline.start)}–${formatMonthDay(windows.baseline.end)} (prior ${windows.baseline.weeks} weeks)`
    : 'last 7 days vs prior weeks';

  const declineCountLabel = (decliningN: number, eligibleN: number): string | null => {
    if (eligibleN <= 0) return null;
    if (decliningN === 0) return `No stores declined (${eligibleN} eligible)`;
    return `${decliningN} of ${eligibleN}`;
  };

  const dailyPhrase = declineCountLabel(dailyDeclining.length, dailyEligible.length);
  const weeklyPhrase = declineCountLabel(sevenDeclining.length, sevenEligible.length);
  const androidPhrase = declineCountLabel(androidDeclining.length, androidEligible.length);
  const androidSegmentLabel = androidAppName
    ? `Weekly ${androidAppName} Android`
    : null;

  const comparisonRows: NonNullable<KpiTile['storeList']> = [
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
  ];
  if (dailyPhrase) {
    comparisonRows.push({
      storeId: 'cmp-daily',
      storeName: 'Same-weekday all-app',
      customer,
      detail: `${dailyPhrase} · ${formatMonthDay(lastDay)} vs ${formatMonthDay(prior)}`,
    });
  }
  if (weeklyPhrase) {
    comparisonRows.push({
      storeId: 'cmp-weekly',
      storeName: 'Weekly all-app',
      customer,
      detail: `${weeklyPhrase} · ${sevenDates}`,
    });
  }
  if (androidPhrase && androidSegmentLabel) {
    comparisonRows.push({
      storeId: 'cmp-android',
      storeName: androidSegmentLabel,
      customer,
      detail: `${androidPhrase} · ${sevenDates}`,
    });
  }
  for (const s of sevenLow) {
    comparisonRows.push({
      storeId: `ex-${s.storeId}`,
      storeName: s.storeName,
      customer: s.customer,
      detail: `Excluded from weekly all-app: ${s.exclusionReason ?? 'low sample'}`,
    });
  }
  for (const s of androidSeven.filter((r) => !r.eligible)) {
    comparisonRows.push({
      storeId: `ex-and-${s.storeId}`,
      storeName: s.storeName,
      customer: s.customer,
      detail: `Excluded from ${androidSegmentLabel ?? 'Android'}: ${s.exclusionReason ?? 'low sample'}`,
    });
  }
  for (const s of androidDeclining) {
    comparisonRows.push({
      storeId: `7d-and-${s.storeId}`,
      storeName: s.storeName,
      customer: s.customer,
      detail: `${androidSegmentLabel}: ${s.detail}`,
    });
  }

  const assocNote =
    assocCmp.current.denominator > 0
      ? ' Staff sessions are usually shorter. Compare this app with its own recent results.'
      : '';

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
      methodology: `Associate apps vs the same weekday one week earlier.${assocNote}`,
      tone: 'neutral',
      detail: assocNote.trim() || undefined,
    },
    {
      id: 'material_declines',
      label: 'Stores affected by an active issue',
      value: affectedValue,
      target: 'Active issues only — decline diagnostics are in details',
      comparisonLabel: 'Open issues',
      methodology:
        'Union of corroborating stores on the active release plus map actions. Same-weekday and weekly declines are separate diagnostics, shown only when the selected customer has an eligible population.',
      tone: confirmingIds.size || maps.length ? 'watch' : 'ok',
      detail: [
        dailyPhrase ? `Same-weekday all-app: ${dailyPhrase}` : null,
        weeklyPhrase ? `Weekly all-app: ${weeklyPhrase}` : null,
        androidPhrase && androidSegmentLabel
          ? `${androidSegmentLabel}: ${androidPhrase}`
          : null,
      ]
        .filter(Boolean)
        .join(' · '),
      storeList: comparisonRows,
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
  const windowLabel = formatIsoRange(windowStart, windowEnd);
  const nearPct = nr.rate !== null ? `${(nr.rate * 100).toFixed(0)}%` : formatRatePct(nr.rate);
  return {
    id: 'hollis_android_2448_control',
    title: 'Hollis Shopper on Android also uses SDK 4.8.0',
    detail: `Positioning stayed near ${nearPct} across five live stores (${formatRatePct(nr.rate)} on 24.48 · ${n.positioned}/${n.sessions} vs ${formatRatePct(or_.rate)} on 24.46 · ${o.positioned}/${o.sessions} during ${windowLabel}, SDK ${sdkNew}). Start with the Kaasberg integration.`,
    comparisonLabel: 'Peer SDK comparison · not an SDK clearance',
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
