import { formatMonthDay } from './calendar';
import {
  assembleRankedIssues,
  detectBlueDotWatches,
  detectMapStreakWatches,
  detectReleaseReviews,
  detectStoreHealth,
  detectWeeklyWatches,
  mergeStoreSignalWatches,
} from './detect';
import { buildHollisSdkControl, buildKpis, classifyRolloutOutcomes } from './kpis';
import {
  annotateSdkHealthPeersHidden,
  buildSdkHealthPanel,
} from './sdkHealth';
import { buildWeekendSummary } from './monday';
import { filterPackAsOf, loadDataPack } from './parse';
import { formatMapScore, formatPp, formatRatePct } from './rates';
import {
  annotateIssueStatus,
  previousMorning,
} from './statusLabels';
import type { FilteredPack, IssueRecord, MorningSnapshot, RolloutStatus } from './types';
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
import type { MetricVisibility, RoleId, SummaryDraft } from './types';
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

function newBuildShareLine(
  pack: FilteredPack,
  lead: IssueRecord,
): string | null {
  const newVer = lead.evidence.counts.new_version;
  const windowStart = lead.evidence.counts.window_start;
  const lastDay = pack.lastCompleteDay;
  if (
    typeof newVer !== 'string' ||
    typeof windowStart !== 'string' ||
    !lastDay ||
    !lead.bundleId ||
    !lead.platform
  ) {
    return null;
  }
  const dayShare = (day: string) => {
    const rows = pack.sessions.filter(
      (r) =>
        r.date === day &&
        r.customer === lead.customer &&
        r.bundle_id === lead.bundleId &&
        r.platform === lead.platform,
    );
    const total = rows.reduce((a, r) => a + r.sessions, 0);
    const neu = rows
      .filter((r) => r.app_version === newVer)
      .reduce((a, r) => a + r.sessions, 0);
    return total > 0 ? { neu, total, pct: (neu / total) * 100 } : null;
  };
  const end = dayShare(lastDay);
  const start = dayShare(windowStart);
  if (!end || !start) return null;
  return `The new build accounted for ${end.pct.toFixed(1)}% of ${lead.platform} sessions on ${formatMonthDay(lastDay)} (${end.neu}/${end.total}), up from ${start.pct.toFixed(1)}% on ${formatMonthDay(windowStart)} (${start.neu}/${start.total}).`;
}

