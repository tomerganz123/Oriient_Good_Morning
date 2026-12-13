import type { IssueRecord, SummaryDraft } from './types';

export function IssueCard({
  issue,
  draft,
  primary,
  onEvidence,
  onHandoff,
}: {
  issue: IssueRecord;
  draft?: SummaryDraft;
  primary?: boolean;
  onEvidence: () => void;
  onHandoff: () => void;
}) {
  return (
    <article className={`issue-card ${primary ? '' : 'is-secondary'}`}>
      <div className="issue-card__meta">
        <span className={`badge urgency-${issue.urgency}`}>{issue.urgency}</span>
        <span className={`badge owner-${issue.owner}`}>Owned by {issue.owner}</span>
        <span className="badge">{issue.customer}</span>
      </div>
      <h3>{issue.headline}</h3>
      <p>{issue.summary}</p>
      {issue.evidence.comparisonLabel && (
        <p className="freshness" style={{ marginTop: '0.5rem' }}>
          {issue.evidence.comparisonLabel}
        </p>
      )}
      {issue.evidence.assessment && (
        <p className="freshness" style={{ marginTop: '0.4rem' }}>
          {issue.evidence.assessment.label}
          {issue.evidence.walkMetrics
            ?.filter((m) => m.visibility === 'primary' || m.visibility === 'supporting')
            .slice(0, 3)
            .map((m) => ` · ${m.label} ${m.delta}`)
            .join('') ?? ''}
        </p>
      )}
      {draft && (
        <p className="freshness" style={{ marginTop: '0.35rem' }}>
          {draft.path === 'ai_assisted' ? 'AI-assisted draft' : 'Standard summary'} ready
        </p>
      )}
      <div className="issue-actions">
        <button type="button" className="btn btn-primary" onClick={onEvidence}>
          Review evidence
        </button>
        <button type="button" className="btn btn-secondary" onClick={onHandoff}>
          Copy handoff
        </button>
      </div>
    </article>
  );
}
