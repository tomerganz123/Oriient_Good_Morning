import {
  detectBlueDotWatches,
  detectReleaseReviews,
  detectStoreHealth,
  detectWeeklyWatches,
  linkAndRankIssues,
} from './detect';
import { buildHollisSdkControl, buildKpis, classifyRolloutOutcomes } from './kpis';
import { buildWeekendSummary } from './monday';
import { filterPackAsOf, loadDataPack } from './parse';
import { formatPp, formatRatePct } from './rates';
import {
  identityById,
  sanitizeDraftForHq,
  scopeIssues,
  scopePack,
} from './scope';
import {
  applyAiSelection,
  buildFactPacket,
  curatedAiSelections,
  deterministicDraft,
} from './summarize';
import type {
  MetricVisibility,
  MorningSnapshot,
  RoleId,
  SummaryDraft,
} from './types';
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
  const isHq = role === 'hollis_hq' || role === 'kaasberg_hq';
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
            label:
              m.id === 'median_m' && !m.label.includes('estimate')
                ? `${m.label} (estimate)`
                : m.label,
          }))
          .filter((m) => m.visibility !== 'hidden')
          .filter((m) => !(isHq && m.id === 'median_m')),
      },
    };
  });
}

function decisionLineFor(
  role: RoleId,
  primary: MorningSnapshot['issues'][0] | undefined,
): string {
  if (!primary) return 'No action required under current detectors.';
  if (role === 'ops' && primary.kind === 'store_health') {
    const pos = formatRatePct(
      typeof primary.evidence.counts.positioned === 'number' &&
        typeof primary.evidence.counts.sessions === 'number' &&
        primary.evidence.counts.sessions > 0
        ? primary.evidence.counts.positioned / primary.evidence.counts.sessions
        : null,
    );
    const prior = formatRatePct(
      typeof primary.evidence.counts.prior_positioned === 'number' &&
        typeof primary.evidence.counts.prior_sessions === 'number' &&
        primary.evidence.counts.prior_sessions > 0
        ? primary.evidence.counts.prior_positioned /
          primary.evidence.counts.prior_sessions
        : null,
    );
    const due = primary.evidence.counts.recheck_due;
    return `Recheck ${primary.storeName} today. Positioning fell from ${prior} to ${pos} since last Sunday. The ${due} map check is overdue and renovation mode is off.`;
  }
  if (role === 'mobile' && primary.kind === 'release_review') {
    const gap = primary.evidence.counts.gap_pp;
    const sn = primary.evidence.counts.sensor_new;
    const so = primary.evidence.counts.sensor_old;
    const ns = primary.evidence.counts.new_sessions;
    const os = primary.evidence.counts.old_sessions;
    const newVer = primary.evidence.counts.new_version;
    const priorVer = primary.evidence.counts.prior_version;
    const sensorRise =
      typeof sn === 'number' &&
      typeof so === 'number' &&
      typeof ns === 'number' &&
      typeof os === 'number' &&
      ns > 0 &&
      os > 0
        ? (sn / ns - so / os) * 100
        : null;
    const verLabel =
      typeof newVer === 'string' && newVer.length > 0 ? ` ${newVer}` : '';
    const versus =
      typeof priorVer === 'string' && priorVer.length > 0
        ? priorVer
        : 'the prior build';
    return `Review ${primary.appName ?? 'app'} ${primary.platform ?? ''}${verLabel} before the next rollout step. Positioning fell ${typeof gap === 'number' ? Math.abs(gap).toFixed(1) : 'n/a'} percentage points versus ${versus}${sensorRise !== null ? `, and sensor restart errors rose ${sensorRise.toFixed(1)} points` : ''}. Test pause and resume on both builds.`;
  }
  if (role === 'kaasberg_hq' || role === 'hollis_hq') {
    return primary.summary;
  }
  return `${primary.headline}. Owner: ${primary.owner}.`;
}

function secondaryTeamLine(
  role: RoleId,
  issues: MorningSnapshot['issues'],
): string | null {
  if (role === 'ops') {
    const mobile = issues.find((i) => i.owner === 'mobile');
    if (!mobile) return null;
    const gap = mobile.evidence.counts.gap_pp;
    return `Also: Mobile owns ${mobile.appName ?? 'a release'} ${mobile.platform ?? ''} (${typeof gap === 'number' ? formatPp(gap) : 'review'}).`;
  }
  if (role === 'mobile') {
    const ops = issues.find((i) => i.owner === 'ops');
    if (!ops) return null;
    return `Also: Ops owns ${ops.storeName ?? 'a store map issue'}.`;
  }
  return null;
}

function weekendOneLiner(
  weekend: ReturnType<typeof buildWeekendSummary>,
  role: RoleId,
): string | null {
  if (!weekend) return null;
  const pp = weekend.weekendVsPrev?.deltaPp;
  const change =
    pp === null || pp === undefined ? 'n/a' : `${pp > 0 ? '+' : ''}${pp.toFixed(1)} pp`;
  if (role === 'hollis_hq' || role === 'kaasberg_hq') {
    return `Weekend positioning ${change} vs previous weekend.`;
  }
  const adoption = weekend.adoptionLine ? ` ${weekend.adoptionLine}` : '';
  return `Weekend positioning ${change} vs previous weekend.${adoption}`;
}

