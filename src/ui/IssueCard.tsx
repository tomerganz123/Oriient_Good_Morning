import type { IssueRecord, SummaryDraft } from './types';

export function IssueCard({
  issue,
  draft,
  primary,
  hideDuplicateActions,
  onEvidence,
  onHandoff,
}: {
  issue: IssueRecord;
  draft?: SummaryDraft;
  primary?: boolean;
  hideDuplicateActions?: boolean;
  onEvidence: () => void;
  onHandoff: () => void;
}) {
  // On secondary release cards, summary already carries the build comparison — skip walkBits.
  const walkBits =
    !primary && issue.kind === 'release_review'
      ? null
      : issue.evidence.walkMetrics
          ?.filter((m) => m.visibility === 'primary' || m.visibility === 'supporting')
          .slice(0, 2)
          .map((m) => `${m.label} ${m.delta}`)
          .join(' · ');

  const secondarySummary =
    issue.kind === 'release_review'
      ? issue.summary.replace(/\s*≥100 m[^.]*\./i, '.').replace(/\s{2,}/g, ' ').trim()
      : issue.summary;

  return (
    <article className={`issue-card ${primary ? '' : 'is-secondary'}`}>
      <div className="issue-card__meta">
        <span className={`badge urgency-${issue.urgency}`}>
          {issue.severityLabel ?? (issue.urgency === 'action' ? 'Act today' : 'Watch')}
        </span>
        {issue.contextLabel && (
          <span className={`badge badge-context`}>{issue.contextLabel}</span>
        )}
        <span className={`badge owner-${issue.owner}`}>Owned by {issue.owner}</span>
        <span className="badge">{issue.customer}</span>
      </div>
      <h3>{issue.headline}</h3>
      {!primary && <p>{secondarySummary}</p>}
      {issue.evidence.comparisonLabel && !primary && issue.kind !== 'release_review' && (
        <p className="freshness" style={{ marginTop: '0.5rem' }}>
          {issue.evidence.comparisonLabel}
        </p>
      )}
      {walkBits && (
        <p className="freshness" style={{ marginTop: '0.35rem' }}>
          {walkBits}
        </p>
      )}
      {draft && !hideDuplicateActions && (
        <p className="freshness" style={{ marginTop: '0.35rem' }}>
          {draft.path === 'ai_assisted' ? 'AI-assisted draft' : 'Standard summary'} ready
        </p>
      )}
      {!hideDuplicateActions && (
        <div className="issue-actions">
          <button type="button" className="btn btn-primary" onClick={onEvidence}>
            Review evidence
          </button>
          <button type="button" className="btn btn-secondary" onClick={onHandoff}>
            Draft message
          </button>
        </div>
      )}
    </article>
  );
}
