import { blueDotPlainLanguage, detectBlueDotDeclines } from './blueDot';
import {
  formatIsoRange,
  formatMonthDay,
  parsePlannedDateFromText,
  sameWeekdayOneWeekEarlier,
} from './calendar';
import {
  comparePositioning,
  compareWalkPositioning,
  mapHealthTrend,
  poolSessions,
  sameWeekdayBaseline,
} from './compare';
import { joinSessionsWithLogs } from './parse';
import { deltaPp, formatMapScore, formatPp, formatPpProse, formatRatePct, rate } from './rates';
import {
  buildReleaseEndReasonEvidence,
  buildStoreEndReasonEvidence,
} from './sessionEndReasons';
import type {
  AlertKind,
  AttachedStoreEvidence,
  FilteredPack,
  IssueRecord,
  MetricVisibility,
  RoleId,
  SessionDaily,
  WalkMetricRow,
} from './types';
import {
  MAP_THRESHOLD,
  RELEASE_GAP_PP,
  RELEASE_REVIEW_MIN,
  RELEASE_STORE_MIN,
  RELEASE_WATCH_MIN,
  SENSOR_RISE_PP,
  WALK_CORROBORATE_MIN,
  WEEKLY_WATCH_MIN_SESSIONS,
  WEEKLY_WATCH_PP,
} from './types';
import {
  assessAnomaly,
  compareWalkKpis,
  computeWalkKpis,
  isTechnicalInterpretation,
  walkKpiDisplayRows,
} from './walkMetrics';

const WALK_VISIBILITY: Record<
  RoleId,
  Record<string, MetricVisibility>
> = {
  ops: {
    overall: 'primary',
    walk100: 'supporting',
    share: 'detail',
    distance: 'detail',
    duration: 'detail',
    short: 'detail',
    median_m: 'supporting',
  },
  mobile: {
    overall: 'primary',
    walk100: 'primary',
    share: 'supporting',
    distance: 'supporting',
    duration: 'supporting',
    short: 'supporting',
    median_m: 'primary',
  },
  hollis_hq: {
    overall: 'primary',
    walk100: 'supporting',
    share: 'detail',
    distance: 'detail',
    duration: 'detail',
    short: 'hidden',
    median_m: 'supporting',
  },
  kaasberg_hq: {
    overall: 'primary',
    walk100: 'supporting',
    share: 'detail',
    distance: 'detail',
    duration: 'detail',
    short: 'hidden',
    median_m: 'supporting',
  },
};

export function walkMetricsForRole(
  cmp: ReturnType<typeof compareWalkKpis>,
  role: RoleId,
): WalkMetricRow[] {
  const hideShort = role === 'hollis_hq' || role === 'kaasberg_hq';
  const rows = walkKpiDisplayRows(cmp, { hideShort });
  const vis = WALK_VISIBILITY[role];
  return rows.map((r) => ({
    ...r,
    visibility: vis[r.id] ?? 'detail',
  }));
}

function endReasonRate(
  groups: ReturnType<typeof joinSessionsWithLogs>['groups'],
  reason: string,
): { count: number; sessions: number; rate: number | null } {
  const sessions = groups.reduce((a, g) => a + g.sessions, 0);
  const count = groups.reduce((a, g) => a + (g.endReasons[reason] ?? 0), 0);
  return { count, sessions, rate: rate(count, sessions).rate };
}

export function isLiveStoreDay(pack: FilteredPack, date: string, storeId: string): boolean {
  const bi = pack.bi.find((b) => b.date === date && b.store_id === storeId);
  return bi?.store_status === 'Live';
}

function adjacentLocalDays(later: string, earlier: string): boolean {
  const a = new Date(earlier + 'T12:00:00').getTime();
  const b = new Date(later + 'T12:00:00').getTime();
  return Math.round((b - a) / 86400000) === 1;
}

/** Consecutive daily map-score decreases ending on lastDay (unrounded). Stops on gap, flat, or increase. */
export function mapDeclineStreak(
  pack: FilteredPack,
  storeId: string,
  lastDay: string,
): {
  days: number;
  startDate: string | null;
  startScore: number | null;
  endDate: string | null;
  endScore: number | null;
} {
  const rows = pack.bi
    .filter((b) => b.store_id === storeId && b.date <= lastDay)
    .sort((a, b) => a.date.localeCompare(b.date));
  if (rows.length < 2) {
    return { days: 0, startDate: null, startScore: null, endDate: null, endScore: null };
  }
  let days = 0;
  for (let i = rows.length - 1; i > 0; i--) {
    if (!adjacentLocalDays(rows[i].date, rows[i - 1].date)) break;
    if (rows[i].map_health_score < rows[i - 1].map_health_score) days += 1;
    else break;
  }
  if (days === 0) {
    const last = rows[rows.length - 1];
    return {
      days: 0,
      startDate: null,
      startScore: null,
      endDate: last.date,
      endScore: last.map_health_score,
    };
  }
  const end = rows[rows.length - 1];
  const start = rows[rows.length - 1 - days];
  return {
    days,
    startDate: start.date,
    startScore: start.map_health_score,
    endDate: end.date,
    endScore: end.map_health_score,
  };
}

/** Find contiguous run of below-threshold map scores ending on lastDay. */
function mapBreachRun(
  pack: FilteredPack,
  storeId: string,
  lastDay: string,
): { firstBelow: string; latestScore: number; scores: Array<{ date: string; score: number }> } | null {
  const rows = pack.bi
    .filter((b) => b.store_id === storeId && b.date <= lastDay)
    .sort((a, b) => b.date.localeCompare(a.date));
  if (!rows.length) return null;
  const latest = rows[0];
  if (latest.date !== lastDay || latest.map_health_score >= MAP_THRESHOLD) return null;

  let firstBelow = latest.date;
  const scores: Array<{ date: string; score: number }> = [];
  for (const r of rows) {
    if (r.map_health_score < MAP_THRESHOLD) {
      firstBelow = r.date;
      scores.push({ date: r.date, score: r.map_health_score });
    } else {
      break;
    }
  }
  scores.reverse();
  return { firstBelow, latestScore: latest.map_health_score, scores };
}

function recheckStatus(
  pack: FilteredPack,
  storeId: string,
  lastDay: string,
): {
  dueDate: string | null;
  overdue: boolean;
  planned: boolean;
  dueToday: boolean;
  status: 'none' | 'planned' | 'due_today' | 'overdue';
  details: string;
} {
  // Prefer explicit map_recheck_due event date as the due calendar day (not renovation_start.date).
  const recheckEvent = pack.events.find(
    (e) => e.store_id === storeId && e.type === 'map_recheck_due',
  );
  const reno = pack.events.find(
    (e) => e.store_id === storeId && e.type === 'renovation_start',
  );
  const year = Number((lastDay || pack.morning).slice(0, 4));
  const dueFromReno = reno
    ? parsePlannedDateFromText(reno.details + ' ' + reno.title, year)
    : null;
  // Event creation date of renovation_start is NOT the due date.
  const dueDate = recheckEvent?.date ?? dueFromReno;
  if (!dueDate) {
    return {
      dueDate: null,
      overdue: false,
      planned: false,
      dueToday: false,
      status: 'none',
      details: '',
    };
  }

  const incomplete = Boolean(
    recheckEvent && /not done/i.test(recheckEvent.details + recheckEvent.title),
  );
  const dueToday = pack.morning === dueDate;
  // Overdue only after the due calendar day is in the available history and marked incomplete.
  const overdue = lastDay >= dueDate && incomplete;
  const planned = pack.morning < dueDate;
  const status = overdue
    ? 'overdue'
    : dueToday
      ? 'due_today'
      : planned
        ? 'planned'
        : incomplete
          ? 'overdue'
          : 'due_today';

  return {
    dueDate,
    overdue,
    planned,
    dueToday,
    status,
    details: recheckEvent?.details ?? reno?.details ?? '',
  };
}

