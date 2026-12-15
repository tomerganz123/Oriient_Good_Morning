import { useState } from 'react';
import type { IssueRecord, MorningSnapshot } from './types';
import { KpiRow } from './KpiRow';
import { IssueCard } from './IssueCard';
import { EvidencePanel } from './EvidencePanel';
import { HandoffModal } from './HandoffModal';
import { SessionPerformanceDisclosure } from './SessionPerformance';
import { SdkHealthPanelView } from './SdkHealthPanel';

export function Dashboard({
  snapshot,
  mornings,
  defaultMorning,
  morning,
  onMorningChange,
  identityLabel,
  customers,
  customerFilter,
  onCustomerFilterChange,
}: {
  snapshot: MorningSnapshot;
  mornings: string[];
  defaultMorning: string;
  morning: string;
  onMorningChange: (m: string) => void;
  identityLabel: string;
  customers: string[];
  customerFilter: string | null;
  onCustomerFilterChange: (customer: string | null) => void;
}) {
  const [evidenceIssue, setEvidenceIssue] = useState<IssueRecord | null>(null);
  const [handoffIssue, setHandoffIssue] = useState<IssueRecord | null>(null);
  const [showHistory, setShowHistory] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const [showWeekend, setShowWeekend] = useState(false);
  const [showMethod, setShowMethod] = useState(false);

  const visibleIssues = showAll ? snapshot.allIssues : snapshot.issues;
  const primary = visibleIssues[0];
  const rest = visibleIssues.slice(1);
  const isHq = snapshot.role === 'hollis_hq' || snapshot.role === 'kaasberg_hq';
  const showCustomerFilter =
    !isHq && customers.length > 0 && (snapshot.role === 'ops' || snapshot.role === 'mobile');

  return (
    <>
      <header className="hero hero-compact">
        <p className="freshness">
          {identityLabel} · {snapshot.morning} · through {snapshot.lastCompleteDay ?? 'n/a'}
          {snapshot.customerScope ? ` · ${snapshot.customerScope}` : ' · All customers'}
        </p>
        {showCustomerFilter && (
          <div className="scope-row" role="group" aria-label="Customer scope">
            <span className="scope-row__label">Customer</span>
            <div className="demo-bar__choices">
              <button
                type="button"
                className={`chip ${customerFilter === null ? 'is-active' : ''}`}
                onClick={() => {
                  onCustomerFilterChange(null);
                  setEvidenceIssue(null);
                  setHandoffIssue(null);
                  setShowAll(false);
                }}
              >
                All customers
              </button>
              {customers.map((c) => (
                <button
                  key={c}
                  type="button"
                  className={`chip ${customerFilter === c ? 'is-active' : ''}`}
                  onClick={() => {
                    onCustomerFilterChange(c);
                    setEvidenceIssue(null);
                    setHandoffIssue(null);
                    setShowAll(false);
                  }}
                >
                  {c}
                </button>
              ))}
            </div>
          </div>
        )}
        <p className="briefing decision">{snapshot.decisionLine}</p>
        {snapshot.leadImpactSentence && (
          <p className="briefing sp-impact">{snapshot.leadImpactSentence}</p>
        )}
        {snapshot.secondaryTeamLine && (
          <p className="freshness" style={{ marginTop: '0.5rem' }}>
            {snapshot.secondaryIssueId ? (
              <button
                type="button"
                className="linkish"
                onClick={() => {
                  const target =
                    snapshot.allIssues.find((i) => i.id === snapshot.secondaryIssueId) ??
                    snapshot.issues.find((i) => i.id === snapshot.secondaryIssueId) ??
                    null;
                  if (target) setEvidenceIssue(target);
                }}
              >
                {snapshot.secondaryTeamLine}
              </button>
            ) : (
              snapshot.secondaryTeamLine
            )}
          </p>
        )}
      </header>

      <KpiRow kpis={snapshot.kpis} />

      {snapshot.sessionPerformance && snapshot.sessionPerformance.items.length > 0 && (
        <SessionPerformanceDisclosure
          key={`${snapshot.role}-${snapshot.morning}-${snapshot.customerScope ?? 'all'}`}
          items={snapshot.sessionPerformance.items}
          methodology={snapshot.sessionPerformance.methodology}
          defaultScopeId={snapshot.sessionPerformance.defaultScopeId}
          aggregateNote={snapshot.sessionPerformance.aggregateNote}
        />
      )}

      {snapshot.weekendOneLiner && (
        <details
          className="details weekend-disclosure"
          open={showWeekend}
          onToggle={(e) => setShowWeekend((e.target as HTMLDetailsElement).open)}
        >
          <summary>Weekend recap</summary>
          <p>{snapshot.weekendOneLiner}</p>
          {snapshot.weekendSummary && !isHq && (
            <ul className="highlight-list">
              {snapshot.weekendSummary.highlights.slice(0, 5).map((h, i) => (
                <li key={`${h.kind}-${i}`}>
                  <strong style={{ textTransform: 'capitalize' }}>{h.kind}</strong> — {h.title}.{' '}
                  {h.detail}
                </li>
              ))}
            </ul>
          )}
        </details>
      )}

      <div className="section-head">
        <h2>Priority</h2>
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
                setShowAll(false);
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
          isHq={isHq}
          onEvidence={() => setEvidenceIssue(primary)}
          onHandoff={() => setHandoffIssue(primary)}
        />
      ) : (
        <p className="freshness">No ranked issues for this scope and morning.</p>
      )}

      {snapshot.controls.length > 0 && (
        <section className="controls-block" aria-label="Peer rollout comparison">
          {snapshot.controls.map((c) => (
            <article key={c.id} className="issue-card is-secondary">
              <h3>{c.title}</h3>
              <p>{c.detail}</p>
              <p className="freshness">{c.comparisonLabel}</p>
            </article>
          ))}
        </section>
      )}

      {rest.map((issue) => (
        <IssueCard
          key={issue.id}
          issue={issue}
          draft={snapshot.drafts[issue.id]}
          isHq={isHq}
          onEvidence={() => setEvidenceIssue(issue)}
          onHandoff={() => setHandoffIssue(issue)}
        />
      ))}

      {!showAll && snapshot.overflowCount > 0 && (
        <button
          type="button"
          className="btn btn-secondary"
          onClick={() => setShowAll(true)}
        >
          Show all {snapshot.allIssues.length}
        </button>
      )}
      {showAll && snapshot.allIssues.length > 3 && (
        <button type="button" className="btn btn-secondary" onClick={() => setShowAll(false)}>
          Show top 3
        </button>
      )}

      {snapshot.role === 'mobile' && snapshot.sdkHealth && (
        <SdkHealthPanelView
          panel={snapshot.sdkHealth}
          customerScoped={Boolean(snapshot.customerScope)}
          onOpenEvidence={(issueId) => {
            const issue = snapshot.allIssues.find((i) => i.id === issueId);
            if (issue) setEvidenceIssue(issue);
          }}
          onViewAllCustomers={() => onCustomerFilterChange(null)}
        />
      )}

      {snapshot.rolloutStatuses && snapshot.rolloutStatuses.length > 0 && (
        <details className="details">
          <summary>Rollout comparison status</summary>
          <ul className="highlight-list">
            {snapshot.rolloutStatuses.map((s) => (
              <li key={`${s.customer}-${s.platform}`}>
                <strong>
                  {s.appName} {s.platform}
                </strong>{' '}
                —{' '}
                {s.outcome === 'no_material_decline'
                  ? 'no material decline'
                  : s.outcome === 'insufficient_evidence'
                    ? 'insufficient evidence'
                    : s.outcome}
                . {s.reason}
              </li>
            ))}
          </ul>
        </details>
      )}

      <details
        className="details"
        open={showMethod}
        onToggle={(e) => setShowMethod((e.target as HTMLDetailsElement).open)}
      >
        <summary>How these measures work</summary>
        <p>{snapshot.principle}</p>
        <ul>
          {snapshot.kpis.map((k) => (
            <li key={k.id}>
              <strong>{k.label}:</strong> {k.methodology}
            </li>
          ))}
        </ul>
      </details>

      {evidenceIssue && (
        <EvidencePanel
          issue={evidenceIssue}
          isHq={isHq}
          onClose={() => setEvidenceIssue(null)}
        />
      )}
      {handoffIssue && snapshot.drafts[handoffIssue.id] && (
        <HandoffModal
          issue={handoffIssue}
          draft={snapshot.drafts[handoffIssue.id]}
          isHq={isHq}
          onClose={() => setHandoffIssue(null)}
        />
      )}
    </>
  );
}
