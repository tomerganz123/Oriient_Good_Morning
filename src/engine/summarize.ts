import { createHash } from 'node:crypto';
import { formatPp, formatRatePct } from './rates';
import type {
  FactPacket,
  IssueRecord,
  RoleId,
  SummaryDraft,
  WeekendSummary,
} from './types';

function hashPacket(payload: unknown): string {
  return createHash('sha256').update(JSON.stringify(payload)).digest('hex').slice(0, 16);
}

export function buildFactPacket(
  issue: IssueRecord,
  role: RoleId,
  customerScope: string | null,
  morning: string,
  weekend: WeekendSummary | null,
): FactPacket {
  const facts = issue.evidence.labels.map((text, i) => ({
    id: `f${i + 1}`,
    text,
  }));

  if (issue.evidence.assessment) {
    facts.push({
      id: `f${facts.length + 1}`,
      text: `Assessment: ${issue.evidence.assessment.label}. ${issue.evidence.assessment.summary}`,
    });
  }

  const baselines = [
    {
      id: 'b1',
      label: issue.evidence.comparisonLabel ?? 'baseline',
      value: String(issue.evidence.counts.prior_sessions ?? issue.evidence.counts.old_sessions ?? 'n/a'),
    },
  ];
  if (issue.kind === 'release_review' && issue.evidence.assessment?.expectedOverall != null) {
    baselines.push({
      id: 'b2',
      label: 'mix-adjusted expected positioning',
      value: formatRatePct(issue.evidence.assessment.expectedOverall),
    });
  }

  const comparisonPeriods = [
    {
      id: 'c1',
      label: issue.evidence.comparisonLabel ?? 'comparison',
    },
  ];
  const sampleSizes = [
    {
      id: 's1',
      label: 'current sessions',
      value: String(issue.evidence.counts.sessions ?? issue.evidence.counts.new_sessions ?? 'n/a'),
    },
    {
      id: 's2',
      label: 'baseline sessions',
      value: String(
        issue.evidence.counts.prior_sessions ?? issue.evidence.counts.old_sessions ?? 'n/a',
      ),
    },
  ];

  const calendarContext = weekend
    ? `Monday morning ${morning}; weekend ${weekend.saturday}–${weekend.sunday}; latest daily snapshot ${weekend.sunday}.`
    : `Morning ${morning}. Issue kind ${issue.kind}: use store/map language for store_health and build-associated language for release_review.`;

  const nextChecks = [{ id: 'n1', text: issue.evidence.nextCheck }];
  const limitations = issue.evidence.uncertainty;

  const body = {
    issueId: issue.id,
    role,
    customerScope,
    morning,
    issueKind: issue.kind,
    facts,
    baselines,
    comparisonPeriods,
    sampleSizes,
    calendarContext,
    nextChecks,
    limitations,
  };

  return {
    issueId: issue.id,
    role,
    customerScope,
    morning,
    facts,
    baselines,
    comparisonPeriods,
    sampleSizes,
    calendarContext,
    nextChecks,
    limitations,
    unusualOptions: ['unusual', 'expected', 'insufficient'],
    packetHash: hashPacket(body),
  };
}

function storeNarrative(issue: IssueRecord): string {
  const a = issue.evidence.assessment;
  const pos = `${formatRatePct(
    typeof issue.evidence.counts.positioned === 'number' &&
      typeof issue.evidence.counts.sessions === 'number' &&
      issue.evidence.counts.sessions > 0
      ? issue.evidence.counts.positioned / issue.evidence.counts.sessions
      : null,
  )}`;
  const prior = `${formatRatePct(
    typeof issue.evidence.counts.prior_positioned === 'number' &&
      typeof issue.evidence.counts.prior_sessions === 'number' &&
      issue.evidence.counts.prior_sessions > 0
      ? issue.evidence.counts.prior_positioned / issue.evidence.counts.prior_sessions
      : null,
  )}`;
  const blueCur = issue.evidence.counts.blue_dot_current;
  const blueBase = issue.evidence.counts.blue_dot_baseline;
  const blue =
    typeof blueCur === 'number' &&
    Number.isFinite(blueCur) &&
    typeof blueBase === 'number' &&
    Number.isFinite(blueBase)
      ? `In a typical session, the blue dot was reliable for ${formatRatePct(blueCur)}, compared with ${formatRatePct(blueBase)} a week earlier.`
      : null;
  const recheckStatus = String(issue.evidence.counts.recheck_status ?? '');
  const recheckWords =
    recheckStatus === 'planned'
      ? 'scheduled'
      : recheckStatus === 'due_today'
        ? 'due today'
        : recheckStatus === 'overdue'
          ? 'overdue'
          : recheckStatus.replace(/_/g, ' ');
  // Single opening — do not repeat the headline.
  return [
    `Positioning moved from ${prior} to ${pos} ${issue.evidence.comparisonLabel ?? ''}.`.trim(),
    issue.evidence.counts.recheck_due
      ? `The ${issue.evidence.counts.recheck_due} map check is ${recheckWords}.`
      : '',
    blue,
    a?.summary ?? '',
    `Next: ${issue.evidence.nextCheck}`,
  ]
    .filter(Boolean)
    .join(' ');
}