function decisionLineFor(
  role: RoleId,
  primary: MorningSnapshot['issues'][0] | undefined,
  opts: {
    rolloutStatuses: RolloutStatus[];
    allIssues: IssueRecord[];
    customerScope: string | null;
    /** Briefing morning — used for deadline wording (not the wall clock). */
    morning: string;
    /** Prior completed day — used for telemetry figures only. */
    lastCompleteDay: string | null;
    adoptionShareLine?: string | null;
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
    const map = formatMapScore(
      typeof lead.evidence.counts.map_health === 'number'
        ? lead.evidence.counts.map_health
        : null,
    );
    const due = lead.evidence.counts.recheck_due;
    const status = lead.evidence.counts.recheck_status;
    // Deadlines use briefing morning; map score is lastCompleteDay telemetry.
    let overdueBit = '';
    if (status === 'overdue' && typeof due === 'string' && opts.morning > due) {
      const dueTime = new Date(due + 'T12:00:00').getTime();
      const morningTime = new Date(opts.morning + 'T12:00:00').getTime();
      const daysLate = Math.max(0, Math.round((morningTime - dueTime) / 86400000));
      overdueBit =
        daysLate > 0
          ? `The ${formatMonthDay(due)} map check is ${daysLate} day${daysLate === 1 ? '' : 's'} overdue.`
          : `The ${formatMonthDay(due)} map check is overdue.`;
    } else if (status === 'due_today' && typeof due === 'string') {
      overdueBit = `The ${formatMonthDay(due)} check is due today.`;
    } else if (status === 'planned' && typeof due === 'string') {
      overdueBit = `The map check is scheduled for ${formatMonthDay(due)}.`;
    }
    return `Recheck the ${lead.storeName} map today. Map health is ${map} against a 0.70 minimum. ${overdueBit} Confirm the layout and renovation setting with the store.`
      .replace(/\s+/g, ' ')
      .trim();
  }

  if (role === 'ops' && lead.kind === 'weekly_watch') {
    return lead.summary;
  }

  if (role === 'mobile' && lead.kind === 'release_review') {
    const newVer = lead.evidence.counts.new_version;
    const priorVer = lead.evidence.counts.prior_version;
    const windowStart = lead.evidence.counts.window_start;
    const windowEnd = lead.evidence.counts.window_end;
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
    const verLabel =
      typeof newVer === 'string' && newVer.length > 0 ? ` ${newVer}` : '';
    const versus =
      typeof priorVer === 'string' && priorVer.length > 0
        ? priorVer
        : 'the prior build';
    const windowBit =
      typeof windowStart === 'string' && typeof windowEnd === 'string'
        ? (() => {
            const a = formatMonthDay(windowStart);
            const b = formatMonthDay(windowEnd);
            const sameMonth = a.split(' ')[0] === b.split(' ')[0];
            return ` over ${a}–${sameMonth ? b.split(' ')[1] : b}`;
          })()
        : '';
    if (lead.urgency === 'watch') {
      return `Watch ${lead.appName ?? 'app'} ${lead.platform ?? ''}${verLabel}. Positioning ${formatRatePct(cur)} versus ${formatRatePct(base)} on ${versus} with a still-building sample. Keep the counts visible before treating this as a confirmed review.`;
    }
    return `Ask the release owner to hold the ${lead.appName ?? 'app'} ${lead.platform ?? 'Android'}${verLabel} rollout at its current level. Positioning fell from ${formatRatePct(base)} on ${versus} to ${formatRatePct(cur)} on ${typeof newVer === 'string' ? newVer : 'the new build'}${windowBit}. Background and reopen the app on both builds to check whether the sensors restart.`;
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
  const streakWatches = detectMapStreakWatches(pack);
  const mergedWatches = mergeStoreSignalWatches(
    filterIssuesByCustomer([...watches, ...blueWatches, ...streakWatches], customerScope),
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
  let sessionPerformance = buildSessionPerformancePanel(pack, role, customerScope);
  const openActions = allWithWalk.filter((i) => i.urgency === 'action');
  const leadSp = sessionPerformance.items[0];
  if (
    leadSp &&
    (leadSp.severity === 'ok' || leadSp.severity === 'low_volume') &&
    openActions.length > 0
  ) {
    sessionPerformance = {
      ...sessionPerformance,
      aggregateNote: `Overall performance stayed within the alert threshold. ${openActions.length} issue${openActions.length === 1 ? '' : 's'} still need${openActions.length === 1 ? 's' : ''} attention.`,
    };
  }

  let weekendSummary = buildWeekendSummary(pack, role, customerScope);
  if (weekendSummary && isHq) {
    weekendSummary = {
      ...weekendSummary,
      highlights: weekendSummary.highlights
        .filter((h) => h.kind === 'unresolved' || h.kind === 'new' || h.kind === 'deteriorated')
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

  // Hollis SDK peer insight is shown once under the Kaasberg Mobile priority (All customers).
  const controls =
    role === 'mobile' && !customerScope
      ? ([buildHollisSdkControl(pack)].filter(Boolean) as MorningSnapshot['controls'])
      : [];
  const rolloutStatuses = role === 'mobile' ? classifyRolloutOutcomes(pack) : [];
  let sdkHealth =
    role === 'mobile' ? buildSdkHealthPanel(pack) : null;
  if (role === 'mobile' && sdkHealth && customerScope) {
    const allPack = scopePack(filtered, null);
    sdkHealth = annotateSdkHealthPeersHidden(sdkHealth, buildSdkHealthPanel(allPack));
  }

  const primary = withWalk[0];
  const adoptionShareLine =
    role === 'mobile' && primary?.kind === 'release_review'
      ? newBuildShareLine(pack, primary)
      : null;
  const decision = decisionLineFor(role, primary, {
    rolloutStatuses,
    allIssues: allWithWalk,
    customerScope,
    morning,
    lastCompleteDay: pack.lastCompleteDay,
    adoptionShareLine,
  });
  const briefing = decision;
  const also = isHq
    ? null
    : secondaryTeamCue(role, allWithWalk, decision, primary);

  // Daily all-version impact stays under evidence / disclosure — not the release decision line.
  // HQ openings stay plain-language; session counts belong in evidence only.
  const leadImpactSentence =
    isHq || (role === 'mobile' && primary?.kind === 'release_review')
      ? null
      : primary?.evidence.sessionPerformance?.impactSentence ??
        (role === 'mobile'
          ? sessionPerformance.items.find(
              (i) => i.severity === 'investigate' || i.severity === 'watch',
            )?.block.impactSentence ?? null
          : null);

  const peerControl =
    role === 'mobile' && !customerScope ? buildHollisSdkControl(pack) : null;
  const peerSdkInsight = peerControl
    ? `${peerControl.title}. ${peerControl.detail}`
    : null;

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
    controls,
    secondaryTeamLine: also?.line ?? null,
    secondaryIssueId: also?.issueId ?? null,
    rolloutStatuses,
    sessionPerformance,
    leadImpactSentence,
    sdkHealth,
    peerSdkInsight,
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
