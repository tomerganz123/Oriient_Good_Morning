import { addDays } from './calendar';
import type {
  IssueContextLabel,
  IssueRecord,
  IssueSeverityLabel,
} from './types';

export function severityLabelFor(issue: IssueRecord): IssueSeverityLabel {
  if (issue.urgency === 'action') return 'Act today';
  if (issue.urgency === 'watch') return 'Watch';
  return 'Information';
}

/** Stable key for replay comparison across mornings. */
export function incidentStableKey(issue: IssueRecord): string {
  if (issue.kind === 'release_review') {
    const ver =
      typeof issue.evidence.counts.new_version === 'string'
        ? issue.evidence.counts.new_version
        : '';
    return `release:${issue.customer}|${issue.bundleId ?? ''}|${issue.platform ?? ''}|${ver}`;
  }
  if (issue.storeId) return `${issue.kind}:${issue.storeId}`;
  return issue.id;
}

export function contextLabelFor(
  issue: IssueRecord,
  priorIssues: IssueRecord[],
): IssueContextLabel {
  const key = incidentStableKey(issue);
  const prior = priorIssues.find((p) => incidentStableKey(p) === key);
  if (!prior) return 'New today';
  if (prior.urgency === 'watch' && issue.urgency === 'action') return 'New today';
  return 'Ongoing';
}

export function annotateIssueStatus(
  issues: IssueRecord[],
  priorIssues: IssueRecord[],
): IssueRecord[] {
  return issues.map((issue) => ({
    ...issue,
    severityLabel: severityLabelFor(issue),
    contextLabel: contextLabelFor(issue, priorIssues),
  }));
}

export function previousMorning(morning: string): string {
  return addDays(morning, -1);
}
