import { useEffect, useRef } from 'react';
import { formatPp, formatRatePct } from '../engine/rates';
import type { IssueRecord } from './types';
import { SessionPerformanceBlockView } from './SessionPerformance';

export function EvidencePanel({
  issue,
  isHq,
  onClose,
}: {
  issue: IssueRecord;
  isHq?: boolean;
  onClose: () => void;
}) {
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const chart = issue.evidence.chart;

  return (
    <>
      <div className="panel-backdrop" onClick={onClose} aria-hidden />
      <aside className="panel" role="dialog" aria-modal="true" aria-labelledby="evidence-title">
        <div className="panel__header">
          <h2 id="evidence-title">Evidence</h2>
          <button ref={closeRef} type="button" className="btn btn-secondary" onClick={onClose}>
            Back
          </button>
        </div>

        <section>
          <h3>Scope</h3>
          <p>
            {issue.customer}
            {issue.storeName ? ` · ${issue.storeName}` : ''}
            {issue.appName ? ` · ${issue.appName}` : ''}
            {issue.platform ? ` · ${issue.platform}` : ''}
          </p>
        </section>

        <section>
          <h3>Why it fired</h3>
          <ul>
            {issue.evidence.labels.map((l) => (
              <li key={l}>{l}</li>
            ))}
          </ul>
          {issue.evidence.comparisonLabel && (
            <p className="freshness">Comparison: {issue.evidence.comparisonLabel}</p>
          )}
        </section>

        {issue.evidence.timeline && issue.evidence.timeline.length > 0 && (
          <section>
            <h3>Timeline</h3>
            <ol className="timeline-list">
              {issue.evidence.timeline
                .slice()
                .sort((a, b) => a.date.localeCompare(b.date))
                .map((t) => (
                  <li key={`${t.date}-${t.label}`}>
                    <strong>{t.date}</strong> — {t.label}
                  </li>
                ))}
            </ol>
          </section>
        )}

        {issue.evidence.attachedStores && issue.evidence.attachedStores.length > 0 && (
          <section>
            <h3>Stores in this release</h3>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.85rem' }}>
              <thead>
                <tr>
                  <th align="left">Store</th>
                  <th align="right">Prior</th>
                  <th align="right">New</th>
                  <th align="right">Gap</th>
                </tr>
              </thead>
              <tbody>
                {issue.evidence.attachedStores.map((s) => (
                  <tr key={s.storeId}>
                    <td>
                      {s.storeName}
                      {s.status === 'insufficient_sample'
                        ? ' · insufficient sample'
                        : s.status === 'confirming'
                          ? ''
                          : ' · no material gap'}
                    </td>
                    <td align="right">
                      {s.oldPositioned}/{s.oldSessions}
                    </td>
                    <td align="right">
                      {s.newPositioned}/{s.newSessions}
                    </td>
                    <td align="right">
                      {s.gapPp === null
                        ? '—'
                        : `${s.gapPp > 0 ? '+' : ''}${s.gapPp.toFixed(1)} pp`}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {issue.evidence.attachedStores.some((s) => s.reason) && (
              <ul className="freshness">
                {issue.evidence.attachedStores
                  .filter((s) => s.reason)
                  .map((s) => (
                    <li key={`r-${s.storeId}`}>
                      {s.storeName}: {s.reason}
                    </li>
                  ))}
              </ul>
            )}
          </section>
        )}

        {issue.evidence.assessment && !isHq && (
          <section>
            <h3>Behavior vs technical</h3>
            <p>
              <strong>{issue.evidence.assessment.label}</strong>
            </p>
            <p>{issue.evidence.assessment.summary}</p>
            <p className="freshness">
              Trends — overall: {issue.evidence.assessment.overallTrend}; ≥100 m:{' '}
              {issue.evidence.assessment.walk100Trend}; distance/duration:{' '}
              {issue.evidence.assessment.behaviorTrend}
            </p>
          </section>
        )}

        {!isHq && issue.evidence.sessionEndReasons && (
          <section className="end-reasons">
            <h3>How sessions ended</h3>
            <p className="freshness">{issue.evidence.sessionEndReasons.windowNote}</p>
            <table
              style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.85rem' }}
            >
              <thead>
                <tr>
                  <th align="left">Reason</th>
                  <th align="right">Current</th>
                  <th align="right">Prior</th>
                  <th align="right">Change</th>
                </tr>
              </thead>
              <tbody>
                {issue.evidence.sessionEndReasons.rows.map((r) => (
                  <tr key={r.reasonId}>
                    <td>{r.label}</td>
                    <td align="right">
                      {r.incomplete
                        ? 'Incomplete logs'
                        : r.currentCount === null
                          ? '—'
                          : `${r.currentCount.toLocaleString()} · ${formatRatePct(r.currentRate)}`}
                    </td>
                    <td align="right">
                      {r.incomplete
                        ? 'Incomplete logs'
                        : r.baselineCount === null
                          ? '—'
                          : `${r.baselineCount.toLocaleString()} · ${formatRatePct(r.baselineRate)}`}
                    </td>
                    <td align="right">
                      {r.incomplete || r.deltaPp === null ? '—' : formatPp(r.deltaPp)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="freshness">
              Comparator: {issue.evidence.sessionEndReasons.baselineLabel} →{' '}
              {issue.evidence.sessionEndReasons.currentLabel}. Denominators{' '}
              {issue.evidence.sessionEndReasons.baselineStarts.toLocaleString()} and{' '}
              {issue.evidence.sessionEndReasons.currentStarts.toLocaleString()} starts.
            </p>
            {issue.evidence.sessionEndReasons.interpretation && (
              <p>{issue.evidence.sessionEndReasons.interpretation}</p>
            )}
            {issue.evidence.sessionEndReasons.peerNote && (
              <p className="freshness">{issue.evidence.sessionEndReasons.peerNote}</p>
            )}
          </section>
        )}

        <section>
          <h3>Proposed next check</h3>
          <p>{issue.evidence.nextCheck}</p>
        </section>

        {issue.evidence.sessionPerformance && (
          <section>
            <h3>Daily impact (all versions)</h3>
            {issue.kind === 'release_review' && (
              <p className="freshness">
                Daily change across all versions for this app and platform — separate from the
                new-vs-prior build comparison above.
              </p>
            )}
            {issue.evidence.sessionPerformance.impactSentence && (
              <p>{issue.evidence.sessionPerformance.impactSentence}</p>
            )}
            <SessionPerformanceBlockView
              block={issue.evidence.sessionPerformance}
              metricsOnly
            />
          </section>
        )}

        {issue.evidence.sessionPerformance && (
          <section>
            <h3>14-day session trend</h3>
            <SessionPerformanceBlockView
              block={issue.evidence.sessionPerformance}
              chartOnly
            />
          </section>
        )}

        {issue.evidence.walkMetrics && issue.evidence.walkMetrics.length > 0 && (
          <section>
            <h3>Walk & session metrics</h3>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.85rem' }}>
              <thead>
                <tr>
                  <th align="left">KPI</th>
                  <th align="right">Current</th>
                  <th align="right">Baseline</th>
                  <th align="right">Delta</th>
                </tr>
              </thead>
              <tbody>
                {issue.evidence.walkMetrics
                  .filter((m) => m.visibility === 'primary' || m.visibility === 'supporting')
                  .map((m) => (
                    <tr key={m.id}>
                      <td>{m.label}</td>
                      <td align="right">{m.current}</td>
                      <td align="right">{m.baseline}</td>
                      <td align="right">{m.delta}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
            <details className="details">
              <summary>More walk metrics</summary>
              <ul>
                {issue.evidence.walkMetrics
                  .filter((m) => m.visibility === 'detail')
                  .map((m) => (
                    <li key={m.id}>
                      {m.label}: {m.current} vs {m.baseline} ({m.delta})
                    </li>
                  ))}
              </ul>
              <p className="freshness">
                ≥100 m positioning is success among sessions that eventually walked 100 m — not
                whether positioning occurred within the first 100 m.
              </p>
            </details>
          </section>
        )}

        {chart && (
          <section>
            <h3>Chart</h3>
            <p className="freshness">
              {chart.kind === 'map_trend'
                ? 'Axis: map health score (0–1), three decimal places'
                : 'Axis: percentage of sessions'}
            </p>
            <div
              className="chart"
              role="img"
              aria-label={
                chart.kind === 'map_trend'
                  ? 'Map health score trend with numeric axis'
                  : 'Percentage comparison chart with numeric axis'
              }
            >
              {chart.points.map((p) => {
                const v = p.value ?? 0;
                const width =
                  chart.kind === 'map_trend'
                    ? Math.max(0, Math.min(100, v * 100))
                    : Math.max(0, Math.min(100, v));
                const label =
                  chart.kind === 'version_compare'
                    ? p.label
                    : p.label.length > 10
                      ? p.label.slice(5)
                      : p.label;
                return (
                  <div className="chart-bar" key={`${p.label}-${p.series ?? ''}`}>
                    <span>{label}</span>
                    <div className="chart-bar__track">
                      <div className="chart-bar__fill" style={{ width: `${width}%` }} />
                    </div>
                    <span>
                      {p.value === null
                        ? 'n/a'
                        : chart.kind === 'map_trend'
                          ? Number(v).toFixed(3)
                          : `${Number(v).toFixed(1)}%`}
                    </span>
                  </div>
                );
              })}
            </div>
            <table className="freshness" style={{ width: '100%', borderCollapse: 'collapse' }}>
              <caption className="freshness">Accessible values</caption>
              <thead>
                <tr>
                  <th align="left">Label</th>
                  <th align="right">Value</th>
                </tr>
              </thead>
              <tbody>
                {chart.points.map((p) => (
                  <tr key={`t-${p.label}-${p.series ?? ''}`}>
                    <td>{p.label}</td>
                    <td align="right">
                      {p.value === null || p.value === undefined
                        ? 'n/a'
                        : chart.kind === 'map_trend'
                          ? Number(p.value).toFixed(3)
                          : `${Number(p.value).toFixed(1)}%`}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        )}

        <section>
          <h3>Uncertainty</h3>
          <ul>
            {issue.evidence.uncertainty.map((u) => (
              <li key={u}>{u}</li>
            ))}
          </ul>
        </section>

        {!isHq && issue.evidence.sources.length > 0 && (
          <section>
            <h3>Sources</h3>
            <p>{issue.evidence.sources.join(', ')}</p>
          </section>
        )}

        <details className="details">
          <summary>Supporting counts</summary>
          <ul>
            {Object.entries(issue.evidence.counts)
              .filter(([k]) =>
                isHq
                  ? !/sensor|timeout|residual|mix_|expected_|mode_off|recheck_status/i.test(k)
                  : true,
              )
              .map(([k, v]) => (
                <li key={k}>
                  {k.replace(/_/g, ' ')}:{' '}
                  {v === null
                    ? 'n/a'
                    : typeof v === 'number'
                      ? k.includes('map_health') || k.includes('prior_map')
                        ? v.toFixed(3)
                        : k.includes('blue_dot') && !k.includes('delta') && !k.includes('meets')
                          ? `${(v * 100).toFixed(1)}%`
                          : Number.isInteger(v)
                            ? v
                            : Number(v.toFixed(1))
                      : String(v)}
                </li>
              ))}
          </ul>
        </details>
      </aside>
    </>
  );
}
