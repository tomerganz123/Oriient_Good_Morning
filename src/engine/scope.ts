import {
  formatComparedDays,
  formatIsoRange,
  formatMonthDay,
  formatShortDate,
  formatShortDateRange,
} from './calendar';
import type { FilteredPack, IssueRecord, RoleId, SummaryDraft } from './types';
import { formatPp, formatPpProse, formatRatePct } from './rates';

function finiteNumber(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

export interface Identity {
  id: RoleId;
  label: string;
  customerScope: string | null;
  ownerBias: 'ops' | 'mobile' | 'hq';
}

export const IDENTITIES: Identity[] = [
  { id: 'ops', label: 'Oriient Ops', customerScope: null, ownerBias: 'ops' },
  { id: 'mobile', label: 'Oriient Mobile', customerScope: null, ownerBias: 'mobile' },
  { id: 'hollis_hq', label: 'Hollis HQ', customerScope: 'Hollis Market', ownerBias: 'hq' },
  { id: 'kaasberg_hq', label: 'Kaasberg HQ', customerScope: 'Kaasberg', ownerBias: 'hq' },
];

/** Chains available for the internal Ops/Mobile customer filter. */
export const DEMO_CUSTOMERS = ['Hollis Market', 'Kaasberg'] as const;

export function customerScopeSlug(customer: string): string {
  return customer
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

export function identityById(id: RoleId): Identity {
  const found = IDENTITIES.find((i) => i.id === id);
  if (!found) throw new Error(`Unknown identity ${id}`);
  return found;
}

export function scopePack(pack: FilteredPack, customerScope: string | null): FilteredPack {
  if (!customerScope) return pack;
  return {
    ...pack,
    stores: pack.stores.filter((s) => s.customer === customerScope),
    bi: pack.bi.filter((b) => b.customer === customerScope),
    sessions: pack.sessions.filter((s) => s.customer === customerScope),
    logs: pack.logs.filter((l) => l.customer === customerScope),
    events: pack.events.filter((e) => e.customer === customerScope),
  };
}

function hqStoreIssue(issue: IssueRecord): IssueRecord {
  const pos = formatRatePct(
    typeof issue.evidence.counts.positioned === 'number' &&
      typeof issue.evidence.counts.sessions === 'number' &&
      issue.evidence.counts.sessions > 0
      ? issue.evidence.counts.positioned / issue.evidence.counts.sessions
      : null,
  );
  const prior = formatRatePct(
    typeof issue.evidence.counts.prior_positioned === 'number' &&
      typeof issue.evidence.counts.prior_sessions === 'number' &&
      issue.evidence.counts.prior_sessions > 0
      ? issue.evidence.counts.prior_positioned / issue.evidence.counts.prior_sessions
      : null,
  );
  const positioned = issue.evidence.counts.positioned;
  const sessions = issue.evidence.counts.sessions;
  const blueCur = finiteNumber(issue.evidence.counts.blue_dot_current);
  const blueBase = finiteNumber(issue.evidence.counts.blue_dot_baseline);
  const blueDpp = finiteNumber(issue.evidence.counts.blue_dot_delta_pp);
  const bluePlain =
    blueCur !== null && blueBase !== null && blueDpp !== null
      ? `In a typical session, the blue dot was reliable for ${formatRatePct(blueCur)}, ${formatPpProse(blueDpp)} from ${formatRatePct(blueBase)} a week earlier.`
      : null;
  const storeName = issue.storeName ?? 'A store';
  const currentDate = String(issue.evidence.counts.current_date ?? issue.firstSeen ?? '');
  const baselineDate = String(issue.evidence.counts.baseline_date ?? '');
  const when =
    currentDate && baselineDate
      ? formatComparedDays(currentDate, baselineDate)
      : 'versus the same weekday a week earlier';
  const summary = `At ${storeName}, ${pos} of sessions found a reliable position ${when}, down from ${prior}. Confirm the layout and schedule a map check with Oriient.`;
  return {
    ...issue,
    headline: `At ${storeName}, a map check is needed after layout changes`,
    summary,
    evidence: {
      labels: [
        `Store: ${storeName} (not the whole chain)`,
        sessions != null && positioned != null
          ? `At ${storeName}, ${positioned} of ${sessions} sessions found a reliable position (${pos})`
          : 'Positioning declined versus the same weekday last week',
        currentDate && baselineDate
          ? `Compared with ${prior} on ${formatShortDate(baselineDate)}`
          : `Compared with ${prior} a week earlier`,
        bluePlain,
        'Confirm the layout with the store and arrange a check with Oriient',
      ].filter(Boolean) as string[],
      counts: {
        positioned: issue.evidence.counts.positioned ?? null,
        sessions: issue.evidence.counts.sessions ?? null,
        prior_positioned: issue.evidence.counts.prior_positioned ?? null,
        prior_sessions: issue.evidence.counts.prior_sessions ?? null,
        store: storeName,
        blue_dot_current: typeof blueCur === 'number' ? blueCur : null,
        blue_dot_baseline: typeof blueBase === 'number' ? blueBase : null,
        blue_dot_delta_pp: typeof blueDpp === 'number' ? blueDpp : null,
        current_date: currentDate || null,
        baseline_date: baselineDate || null,
      },
      comparisonLabel: issue.evidence.comparisonLabel,
      chart: issue.evidence.chart,
      uncertainty: [
        'Figures are for this store on the latest complete local day, not the full chain.',
        'Root cause is unconfirmed.',
      ],
      sources: [],
      nextCheck: 'Confirm the layout with the store and arrange a check with Oriient.',
      assessment: {
        interpretation: 'customer_store_impact',
        label: 'Store service impact',
        summary: bluePlain
          ? `${summary} ${bluePlain}`
          : summary,
        overallTrend: 'declining',
        walk100Trend: 'declining',
        behaviorTrend: 'stable',
        expectedOverall: null,
        mixExplainedPp: null,
        residualPp: null,
      },
      walkMetrics: (issue.evidence.walkMetrics ?? [])
        .filter((m) => ['overall', 'walk100'].includes(m.id))
        .map((m) => ({
          ...m,
          visibility: m.id === 'overall' ? 'primary' : 'supporting',
        })),
    },
  };
}

function hqReleaseIssue(issue: IssueRecord): IssueRecord {
  const newPos = finiteNumber(issue.evidence.counts.new_positioned);
  const newSess = finiteNumber(issue.evidence.counts.new_sessions);
  const oldPos = finiteNumber(issue.evidence.counts.old_positioned);
  const oldSess = finiteNumber(issue.evidence.counts.old_sessions);
  const cur = newPos !== null && newSess !== null && newSess > 0 ? newPos / newSess : null;
  const base = oldPos !== null && oldSess !== null && oldSess > 0 ? oldPos / oldSess : null;
  const newVer = String(issue.evidence.counts.new_version ?? 'latest update');
  const priorVer = String(issue.evidence.counts.prior_version ?? 'the previous build');
  const windowStart = String(issue.evidence.counts.window_start ?? '');
  const windowEnd = String(issue.evidence.counts.window_end ?? windowStart);
  const windowLabel =
    windowStart && windowEnd
      ? formatShortDateRange(windowStart, windowEnd)
      : 'the observed build window';
  const windowIso =
    windowStart && windowEnd ? formatIsoRange(windowStart, windowEnd) : windowLabel;
  const isWatch = issue.urgency === 'watch';
  const sample =
    newPos !== null && newSess !== null && oldPos !== null && oldSess !== null
      ? `${newPos}/${newSess} vs ${oldPos}/${oldSess}`
      : null;
  const confirming = (issue.evidence.attachedStores ?? []).filter((s) => s.status === 'confirming');
  const insufficient = (issue.evidence.attachedStores ?? []).filter(
    (s) => s.status === 'insufficient_sample',
  );
  const storeBit = confirming.length
    ? ` ${confirming.length} stores show the same pattern${
        insufficient.length
          ? `; ${insufficient.length} more ${insufficient.length === 1 ? 'has' : 'have'} too little data`
          : ''
      }.`
    : '';
  const summary = isWatch
    ? `On ${windowLabel}, ${formatRatePct(cur)} of ${issue.appName ?? 'Kaasberg Go'} ${issue.platform ?? 'Android'} sessions on version ${newVer} found a reliable position${sample ? ` (${sample})` : ''}, compared with ${formatRatePct(base)} on ${priorVer}. This is a preliminary watch while the sample builds — ask your mobile lead before treating it as a confirmed review.`
    : `From ${windowLabel}, ${formatRatePct(cur)} of ${issue.appName ?? 'Kaasberg Go'} ${issue.platform ?? 'Android'} sessions on version ${newVer} found a reliable position, compared with ${formatRatePct(base)} on ${priorVer}.${storeBit} Ask your mobile lead to review the update before expanding it.`;

  const storeLabels = [
    ...confirming.map(
      (s) =>
        `${s.storeName}: ${s.oldPositioned}/${s.oldSessions} → ${s.newPositioned}/${s.newSessions} (${s.gapPp !== null ? `${s.gapPp.toFixed(1)} pp` : 'n/a'})`,
    ),
    ...insufficient.map(
      (s) =>
        `${s.storeName}: too little data (${s.oldPositioned}/${s.oldSessions} → ${s.newPositioned}/${s.newSessions})`,
    ),
  ];

  return {
    ...issue,
    headline: `${issue.appName ?? 'App'} on ${issue.platform ?? 'Android'} needs ${isWatch ? 'watch' : 'a rollout review'}`,
    summary,
    evidence: {
      labels: [
        `Affected app: ${issue.appName ?? 'Shopper app'} on ${issue.platform ?? 'mobile'}, version ${newVer}`,
        `${formatRatePct(cur)} on ${newVer} vs ${formatRatePct(base)} on ${priorVer} during ${windowIso}${sample ? ` (${sample})` : ''} — this build window, not all sessions on the latest complete day`,
        'The daily shopper KPI across platforms is separate from this build comparison',
        ...storeLabels,
        isWatch
          ? 'Preliminary watch: keep the sample size visible before expanding the update'
          : 'Ask your mobile lead to review the update before expanding it',
      ],
      counts: {
        new_positioned: newPos,
        new_sessions: newSess,
        old_positioned: oldPos,
        old_sessions: oldSess,
        gap_pp: finiteNumber(issue.evidence.counts.gap_pp),
        app: issue.appName ?? null,
        platform: issue.platform ?? null,
        new_version: newVer,
        prior_version: priorVer,
        window_start: windowStart || null,
        window_end: windowEnd || null,
        confirming_stores: confirming.length,
      },
      comparisonLabel: 'vs. previous app version',
      chart: issue.evidence.chart
        ? {
            ...issue.evidence.chart,
            points: issue.evidence.chart.points.filter((p) => !/≥100m|100m/i.test(p.label)),
          }
        : undefined,
      uncertainty: [
        'Figures describe your chain only. Root cause is unconfirmed.',
        isWatch ? 'A watch is preliminary until the sample meets review thresholds.' : '',
      ].filter(Boolean),
      sources: [],
      nextCheck: isWatch
        ? 'Ask your mobile lead to keep watching the update as more sessions arrive.'
        : 'Ask your mobile lead to review the update before expanding it.',
      assessment: {
        interpretation: 'customer_app_impact',
        label: 'App service impact',
        summary,
        overallTrend: 'declining',
        walk100Trend: 'declining',
        behaviorTrend: 'declining',
        expectedOverall: null,
        mixExplainedPp: null,
        residualPp: null,
      },
      walkMetrics: (issue.evidence.walkMetrics ?? [])
        .filter((m) => ['overall', 'walk100', 'share', 'distance', 'duration'].includes(m.id))
        .map((m) => ({
          ...m,
          visibility: m.id === 'overall' || m.id === 'walk100' ? 'supporting' : 'detail',
        })),
      attachedStores: issue.evidence.attachedStores,
    },
  };
}

function hqWatchIssue(issue: IssueRecord): IssueRecord {
  const sessions = finiteNumber(issue.evidence.counts.sessions);
  const priorSessions = finiteNumber(issue.evidence.counts.prior_sessions);
  const lowVolume = sessions !== null && sessions < 100;
  const delta = finiteNumber(issue.evidence.counts.delta_pp);
  const blueDpp = finiteNumber(issue.evidence.counts.blue_dot_delta_pp);
  const blueCur = finiteNumber(issue.evidence.counts.blue_dot_current);
  const blueBase = finiteNumber(issue.evidence.counts.blue_dot_baseline);
  const positioned = finiteNumber(issue.evidence.counts.positioned);
  const priorPos = finiteNumber(issue.evidence.counts.prior_positioned);
  const currentDate = String(issue.evidence.counts.current_date ?? issue.firstSeen ?? '');
  const baselineDate = String(
    issue.evidence.counts.baseline_date ??
      (currentDate ? currentDate : ''),
  );
  const posRate =
    positioned !== null && sessions !== null && sessions > 0
      ? positioned / sessions
      : null;
  const priorRate =
    priorPos !== null && priorSessions !== null && priorSessions > 0
      ? priorPos / priorSessions
      : null;

  const labels: string[] = [];
  if (lowVolume) {
    labels.push('Pilot location has too few sessions for a weekly store comparison');
  } else {
    if (posRate !== null && priorRate !== null) {
      labels.push(
        `Sessions that found a position ${formatRatePct(priorRate)} → ${formatRatePct(posRate)} (${formatPp(delta)}${baselineDate && currentDate ? `; ${formatMonthDay(baselineDate)} → ${formatMonthDay(currentDate)}` : ''})`,
      );
    }
    if (blueCur !== null && blueBase !== null) {
      labels.push(
        `Session time with a reliable blue dot (median) ${formatRatePct(blueBase)} → ${formatRatePct(blueCur)} (${formatPp(blueDpp)}${baselineDate && currentDate ? `; ${formatMonthDay(baselineDate)} → ${formatMonthDay(currentDate)}` : ''})`,
      );
    }
    if (sessions !== null && priorSessions !== null) {
      labels.push(`Store sessions ${priorSessions} → ${sessions}`);
    }
    if (!labels.length) {
      labels.push(
        delta !== null
          ? `${issue.storeName ?? 'Store'} declined versus the same weekday last week (${formatPp(delta)}).`
          : 'Insufficient data for a weekly store comparison.',
      );
    }
  }

  const summary = lowVolume
    ? 'This location is a low-volume pilot. Treat the weekly store comparison as insufficient evidence.'
    : labels.slice(0, 2).join(' ');

  return {
    ...issue,
    headline: lowVolume
      ? `${issue.storeName ?? 'A store'} has too few sessions for a firm weekly comparison`
      : `${issue.storeName ?? 'A store'} weekly store review`,
    summary,
    evidence: {
      labels,
      counts: {
        store: issue.storeName ?? null,
        sessions,
        prior_sessions: priorSessions,
        positioned,
        prior_positioned: priorPos,
        delta_pp: delta,
        blue_dot_current: blueCur,
        blue_dot_baseline: blueBase,
        blue_dot_delta_pp: blueDpp,
        current_date: currentDate || null,
        baseline_date: baselineDate || null,
      },
      comparisonLabel: issue.evidence.comparisonLabel,
      uncertainty: [
        'Watch items are not confirmed incidents.',
        'Positioning rate and blue-dot availability are separate measures.',
      ],
      sources: [],
      nextCheck: 'Review with your Oriient contact if the decline continues.',
      walkMetrics: [],
    },
  };
}

export function sanitizeIssueForHq(issue: IssueRecord): IssueRecord {
  const sessionPerformance = issue.evidence.sessionPerformance;
  const cleaned =
    issue.kind === 'store_health'
      ? hqStoreIssue(issue)
      : issue.kind === 'release_review'
        ? hqReleaseIssue(issue)
        : hqWatchIssue(issue);
  if (!sessionPerformance) return cleaned;
  return {
    ...cleaned,
    evidence: {
      ...cleaned.evidence,
      sessionPerformance,
    },
  };
}

export function sanitizeDraftForHq(_draft: SummaryDraft, issue: IssueRecord): SummaryDraft {
  // Single opening — summary already includes the decision; do not repeat the headline.
  return {
    path: 'standard',
    headline: issue.headline,
    body: issue.summary,
    unusualLabel: undefined,
    factIds: [],
    nextCheckId: 'n1',
    caveat: '',
  };
}

export function filterIssuesByCustomer(
  issues: IssueRecord[],
  customerScope: string | null,
): IssueRecord[] {
  return customerScope ? issues.filter((i) => i.customer === customerScope) : issues;
}

export function scopeIssues(
  issues: IssueRecord[],
  role: RoleId,
  customerScope: string | null,
): IssueRecord[] {
  let list = filterIssuesByCustomer(issues, customerScope);

  if (role === 'hollis_hq' || role === 'kaasberg_hq') {
    list = list.map(sanitizeIssueForHq);
  }
  return list;
}
