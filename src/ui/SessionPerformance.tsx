import { useMemo, useState } from 'react';
import type { SessionPerformanceBlock, SessionPerfListItem } from '../engine/sessionPerformance';
import {
  formatCount,
  formatCountDelta,
  formatPpDelta,
  formatSuccessRate,
} from '../engine/sessionPerformance';

function MetricCell({
  label,
  current,
  baseline,
  change,
  detail,
}: {
  label: string;
  current: string;
  baseline: string;
  change: string;
  detail?: string;
}) {
  return (
    <div className="sp-metric">
      <div className="sp-metric__label">{label}</div>
      <div className="sp-metric__value">
        {baseline} → {current}
      </div>
      <div className="sp-metric__change">{change}</div>
      {detail && <div className="sp-metric__detail">{detail}</div>}
    </div>
  );
}

function SessionPerfChart({ block }: { block: SessionPerformanceBlock }) {
  const max = useMemo(() => {
    let m = 1;
    for (const p of block.trend) {
      if (p.total != null && p.total > m) m = p.total;
      if (p.positioned != null && p.positioned > m) m = p.positioned;
    }
    return m;
  }, [block.trend]);

  const [selected, setSelected] = useState<string | null>(
    block.compare.currentDate,
  );
  const point = block.trend.find((p) => p.date === selected) ?? null;

  return (
    <div className="sp-chart">
      <div className="sp-chart__plot" role="img" aria-label="14-day total and positioned sessions">
        {block.trend.map((p) => {
          const tH = p.total == null ? 0 : (p.total / max) * 100;
          const pH = p.positioned == null ? 0 : (p.positioned / max) * 100;
          const active = selected === p.date;
          const hasEvent = block.events.some((e) => e.inChartWindow && e.date === p.date);
          return (
            <button
              key={p.date}
              type="button"
              className={`sp-chart__col ${active ? 'is-active' : ''} ${p.missing ? 'is-missing' : ''}`}
              onClick={() => setSelected(p.date)}
              aria-pressed={active}
              aria-label={`${p.date}: total ${p.total ?? 'missing'}, positioned ${p.positioned ?? 'missing'}`}
            >
              <span className="sp-chart__bars">
                {!p.missing && (
                  <>
                    <span className="sp-chart__bar sp-chart__bar--total" style={{ height: `${tH}%` }} />
                    <span
                      className="sp-chart__bar sp-chart__bar--pos"
                      style={{ height: `${pH}%` }}
                    />
                  </>
                )}
              </span>
              <span
                className={`sp-chart__mark ${hasEvent ? '' : 'is-empty'}`}
                title={hasEvent ? 'Scoped event' : undefined}
                aria-hidden={!hasEvent}
              />
              <span className="sp-chart__date">{p.date.slice(5)}</span>
            </button>
          );
        })}
      </div>
      <div className="sp-chart__legend">
        <span>
          <i className="sp-swatch sp-swatch--total" /> Total
        </span>
        <span>
          <i className="sp-swatch sp-swatch--pos" /> Positioned
        </span>
      </div>
      {point && (
        <table className="sp-chart__table">
          <caption>
            {point.date}
            {point.missing ? ' (missing)' : ''}
          </caption>
          <tbody>
            <tr>
              <th scope="row">Total</th>
              <td>{point.total == null ? '—' : formatCount(point.total)}</td>
            </tr>
            <tr>
              <th scope="row">Positioned</th>
              <td>{point.positioned == null ? '—' : formatCount(point.positioned)}</td>
            </tr>
            <tr>
              <th scope="row">Unpositioned</th>
              <td>{point.unpositioned == null ? '—' : formatCount(point.unpositioned)}</td>
            </tr>
            <tr>
              <th scope="row">Success</th>
              <td>{formatSuccessRate(point.successRate)}</td>
            </tr>
          </tbody>
        </table>
      )}
      {block.events.some((e) => e.inChartWindow) && (
        <ul className="sp-events">
          {block.events
            .filter((e) => e.inChartWindow)
            .map((e) => (
              <li key={`${e.date}-${e.title}`}>
                <strong>{e.date}</strong> — {e.title}
              </li>
            ))}
        </ul>
      )}
      {block.events.some((e) => !e.inChartWindow) && (
        <details className="details">
          <summary>Earlier context</summary>
          <ul className="sp-events">
            {block.events
              .filter((e) => !e.inChartWindow)
              .map((e) => (
                <li key={`h-${e.date}-${e.title}`}>
                  <strong>{e.date}</strong> — {e.title}
                </li>
              ))}
          </ul>
        </details>
      )}
    </div>
  );
}

