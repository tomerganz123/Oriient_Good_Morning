import { deltaPct, deltaPp, formatPp, formatRatePct, rate } from './rates';
import type { SessionDaily } from './types';

export type TrendDirection = 'stable' | 'declining' | 'improving' | 'unknown';

export type AnomalyInterpretation =
  | 'normal'
  | 'investigate_usage'
  | 'positioning_degradation'
  | 'technical_and_early_termination'
  | 'hidden_quality'
  | 'engagement_or_termination'
  | 'insufficient_evidence';

export interface WalkKpis {
  sessions: number;
  positioned: number;
  walked100: number;
  positionedWalked100: number;
  shortSessions: number;
  positionedShort: number;
  overallPositioning: number | null;
  walk100Positioning: number | null;
  shortPositioning: number | null;
  walk100Share: number | null;
  avgWalkDistanceM: number | null;
  avgSessionDurationMin: number | null;
  /** Session-weighted mean of cohort medians — not a global session median. */
  medianMetersToPositionWeighted: number | null;
}

export interface WalkKpiComparison {
  current: WalkKpis;
  baseline: WalkKpis;
  overallDeltaPp: number | null;
  walk100DeltaPp: number | null;
  shortDeltaPp: number | null;
  walk100ShareDeltaPp: number | null;
  avgDistanceDeltaPct: number | null;
  avgDurationDeltaPct: number | null;
  medianMetersDelta: number | null;
}

export interface MixAdjustment {
  /** Positioning rate if new mix used baseline long/short success rates. */
  expectedOverall: number | null;
  actualOverall: number | null;
  baselineOverall: number | null;
  /** How much of the overall decline is explained by long/short mix shift (pp). */
  mixExplainedPp: number | null;
  /** Residual decline after mix (pp); large ⇒ technical. */
  residualPp: number | null;
  note: string;
}

export interface AnomalyAssessment {
  overallTrend: TrendDirection;
  walk100Trend: TrendDirection;
  behaviorTrend: TrendDirection;
  interpretation: AnomalyInterpretation;
  label: string;
  summary: string;
  mix: MixAdjustment;
}

const STABLE_PP = 3;
const DECLINE_PP = 5;
const BEHAVIOR_PCT = 10;

export function computeWalkKpis(rows: SessionDaily[]): WalkKpis {
  let sessions = 0;
  let positioned = 0;
  let walked100 = 0;
  let positionedWalked100 = 0;
  let distWeight = 0;
  let distSessions = 0;
  let durWeight = 0;
  let durSessions = 0;
  let medWeight = 0;
  let medSessions = 0;

  for (const r of rows) {
    sessions += r.sessions;
    positioned += r.positioned_sessions;
    walked100 += r.sessions_walked_100m;
    positionedWalked100 += r.positioned_sessions_walked_100m;
    if (r.sessions > 0) {
      distWeight += r.avg_walk_distance_m * r.sessions;
      distSessions += r.sessions;
      durWeight += r.avg_session_duration_min * r.sessions;
      durSessions += r.sessions;
    }
    // Median meters applies to positioned sessions only
    if (r.positioned_sessions > 0) {
      medWeight += r.median_meters_to_position * r.positioned_sessions;
      medSessions += r.positioned_sessions;
    }
  }

  const shortSessions = Math.max(0, sessions - walked100);
  const positionedShort = Math.max(0, positioned - positionedWalked100);

  return {
    sessions,
    positioned,
    walked100,
    positionedWalked100,
    shortSessions,
    positionedShort,
    overallPositioning: rate(positioned, sessions).rate,
    walk100Positioning: rate(positionedWalked100, walked100).rate,
    shortPositioning: rate(positionedShort, shortSessions).rate,
    walk100Share: rate(walked100, sessions).rate,
    avgWalkDistanceM: distSessions > 0 ? distWeight / distSessions : null,
    avgSessionDurationMin: durSessions > 0 ? durWeight / durSessions : null,
    medianMetersToPositionWeighted: medSessions > 0 ? medWeight / medSessions : null,
  };
}

