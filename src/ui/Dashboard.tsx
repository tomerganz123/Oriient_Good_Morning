import { useState } from 'react';
import type { IssueRecord, MorningSnapshot } from './types';
import { KpiRow } from './KpiRow';
import { WeekendPanel } from './WeekendPanel';
import { IssueCard } from './IssueCard';
import { EvidencePanel } from './EvidencePanel';
import { HandoffModal } from './HandoffModal';

export function Dashboard({
  snapshot,
  mornings,
  defaultMorning,
  morning,
  onMorningChange,
  identityLabel,
}: {
  snapshot: MorningSnapshot;
  mornings: string[];
  defaultMorning: string;
  morning: string;
  onMorningChange: (m: string) => void;
  identityLabel: string;
}) {
  const [evidenceIssue, setEvidenceIssue] = useState<IssueRecord | null>(null);
  const [handoffIssue, setHandoffIssue] = useState<IssueRecord | null>(null);
  const [showHistory, setShowHistory] = useState(false);

  const primary = snapshot.issues[0];
  const secondary = snapshot.issues.slice(1);

  return (
    <>
      <header className="hero">
        <p className="freshness">
          {identityLabel} · Morning {snapshot.morning} · Data through{' '}
          {snapshot.lastCompleteDay ?? 'n/a'}
          {snapshot.customerScope ? ` · ${snapshot.customerScope} only` : ''}
        </p>
        <h1 className="brand">Good Morning</h1>
        <p className="briefing">{snapshot.briefing}</p>
        <p className="freshness" style={{ maxWidth: '40rem' }}>
          {snapshot.principle}
        </p>
      </header>

      <KpiRow kpis={snapshot.kpis} />

      {snapshot.weekendSummary && <WeekendPanel weekend={snapshot.weekendSummary} />}

      <div className="section-head">
        <h2>What needs attention</h2>
        <div className="issue-actions">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => setShowHistory((v) => !v)}
          >
            Review history
          </button>
          {morning !== defaultMorning && (
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => onMorningChange(defaultMorning)}
            >
              Return to today
            </button>
          )}
        </div>
      </div>

      {showHistory && (
        <div className="demo-bar__choices" style={{ marginBottom: '1rem' }}>
          {mornings.map((m) => (
            <button
              key={m}
              type="button"
              className={`chip ${m === morning ? 'is-active' : ''}`}
              onClick={() => {
                onMorningChange(m);
                setEvidenceIssue(null);
                setHandoffIssue(null);
              }}
            >
              {m}
            </button>
          ))}
        </div>
      )}

      {primary ? (
        <IssueCard
          issue={primary}
          draft={snapshot.drafts[primary.id]}
          primary
          onEvidence={() => setEvidenceIssue(primary)}
          onHandoff={() => setHandoffIssue(primary)}
        />
      ) : (
        <p className="freshness">No ranked issues for this scope and morning.</p>
      )}

      {secondary.map((issue) => (
        <IssueCard
          key={issue.id}
          issue={issue}
          draft={snapshot.drafts[issue.id]}
          onEvidence={() => setEvidenceIssue(issue)}
          onHandoff={() => setHandoffIssue(issue)}
        />
      ))}

      {snapshot.overflowCount > 0 && (
        <p className="overflow">+{snapshot.overflowCount} more outside the top three</p>
      )}

      {evidenceIssue && (
        <EvidencePanel issue={evidenceIssue} onClose={() => setEvidenceIssue(null)} />
      )}
      {handoffIssue && snapshot.drafts[handoffIssue.id] && (
        <HandoffModal
          issue={handoffIssue}
          draft={snapshot.drafts[handoffIssue.id]}
          onClose={() => setHandoffIssue(null)}
        />
      )}
    </>
  );
}
