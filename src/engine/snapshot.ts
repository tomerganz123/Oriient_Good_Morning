import { formatComparedDays, sameWeekdayOneWeekEarlier } from './calendar';
import {
  assembleRankedIssues,
  detectBlueDotWatches,
  detectReleaseReviews,
  detectStoreHealth,
  detectWeeklyWatches,
  mergeStoreSignalWatches,
} from './detect';
import { buildHollisSdkControl, buildKpis, classifyRolloutOutcomes } from './kpis';
import { buildWeekendSummary } from './monday';
import { filterPackAsOf, loadDataPack } from './parse';
import { formatPp, formatRatePct } from './rates';
import {
  annotateIssueStatus,
  previousMorning,
} from './statusLabels';
import type { FilteredPack, IssueRecord, RolloutStatus } from './types';
import {
  filterIssuesByCustomer,
  identityById,
  sanitizeDraftForHq,
  sanitizeIssueForHq,
  scopeIssues,
  scopePack,
} from './scope';
import {
  attachSessionPerformanceToIssue,
  buildSessionPerformancePanel,
} from './sessionPerformance';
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

function recheckStatusPhrase(status: unknown, due: unknown): string | null {
  if (typeof due !== 'string' || !due) return null;
  if (status === 'overdue') return `The ${due} map check is overdue`;
  if (status === 'due_today') return `The ${due} map check is due today`;
  if (status === 'planned') return `The ${due} map check is scheduled`;
  return `The ${due} map check status is ${String(status)}`;
}