export function compareWalkKpis(current: WalkKpis, baseline: WalkKpis): WalkKpiComparison {
  return {
    current,
    baseline,
    overallDeltaPp: deltaPp(current.overallPositioning, baseline.overallPositioning),
    walk100DeltaPp: deltaPp(current.walk100Positioning, baseline.walk100Positioning),
    shortDeltaPp: deltaPp(current.shortPositioning, baseline.shortPositioning),
    walk100ShareDeltaPp: deltaPp(current.walk100Share, baseline.walk100Share),
    avgDistanceDeltaPct:
      current.avgWalkDistanceM !== null && baseline.avgWalkDistanceM !== null
        ? deltaPct(current.avgWalkDistanceM, baseline.avgWalkDistanceM)
        : null,
    avgDurationDeltaPct:
      current.avgSessionDurationMin !== null && baseline.avgSessionDurationMin !== null
        ? deltaPct(current.avgSessionDurationMin, baseline.avgSessionDurationMin)
        : null,
    medianMetersDelta:
      current.medianMetersToPositionWeighted !== null &&
      baseline.medianMetersToPositionWeighted !== null
        ? current.medianMetersToPositionWeighted - baseline.medianMetersToPositionWeighted
        : null,
  };
}

/**
 * Hold baseline long/short positioning rates fixed; apply current walk-length mix.
 * Residual vs actual = decline not explained by usage mix.
 */
export function mixAdjustedExpectation(current: WalkKpis, baseline: WalkKpis): MixAdjustment {
  const note =
    'Expected rate uses baseline ≥100 m and <100 m success rates applied to the current walk-length mix. Causality between shorter walks and failures cannot be established from aggregates.';

  if (
    current.sessions <= 0 ||
    baseline.sessions <= 0 ||
    baseline.walk100Positioning === null ||
    baseline.shortPositioning === null ||
    current.walk100Share === null
  ) {
    return {
      expectedOverall: null,
      actualOverall: current.overallPositioning,
      baselineOverall: baseline.overallPositioning,
      mixExplainedPp: null,
      residualPp: null,
      note,
    };
  }

  const longShare = current.walk100Share;
  const shortShare = 1 - longShare;
  const expected =
    longShare * baseline.walk100Positioning + shortShare * baseline.shortPositioning;

  const mixExplainedPp = deltaPp(expected, baseline.overallPositioning);
  const residualPp = deltaPp(current.overallPositioning, expected);

  return {
    expectedOverall: expected,
    actualOverall: current.overallPositioning,
    baselineOverall: baseline.overallPositioning,
    mixExplainedPp,
    residualPp,
    note,
  };
}

function trendFromPp(pp: number | null, declineThreshold = DECLINE_PP): TrendDirection {
  if (pp === null) return 'unknown';
  if (pp <= -declineThreshold) return 'declining';
  if (pp >= STABLE_PP) return 'improving';
  if (Math.abs(pp) < STABLE_PP) return 'stable';
  // mild decline
  return pp < 0 ? 'declining' : 'improving';
}

function behaviorTrend(cmp: WalkKpiComparison): TrendDirection {
  const dist = cmp.avgDistanceDeltaPct;
  const dur = cmp.avgDurationDeltaPct;
  const share = cmp.walk100ShareDeltaPp;
  const declining =
    (dist !== null && dist <= -BEHAVIOR_PCT) ||
    (dur !== null && dur <= -BEHAVIOR_PCT) ||
    (share !== null && share <= -DECLINE_PP);
  const improving =
    (dist !== null && dist >= BEHAVIOR_PCT) ||
    (dur !== null && dur >= BEHAVIOR_PCT) ||
    (share !== null && share >= DECLINE_PP);
  if (declining && !improving) return 'declining';
  if (improving && !declining) return 'improving';
  if (dist === null && dur === null && share === null) return 'unknown';
  return 'stable';
}

