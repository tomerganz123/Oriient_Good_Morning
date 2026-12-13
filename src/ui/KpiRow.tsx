import type { KpiTile } from './types';

export function KpiRow({ kpis }: { kpis: KpiTile[] }) {
  return (
    <div className="kpi-row" role="list" aria-label="Headline measures">
      {kpis.map((k) => (
        <article key={k.id} className={`kpi tone-${k.tone}`} role="listitem">
          <button
            type="button"
            className="tip"
            data-tooltip={k.methodology}
            aria-label={`How ${k.label} is calculated`}
          >
            ?
          </button>
          <div className="kpi__label">{k.label}</div>
          <p className="kpi__value">{k.value}</p>
          <div className="kpi__compare">{k.comparisonLabel}</div>
          <div className="kpi__target">{k.target}</div>
          {k.detail && <div className="kpi__target">{k.detail}</div>}
        </article>
      ))}
    </div>
  );
}