export function detectStoreHealth(pack: FilteredPack): IssueRecord[] {
  const lastDay = pack.lastCompleteDay;
  if (!lastDay) return [];
  const issues: IssueRecord[] = [];

  for (const store of pack.stores) {
    const breach = mapBreachRun(pack, store.store_id, lastDay);
    if (!breach) continue;

    const biLatest = pack.bi.find(
      (b) => b.date === lastDay && b.store_id === store.store_id,
    )!;
    const priorWeekday = sameWeekdayOneWeekEarlier(lastDay);
    const pos = sameWeekdayBaseline(
      pack,
      lastDay,
      (r) => r.store_id === store.store_id,
    );
    const posCmp = comparePositioning(pos.current, pos.baseline, pos.label);

    const peers = pack.sessions.filter(
      (r) =>
        r.date === lastDay &&
        r.customer === store.customer &&
        r.store_id !== store.store_id,
    );
    const peerPool = poolSessions(peers);
    const peerRate = rate(peerPool.positioned, peerPool.sessions);

    const recheck = recheckStatus(pack, store.store_id, lastDay);
    const alertKinds: AlertKind[] = ['map_health', 'positioning_degradation'];
    if (recheck.overdue) alertKinds.push('recheck_overdue');

    const trend = mapHealthTrend(pack, store.store_id, lastDay);
    const priorBi = pack.bi.find(
      (b) => b.date === priorWeekday && b.store_id === store.store_id,
    );

    const walkKpiCmp = compareWalkKpis(
      computeWalkKpis(pos.current),
      computeWalkKpis(pos.baseline),
    );

    // Only cite mode-off dates that are already visible under the morning cutoff.
    const modeOffFirst =
      pack.bi
        .filter(
          (b) =>
            b.store_id === store.store_id &&
            b.date <= lastDay &&
            b.store_status === 'Renovation' &&
            b.renovation_mode === 'off',
        )
        .map((b) => b.date)
        .sort()[0] ?? null;
    const modeOffObserved = modeOffFirst !== null;

    const recheckPhrase = recheck.overdue
      ? `The ${recheck.dueDate} map check is overdue`
      : recheck.dueToday
        ? `The ${recheck.dueDate} map check is due today`
        : recheck.planned
          ? `Map recheck scheduled for ${recheck.dueDate}`
          : '';

    const headline = recheck.overdue
      ? `Recheck ${store.store_name} today`
      : `${store.store_name} map health needs attention`;

    const { results: blueDots } = detectBlueDotDeclines(pack);
    const blue = blueDots.find((b) => b.storeId === store.store_id);
    const blueLine =
      blue && blue.current !== null && blue.baseline !== null
        ? `Session time with a reliable blue dot (median) ${formatRatePct(blue.baseline)} → ${formatRatePct(blue.current)} (${formatPp(blue.deltaPp)}; ${formatMonthDay(blue.baselineDate)} → ${formatMonthDay(blue.currentDate)}; ${blue.baselineSessions} → ${blue.currentSessions} sessions)`
        : null;

    const streak = mapDeclineStreak(pack, store.store_id, lastDay);
    const renoStart = pack.events.find(
      (e) => e.store_id === store.store_id && e.type === 'renovation_start',
    );
    const timeline: Array<{ date: string; label: string }> = [];
    if (renoStart?.date) {
      timeline.push({
        date: renoStart.date,
        label: 'Remodel noted in store context',
      });
    }
    if (streak.days > 0 && streak.startDate && streak.startScore !== null) {
      timeline.push({
        date: streak.startDate,
        label: `Map health decline started (${formatMapScore(streak.startScore)})`,
      });
    }
    timeline.push({
      date: breach.firstBelow,
      label: `Fell below ${MAP_THRESHOLD.toFixed(2)} (${formatMapScore(breach.latestScore)} latest)`,
    });
    if (modeOffObserved && modeOffFirst) {
      timeline.push({
        date: modeOffFirst,
        label: 'First observed renovation mode off (store still listed under renovation)',
      });
    }
    if (recheck.dueDate) {
      timeline.push({
        date: recheck.dueDate,
        label:
          recheck.status === 'overdue'
            ? 'Map check overdue'
            : recheck.status === 'due_today'
              ? 'Map check due today'
              : 'Map check scheduled',
      });
    }

    const streakSentence =
      streak.days > 0 &&
      streak.startDate &&
      streak.startScore !== null &&
      streak.endScore !== null
        ? `Map health fell for ${streak.days} straight day${streak.days === 1 ? '' : 's'}, from ${formatMapScore(streak.startScore)} on ${formatMonthDay(streak.startDate)} to ${formatMapScore(streak.endScore)} on ${formatMonthDay(lastDay)}.`
        : `Map health is ${formatMapScore(breach.latestScore)} against a ${MAP_THRESHOLD.toFixed(2)} minimum.`;

    // Card face: first sentence + nextCheck. Intermediate milestones live on the timeline.
    const summary = [
      streakSentence,
      `It fell below ${MAP_THRESHOLD.toFixed(2)} on ${formatMonthDay(breach.firstBelow)}.`,
      modeOffObserved && modeOffFirst
        ? `Renovation mode switched off on ${formatMonthDay(modeOffFirst)} while the store was still listed under renovation.`
        : biLatest.renovation_mode === 'on'
          ? 'Renovation mode was on.'
          : '',
      recheckPhrase ? `${recheckPhrase}.` : '',
    ]
      .filter(Boolean)
      .join(' ');

    // Store issues: map/ops framing only — never treat walk residual as a release diagnosis.
    const storeAssessment = {
      interpretation: 'map_ops_review',
      label: 'Store map and remodel review',
      summary: modeOffObserved
        ? `${streakSentence ? streakSentence + ' ' : ''}Map health fell below ${MAP_THRESHOLD} on ${breach.firstBelow}, before the first observed mode-off day (${modeOffFirst}). The decline predates the setting change. Ask Ops to check the layout and confirm whether renovation mode should be on. The cause is still unconfirmed.`
        : `Map health fell to ${formatMapScore(breach.latestScore)} on ${breach.firstBelow}. Renovation mode was ${biLatest.renovation_mode}. ${recheck.dueDate ? `The map check is scheduled for ${recheck.dueDate}.` : 'Confirm remodel status with the store.'} Verify the store layout and protection setting. The cause is still unconfirmed.`,
      overallTrend:
        walkKpiCmp.overallDeltaPp !== null && walkKpiCmp.overallDeltaPp <= -5
          ? 'declining'
          : 'stable',
      walk100Trend:
        walkKpiCmp.walk100DeltaPp !== null && walkKpiCmp.walk100DeltaPp <= -5
          ? 'declining'
          : 'stable',
      behaviorTrend: 'stable',
      expectedOverall: null as number | null,
      mixExplainedPp: null as number | null,
      residualPp: null as number | null,
    };

    issues.push({
      id: `store_health:${store.store_id}`,
      kind: 'store_health',
      urgency: 'action',
      owner: 'ops',
      customer: store.customer,
      storeId: store.store_id,
      storeName: store.store_name,
      headline,
      summary,
      firstSeen: breach.firstBelow,
      alertKinds,
      linkedIssueIds: [],
      evidence: {
        labels: [
          `Map health ${formatMapScore(breach.latestScore)} vs threshold ${MAP_THRESHOLD}; first below on ${breach.firstBelow}`,
          `Status ${biLatest.store_status}, renovation mode ${biLatest.renovation_mode}${modeOffObserved ? ` (first off ${modeOffFirst})` : ''}`,
          recheck.dueDate
            ? `Map recheck ${recheck.status === 'planned' ? 'scheduled' : recheck.status === 'due_today' ? 'due today' : recheck.status === 'overdue' ? 'overdue' : recheck.status.replace('_', ' ')} for ${recheck.dueDate}`
            : 'No map recheck scheduled',
          posCmp.deltaPp !== null
            ? `Sessions that found a position ${formatRatePct(posCmp.baseline.rate)} → ${formatRatePct(posCmp.current.rate)} (${formatPp(posCmp.deltaPp)}; ${posCmp.baseline.numerator}/${posCmp.baseline.denominator} → ${posCmp.current.numerator}/${posCmp.current.denominator}) ${pos.label}`
            : 'Positioning comparison unavailable',
          blueLine ?? 'Blue-dot availability comparison unavailable',
          `≥100 m positioning ${formatRatePct(walkKpiCmp.current.walk100Positioning)} (${formatPpProse(walkKpiCmp.walk100DeltaPp)})`,
          peerRate.rate !== null
            ? `Other ${store.customer} stores ${formatRatePct(peerRate.rate)} (${peerPool.positioned}/${peerPool.sessions}) on ${lastDay}`
            : 'No peer data',
        ],
        counts: {
          map_health: breach.latestScore,
          first_below: breach.firstBelow,
          positioned: posCmp.current.numerator,
          sessions: posCmp.current.denominator,
          prior_positioned: posCmp.baseline.numerator,
          prior_sessions: posCmp.baseline.denominator,
          peer_positioned: peerPool.positioned,
          peer_sessions: peerPool.sessions,
          prior_map: priorBi?.map_health_score ?? null,
          walk100_delta_pp: walkKpiCmp.walk100DeltaPp,
          renovation_mode: biLatest.renovation_mode,
          recheck_due: recheck.dueDate,
          recheck_status: recheck.status,
          mode_off_first: modeOffFirst,
          blue_dot_current: blue?.current ?? null,
          blue_dot_baseline: blue?.baseline ?? null,
          blue_dot_delta_pp: blue?.deltaPp ?? null,
          blue_dot_meets: blue?.meetsThreshold ? 1 : 0,
          current_date: lastDay,
          baseline_date: priorWeekday,
          decline_streak_days: streak.days,
          decline_start_date: streak.startDate,
          decline_start_score: streak.startScore,
          days_below_threshold: breach.scores.length,
        },
        comparisonLabel: pos.label,
        chart: {
          kind: 'map_trend',
          points: trend.map((t) => ({ label: t.date, value: t.score })),
        },
        timeline,
        uncertainty: [
          modeOffObserved
            ? 'Map health fell below threshold before the first observed mode change. The decline predates the setting change.'
            : 'Map health is below threshold while renovation mode remains on in the available days.',
          'A walk-length residual does not identify the cause of a store map issue.',
          'Blue-dot availability is a store-day median; it cannot be pooled into a fleet median.',
          'A delayed first fix and later interruptions can both reduce blue-dot availability.',
          'End-reason aggregates do not connect a specific session outcome to a reason or establish cause. Do not add reason counts to explain unpositioned sessions.',
          ...(modeOffObserved
            ? ['Data does not establish who changed renovation mode or why.']
            : []),
        ],
        sources: [
          'bi_store_daily.csv',
          'sessions_daily.csv',
          'context_events.csv',
          'sdk_session_end_logs.jsonl',
        ],
        nextCheck: recheck.overdue || recheck.dueToday
          ? 'Confirm the current remodel and protective mode with Ops. Arrange the map recheck.'
          : 'Confirm remodel and protective mode with Ops; verify map health trajectory.',
        assessment: storeAssessment,
        walkMetrics: walkMetricsForRole(walkKpiCmp, 'ops').map((m) =>
          m.id === 'median_m'
            ? {
                ...m,
                label: 'Median meters to position (estimate)',
                current: `${m.current}*`,
                baseline: `${m.baseline}*`,
              }
            : m,
        ),
        sessionEndReasons: buildStoreEndReasonEvidence(pack, {
          storeId: store.store_id,
          storeName: store.store_name,
          customer: store.customer,
          currentDate: lastDay,
          baselineDate: priorWeekday,
        }) ?? undefined,
      },
    });
  }

  return issues;
}