export function assessAnomaly(cmp: WalkKpiComparison): AnomalyAssessment {
  const mix = mixAdjustedExpectation(cmp.current, cmp.baseline);
  const overallTrend = trendFromPp(cmp.overallDeltaPp);
  const walk100Trend = trendFromPp(cmp.walk100DeltaPp);
  const beh = behaviorTrend(cmp);

  if (
    cmp.current.sessions < 50 ||
    cmp.baseline.sessions < 50 ||
    overallTrend === 'unknown' ||
    walk100Trend === 'unknown'
  ) {
    return {
      overallTrend,
      walk100Trend,
      behaviorTrend: beh,
      interpretation: 'insufficient_evidence',
      label: 'Insufficient evidence',
      summary: 'Sample sizes or rates are insufficient for a usage-vs-technical call.',
      mix,
    };
  }

  let interpretation: AnomalyInterpretation = 'normal';
  let label = 'Normal';
  let summary = 'Overall and ≥100 m positioning are stable relative to the baseline.';

  if (overallTrend === 'stable' && walk100Trend === 'stable' && beh === 'stable') {
    interpretation = 'normal';
  } else if (overallTrend === 'declining' && walk100Trend === 'stable' && beh === 'declining') {
    interpretation = 'investigate_usage';
    label = 'Investigate usage changes';
    summary =
      'Overall positioning declined while ≥100 m positioning stayed stable and walks/durations shortened — likely usage mix, not SDK reliability among longer walks.';
  } else if (overallTrend === 'declining' && walk100Trend === 'declining' && beh === 'stable') {
    interpretation = 'positioning_degradation';
    label = 'Investigate positioning degradation';
    summary =
      'Positioning fell overall and among ≥100 m sessions while walking behavior stayed stable — points to technical positioning degradation.';
  } else if (overallTrend === 'declining' && walk100Trend === 'declining' && beh === 'declining') {
    interpretation = 'technical_and_early_termination';
    label = 'Investigate technical failures and early termination';
    summary =
      'Positioning fell overall and among ≥100 m sessions, and walks/durations also declined. Technical failure and early abandonment may both be involved; mix alone does not explain the gap when residual remains large.';
  } else if (overallTrend === 'stable' && walk100Trend === 'declining') {
    interpretation = 'hidden_quality';
    label = 'Potential hidden quality issue';
    summary =
      'Overall rate looks stable but ≥100 m positioning declined — a possible hidden quality issue.';
  } else if (overallTrend === 'stable' && walk100Trend === 'stable' && beh === 'declining') {
    interpretation = 'engagement_or_termination';
    label = 'Investigate engagement or session termination';
    summary =
      'Positioning rates are stable but distance/duration declined — check engagement or early termination.';
  } else if (overallTrend === 'declining' && walk100Trend === 'declining') {
    interpretation = 'positioning_degradation';
    label = 'Investigate positioning degradation';
    summary =
      'Positioning declined overall and among longer walks. Corroborate with logs and releases before assigning cause.';
  } else if (overallTrend === 'declining') {
    interpretation = 'investigate_usage';
    label = 'Investigate further';
    summary =
      'Overall positioning declined; use ≥100 m rates and mix adjustment before treating as a technical regression.';
  }

  // Strengthen technical call when mix residual dominates
  if (
    mix.residualPp !== null &&
    mix.mixExplainedPp !== null &&
    mix.residualPp <= -10 &&
    Math.abs(mix.mixExplainedPp) < 3 &&
    walk100Trend === 'declining'
  ) {
    interpretation =
      beh === 'declining' ? 'technical_and_early_termination' : 'positioning_degradation';
    label =
      beh === 'declining'
        ? 'Investigate technical failures and early termination'
        : 'Investigate positioning degradation';
    summary = `Walk-length mix explains about ${formatPp(mix.mixExplainedPp)} of the overall change; residual ${formatPp(mix.residualPp)} vs mix-adjusted expectation ${formatRatePct(mix.expectedOverall)}. Evidence points to a release-related technical issue, not usage mix alone.`;
  }

  return {
    overallTrend,
    walk100Trend,
    behaviorTrend: beh,
    interpretation,
    label,
    summary,
    mix,
  };
}