function decisionLineFor(
  role: RoleId,
  primary: MorningSnapshot['issues'][0] | undefined,
  opts: {
    rolloutStatuses: RolloutStatus[];
    allIssues: IssueRecord[];
    customerScope: string | null;
    lastCompleteDay: string | null;
  },
): string {
  const ownedAction = opts.allIssues.find(
    (i) =>
      i.urgency === 'action' &&
      ((role === 'ops' && i.owner === 'ops') ||
        (role === 'mobile' && i.owner === 'mobile')),
  );
  const ownedWatch = opts.allIssues.find(
    (i) =>
      i.urgency === 'watch' &&
      ((role === 'ops' && i.owner === 'ops') ||
        (role === 'mobile' && i.owner === 'mobile')),
  );

  // Mobile with no owned item: lead with scoped rollout status once.
  if (role === 'mobile' && !ownedAction && !ownedWatch) {
    const statuses = opts.rolloutStatuses;
    const needing = statuses.filter(
      (s) => s.outcome === 'review' || s.outcome === 'watch',
    );
    const clear = statuses.filter((s) => s.outcome === 'no_material_decline');
    const ops = opts.allIssues.find((i) => i.owner === 'ops');
    let lead: string;
    if (needing.length === 0 && clear.length > 0) {
      const label =
        opts.customerScope === 'Hollis Market'
          ? 'Neither Hollis Shopper rollout needs review'
          : opts.customerScope === 'Kaasberg'
            ? 'No Kaasberg rollout needs review'
            : 'No shopper rollouts need review';
      lead = `${label}.`;
    } else if (needing.length === 0) {
      lead = 'No rollout needs review under current detectors.';
    } else {
      lead = `${needing.length} rollout${needing.length === 1 ? '' : 's'} still need attention.`;
    }
    if (ops?.storeName) {
      lead += ` Ops owns the ${ops.storeName} map check.`;
    }
    return lead;
  }

  // Follow ranked primary so a cross-team action can lead when it outranks local watches.
  const lead = primary ?? ownedAction ?? ownedWatch;
  if (!lead) return 'No action required under current detectors.';

  if (role === 'ops' && lead.kind === 'release_review') {
    const cur =
      typeof lead.evidence.counts.new_positioned === 'number' &&
      typeof lead.evidence.counts.new_sessions === 'number' &&
      lead.evidence.counts.new_sessions > 0
        ? lead.evidence.counts.new_positioned / lead.evidence.counts.new_sessions
        : null;
    const base =
      typeof lead.evidence.counts.old_positioned === 'number' &&
      typeof lead.evidence.counts.old_sessions === 'number' &&
      lead.evidence.counts.old_sessions > 0
        ? lead.evidence.counts.old_positioned / lead.evidence.counts.old_sessions
        : null;
    const confirming = lead.evidence.counts.confirming_stores;
    const storeBit =
      typeof confirming === 'number' && confirming >= 2
        ? ` ${confirming} stores show the same pattern.`
        : '';
    return `${lead.appName ?? 'App'} on ${lead.platform ?? 'Android'} needs a rollout review. The new version found a position in ${formatRatePct(cur)} of sessions, down from ${formatRatePct(base)} on the previous version.${storeBit}`;
  }

  if (role === 'ops' && lead.kind === 'store_health') {
    const pos = formatRatePct(
      typeof lead.evidence.counts.positioned === 'number' &&
        typeof lead.evidence.counts.sessions === 'number' &&
        lead.evidence.counts.sessions > 0
        ? lead.evidence.counts.positioned / lead.evidence.counts.sessions
        : null,
    );
    const prior = formatRatePct(
      typeof lead.evidence.counts.prior_positioned === 'number' &&
        typeof lead.evidence.counts.prior_sessions === 'number' &&
        lead.evidence.counts.prior_sessions > 0
        ? lead.evidence.counts.prior_positioned /
          lead.evidence.counts.prior_sessions
        : null,
    );
    const currentDay =
      typeof lead.evidence.counts.current_date === 'string'
        ? lead.evidence.counts.current_date
        : opts.lastCompleteDay;
    const baselineDay =
      typeof lead.evidence.counts.baseline_date === 'string'
        ? lead.evidence.counts.baseline_date
        : currentDay
          ? sameWeekdayOneWeekEarlier(currentDay)
          : null;
    const when =
      currentDay && baselineDay
        ? formatComparedDays(currentDay, baselineDay)
        : 'versus the same weekday a week earlier';
    const recheck = recheckStatusPhrase(
      lead.evidence.counts.recheck_status,
      lead.evidence.counts.recheck_due,
    );
    const mode = lead.evidence.counts.renovation_mode;
    const modeBit =
      mode === 'on' || mode === 'off' ? ` and renovation mode is ${mode}` : '';
    const dueBit = recheck ? `${recheck}${modeBit}.` : modeBit ? `Renovation mode is ${mode}.` : '';
    return `Recheck ${lead.storeName} today. Positioning moved from ${prior} to ${pos} ${when}. ${dueBit}`.trim();
  }

  if (role === 'ops' && lead.kind === 'weekly_watch') {
    return lead.summary;
  }

  if (role === 'mobile' && lead.kind === 'release_review') {
    const gap = lead.evidence.counts.gap_pp;
    const sn = lead.evidence.counts.sensor_new;
    const so = lead.evidence.counts.sensor_old;
    const ns = lead.evidence.counts.new_sessions;
    const os = lead.evidence.counts.old_sessions;
    const newVer = lead.evidence.counts.new_version;
    const priorVer = lead.evidence.counts.prior_version;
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
    if (lead.urgency === 'watch') {
      return `Watch ${lead.appName ?? 'app'} ${lead.platform ?? ''}${verLabel}. Positioning ${typeof gap === 'number' && Number.isFinite(gap) ? formatPp(gap) : 'Insufficient data'} versus ${versus} with a still-building sample. Keep the counts visible before treating this as a confirmed review.`;
    }
    return `Review ${lead.appName ?? 'app'} ${lead.platform ?? ''}${verLabel} before the next rollout step. Positioning fell ${typeof gap === 'number' && Number.isFinite(gap) ? Math.abs(gap).toFixed(1) : 'n/a'} percentage points versus ${versus}${sensorRise !== null && Number.isFinite(sensorRise) ? `, and sensor restart errors rose ${sensorRise.toFixed(1)} points` : ''}. Test pause and resume on both builds.`;
  }
  if (role === 'kaasberg_hq' || role === 'hollis_hq') {
    return lead.summary;
  }
  return `${lead.headline}. Owner: ${lead.owner}.`;
}

