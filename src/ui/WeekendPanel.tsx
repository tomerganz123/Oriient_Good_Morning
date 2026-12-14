import type { WeekendSummary } from './types';

function fmtPp(pp: number | null | undefined): string {
  if (pp === null || pp === undefined) return 'n/a';
  const sign = pp > 0 ? '+' : '';
  return `${sign}${pp.toFixed(1)} pp`;
}

export function WeekendPanel({ weekend }: { weekend: WeekendSummary }) {
  return (
    <section className="weekend" aria-label="Weekend summary">
      <h2>Weekend Summary</h2>
      <p className="freshness" style={{ marginTop: 0 }}>
        Saturday {weekend.saturday} and Sunday {weekend.sunday} · latest daily snapshot{' '}
        {weekend.sunday}
      </p>
      <div className="weekend__grid">
        <div className="weekend__stat">
          Sat positioning {weekend.satVsPrev?.comparisonLabel}
          <strong>{fmtPp(weekend.satVsPrev?.deltaPp)}</strong>
        </div>
        <div className="weekend__stat">
          Sun positioning {weekend.sunVsPrev?.comparisonLabel}
          <strong>{fmtPp(weekend.sunVsPrev?.deltaPp)}</strong>
        </div>
        <div className="weekend__stat">
          Weekend {weekend.weekendVsPrev?.comparisonLabel}
          <strong>{fmtPp(weekend.weekendVsPrev?.deltaPp)}</strong>
        </div>
      </div>
      <ul className="highlight-list">
        {weekend.highlights.slice(0, 8).map((h, i) => (
          <li key={`${h.kind}-${i}`}>
            <strong style={{ textTransform: 'capitalize' }}>{h.kind}</strong> — {h.title}.{' '}
            {h.detail}
          </li>
        ))}
      </ul>
    </section>
  );
}