export function SessionPerformanceBlockView({
  block,
  showChart = true,
  compact = false,
  metricsOnly = false,
  chartOnly = false,
}: {
  block: SessionPerformanceBlock;
  showChart?: boolean;
  compact?: boolean;
  metricsOnly?: boolean;
  chartOnly?: boolean;
}) {
  const c = block.compare;
  const unposDetail =
    c.unpositioned.absoluteDelta !== null
      ? `${c.unpositioned.absoluteDelta > 0 ? '+' : ''}${Math.round(c.unpositioned.absoluteDelta)} sessions`
      : undefined;

  if (chartOnly) {
    return (
      <div className={`sp-block ${compact ? 'is-compact' : ''}`}>
        <SessionPerfChart block={block} />
      </div>
    );
  }

  return (
    <div className={`sp-block ${compact ? 'is-compact' : ''}`}>
      <p className="freshness">
        {c.populationLabel} · {c.baselineDate} → {c.currentDate}
        {c.severity !== 'ok' && c.severity !== 'low_volume'
          ? ` · ${c.severity.replace('_', ' ')}`
          : ''}
      </p>
      <div className="sp-metrics">
        <MetricCell
          label="Total sessions"
          baseline={formatCount(c.baseline.total)}
          current={formatCount(c.current.total)}
          change={formatCountDelta(c.total, c.lowVolume)}
        />
        <MetricCell
          label="Positioned"
          baseline={formatCount(c.baseline.positioned)}
          current={formatCount(c.current.positioned)}
          change={formatCountDelta(c.positioned, c.lowVolume)}
        />
        <MetricCell
          label="Unpositioned"
          baseline={formatCount(c.baseline.unpositioned)}
          current={formatCount(c.current.unpositioned)}
          change={formatCountDelta(c.unpositioned, c.lowVolume)}
          detail={unposDetail}
        />
        <MetricCell
          label="Positioning success"
          baseline={formatSuccessRate(c.baseline.successRate)}
          current={formatSuccessRate(c.current.successRate)}
          change={formatPpDelta(c.success.delta)}
        />
      </div>
      <p className="freshness">{c.severityReason}</p>
      {showChart && !metricsOnly && <SessionPerfChart block={block} />}
      {!metricsOnly && <p className="freshness">{block.note}</p>}
    </div>
  );
}

export function SessionPerformanceDisclosure({
  items,
  methodology,
  defaultScopeId,
}: {
  items: SessionPerfListItem[];
  methodology: string;
  defaultScopeId: string | null;
}) {
  const [scopeId, setScopeId] = useState(defaultScopeId);
  const [expanded, setExpanded] = useState(false);
  const selected = items.find((i) => i.scopeId === scopeId) ?? items[0];

  if (!items.length) return null;

  return (
    <details
      className="details sp-disclosure"
      onToggle={(e) => setExpanded((e.target as HTMLDetailsElement).open)}
    >
      <summary>Session performance</summary>
      <p className="freshness">{methodology}</p>
      {items.length > 1 && (
        <div className="demo-bar__choices" style={{ marginBottom: '0.75rem' }}>
          {items.slice(0, 12).map((i) => (
            <button
              key={i.scopeId}
              type="button"
              className={`chip ${selected?.scopeId === i.scopeId ? 'is-active' : ''}`}
              onClick={() => setScopeId(i.scopeId)}
            >
              {i.scopeLabel}
            </button>
          ))}
        </div>
      )}
      {selected && (
        <>
          <p className="freshness">{selected.summary}</p>
          {expanded && (
            <SessionPerformanceBlockView block={selected.block} showChart compact />
          )}
        </>
      )}
    </details>
  );
}