function releaseNarrative(issue: IssueRecord, role: RoleId): string {
  const a = issue.evidence.assessment;
  const cur =
    typeof issue.evidence.counts.new_positioned === 'number' &&
    typeof issue.evidence.counts.new_sessions === 'number'
      ? issue.evidence.counts.new_positioned / issue.evidence.counts.new_sessions
      : null;
  const base =
    typeof issue.evidence.counts.old_positioned === 'number' &&
    typeof issue.evidence.counts.old_sessions === 'number'
      ? issue.evidence.counts.old_positioned / issue.evidence.counts.old_sessions
      : null;

  if (role === 'hollis_hq' || role === 'kaasberg_hq') {
    return [
      `Fewer shoppers found a reliable location on ${issue.platform ?? 'the latest app update'}.`,
      `Positioning ${formatRatePct(cur)} vs ${formatRatePct(base)} on the previous build.`,
      `Ask your mobile lead to review the latest update before expanding it.`,
    ].join(' ');
  }

  const walkRow = issue.evidence.walkMetrics?.find((w) => w.id === 'walk100');
  if (issue.urgency === 'watch') {
    const ns = issue.evidence.counts.new_sessions;
    const np = issue.evidence.counts.new_positioned;
    const os = issue.evidence.counts.old_sessions;
    const op = issue.evidence.counts.old_positioned;
    const sample =
      typeof np === 'number' &&
      typeof ns === 'number' &&
      typeof op === 'number' &&
      typeof os === 'number'
        ? `${np}/${ns} vs ${op}/${os}`
        : null;
    return [
      `Preliminary watch: positioning moved from ${formatRatePct(base)} to ${formatRatePct(cur)}${sample ? ` (${sample})` : ''}.`,
      'The sample is still building — this is not a confirmed release review.',
      `Next: ${issue.evidence.nextCheck}`,
    ]
      .filter(Boolean)
      .join(' ');
  }
  const parts = [
    `Positioning success declined from ${formatRatePct(base)} to ${formatRatePct(cur)}.`,
    walkRow
      ? `The decline persists among sessions walking at least 100 meters (${walkRow.baseline} → ${walkRow.current}).`
      : '',
    a?.mixExplainedPp != null && a.residualPp != null
      ? `Walk-length mix explains about ${formatPp(a.mixExplainedPp)}; residual ${formatPp(a.residualPp)} vs mix-adjusted ${formatRatePct(a.expectedOverall)}. Behavior is associated with this build; root cause is unconfirmed.`
      : a?.summary ?? '',
    `Recommended action: ${issue.evidence.nextCheck}`,
  ];
  return parts.filter(Boolean).join(' ');
}

export function deterministicDraft(
  issue: IssueRecord,
  packet: FactPacket,
  unusual: 'unusual' | 'expected' | 'insufficient' = 'unusual',
  role: RoleId = packet.role,
): SummaryDraft {
  const factIds = packet.facts.slice(0, 4).map((f) => f.id);
  const body =
    issue.kind === 'store_health'
      ? storeNarrative(issue)
      : issue.kind === 'release_review'
        ? releaseNarrative(issue, role)
        : `${packet.facts
            .slice(0, 3)
            .map((f) => f.text)
            .join(' ')} Next: ${issue.evidence.nextCheck}`;

  return {
    path: 'standard',
    headline: issue.headline,
    body,
    unusualLabel: unusual,
    factIds,
    nextCheckId: 'n1',
    caveat: packet.limitations[0] ?? 'Review evidence before acting.',
  };
}

export interface AiSelection {
  headlineTemplateId: string;
  factIds: string[];
  nextCheckId: string;
  unusual: 'unusual' | 'expected' | 'insufficient';
  caveatId?: string;
  packetHash: string;
}

export function applyAiSelection(
  issue: IssueRecord,
  packet: FactPacket,
  selection: AiSelection | null,
): SummaryDraft {
  if (!selection) return deterministicDraft(issue, packet);

  const factIdsOk = selection.factIds.every((id) => packet.facts.some((f) => f.id === id));
  const nextOk = packet.nextChecks.some((n) => n.id === selection.nextCheckId);
  const unusualOk = packet.unusualOptions.includes(selection.unusual);
  const hashOk = selection.packetHash === packet.packetHash;

  if (!factIdsOk || !nextOk || !unusualOk || !hashOk || selection.factIds.length === 0) {
    return deterministicDraft(issue, packet, 'insufficient');
  }

  const draft = deterministicDraft(issue, packet, selection.unusual);
  return {
    ...draft,
    path: 'ai_assisted',
    factIds: selection.factIds,
    nextCheckId: selection.nextCheckId,
  };
}

export function curatedAiSelections(
  packets: Record<string, FactPacket>,
  issues: IssueRecord[],
): Record<string, AiSelection> {
  const out: Record<string, AiSelection> = {};
  for (const [issueId, packet] of Object.entries(packets)) {
    const issue = issues.find((i) => i.id === issueId);
    const unusual: AiSelection['unusual'] =
      issue?.kind === 'store_health'
        ? 'unusual'
        : issue?.evidence.assessment?.interpretation === 'investigate_usage'
          ? 'expected'
          : 'unusual';
    out[issueId] = {
      headlineTemplateId: issue?.kind === 'store_health' ? 'store_map' : 'release_build',
      factIds: packet.facts.slice(0, 4).map((f) => f.id),
      nextCheckId: 'n1',
      unusual,
      packetHash: packet.packetHash,
    };
  }
  return out;
}

export function negativeAiSample(): AiSelection {
  return {
    headlineTemplateId: 'bad',
    factIds: ['invented'],
    nextCheckId: 'rollback_all',
    unusual: 'unusual',
    packetHash: 'stale',
  };
}