function secondaryTeamCue(
  role: RoleId,
  issues: MorningSnapshot['issues'],
  decisionLine: string,
  primary: IssueRecord | undefined,
): { line: string; issueId: string } | null {
  if (role === 'ops') {
    const mobile = issues.find((i) => i.owner === 'mobile' && i.kind === 'release_review');
    if (!mobile) return null;
    if (primary?.id === mobile.id) {
      return { line: 'Mobile owns this', issueId: mobile.id };
    }
    if (/Mobile owns/i.test(decisionLine)) return null;
    const gap = mobile.evidence.counts.gap_pp;
    return {
      line: `Mobile owns ${mobile.appName ?? 'a release'} ${mobile.platform ?? ''} (${typeof gap === 'number' && Number.isFinite(gap) ? formatPp(gap) : 'review'})`,
      issueId: mobile.id,
    };
  }
  if (role === 'mobile') {
    // Only surface independent Ops map actions — not store watches folded under a release.
    const ops = issues.find((i) => i.owner === 'ops' && i.kind === 'store_health');
    if (!ops) return null;
    if (/Ops owns/i.test(decisionLine)) return null;
    if (primary?.owner === 'ops' && primary.kind === 'store_health') return null;
    return {
      line: `Ops owns ${ops.storeName ?? 'a store map issue'}`,
      issueId: ops.id,
    };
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

function collectRankedIssues(
  pack: FilteredPack,
  role: RoleId,
  customerScope: string | null,
  ownerBias: 'ops' | 'mobile' | 'hq',
): IssueRecord[] {
  const isHq = role === 'hollis_hq' || role === 'kaasberg_hq';
  const storeIssues = scopeIssues(detectStoreHealth(pack), role, customerScope);
  const releaseIssues = scopeIssues(detectReleaseReviews(pack), role, customerScope);
  const { watches } = detectWeeklyWatches(pack);
  const blueWatches = detectBlueDotWatches(pack);
  const mergedWatches = mergeStoreSignalWatches(
    filterIssuesByCustomer([...watches, ...blueWatches], customerScope),
  );
  const scopedWatches = isHq
    ? mergedWatches.map(sanitizeIssueForHq)
    : mergedWatches;
  return assembleRankedIssues(storeIssues, releaseIssues, scopedWatches, ownerBias);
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

  const fullSorted = collectRankedIssues(pack, role, customerScope, identity.ownerBias);
  const top = fullSorted.slice(0, 3);

  const priorPack = scopePack(filterPackAsOf(raw, previousMorning(morning)), customerScope);
  const priorIssues = collectRankedIssues(
    priorPack,
    role,
    customerScope,
    identity.ownerBias,
  );

  const withWalk = annotateIssueStatus(
    applyRoleWalkMetrics(top, role).map((i) =>
      attachSessionPerformanceToIssue(i, pack, role),
    ),
    priorIssues,
  );
  const allWithWalk = annotateIssueStatus(
    applyRoleWalkMetrics(fullSorted, role).map((i) =>
      attachSessionPerformanceToIssue(i, pack, role),
    ),
    priorIssues,
  );
  const sessionPerformance = buildSessionPerformancePanel(pack, role, customerScope);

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

  const controls =
    role === 'mobile'
      ? [buildHollisSdkControl(pack)].filter(Boolean)
      : [];
  const rolloutStatuses = role === 'mobile' ? classifyRolloutOutcomes(pack) : [];

  const primary = withWalk[0];
  const decision = decisionLineFor(role, primary, {
    rolloutStatuses,
    allIssues: allWithWalk,
    customerScope,
    lastCompleteDay: pack.lastCompleteDay,
  });
  const briefing = decision;
  const also = isHq
    ? null
    : secondaryTeamCue(role, allWithWalk, decision, primary);

  const leadImpactSentence =
    primary?.evidence.sessionPerformance?.impactSentence ??
    (role === 'mobile'
      ? sessionPerformance.items.find((i) => i.severity === 'investigate' || i.severity === 'watch')
          ?.block.impactSentence ?? null
      : null);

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
    secondaryTeamLine: also?.line ?? null,
    secondaryIssueId: also?.issueId ?? null,
    rolloutStatuses,
    sessionPerformance,
    leadImpactSentence,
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