export function walkKpiDisplayRows(
  cmp: WalkKpiComparison,
  opts?: { hideShort?: boolean },
): Array<{ id: string; label: string; current: string; baseline: string; delta: string }> {
  const rows = [
    {
      id: 'overall',
      label: 'Overall positioning',
      current: formatRatePct(cmp.current.overallPositioning),
      baseline: formatRatePct(cmp.baseline.overallPositioning),
      delta: formatPp(cmp.overallDeltaPp),
    },
    {
      id: 'walk100',
      label: '≥100 m positioning',
      current: formatRatePct(cmp.current.walk100Positioning),
      baseline: formatRatePct(cmp.baseline.walk100Positioning),
      delta: formatPp(cmp.walk100DeltaPp),
    },
    {
      id: 'share',
      label: '100 m session share',
      current: formatRatePct(cmp.current.walk100Share),
      baseline: formatRatePct(cmp.baseline.walk100Share),
      delta: formatPp(cmp.walk100ShareDeltaPp),
    },
    {
      id: 'distance',
      label: 'Avg walking distance',
      current:
        cmp.current.avgWalkDistanceM !== null
          ? `${cmp.current.avgWalkDistanceM.toFixed(0)} m`
          : 'n/a',
      baseline:
        cmp.baseline.avgWalkDistanceM !== null
          ? `${cmp.baseline.avgWalkDistanceM.toFixed(0)} m`
          : 'n/a',
      delta:
        cmp.avgDistanceDeltaPct !== null
          ? `${cmp.avgDistanceDeltaPct > 0 ? '+' : ''}${cmp.avgDistanceDeltaPct.toFixed(0)}%`
          : 'n/a',
    },
    {
      id: 'duration',
      label: 'Avg session duration',
      current:
        cmp.current.avgSessionDurationMin !== null
          ? `${cmp.current.avgSessionDurationMin.toFixed(1)} min`
          : 'n/a',
      baseline:
        cmp.baseline.avgSessionDurationMin !== null
          ? `${cmp.baseline.avgSessionDurationMin.toFixed(1)} min`
          : 'n/a',
      delta:
        cmp.avgDurationDeltaPct !== null
          ? `${cmp.avgDurationDeltaPct > 0 ? '+' : ''}${cmp.avgDurationDeltaPct.toFixed(0)}%`
          : 'n/a',
    },
    {
      id: 'median_m',
      label: 'Median meters to position',
      current:
        cmp.current.medianMetersToPositionWeighted !== null
          ? `${cmp.current.medianMetersToPositionWeighted.toFixed(1)} m`
          : 'n/a',
      baseline:
        cmp.baseline.medianMetersToPositionWeighted !== null
          ? `${cmp.baseline.medianMetersToPositionWeighted.toFixed(1)} m`
          : 'n/a',
      delta:
        cmp.medianMetersDelta !== null
          ? `${cmp.medianMetersDelta > 0 ? '+' : ''}${cmp.medianMetersDelta.toFixed(1)} m`
          : 'n/a',
    },
  ];

  if (!opts?.hideShort) {
    rows.splice(2, 0, {
      id: 'short',
      label: 'Short-session positioning (<100 m)',
      current: formatRatePct(cmp.current.shortPositioning),
      baseline: formatRatePct(cmp.baseline.shortPositioning),
      delta: formatPp(cmp.shortDeltaPp),
    });
  }

  return rows;
}

export function isTechnicalInterpretation(i: AnomalyInterpretation): boolean {
  return (
    i === 'positioning_degradation' ||
    i === 'technical_and_early_termination' ||
    i === 'hidden_quality'
  );
}

export function isUsageInterpretation(i: AnomalyInterpretation): boolean {
  return i === 'investigate_usage' || i === 'engagement_or_termination' || i === 'normal';
}
