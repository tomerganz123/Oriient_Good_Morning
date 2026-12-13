import type { FilteredPack, IssueRecord, RoleId, SummaryDraft } from './types';
import { formatPp, formatPpProse, formatRatePct } from './rates';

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
  const blueCur = issue.evidence.counts.blue_dot_current;
  const blueBase = issue.evidence.counts.blue_dot_baseline;
  const blueDpp = issue.evidence.counts.blue_dot_delta_pp;
  const bluePlain =
    typeof blueCur === 'number' && typeof blueBase === 'number' && typeof blueDpp === 'number'
      ? `In a typical session, the blue dot was reliable for ${formatRatePct(blueCur)}, ${formatPpProse(blueDpp)} from ${formatRatePct(blueBase)} last Sunday.`
      : null;
  const storeName = issue.storeName ?? 'A store';
  const summary = `At ${storeName}, ${pos} of sessions found a reliable position on Sunday, down from ${prior} a week earlier. Confirm the layout and schedule a map check with Oriient.`;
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
        `Compared with ${prior} the Sunday before`,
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
      },
      comparisonLabel: issue.evidence.comparisonLabel,
      chart: issue.evidence.chart,
      uncertainty: [
        'Figures are for this store on the latest Sunday, not the full chain.',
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
  const cur =
    typeof issue.evidence.counts.new_positioned === 'number' &&
    typeof issue.evidence.counts.new_sessions === 'number' &&
    issue.evidence.counts.new_sessions > 0
      ? issue.evidence.counts.new_positioned / issue.evidence.counts.new_sessions
      : null;
  const base =
    typeof issue.evidence.counts.old_positioned === 'number' &&
    typeof issue.evidence.counts.old_sessions === 'number' &&
    issue.evidence.counts.old_sessions > 0
      ? issue.evidence.counts.old_positioned / issue.evidence.counts.old_sessions
      : null;
  const newVer = String(issue.evidence.counts.new_version ?? '5.2.0');
  const priorVer = String(issue.evidence.counts.prior_version ?? '5.1.3');
  const summary = `From Dec 2 to 6, ${formatRatePct(cur)} of ${issue.appName ?? 'Kaasberg Go'} ${issue.platform ?? 'Android'} sessions on version ${newVer} found a reliable position, compared with ${formatRatePct(base)} on ${priorVer}. Ask your mobile lead to review the update before expanding it.`;

  return {
    ...issue,
    headline: `${issue.appName ?? 'App'} ${issue.platform ?? ''} ${newVer} needs review`,
    summary,
    evidence: {
      labels: [
        `Affected app: ${issue.appName ?? 'Shopper app'} on ${issue.platform ?? 'mobile'}, version ${newVer}`,
        `${formatRatePct(cur)} on ${newVer} vs ${formatRatePct(base)} on ${priorVer} during Dec 2–6 (this build window, not all Android sessions on Sunday)`,
        'Sunday shopper KPI across platforms is separate from this build comparison',
        'Ask your mobile lead to review the update before expanding it',
      ],
      counts: {
        new_positioned: issue.evidence.counts.new_positioned ?? null,
        new_sessions: issue.evidence.counts.new_sessions ?? null,
        old_positioned: issue.evidence.counts.old_positioned ?? null,
        old_sessions: issue.evidence.counts.old_sessions ?? null,
        gap_pp: issue.evidence.counts.gap_pp ?? null,
        app: issue.appName ?? null,
        platform: issue.platform ?? null,
        new_version: newVer,
        prior_version: priorVer,
      },
      comparisonLabel: 'vs. previous app version',
      chart: issue.evidence.chart
        ? {
            ...issue.evidence.chart,
            points: issue.evidence.chart.points.filter((p) => !/≥100m|100m/i.test(p.label)),
          }
        : undefined,
      uncertainty: ['Figures describe your chain only. Root cause is unconfirmed.'],
      sources: [],
      nextCheck: 'Ask your mobile lead to review the update before expanding it.',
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
    },
  };
}

function hqWatchIssue(issue: IssueRecord): IssueRecord {
  const lowVolume = (issue.evidence.counts.sessions as number | null) != null &&
    Number(issue.evidence.counts.sessions) < 100;
  return {
    ...issue,
    headline: lowVolume
      ? `${issue.storeName ?? 'A store'} has too few sessions for a firm weekly comparison`
      : `${issue.storeName ?? 'A store'} showed a weekly positioning decline`,
    summary: lowVolume
      ? 'This location is a low-volume pilot. Treat the weekly store comparison as insufficient evidence.'
      : `Positioning was lower than the same weekday last week (${formatPp(issue.evidence.counts.delta_pp as number | null)}).`,
    evidence: {
      labels: [
        lowVolume
          ? 'Pilot location has too few sessions for a weekly store comparison'
          : `${issue.storeName ?? 'Store'} declined versus the same weekday last week`,
      ],
      counts: {
        store: issue.storeName ?? null,
        sessions: issue.evidence.counts.sessions ?? null,
        delta_pp: issue.evidence.counts.delta_pp ?? null,
      },
      comparisonLabel: issue.evidence.comparisonLabel,
      uncertainty: ['Watch items are not confirmed incidents.'],
      sources: [],
      nextCheck: 'Review with your Oriient contact if the decline continues.',
      walkMetrics: [],
    },
  };
}

export function sanitizeIssueForHq(issue: IssueRecord): IssueRecord {
  if (issue.kind === 'store_health') return hqStoreIssue(issue);
  if (issue.kind === 'release_review') return hqReleaseIssue(issue);
  return hqWatchIssue(issue);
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

export function scopeIssues(
  issues: IssueRecord[],
  role: RoleId,
  customerScope: string | null,
): IssueRecord[] {
  let list = customerScope
    ? issues.filter((i) => i.customer === customerScope)
    : issues;

  if (role === 'hollis_hq' || role === 'kaasberg_hq') {
    list = list.map(sanitizeIssueForHq);
  }
  return list;
}
