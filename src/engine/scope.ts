import type { FilteredPack, IssueRecord, RoleId, SummaryDraft } from './types';
import { formatPp, formatRatePct } from './rates';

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
  const positioned = issue.evidence.counts.positioned;
  const sessions = issue.evidence.counts.sessions;
  return {
    ...issue,
    headline: `${issue.storeName ?? 'A store'} needs a map check after layout changes`,
    summary: `On the latest day, ${positioned} of ${sessions} sessions found a reliable position (${pos}). Confirm the current layout with the store and arrange a check with Oriient.`,
    evidence: {
      labels: [
        `${issue.storeName ?? 'Store'} needs a map check after layout changes`,
        sessions != null && positioned != null
          ? `On the latest day, ${positioned} of ${sessions} sessions found a reliable position`
          : 'Positioning declined versus the same weekday last week',
        issue.evidence.comparisonLabel
          ? `Comparison: ${issue.evidence.comparisonLabel}`
          : 'Compared with the same weekday one week earlier',
        'Confirm the current layout with the store and arrange a check with Oriient',
      ],
      counts: {
        positioned: issue.evidence.counts.positioned ?? null,
        sessions: issue.evidence.counts.sessions ?? null,
        prior_positioned: issue.evidence.counts.prior_positioned ?? null,
        prior_sessions: issue.evidence.counts.prior_sessions ?? null,
        store: issue.storeName ?? null,
      },
      comparisonLabel: issue.evidence.comparisonLabel,
      chart: issue.evidence.chart,
      uncertainty: ['Service impact is shown for your stores only. Root cause is unconfirmed.'],
      sources: [],
      nextCheck: 'Confirm the current layout with the store and arrange a check with Oriient.',
      assessment: {
        interpretation: 'customer_store_impact',
        label: 'Store service impact',
        summary:
          'A store in your chain needs a map check after layout changes. Positioning was lower on the latest day than the same weekday last week.',
        overallTrend: 'declining',
        walk100Trend: 'declining',
        behaviorTrend: 'stable',
        expectedOverall: null,
        mixExplainedPp: null,
        residualPp: null,
      },
      walkMetrics: (issue.evidence.walkMetrics ?? [])
        .filter((m) => ['overall', 'walk100', 'median_m'].includes(m.id))
        .map((m) => ({
          ...m,
          visibility: m.id === 'overall' ? 'primary' : 'supporting',
          label:
            m.id === 'median_m'
              ? 'Typical meters before a reliable position (estimate)'
              : m.label,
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

  return {
    ...issue,
    headline: `Fewer shoppers found a reliable location on ${issue.platform ?? 'mobile'}`,
    summary: `On the latest update window, ${formatRatePct(cur)} of ${issue.platform ?? ''} sessions positioned, versus ${formatRatePct(base)} on the previous build. Ask your mobile lead to review the latest update before expanding it.`,
    evidence: {
      labels: [
        `Affected app: ${issue.appName ?? 'Shopper app'} on ${issue.platform ?? 'mobile'}`,
        `Latest build positioned ${formatRatePct(cur)} vs ${formatRatePct(base)} on the previous build`,
        'This is a multi-day build comparison, not a single Sunday all-shopper rate',
        'Ask your mobile lead to review the latest update before expanding it',
      ],
      counts: {
        new_positioned: issue.evidence.counts.new_positioned ?? null,
        new_sessions: issue.evidence.counts.new_sessions ?? null,
        old_positioned: issue.evidence.counts.old_positioned ?? null,
        old_sessions: issue.evidence.counts.old_sessions ?? null,
        gap_pp: issue.evidence.counts.gap_pp ?? null,
        app: issue.appName ?? null,
        platform: issue.platform ?? null,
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
      ],
      sources: [],
      nextCheck: 'Ask your mobile lead to review the latest update before expanding it.',
      assessment: {
        interpretation: 'customer_app_impact',
        label: 'App service impact',
        summary:
          'Fewer shoppers found a reliable location on the latest Android update versus the previous build. Ask your mobile lead to review before expanding.',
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
  const body =
    issue.kind === 'store_health' || issue.kind === 'release_review'
      ? `${issue.headline}. ${issue.summary}`
      : issue.summary;
  return {
    path: 'standard',
    headline: issue.headline,
    body,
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