/**
 * Trend-to-watch when map score is still at/above threshold but has been declining
 * for several consecutive local days — no breach prediction.
 */
export function detectMapStreakWatches(pack: FilteredPack): IssueRecord[] {
  const lastDay = pack.lastCompleteDay;
  if (!lastDay) return [];
  const breached = new Set(
    pack.bi
      .filter((b) => b.date === lastDay && b.map_health_score < MAP_THRESHOLD)
      .map((b) => b.store_id),
  );
  const issues: IssueRecord[] = [];
  for (const store of pack.stores) {
    if (breached.has(store.store_id)) continue;
    const latest = pack.bi.find((b) => b.date === lastDay && b.store_id === store.store_id);
    if (!latest || latest.map_health_score < MAP_THRESHOLD) continue;
    const streak = mapDeclineStreak(pack, store.store_id, lastDay);
    if (streak.days < 5 || !streak.startDate || streak.startScore === null || streak.endScore === null) {
      continue;
    }
    issues.push({
      id: `map_streak:${store.store_id}`,
      kind: 'weekly_watch',
      urgency: 'watch',
      owner: 'ops',
      customer: store.customer,
      storeId: store.store_id,
      storeName: store.store_name,
      headline: `${store.store_name} map trend to watch`,
      summary: `Map health fell for ${streak.days} straight days, from ${formatMapScore(streak.startScore)} on ${formatMonthDay(streak.startDate)} to ${formatMapScore(streak.endScore)} on ${formatMonthDay(lastDay)}. Still above ${MAP_THRESHOLD.toFixed(2)} — watch the trend without treating this as a breach.`,
      firstSeen: streak.startDate,
      alertKinds: ['map_health'],
      linkedIssueIds: [],
      evidence: {
        labels: [
          `Decline streak ${streak.days} days (${formatMapScore(streak.startScore)} → ${formatMapScore(streak.endScore)})`,
          `Latest map health ${formatMapScore(latest.map_health_score)} vs ${MAP_THRESHOLD.toFixed(2)} threshold`,
          'Trend to watch — no breach predicted from this streak alone',
        ],
        counts: {
          map_health: latest.map_health_score,
          decline_streak_days: streak.days,
          decline_start_date: streak.startDate,
          decline_start_score: streak.startScore,
          current_date: lastDay,
        },
        timeline: [
          {
            date: streak.startDate,
            label: `Map health decline started (${formatMapScore(streak.startScore)})`,
          },
          {
            date: lastDay,
            label: `Latest score ${formatMapScore(streak.endScore)} (still above threshold)`,
          },
        ],
        comparisonLabel: 'Consecutive daily map scores',
        uncertainty: [
          'A multi-day decline above threshold is a watch signal, not a confirmed map breach.',
        ],
        sources: ['bi_store_daily.csv'],
        nextCheck: 'Keep watching map health and remodel context before scheduling a recheck.',
      },
    });
  }
  return issues;
}

