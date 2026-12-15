import { useMemo, useState } from 'react';
import type { SdkHealthPanel as SdkHealthPanelData, SdkHealthRow } from '../engine/sdkHealth';
import { formatIsoRange, formatMonthDay } from '../engine/calendar';
import { formatPp, formatRatePct } from '../engine/rates';

function statusClass(status: SdkHealthRow['status']): string {
  switch (status) {
    case 'critical':
      return 'sdk-health__status--critical';
    case 'warning':
    case 'warning_early':
      return 'sdk-health__status--warning';
    case 'stable':
      return 'sdk-health__status--stable';
    default:
      return 'sdk-health__status--muted';
  }
}

function formatShare(share: number | null, date: string): string {
  if (share === null) return '—';
  return `${formatRatePct(share)} on ${formatMonthDay(date)}`;
}

function formatDelta(pp: number | null): string {
  if (pp === null) return '—';
  return formatPp(pp);
}

function RowDetails({
  row,
  onOpenEvidence,
  onViewAllCustomers,
}: {
  row: SdkHealthRow;
  onOpenEvidence?: (issueId: string) => void;
  onViewAllCustomers?: () => void;
}) {
  const windowLabel =
    row.windowStart && row.windowEnd
      ? formatIsoRange(row.windowStart, row.windowEnd)
      : 'n/a';
  return (
    <div className="sdk-health__details">
      <p className="freshness">
        Window {windowLabel}
        {row.priorAppVersion
          ? ` · prior ${row.priorAppVersion}${row.priorSdkVersion ? ` (SDK ${row.priorSdkVersion})` : ''}`
          : ' · no prior build'}
      </p>
      <p className="freshness">
        Sample {row.newPositioned}/{row.starts}
        {row.priorStarts != null
          ? ` vs ${row.priorPositioned}/${row.priorStarts}`
          : ''}
        {row.restartDeltaPp != null ? ` · restart change ${formatPp(row.restartDeltaPp)}` : ''}
      </p>
      <p>{row.reason}</p>
      {row.peerComparison && <p className="sdk-health__peer">{row.peerComparison}</p>}
      {row.peersHiddenByScope && onViewAllCustomers && (
        <p>
          <button type="button" className="btn btn-secondary" onClick={onViewAllCustomers}>
            View all customers
          </button>
          <span className="freshness"> Switch scope to compare other integrations on this SDK.</span>
        </p>
      )}
      {row.linkedIssueId && onOpenEvidence && (
        <button
          type="button"
          className="btn btn-secondary"
          onClick={() => onOpenEvidence(row.linkedIssueId!)}
        >
          Review evidence
        </button>
      )}
    </div>
  );
}

function HealthRow({
  row,
  expanded,
  onToggle,
  onOpenEvidence,
  onViewAllCustomers,
}: {
  row: SdkHealthRow;
  expanded: boolean;
  onToggle: () => void;
  onOpenEvidence?: (issueId: string) => void;
  onViewAllCustomers?: () => void;
}) {
  const panelId = `sdk-row-${row.id.replace(/[^a-zA-Z0-9_-]/g, '_')}`;
  return (
    <li className="sdk-health__row">
      <button
        type="button"
        className="sdk-health__row-toggle"
        aria-expanded={expanded}
        aria-controls={panelId}
        onClick={onToggle}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onToggle();
          }
        }}
      >
        <div className="sdk-health__line sdk-health__line--primary">
          <span className="sdk-health__app">
            {row.appName} · {row.platform}
          </span>
          <span className="sdk-health__meta">
            {row.appVersion} · SDK {row.sdkVersion}
          </span>
          <span className={`sdk-health__status ${statusClass(row.status)}`}>
            {row.statusLabel}
          </span>
          <span className="sdk-health__delta">{formatDelta(row.positioningDeltaPp)}</span>
        </div>
        <div className="sdk-health__line sdk-health__line--secondary">
          <span>{row.starts.toLocaleString()} starts</span>
          <span>Session share {formatShare(row.sessionShare, row.sessionShareDate)}</span>
          <span>Positioning {formatRatePct(row.positioningRate)}</span>
          <span>
            Restarts{' '}
            {row.restartFailureRate === null
              ? 'unknown'
              : formatRatePct(row.restartFailureRate)}
          </span>
          <span>Stores {row.affectedStores === null ? '—' : row.affectedStores}</span>
        </div>
      </button>
      {expanded && (
        <div id={panelId} className="sdk-health__expand">
          <RowDetails
            row={row}
            onOpenEvidence={onOpenEvidence}
            onViewAllCustomers={onViewAllCustomers}
          />
        </div>
      )}
    </li>
  );
}

export function SdkHealthPanelView({
  panel,
  customerScoped,
  onOpenEvidence,
  onViewAllCustomers,
}: {
  panel: SdkHealthPanelData;
  customerScoped: boolean;
  onOpenEvidence?: (issueId: string) => void;
  onViewAllCustomers?: () => void;
}) {
  const [sdkFilter, setSdkFilter] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const visible = useMemo(() => {
    if (!sdkFilter) return panel.rows;
    return panel.rows.filter((r) => r.sdkVersion === sdkFilter);
  }, [panel.rows, sdkFilter]);

  return (
    <details className="details sdk-health">
      <summary>
        SDK &amp; Version Health
        <span className="sdk-health__header-meta"> — {panel.headerLabel}</span>
      </summary>

      <div className="sdk-health__filters" role="group" aria-label="SDK version filter">
        <button
          type="button"
          className={`chip ${sdkFilter === null ? 'is-active' : ''}`}
          onClick={() => {
            setSdkFilter(null);
            setExpandedId(null);
          }}
        >
          All SDK versions
        </button>
        {panel.sdkVersions.map((sdk) => (
          <button
            key={sdk}
            type="button"
            className={`chip ${sdkFilter === sdk ? 'is-active' : ''}`}
            onClick={() => {
              setSdkFilter(sdk);
              setExpandedId(null);
            }}
          >
            SDK {sdk}
          </button>
        ))}
      </div>

      {visible.length === 0 ? (
        <p className="freshness">
          No active builds for this SDK filter.
          <button
            type="button"
            className="btn btn-secondary"
            style={{ marginLeft: '0.5rem' }}
            onClick={() => setSdkFilter(null)}
          >
            Clear filter
          </button>
        </p>
      ) : (
        <ul className="sdk-health__list">
          {visible.map((row) => (
            <HealthRow
              key={row.id}
              row={row}
              expanded={expandedId === row.id}
              onToggle={() =>
                setExpandedId((cur) => (cur === row.id ? null : row.id))
              }
              onOpenEvidence={onOpenEvidence}
              onViewAllCustomers={
                customerScoped && row.peersHiddenByScope ? onViewAllCustomers : undefined
              }
            />
          ))}
        </ul>
      )}

      <p className="freshness sdk-health__footnote">
        Prior builds stay available for calculations when an SDK filter is applied. The app and
        SDK often change together — this inventory cannot establish root cause or justify an
        SDK-wide rollback.
        {sdkFilter
          ? ` Showing ${visible.length} of ${panel.activeBuildCount} builds on SDK ${sdkFilter}.`
          : ''}
      </p>
    </details>
  );
}
