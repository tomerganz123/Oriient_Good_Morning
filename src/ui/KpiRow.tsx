import { useState } from 'react';
import type { KpiTile } from './types';

export function KpiRow({ kpis }: { kpis: KpiTile[] }) {
  const [openId, setOpenId] = useState<string | null>(null);

  return (
    <div className="kpi-row" role="list" aria-label="Headline measures">
      {kpis.map((k) => {
        const hasList = Boolean(k.storeList?.length);
        const open = openId === k.id;
        return (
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
            {hasList ? (
              <button
                type="button"
                className="kpi__value kpi__value-btn"
                onClick={() => setOpenId(open ? null : k.id)}
                aria-expanded={open}
              >
                {k.value}
              </button>
            ) : (
              <p className="kpi__value">{k.value}</p>
            )}
            <div className="kpi__compare">{k.comparisonLabel}</div>
            <div className="kpi__target">{k.target}</div>
            {k.detail && <div className="kpi__target">{k.detail}</div>}
            {open && k.storeList && (
              <ul className="kpi__store-list">
                {k.storeList.map((s) => (
                  <li key={s.storeId}>
                    <strong>
                      {s.storeName}
                    </strong>{' '}
                    ({s.customer}) — {s.detail}
                  </li>
                ))}
              </ul>
            )}
          </article>
        );
      })}
    </div>
  );
}