/** Blue-dot-only watches when there is no map-threshold store action for that store. */
export function detectBlueDotWatches(pack: FilteredPack): IssueRecord[] {
  const lastDay = pack.lastCompleteDay;
  // Fold into map actions when map is already below threshold — do not double-count.
  const storeActions = new Set(
    pack.bi
      .filter((b) => b.date === lastDay && b.map_health_score < MAP_THRESHOLD)
      .map((b) => b.store_id),
  );
  const { decliningEligible } = detectBlueDotDeclines(pack);
  const watches: IssueRecord[] = [];

  for (const b of decliningEligible) {
    if (storeActions.has(b.storeId)) continue; // folded into store issue — not a second incident
    const plain = blueDotPlainLanguage(b);
    watches.push({
      id: `blue_dot_watch:${b.storeId}`,
      kind: 'weekly_watch',
      urgency: 'watch',
      owner: 'ops',
      customer: b.customer,
      storeId: b.storeId,
      storeName: b.storeName,
      headline: `${b.storeName} blue-dot availability watch`,
      summary:
        plain ??
        `Blue-dot availability ${formatRatePct(b.baseline)} → ${formatRatePct(b.current)} (${formatPp(b.deltaPp)}).`,
      firstSeen: b.currentDate,
      alertKinds: ['positioning_degradation'],
      linkedIssueIds: [],
      evidence: {
        labels: [
          `Session time with a reliable blue dot (median) ${formatRatePct(b.baseline)} → ${formatRatePct(b.current)} (${formatPp(b.deltaPp)}; ${formatMonthDay(b.baselineDate)} → ${formatMonthDay(b.currentDate)})`,
          `Sessions that found a position are tracked separately from blue-dot availability`,
          `Store sessions ${b.baselineSessions} → ${b.currentSessions}`,
          plain ?? '',
        ].filter(Boolean),
        counts: {
          blue_dot_current: b.current,
          blue_dot_baseline: b.baseline,
          blue_dot_delta_pp: b.deltaPp,
          sessions: b.currentSessions,
          prior_sessions: b.baselineSessions,
          current_date: b.currentDate,
          baseline_date: b.baselineDate,
        },
        comparisonLabel: `vs. same weekday (${b.baselineDate})`,
        uncertainty: [
          'Pilot rule: ≥5% decline with ≥100 sessions each day.',
          'Do not average store-day medians across the chain.',
        ],
        sources: ['bi_store_daily.csv'],
        nextCheck: 'Review store map health and session positioning alongside blue-dot availability.',
      },
    });
  }

  return watches;
}

interface VersionPair {
  customer: string;
  bundle_id: string;
  platform: string;
  app_name: string;
  app_version: string;
  sdk_version: string;
  firstSeen: string;
}

function versionKey(v: {
  customer: string;
  bundle_id: string;
  platform: string;
  app_version: string;
  sdk_version: string;
}): string {
  return `${v.customer}|${v.bundle_id}|${v.platform}|${v.app_version}|${v.sdk_version}`;
}

