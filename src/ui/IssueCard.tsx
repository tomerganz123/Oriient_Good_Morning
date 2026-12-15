import type { IssueRecord, SummaryDraft } from './types';

/** Compact release card line from structured walk deltas — never period-trim prose. */
export function compactReleaseComparison(issue: IssueRecord): string | null {
  if (issue.kind !== 'release_review') return null;
  const rows = issue.evidence.walkMetrics?.filter(
    (m) => m.id === 'overall' || m.id === 'walk100',
  );
  if (rows && rows.length > 0) {
    return rows.map((m) => `${m.label} ${m.delta}`).join(' · ');
  }
  return null;
}

export function IssueCard({
  issue,
  draft,
  primary,
  isHq,
  hideDuplicateActions,
  onEvidence,
  onHandoff,
}: {
  issue: IssueRecord;
  draft?: SummaryDraft;
  primary?: boolean;
  isHq?: boolean;
  hideDuplicateActions?: boolean;
  onEvidence: () => void;
  onHandoff: () => void;
}) {
  const releaseCompact = compactReleaseComparison(issue);
  const timeline = issue.evidence.timeline ?? [];
  const firstSentence = primary ? issue.summary.split(/(?<=\.)\s+/)[0] ?? issue.summary : null;
  const actionSentence =
    primary && issue.evidence.nextCheck ? issue.evidence.nextCheck : null;

  const walkBits =
    isHq || (!primary && issue.kind === 'release_review')
      ? null
      : issue.evidence.walkMetrics
          ?.filter((m) => m.visibility === 'primary' || m.visibility === 'supporting')
          .slice(0, 2)
          .map((m) => `${m.label} ${m.delta}`)
          .join(' · ');

  const secondaryBody =
    !primary && issue.kind === 'release_review'
      ? releaseCompact || issue.summary
      : !primary
        ? issue.summary
        : null;

  const draftLabel =
    draft?.path === 'ai_assisted'
      ? 'AI-assisted draft'
      : draft?.path === 'standard'
        ? 'Standard summary'
        : 'Suggested message';

  return (
    <article className={`issue-card ${primary ? '' : 'is-secondary'}`}>
      <div className="issue-card__meta">
        <span className={`badge urgency-${issue.urgency}`}>
          {issue.severityLabel ?? (issue.urgency === 'action' ? 'Act today' : 'Watch')}
        </span>
        {issue.contextLabel && (
          <span className={`badge badge-context`}>{issue.contextLabel}</span>
        )}
        {!isHq && (
          <span className={`badge owner-${issue.owner}`}>Owned by {issue.owner}</span>
        )}
        <span className="badge">{issue.customer}</span>
      </div>
      <h3>{issue.headline}</h3>
      {primary && firstSentence && <p>{firstSentence}</p>}
      {primary && actionSentence && actionSentence !== firstSentence && (
        <p className="freshness" style={{ marginTop: '0.35rem' }}>
          {actionSentence}
        </p>
      )}
      {primary && timeline.length > 0 && (
        <details className="details" style={{ marginTop: '0.5rem' }}>
          <summary>Timeline</summary>
          <ol className="timeline-list">
            {timeline
              .slice()
              .sort((a, b) => a.date.localeCompare(b.date))
              .map((t) => (
                <li key={`${t.date}-${t.label}`}>
                  <strong>{t.date}</strong> — {t.label}
                </li>
              ))}
          </ol>
        </details>
      )}
      {secondaryBody && <p>{secondaryBody}</p>}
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
        <p
          className="freshness"
          style={{ marginTop: '0.35rem' }}
          title={
            draft.path === 'ai_assisted'
              ? 'Wording assembled from curated AI fact selection against the evidence packet.'
              : 'Template summary built from the issue fields without AI rephrasing.'
          }
        >
          {draftLabel} ready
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
