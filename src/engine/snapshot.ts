import {
  detectReleaseReviews,
  detectStoreHealth,
  detectWeeklyWatches,
  linkAndRankIssues,
} from './detect';
import { buildKpis } from './kpis';
import { buildWeekendSummary } from './monday';
import { filterPackAsOf, loadDataPack } from './parse';
import { identityById, scopeIssues, scopePack } from './scope';
import {
  applyAiSelection,
  buildFactPacket,
  curatedAiSelections,
  deterministicDraft,
} from './summarize';
import type { MetricVisibility, MorningSnapshot, RoleId, SummaryDraft } from './types';
import { DEFAULT_MORNING } from './types';

const PRINCIPLE =
  'Separate user behavior from technical performance: overall positioning can mislead when walk length and session duration differ. Corroborate with ≥100 m rates, mix-adjusted expectations, and logs before assigning a cause.';

const WALK_VISIBILITY: Record<RoleId, Record<string, MetricVisibility>> = {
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

function applyRoleWalkMetrics(
  issues: MorningSnapshot['issues'],
  role: RoleId,
): MorningSnapshot['issues'] {
  const vis = WALK_VISIBILITY[role];
  return issues.map((issue) => {
    if (!issue.evidence.walkMetrics?.length) return issue;
    return {
      ...issue,
      evidence: {
        ...issue.evidence,
        walkMetrics: issue.evidence.walkMetrics
          .map((m) => ({
            ...m,
            visibility: vis[m.id] ?? m.visibility,
          }))
          .filter((m) => m.visibility !== 'hidden'),
      },
    };
  });
}

export function buildMorningSnapshot(
  dataDir: string,
  morning: string,
  role: RoleId,
): MorningSnapshot {
  const identity = identityById(role);
  const raw = loadDataPack(dataDir);
  const filtered = filterPackAsOf(raw, morning);
  const pack = scopePack(filtered, identity.customerScope);

  const storeIssues = detectStoreHealth(pack);
  const releaseIssues = detectReleaseReviews(pack);
  const { watches } = detectWeeklyWatches(pack);

  const scopedStore = scopeIssues(storeIssues, role, identity.customerScope);
  const scopedRelease = scopeIssues(releaseIssues, role, identity.customerScope);
  const scopedWatches = scopeIssues(watches, role, identity.customerScope);

  const { ranked, overflowCount } = linkAndRankIssues(
    scopedStore,
    scopedRelease,
    scopedWatches,
    identity.ownerBias,
  );

  const withWalk = applyRoleWalkMetrics(ranked, role);

  const weekendSummary = buildWeekendSummary(pack, role, identity.customerScope);
  const kpis = buildKpis(pack, role);

  const packets: MorningSnapshot['packets'] = {};
  for (const issue of withWalk) {
    packets[issue.id] = buildFactPacket(
      issue,
      role,
      identity.customerScope,
      morning,
      weekendSummary,
    );
  }

  const curated = curatedAiSelections(packets, withWalk);
  const drafts: Record<string, SummaryDraft> = {};
  for (const issue of withWalk) {
    const packet = packets[issue.id];
    drafts[issue.id] = applyAiSelection(issue, packet, curated[issue.id] ?? null);
  }

  const primary = withWalk[0];
  const briefing = primary
    ? `${primary.headline}. ${primary.summary}`
    : pack.lastCompleteDay
      ? 'No action items under current detectors for this scope.'
      : 'Data incomplete for this morning.';

  return {
    morning,
    lastCompleteDay: pack.lastCompleteDay,
    role,
    customerScope: identity.customerScope,
    briefing,
    kpis,
    issues: withWalk,
    overflowCount,
    weekendSummary,
    drafts,
    packets,
    principle: PRINCIPLE,
  };
}

export function buildAllSnapshots(dataDir: string, mornings: string[]): MorningSnapshot[] {
  const roles: RoleId[] = ['ops', 'mobile', 'hollis_hq', 'kaasberg_hq'];
  const out: MorningSnapshot[] = [];
  for (const morning of mornings) {
    for (const role of roles) {
      out.push(buildMorningSnapshot(dataDir, morning, role));
    }
  }
  return out;
}

export const REPLAY_MORNINGS = [
  '2026-12-01',
  '2026-12-02',
  '2026-12-03',
  '2026-12-04',
  '2026-12-05',
  '2026-12-07',
];

export { DEFAULT_MORNING, deterministicDraft };