function discoverNewVersions(pack: FilteredPack, openingDay: string): VersionPair[] {
  const firstSeen = new Map<string, VersionPair>();
  const sorted = [...pack.sessions].sort((a, b) => a.date.localeCompare(b.date));
  for (const s of sorted) {
    const key = versionKey(s);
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
  return [...firstSeen.values()].filter((v) => v.firstSeen > openingDay);
}

function priorVersionFor(
  pack: FilteredPack,
  neu: VersionPair,
  windowDates: string[],
): VersionPair | null {
  const dateSet = new Set(windowDates);
  const volumes = new Map<string, { pair: VersionPair; sessions: number }>();
  for (const s of pack.sessions) {
    if (!dateSet.has(s.date)) continue;
    if (s.customer !== neu.customer || s.bundle_id !== neu.bundle_id || s.platform !== neu.platform)
      continue;
    if (s.app_version === neu.app_version && s.sdk_version === neu.sdk_version) continue;
    const key = versionKey(s);
    const cur = volumes.get(key) ?? {
      pair: {
        customer: s.customer,
        bundle_id: s.bundle_id,
        platform: s.platform,
        app_name: s.app_name,
        app_version: s.app_version,
        sdk_version: s.sdk_version,
        firstSeen: s.date,
      },
      sessions: 0,
    };
    cur.sessions += s.sessions;
    volumes.set(key, cur);
  }
  let best: { pair: VersionPair; sessions: number } | null = null;
  for (const v of volumes.values()) {
    if (!best || v.sessions > best.sessions) best = v;
  }
  return best?.pair ?? null;
}

function filterVersion(
  rows: SessionDaily[],
  v: VersionPair,
  dates: Set<string>,
  liveOnly: (date: string, storeId: string) => boolean,
): SessionDaily[] {
  return rows.filter(
    (r) =>
      dates.has(r.date) &&
      r.customer === v.customer &&
      r.bundle_id === v.bundle_id &&
      r.platform === v.platform &&
      r.app_version === v.app_version &&
      r.sdk_version === v.sdk_version &&
      liveOnly(r.date, r.store_id),
  );
}

export interface RolloutGapMeasure {
  customer: string;
  platform: string;
  appName: string;
  newVersion: string;
  priorVersion: string;
  gapPp: number | null;
  sensorRisePp: number | null;
  newPositioned: number;
  newSessions: number;
  oldPositioned: number;
  oldSessions: number;
  sensorNew: number;
  sensorOld: number;
  windowStart: string;
  windowEnd: string;
  renovatingExcluded: string[];
}

/**
 * Signed positioning and sensor gaps for every shopper rollout, including pairs
 * below alert thresholds. Live stores only — renovating stores are named exclusions.
 */
export function measureShopperRolloutGaps(pack: FilteredPack): RolloutGapMeasure[] {
  const lastDay = pack.lastCompleteDay;
  if (!lastDay) return [];
  const datasetOpen = '2026-11-09';
  const newVersions = discoverNewVersions(pack, datasetOpen);
  const { groups } = joinSessionsWithLogs(pack.sessions, pack.logs);
  const out: RolloutGapMeasure[] = [];
  const renovatingNames = [
    ...new Set(
      pack.bi
        .filter((b) => b.store_status === 'Renovation')
        .map((b) => b.store_name),
    ),
  ];

  for (const neu of newVersions) {
    if (!/shopper|go/i.test(neu.app_name) || /associate/i.test(neu.app_name)) continue;
    const windowStart = neu.firstSeen;
    const windowEnd = (() => {
      const d = new Date(neu.firstSeen + 'T12:00:00');
      d.setDate(d.getDate() + 6);
      const y = d.getFullYear();
      const m = String(d.getMonth() + 1).padStart(2, '0');
      const day = String(d.getDate()).padStart(2, '0');
      return `${y}-${m}-${day}`;
    })();
    const end = windowEnd < lastDay ? windowEnd : lastDay;
    const windowDates = [
      ...new Set(
        pack.sessions
          .map((s) => s.date)
          .filter((d) => d >= windowStart && d <= end),
      ),
    ].sort();
    if (!windowDates.length) continue;
    const prior = priorVersionFor(pack, neu, windowDates);
    if (!prior) continue;

    const dateSet = new Set(windowDates);
    const liveOnly = (date: string, storeId: string) => isLiveStoreDay(pack, date, storeId);
    const newRows = filterVersion(pack.sessions, neu, dateSet, liveOnly);
    const oldRows = filterVersion(pack.sessions, prior, dateSet, liveOnly);
    const newPool = poolSessions(newRows);
    const oldPool = poolSessions(oldRows);
    if (newPool.sessions < 30 || oldPool.sessions < 30) continue;
    const gap = deltaPp(
      rate(newPool.positioned, newPool.sessions).rate,
      rate(oldPool.positioned, oldPool.sessions).rate,
    );
    const newGroups = groups.filter(
      (g) =>
        dateSet.has(g.date) &&
        g.customer === neu.customer &&
        g.bundle_id === neu.bundle_id &&
        g.platform === neu.platform &&
        g.app_version === neu.app_version &&
        g.sdk_version === neu.sdk_version &&
        liveOnly(g.date, g.store_id),
    );
    const oldGroups = groups.filter(
      (g) =>
        dateSet.has(g.date) &&
        g.customer === prior.customer &&
        g.bundle_id === prior.bundle_id &&
        g.platform === prior.platform &&
        g.app_version === prior.app_version &&
        g.sdk_version === prior.sdk_version &&
        liveOnly(g.date, g.store_id),
    );
    const newSensor = endReasonRate(newGroups, 'SENSORS_FAILED_TO_RESTART');
    const oldSensor = endReasonRate(oldGroups, 'SENSORS_FAILED_TO_RESTART');
    const sensorRisePp = deltaPp(newSensor.rate, oldSensor.rate);

    out.push({
      customer: neu.customer,
      platform: neu.platform,
      appName: neu.app_name,
      newVersion: neu.app_version,
      priorVersion: prior.app_version,
      gapPp: gap,
      sensorRisePp,
      newPositioned: newPool.positioned,
      newSessions: newPool.sessions,
      oldPositioned: oldPool.positioned,
      oldSessions: oldPool.sessions,
      sensorNew: newSensor.count,
      sensorOld: oldSensor.count,
      windowStart,
      windowEnd: end,
      renovatingExcluded: renovatingNames.filter((name) =>
        pack.stores.some(
          (s) => s.customer === neu.customer && s.store_name === name,
        ),
      ),
    });
  }
  return out;
}

export function detectReleaseReviews(pack: FilteredPack): IssueRecord[] {
  const lastDay = pack.lastCompleteDay;
  if (!lastDay) return [];
  const openingDay = [...new Set(pack.sessions.map((s) => s.date))].sort()[0] ?? '2026-11-09';
  // Use absolute pack opening from known dataset start when filtered
  const datasetOpen = '2026-11-09'; // first-seen strictly after opening dataset day
  const newVersions = discoverNewVersions(pack, datasetOpen);
  const issues: IssueRecord[] = [];
  const { groups } = joinSessionsWithLogs(pack.sessions, pack.logs);

  for (const neu of newVersions) {
    const windowStart = neu.firstSeen;
    const windowEnd = (() => {
      // first seven days of rollout inclusive
      const d = new Date(neu.firstSeen + 'T12:00:00');
      d.setDate(d.getDate() + 6);
      const y = d.getFullYear();
      const m = String(d.getMonth() + 1).padStart(2, '0');
      const day = String(d.getDate()).padStart(2, '0');
      return `${y}-${m}-${day}`;
    })();
    const end = windowEnd < lastDay ? windowEnd : lastDay;
    const windowDates = [
      ...new Set(
        pack.sessions
          .map((s) => s.date)
          .filter((d) => d >= windowStart && d <= end),
      ),
    ].sort();
    if (!windowDates.length) continue;

    const prior = priorVersionFor(pack, neu, windowDates);
    if (!prior) continue;

    const dateSet = new Set(windowDates);
    const liveOnly = (date: string, storeId: string) => isLiveStoreDay(pack, date, storeId);

    const newRows = filterVersion(pack.sessions, neu, dateSet, liveOnly);
    const oldRows = filterVersion(pack.sessions, prior, dateSet, liveOnly);
    const newPool = poolSessions(newRows);
    const oldPool = poolSessions(oldRows);
    const newRate = rate(newPool.positioned, newPool.sessions);
    const oldRate = rate(oldPool.positioned, oldPool.sessions);
    const gap = deltaPp(newRate.rate, oldRate.rate);
    if (gap === null) continue;

    const walkCmp = compareWalkPositioning(
      newRows,
      oldRows,
      'vs. previous app version',
      WALK_CORROBORATE_MIN,
    );

    const newGroups = groups.filter(
      (g) =>
        dateSet.has(g.date) &&
        g.customer === neu.customer &&
        g.bundle_id === neu.bundle_id &&
        g.platform === neu.platform &&
        g.app_version === neu.app_version &&
        g.sdk_version === neu.sdk_version &&
        liveOnly(g.date, g.store_id),
    );
    const oldGroups = groups.filter(
      (g) =>
        dateSet.has(g.date) &&
        g.customer === prior.customer &&
        g.bundle_id === prior.bundle_id &&
        g.platform === prior.platform &&
        g.app_version === prior.app_version &&
        g.sdk_version === prior.sdk_version &&
        liveOnly(g.date, g.store_id),
    );
    const newSensor = endReasonRate(newGroups, 'SENSORS_FAILED_TO_RESTART');
    const oldSensor = endReasonRate(oldGroups, 'SENSORS_FAILED_TO_RESTART');
    const sensorRisePp = deltaPp(newSensor.rate, oldSensor.rate);

    const storeIds = [...new Set([...newRows, ...oldRows].map((r) => r.store_id))];
    const attachedStores: AttachedStoreEvidence[] = [];
    for (const storeId of storeIds) {
      const storeName =
        pack.stores.find((s) => s.store_id === storeId)?.store_name ?? storeId;
      const ns = poolSessions(newRows.filter((r) => r.store_id === storeId));
      const os = poolSessions(oldRows.filter((r) => r.store_id === storeId));
      const g = deltaPp(
        rate(ns.positioned, ns.sessions).rate,
        rate(os.positioned, os.sessions).rate,
      );
      if (ns.sessions < RELEASE_STORE_MIN || os.sessions < RELEASE_STORE_MIN) {
        attachedStores.push({
          storeId,
          storeName,
          newPositioned: ns.positioned,
          newSessions: ns.sessions,
          oldPositioned: os.positioned,
          oldSessions: os.sessions,
          gapPp: g,
          status: 'insufficient_sample',
          reason: `Fewer than ${RELEASE_STORE_MIN} sessions per build — cannot corroborate the store-level signal.`,
        });
        continue;
      }
      if (g !== null && g <= -RELEASE_GAP_PP) {
        attachedStores.push({
          storeId,
          storeName,
          newPositioned: ns.positioned,
          newSessions: ns.sessions,
          oldPositioned: os.positioned,
          oldSessions: os.sessions,
          gapPp: g,
          status: 'confirming',
        });
      } else {
        attachedStores.push({
          storeId,
          storeName,
          newPositioned: ns.positioned,
          newSessions: ns.sessions,
          oldPositioned: os.positioned,
          oldSessions: os.sessions,
          gapPp: g,
          status: 'no_material_gap',
          reason: 'Same-date build gap is below the 10 pp corroboration threshold.',
        });
      }
    }
    const confirmingStores = attachedStores
      .filter((s) => s.status === 'confirming')
      .map((s) => s.storeId);
    const confirmingStoreNames = attachedStores
      .filter((s) => s.status === 'confirming')
      .map((s) => s.storeName);

    const datesWithBoth = windowDates.filter((d) => {
      const n = newRows.filter((r) => r.date === d);
      const o = oldRows.filter((r) => r.date === d);
      if (!n.length || !o.length) return false;
      const g = deltaPp(
        rate(poolSessions(n).positioned, poolSessions(n).sessions).rate,
        rate(poolSessions(o).positioned, poolSessions(o).sessions).rate,
      );
      return g !== null && g <= -RELEASE_GAP_PP;
    });

    const walkOk =
      walkCmp.deltaPp !== null &&
      walkCmp.deltaPp <= -RELEASE_GAP_PP &&
      walkCmp.sampleAdequate;
    const sensorOk =
      sensorRisePp !== null && sensorRisePp >= SENSOR_RISE_PP;

    const walkKpiCmp = compareWalkKpis(computeWalkKpis(newRows), computeWalkKpis(oldRows));
    const assessment = assessAnomaly(walkKpiCmp);
    const technical = isTechnicalInterpretation(assessment.interpretation);

    // Review requires classic corroboration plus a technical (not usage-only) walk assessment.
    const meetsWatch =
      newPool.sessions >= RELEASE_WATCH_MIN &&
      oldPool.sessions >= RELEASE_WATCH_MIN &&
      gap <= -RELEASE_GAP_PP;

    const meetsReview =
      newPool.sessions >= RELEASE_REVIEW_MIN &&
      oldPool.sessions >= RELEASE_REVIEW_MIN &&
      gap <= -RELEASE_GAP_PP &&
      datesWithBoth.length >= 2 &&
      confirmingStores.length >= 2 &&
      (walkOk || sensorOk) &&
      technical;

    if (!meetsWatch && !meetsReview) continue;

    const urgency = meetsReview ? 'action' : 'watch';
    const newTimeout = endReasonRate(newGroups, 'NO_POSITION_TIMEOUT');
    const oldTimeout = endReasonRate(oldGroups, 'NO_POSITION_TIMEOUT');
    const newPermission = endReasonRate(newGroups, 'PERMISSION_DENIED');
    const oldPermission = endReasonRate(oldGroups, 'PERMISSION_DENIED');
    const windowLabel = formatIsoRange(windowStart, end);
    const sessionEndReasons = buildReleaseEndReasonEvidence({
      currentGroups: newGroups,
      baselineGroups: oldGroups,
      newVersion: neu.app_version,
      priorVersion: prior.app_version,
      windowStart,
      windowEnd: end,
      confirmingStores: confirmingStores.length,
    });

    const mixLabel =
      assessment.mix.mixExplainedPp !== null && assessment.mix.residualPp !== null
        ? `Mix-adjusted expectation ${formatRatePct(assessment.mix.expectedOverall)} (mix explains ${formatPp(assessment.mix.mixExplainedPp)}; residual ${formatPp(assessment.mix.residualPp)})`
        : 'Mix adjustment unavailable';

    const sampleNote = `${newPool.positioned}/${newPool.sessions} vs ${oldPool.positioned}/${oldPool.sessions}`;
    const summary = meetsReview
      ? `Positioning ${formatRatePct(newRate.rate)} vs ${formatRatePct(oldRate.rate)} on prior ${prior.app_version} (${formatPp(gap)}) over ${windowLabel}. ≥100 m ${formatRatePct(walkKpiCmp.current.walk100Positioning)} vs ${formatRatePct(walkKpiCmp.baseline.walk100Positioning)}. ${assessment.label}.`
      : `Preliminary watch: ${neu.app_version} positioned ${sampleNote} (${formatRatePct(newRate.rate)} vs ${formatRatePct(oldRate.rate)}; ${formatPp(gap)}) on ${windowLabel}. Sample is still building — not a confirmed release review.`;

    const insufficient = attachedStores.filter((s) => s.status === 'insufficient_sample');
    const storeLabels = confirmingStoreNames.length
      ? `Confirming stores (${confirmingStoreNames.length}): ${confirmingStoreNames.join(', ')}`
      : 'Confirming stores: none';
    const insufficientLabel = insufficient.length
      ? `Insufficient sample: ${insufficient
          .map((s) => `${s.storeName} (${s.oldPositioned}/${s.oldSessions} → ${s.newPositioned}/${s.newSessions})`)
          .join('; ')}`
      : null;

    issues.push({
      id: `release:${neu.customer}|${neu.bundle_id}|${neu.platform}|${neu.app_version}|${neu.sdk_version}|${neu.firstSeen}`,
      kind: 'release_review',
      urgency,
      owner: 'mobile',
      customer: neu.customer,
      bundleId: neu.bundle_id,
      platform: neu.platform,
      appName: neu.app_name,
      headline: meetsReview
        ? `${neu.app_name} on ${neu.platform} needs a rollout review`
        : `${neu.app_name} ${neu.platform} ${neu.app_version} needs watch`,
      summary,
      firstSeen: neu.firstSeen,
      alertKinds: meetsReview
        ? ['release_regression', 'positioning_degradation']
        : ['release_regression'],
      linkedIssueIds: [],
      evidence: {
        labels: [
          `Window ${windowLabel}`,
          `New ${neu.app_version}/${neu.sdk_version}: ${newPool.positioned}/${newPool.sessions} (${formatRatePct(newRate.rate)})`,
          `Prior ${prior.app_version}/${prior.sdk_version}: ${oldPool.positioned}/${oldPool.sessions} (${formatRatePct(oldRate.rate)})`,
          `≥100 m positioning ${formatRatePct(walkKpiCmp.current.walk100Positioning)} vs ${formatRatePct(walkKpiCmp.baseline.walk100Positioning)} (${formatPp(walkKpiCmp.walk100DeltaPp)})`,
          `Short-session positioning ${formatRatePct(walkKpiCmp.current.shortPositioning)} vs ${formatRatePct(walkKpiCmp.baseline.shortPositioning)}`,
          `Avg walk ${walkKpiCmp.current.avgWalkDistanceM?.toFixed(0) ?? 'n/a'} m vs ${walkKpiCmp.baseline.avgWalkDistanceM?.toFixed(0) ?? 'n/a'} m; duration ${walkKpiCmp.current.avgSessionDurationMin?.toFixed(1) ?? 'n/a'} vs ${walkKpiCmp.baseline.avgSessionDurationMin?.toFixed(1) ?? 'n/a'} min`,
          mixLabel,
          `SENSORS_FAILED_TO_RESTART ${formatRatePct(newSensor.rate)} vs ${formatRatePct(oldSensor.rate)}`,
          storeLabels,
          ...(insufficientLabel ? [insufficientLabel] : []),
          `Assessment: ${assessment.label}`,
        ],
        counts: {
          new_positioned: newPool.positioned,
          new_sessions: newPool.sessions,
          old_positioned: oldPool.positioned,
          old_sessions: oldPool.sessions,
          new_version: neu.app_version,
          prior_version: prior.app_version,
          new_sdk: neu.sdk_version,
          prior_sdk: prior.sdk_version,
          window_start: windowStart,
          window_end: end,
          gap_pp: gap,
          walk_new: walkCmp.current.numerator,
          walk_new_den: walkCmp.current.denominator,
          walk_old: walkCmp.baseline.numerator,
          walk_old_den: walkCmp.baseline.denominator,
          walk100_delta_pp: walkKpiCmp.walk100DeltaPp,
          short_delta_pp: walkKpiCmp.shortDeltaPp,
          avg_distance_delta_pct: walkKpiCmp.avgDistanceDeltaPct,
          avg_duration_delta_pct: walkKpiCmp.avgDurationDeltaPct,
          mix_explained_pp: assessment.mix.mixExplainedPp,
          residual_pp: assessment.mix.residualPp,
          expected_overall: assessment.mix.expectedOverall,
          sensor_new: newSensor.count,
          sensor_old: oldSensor.count,
          timeout_new: newTimeout.count,
          timeout_old: oldTimeout.count,
          permission_new: newPermission.count,
          permission_old: oldPermission.count,
          confirming_stores: confirmingStores.length,
          confirming_dates: datesWithBoth.length,
          confirming_store_ids: confirmingStores.join(','),
        },
        comparisonLabel: 'vs. previous app version',
        chart: {
          kind: 'version_compare',
          points: [
            {
              label: `${neu.app_version}`,
              value: newRate.rate !== null ? newRate.rate * 100 : null,
              series: 'new',
            },
            {
              label: `${prior.app_version}`,
              value: oldRate.rate !== null ? oldRate.rate * 100 : null,
              series: 'prior',
            },
            {
              label: `${neu.app_version} ≥100m`,
              value:
                walkKpiCmp.current.walk100Positioning !== null
                  ? walkKpiCmp.current.walk100Positioning * 100
                  : null,
              series: 'new_walk',
            },
            {
              label: `${prior.app_version} ≥100m`,
              value:
                walkKpiCmp.baseline.walk100Positioning !== null
                  ? walkKpiCmp.baseline.walk100Positioning * 100
                  : null,
              series: 'prior_walk',
            },
          ],
        },
        uncertainty: [
          'Avoid attributing every failure to the update.',
          'Shorter sessions and walks could be consequences of failures or abandonment; aggregates cannot establish causality.',
          '≥100 m positioning is success among sessions that eventually walked 100 m — not time-to-fix within 100 m.',
          'Store attachments support investigation; they do not prove the SDK caused every failure.',
          'End-reason aggregates do not connect a specific session outcome to a reason or establish cause. Do not add reason counts to explain unpositioned sessions.',
          assessment.mix.note,
        ],
        sources: [
          'sessions_daily.csv',
          'sdk_session_end_logs.jsonl',
          'bi_store_daily.csv',
          'context_events.csv',
        ],
        nextCheck:
          'Ask the release owner to hold the rollout at its current level. Background and reopen the app on both builds to check whether the sensors restart.',
        assessment: {
          interpretation: assessment.interpretation,
          label: assessment.label,
          summary: assessment.summary,
          overallTrend: assessment.overallTrend,
          walk100Trend: assessment.walk100Trend,
          behaviorTrend: assessment.behaviorTrend,
          expectedOverall: assessment.mix.expectedOverall,
          mixExplainedPp: assessment.mix.mixExplainedPp,
          residualPp: assessment.mix.residualPp,
        },
        walkMetrics: walkMetricsForRole(walkKpiCmp, 'mobile'),
        attachedStores,
        sessionEndReasons: sessionEndReasons ?? undefined,
      },
    });

    void openingDay;
  }

  return issues;
}

export interface StoreWatchResult {
  storeId: string;
  storeName: string;
  customer: string;
  eligible: boolean;
  lowVolume: boolean;
  deltaPp: number | null;
  comparisonLabel: string;
  currentSessions: number;
  baselineSessions: number;
  meetsThreshold: boolean;
}

export function detectWeeklyWatches(pack: FilteredPack): {
  watches: IssueRecord[];
  storeResults: StoreWatchResult[];
} {
  const lastDay = pack.lastCompleteDay;
  if (!lastDay) return { watches: [], storeResults: [] };

  const storeResults: StoreWatchResult[] = [];
  const watches: IssueRecord[] = [];

  for (const store of pack.stores) {
    const { current, baseline, label } = sameWeekdayBaseline(
      pack,
      lastDay,
      (r) => r.store_id === store.store_id,
    );
    const cmp = comparePositioning(current, baseline, label, WEEKLY_WATCH_MIN_SESSIONS);
    const lowVolume = cmp.current.denominator < WEEKLY_WATCH_MIN_SESSIONS;
    const eligible = !lowVolume && cmp.baseline.denominator >= WEEKLY_WATCH_MIN_SESSIONS;
    const meets =
      eligible &&
      cmp.deltaPp !== null &&
      cmp.deltaPp <= -WEEKLY_WATCH_PP;

    storeResults.push({
      storeId: store.store_id,
      storeName: store.store_name,
      customer: store.customer,
      eligible,
      lowVolume,
      deltaPp: cmp.deltaPp,
      comparisonLabel: label,
      currentSessions: cmp.current.denominator,
      baselineSessions: cmp.baseline.denominator,
      meetsThreshold: meets,
    });

    if (!meets) continue;

    const priorDay = sameWeekdayOneWeekEarlier(lastDay);
    watches.push({
      id: `weekly_watch:${store.store_id}`,
      kind: 'weekly_watch',
      urgency: 'watch',
      owner: 'ops',
      customer: store.customer,
      storeId: store.store_id,
      storeName: store.store_name,
      headline: `${store.store_name} weekly positioning watch`,
      summary: `Positioning ${formatRatePct(cmp.baseline.rate)} → ${formatRatePct(cmp.current.rate)} (${formatPp(cmp.deltaPp)}) ${label}.`,
      firstSeen: lastDay,
      alertKinds: ['positioning_degradation'],
      linkedIssueIds: [],
      evidence: {
        labels: [
          `Sessions that found a position ${formatRatePct(cmp.baseline.rate)} → ${formatRatePct(cmp.current.rate)} (${formatPp(cmp.deltaPp)}; ${formatMonthDay(priorDay)} → ${formatMonthDay(lastDay)})`,
          `Sessions ${cmp.baseline.denominator} → ${cmp.current.denominator}`,
        ],
        counts: {
          positioned: cmp.current.numerator,
          sessions: cmp.current.denominator,
          prior_positioned: cmp.baseline.numerator,
          prior_sessions: cmp.baseline.denominator,
          delta_pp: cmp.deltaPp,
          current_date: lastDay,
          baseline_date: priorDay,
        },
        comparisonLabel: label,
        uncertainty: [
          'Watch signal alone does not create an urgent action.',
          'Check platform/app mix and ≥100m walk rates before inferring cause.',
        ],
        sources: ['sessions_daily.csv'],
        nextCheck: 'Review store positioning trend and related map or release issues.',
      },
    });
  }

  return { watches, storeResults };
}

/** Merge same-store positioning and blue-dot watches into one store review. */
export function mergeStoreSignalWatches(watches: IssueRecord[]): IssueRecord[] {
  const byStore = new Map<string, IssueRecord[]>();
  const passthrough: IssueRecord[] = [];
  for (const w of watches) {
    if (!w.storeId) {
      passthrough.push(w);
      continue;
    }
    const list = byStore.get(w.storeId) ?? [];
    list.push(w);
    byStore.set(w.storeId, list);
  }

  const merged: IssueRecord[] = [];
  for (const [storeId, list] of byStore) {
    if (list.length === 1) {
      merged.push(list[0]);
      continue;
    }
    const pos = list.find((i) => i.id.startsWith('weekly_watch:'));
    const blue = list.find((i) => i.id.startsWith('blue_dot_watch:'));
    const streak = list.find((i) => i.id.startsWith('map_streak:'));
    const base = streak ?? pos ?? blue ?? list[0];
    const c: Record<string, string | number | null> = { ...base.evidence.counts };
    for (const other of list) {
      if (other === base) continue;
      for (const [k, v] of Object.entries(other.evidence.counts)) {
        if (v !== null && v !== undefined) c[k] = v;
        else if (!(k in c)) c[k] = v;
      }
    }
    const posRate =
      typeof c.positioned === 'number' &&
      typeof c.sessions === 'number' &&
      c.sessions > 0
        ? c.positioned / c.sessions
        : null;
    const priorRate =
      typeof c.prior_positioned === 'number' &&
      typeof c.prior_sessions === 'number' &&
      c.prior_sessions > 0
        ? c.prior_positioned / c.prior_sessions
        : null;
    const blueCur = typeof c.blue_dot_current === 'number' ? c.blue_dot_current : null;
    const blueBase =
      typeof c.blue_dot_baseline === 'number' ? c.blue_dot_baseline : null;
    const currentDate = String(c.current_date ?? blue?.firstSeen ?? '');
    const baselineDate = String(
      c.baseline_date ??
        (currentDate ? sameWeekdayOneWeekEarlier(currentDate) : ''),
    );
    const labels = [
      streak?.summary ?? null,
      ...(streak?.evidence.labels ?? []),
      posRate !== null && priorRate !== null
        ? `Sessions that found a position ${formatRatePct(priorRate)} → ${formatRatePct(posRate)} (${formatPp(c.delta_pp as number | null)}${baselineDate && currentDate ? `; ${formatMonthDay(baselineDate)} → ${formatMonthDay(currentDate)}` : ''})`
        : null,
      blueCur !== null && blueBase !== null
        ? `Session time with a reliable blue dot (median) ${formatRatePct(blueBase)} → ${formatRatePct(blueCur)} (${formatPp(c.blue_dot_delta_pp as number | null)}${baselineDate && currentDate ? `; ${formatMonthDay(baselineDate)} → ${formatMonthDay(currentDate)}` : ''})`
        : null,
      typeof c.sessions === 'number' && typeof c.prior_sessions === 'number'
        ? `Store sessions ${c.prior_sessions} → ${c.sessions}`
        : null,
    ].filter(Boolean) as string[];

    merged.push({
      ...base,
      id: streak ? `map_streak:${storeId}` : `store_watch:${storeId}`,
      headline: streak
        ? `${base.storeName ?? 'Store'} map trend to watch`
        : `${base.storeName ?? 'Store'} weekly store review`,
      summary: streak?.summary ?? labels.slice(0, 2).join(' '),
      alertKinds: [...new Set(list.flatMap((i) => i.alertKinds))],
      linkedIssueIds: [...new Set(list.flatMap((i) => i.linkedIssueIds))],
      evidence: {
        ...base.evidence,
        labels,
        timeline: streak?.evidence.timeline ?? base.evidence.timeline,
        counts: c,
        uncertainty: [
          ...(base.evidence.uncertainty ?? []),
          'Positioning rate and blue-dot availability are separate measures with their own baselines.',
          'Do not attribute store-day blue-dot medians to an app build.',
        ],
        sources: [...new Set([...(base.evidence.sources ?? []), ...(blue?.evidence.sources ?? [])])],
        nextCheck:
          base.evidence.nextCheck ??
          'Review both measures before treating this as a confirmed map or release issue.',
      },
    });
  }

  return [...merged, ...passthrough];
}

export function issueRankBucket(
  i: IssueRecord,
  roleOwner: 'ops' | 'mobile' | 'hq',
): number {
  const isWatch = i.urgency === 'watch' || i.kind === 'weekly_watch';
  if (roleOwner === 'hq') return isWatch ? 1 : 0;
  const owned = roleOwner === 'ops' ? i.owner === 'ops' : i.owner === 'mobile';
  // Actions before watches. Within a severity, prefer the current role's ownership.
  // A cross-team action must outrank a local watch.
  if (!isWatch && owned) return 0;
  if (!isWatch && !owned) return 1;
  if (isWatch && owned) return 2;
  return 3;
}

function confirmingStoreIdsFromReleases(releaseIssues: IssueRecord[]): Set<string> {
  const ids = new Set<string>();
  for (const r of releaseIssues) {
    for (const s of r.evidence.attachedStores ?? []) {
      if (s.status === 'confirming') ids.add(s.storeId);
    }
    const raw = r.evidence.counts.confirming_store_ids;
    if (typeof raw === 'string' && raw.length > 0) {
      for (const id of raw.split(',')) {
        if (id) ids.add(id);
      }
    }
  }
  return ids;
}

export function assembleRankedIssues(
  storeIssues: IssueRecord[],
  releaseIssues: IssueRecord[],
  watches: IssueRecord[],
  roleOwner: 'ops' | 'mobile' | 'hq',
): IssueRecord[] {
  const storeHealthIds = new Set(
    storeIssues.map((i) => i.storeId).filter((id): id is string => Boolean(id)),
  );
  const releaseConfirmingIds = confirmingStoreIdsFromReleases(releaseIssues);

  // Fold corroborating release stores into the release; keep independent map actions.
  const filteredWatches = mergeStoreSignalWatches(
    watches.filter((w) => {
      if (!w.storeId) return true;
      if (storeHealthIds.has(w.storeId)) return false;
      if (releaseConfirmingIds.has(w.storeId)) return false;
      return true;
    }),
  );

  for (const s of storeIssues) {
    for (const r of releaseIssues) {
      if (r.customer === s.customer) {
        if (!s.linkedIssueIds.includes(r.id)) s.linkedIssueIds.push(r.id);
        if (!r.linkedIssueIds.includes(s.id)) r.linkedIssueIds.push(s.id);
      }
    }
  }

  // Link suppressed confirming-store watches into the release for investigation trails.
  for (const r of releaseIssues) {
    for (const storeId of confirmingStoreIdsFromReleases([r])) {
      const ghostId = `weekly_watch:${storeId}`;
      if (!r.linkedIssueIds.includes(ghostId)) r.linkedIssueIds.push(ghostId);
    }
  }

  const all = [...storeIssues, ...releaseIssues, ...filteredWatches];

  all.sort((a, b) => {
    const bucket = issueRankBucket(a, roleOwner) - issueRankBucket(b, roleOwner);
    if (bucket !== 0) return bucket;
    const gapA =
      typeof a.evidence.counts.gap_pp === 'number' ? a.evidence.counts.gap_pp : 0;
    const gapB =
      typeof b.evidence.counts.gap_pp === 'number' ? b.evidence.counts.gap_pp : 0;
    // Larger magnitude declines first within a bucket.
    if (gapA !== gapB) return gapA - gapB;
    return a.id.localeCompare(b.id);
  });

  return all;
}

export function linkAndRankIssues(
  storeIssues: IssueRecord[],
  releaseIssues: IssueRecord[],
  watches: IssueRecord[],
  roleOwner: 'ops' | 'mobile' | 'hq',
): { ranked: IssueRecord[]; overflowCount: number } {
  const all = assembleRankedIssues(storeIssues, releaseIssues, watches, roleOwner);
  const ranked = all.slice(0, 3);
  return { ranked, overflowCount: Math.max(0, all.length - 3) };
}

export function classifyVolumeSignal(
  currentSessions: number,
  baselineSameWeekday: number,
  adjacentDaySessions: number | null,
  isAssociateApp: boolean,
): AlertKind {
  if (baselineSameWeekday < 30 && currentSessions < 30) return 'insufficient_evidence';
  const vsWeek =
    baselineSameWeekday > 0
      ? ((currentSessions - baselineSameWeekday) / baselineSameWeekday) * 100
      : null;
  // Sat→Sun associate drop vs adjacent day is expected when same-weekday is stable
  if (
    isAssociateApp &&
    adjacentDaySessions !== null &&
    adjacentDaySessions > 0 &&
    currentSessions < adjacentDaySessions * 0.85 &&
    vsWeek !== null &&
    Math.abs(vsWeek) < 10
  ) {
    return 'expected_usage';
  }
  if (vsWeek !== null && Math.abs(vsWeek) < 15) return 'expected_usage';
  if (vsWeek !== null && Math.abs(vsWeek) >= 25) return 'unusual_traffic';
  return 'expected_usage';
}
