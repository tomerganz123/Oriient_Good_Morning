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
  if (issue.evidence.assessment?.expectedOverall != null) {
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
    : `Morning ${morning}; comparisons use same-weekday baselines unless release concurrent. Distinguish usage mix from technical performance using ≥100 m rates and mix adjustment.`;

  const nextChecks = [{ id: 'n1', text: issue.evidence.nextCheck }];
  const limitations = issue.evidence.uncertainty;

  const body = {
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
  };

  return {
    ...body,
    unusualOptions: ['unusual', 'expected', 'insufficient'],
    packetHash: hashPacket(body),
  };
}

function technicalNarrative(issue: IssueRecord): string | null {
  const a = issue.evidence.assessment;
  if (!a) return null;

  const overall = issue.evidence.counts;
  const parts: string[] = [];

  if (typeof overall.gap_pp === 'number' || typeof overall.new_sessions === 'number') {
    const cur = formatRatePct(
      typeof overall.new_positioned === 'number' && typeof overall.new_sessions === 'number'
        ? overall.new_positioned / overall.new_sessions
        : null,
    );
    const base = formatRatePct(
      typeof overall.old_positioned === 'number' && typeof overall.old_sessions === 'number'
        ? overall.old_positioned / overall.old_sessions
        : null,
    );
    if (cur !== 'n/a' && base !== 'n/a') {
      parts.push(`Positioning success moved from ${base} to ${cur}.`);
    }
  }

  const walkRow = issue.evidence.walkMetrics?.find((w) => w.id === 'walk100');
  if (walkRow) {
    parts.push(
      `The decline persists among sessions walking at least 100 meters (${walkRow.baseline} → ${walkRow.current}, ${walkRow.delta}).`,
    );
  }

  const dur = issue.evidence.walkMetrics?.find((w) => w.id === 'duration');
  if (dur && dur.delta !== 'n/a') {
    parts.push(`Session duration changed ${dur.delta}.`);
  }

  if (a.mixExplainedPp !== null && a.residualPp !== null) {
    parts.push(
      `Assessment: Changes in walking-distance distribution explain about ${formatPp(a.mixExplainedPp)} of the overall decline under a mix-held calculation (expected ${formatRatePct(a.expectedOverall)}). Residual ${formatPp(a.residualPp)} points to a release-related technical issue rather than usage mix alone.`,
    );
  } else {
    parts.push(`Assessment: ${a.summary}`);
  }

  parts.push(`Recommended action: ${issue.evidence.nextCheck}`);
  return parts.join(' ');
}

export function deterministicDraft(
  issue: IssueRecord,
  packet: FactPacket,
  unusual: 'unusual' | 'expected' | 'insufficient' = 'unusual',
): SummaryDraft {
  const narrative = technicalNarrative(issue);
  const factIds = packet.facts.slice(0, 4).map((f) => f.id);

  if (narrative) {
    return {
      path: 'standard',
      headline: issue.headline,
      body: narrative,
      unusualLabel: unusual,
      factIds,
      nextCheckId: 'n1',
      caveat: packet.limitations[0] ?? 'Review evidence before acting.',
    };
  }

  const bodyParts = packet.facts.slice(0, 3).map((f) => f.text);
  const unusualText =
    unusual === 'expected'
      ? 'Relative to the same-weekday baseline this looks consistent with expected usage.'
      : unusual === 'insufficient'
        ? 'Sample sizes are insufficient for a firm unusual/expected call.'
        : 'Relative to the calculated baseline this change looks unusual and warrants review.';

  return {
    path: 'standard',
    headline: issue.headline,
    body: `${bodyParts.join(' ')} ${unusualText} Next: ${issue.evidence.nextCheck}`,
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

/** Validate a constrained AI selection against the packet; fall back if invalid. */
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

  const narrative = technicalNarrative(issue);
  const next =
    packet.nextChecks.find((n) => n.id === selection.nextCheckId)?.text ??
    issue.evidence.nextCheck;

  if (narrative) {
    return {
      path: 'ai_assisted',
      headline: issue.headline,
      body: narrative,
      unusualLabel: selection.unusual,
      factIds: selection.factIds,
      nextCheckId: selection.nextCheckId,
      caveat: packet.limitations[0] ?? 'Human review required before communicating.',
    };
  }

  const facts = selection.factIds
    .map((id) => packet.facts.find((f) => f.id === id)?.text)
    .filter(Boolean);

  const unusualText =
    selection.unusual === 'expected'
      ? 'This appears consistent with expected calendar or usage behavior.'
      : selection.unusual === 'insufficient'
        ? 'Evidence is insufficient to judge unusual vs expected.'
        : 'This appears unusual relative to the provided baseline after separating usage mix from technical performance.';

  return {
    path: 'ai_assisted',
    headline: issue.headline,
    body: `${facts.join(' ')} ${unusualText} Next: ${next}`,
    unusualLabel: selection.unusual,
    factIds: selection.factIds,
    nextCheckId: selection.nextCheckId,
    caveat: packet.limitations[0] ?? 'Human review required before communicating.',
  };
}

/** Build-time curated selections grounded in packets (no runtime model). */
export function curatedAiSelections(
  packets: Record<string, FactPacket>,
  issues: IssueRecord[],
): Record<string, AiSelection> {
  const out: Record<string, AiSelection> = {};
  for (const [issueId, packet] of Object.entries(packets)) {
    const issue = issues.find((i) => i.id === issueId);
    const interp = issue?.evidence.assessment?.interpretation;
    const unusual: AiSelection['unusual'] =
      interp === 'investigate_usage' || interp === 'normal' || interp === 'engagement_or_termination'
        ? 'expected'
        : interp === 'insufficient_evidence'
          ? 'insufficient'
          : 'unusual';
    out[issueId] = {
      headlineTemplateId: 'behavior_vs_technical',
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