export function buildMorningSnapshot(
  dataDir: string,
  morning: string,
  role: RoleId,
  customerFilter: string | null = null,
): MorningSnapshot {
  const identity = identityById(role);
  const isHq = role === 'hollis_hq' || role === 'kaasberg_hq';
  // HQ stays on its fixed tenant. Ops/Mobile may narrow from All customers.
  const customerScope = isHq
    ? identity.customerScope
    : customerFilter && customerFilter.length > 0
      ? customerFilter
      : null;
  const raw = loadDataPack(dataDir);
  const filtered = filterPackAsOf(raw, morning);
  const pack = scopePack(filtered, customerScope);

  const storeIssues = detectStoreHealth(pack);
  const releaseIssues = detectReleaseReviews(pack);
  const { watches } = detectWeeklyWatches(pack);
  const blueWatches = detectBlueDotWatches(pack);

  const scopedStore = scopeIssues(storeIssues, role, customerScope);
  const scopedRelease = scopeIssues(releaseIssues, role, customerScope);
  const scopedWatches = scopeIssues(
    [...watches, ...blueWatches],
    role,
    customerScope,
  );

  const allCombined = [...scopedStore, ...scopedRelease, ...scopedWatches];
  const { ranked } = linkAndRankIssues(
    scopedStore,
    scopedRelease,
    scopedWatches,
    identity.ownerBias,
  );

  // Full ranked list for Show all
  const fullSorted = (() => {
    const storeHealthIds = new Set(scopedStore.map((i) => i.storeId));
    const filteredWatches = scopedWatches.filter((w) => !storeHealthIds.has(w.storeId));
    const all = [...scopedStore, ...scopedRelease, ...filteredWatches];
    const rankBucket = (i: (typeof all)[0]) => {
      const isWatch = i.urgency === 'watch' || i.kind === 'weekly_watch';
      if (isWatch) return 2;
      if (identity.ownerBias === 'hq') return 0;
      const owned =
        identity.ownerBias === 'ops' ? i.owner === 'ops' : i.owner === 'mobile';
      return owned ? 0 : 1;
    };
    return all.sort((a, b) => {
      const bucket = rankBucket(a) - rankBucket(b);
      if (bucket !== 0) return bucket;
      return a.id.localeCompare(b.id);
    });
  })();

  void allCombined;

  const withWalk = applyRoleWalkMetrics(ranked, role);
  const allWithWalk = applyRoleWalkMetrics(fullSorted, role);

  let weekendSummary = buildWeekendSummary(pack, role, customerScope);
  if (weekendSummary && isHq) {
    weekendSummary = {
      ...weekendSummary,
      highlights: weekendSummary.highlights
        .filter((h) => h.kind === 'outstanding' || h.kind === 'new' || h.kind === 'deteriorated')
        .map((h) => ({
          ...h,
          detail: h.detail.replace(/sensor|SDK|pause\/resume|residual/gi, '').trim(),
        })),
      adoptionLine:
        role === 'kaasberg_hq'
          ? weekendSummary.adoptionLine?.replace(/5\.2\.0/g, 'latest update') ?? null
          : null,
    };
  }

  const kpis = buildKpis(pack, role);

  const packets: MorningSnapshot['packets'] = {};
  for (const issue of allWithWalk) {
    packets[issue.id] = buildFactPacket(
      issue,
      role,
      customerScope,
      morning,
      weekendSummary,
    );
  }

  const curated = curatedAiSelections(packets, allWithWalk);
  const drafts: Record<string, SummaryDraft> = {};
  for (const issue of allWithWalk) {
    const packet = packets[issue.id];
    let draft = applyAiSelection(issue, packet, curated[issue.id] ?? null);
    if (isHq) draft = sanitizeDraftForHq(draft, issue);
    drafts[issue.id] = draft;
  }

  const primary = withWalk[0];
  const decision = decisionLineFor(role, primary);
  const briefing = decision;

  const controls =
    role === 'mobile'
      ? [buildHollisSdkControl(pack)].filter(Boolean)
      : [];
  const rolloutStatuses = role === 'mobile' ? classifyRolloutOutcomes(pack) : [];

  return {
    morning,
    lastCompleteDay: pack.lastCompleteDay,
    role,
    customerScope,
    briefing,
    decisionLine: decision,
    kpis,
    issues: withWalk,
    allIssues: allWithWalk,
    overflowCount: Math.max(0, allWithWalk.length - 3),
    weekendSummary,
    weekendOneLiner: weekendOneLiner(weekendSummary, role),
    drafts,
    packets,
    principle: PRINCIPLE,
    controls: controls as MorningSnapshot['controls'],
    secondaryTeamLine: isHq ? null : secondaryTeamLine(role, allWithWalk),
    rolloutStatuses,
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
