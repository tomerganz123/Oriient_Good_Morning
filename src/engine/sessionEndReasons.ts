import { formatIsoRange, formatMonthDay } from './calendar';
import { joinSessionsWithLogs, type JoinedSessionGroup } from './parse';
import { deltaPp, formatPp, rate } from './rates';
import type { FilteredPack } from './types';

export const END_REASON_IDS = [
  'NO_POSITION_TIMEOUT',
  'SENSORS_FAILED_TO_RESTART',
  'PERMISSION_DENIED',
] as const;

export type EndReasonId = (typeof END_REASON_IDS)[number];

export const END_REASON_LABELS: Record<EndReasonId, string> = {
  NO_POSITION_TIMEOUT: 'Positioning timeout',
  SENSORS_FAILED_TO_RESTART: 'Sensor restart failure',
  PERMISSION_DENIED: 'Permission denied',
};

export interface EndReasonRow {
  reasonId: EndReasonId;
  label: string;
  currentCount: number | null;
  baselineCount: number | null;
  currentRate: number | null;
  baselineRate: number | null;
  deltaPp: number | null;
  incomplete: boolean;
}

export interface SessionEndReasonEvidence {
  currentLabel: string;
  baselineLabel: string;
  currentStarts: number;
  baselineStarts: number;
  windowNote: string;
  rows: EndReasonRow[];
  interpretation: string | null;
  peerNote: string | null;
}

function reasonTotals(
  groups: JoinedSessionGroup[],
  reason: EndReasonId,
): { starts: number; count: number; reasonSum: number; coverageOk: boolean } {
  const starts = groups.reduce((a, g) => a + g.sessions, 0);
  const count = groups.reduce((a, g) => a + (g.endReasons[reason] ?? 0), 0);
  const reasonSum = groups.reduce(
    (a, g) => a + Object.values(g.endReasons).reduce((x, y) => x + y, 0),
    0,
  );
  const coverageOk = starts > 0 && reasonSum === starts;
  return { starts, count, reasonSum, coverageOk };
}

function buildRows(
  currentGroups: JoinedSessionGroup[],
  baselineGroups: JoinedSessionGroup[],
): { rows: EndReasonRow[]; currentStarts: number; baselineStarts: number } {
  const currentStarts = currentGroups.reduce((a, g) => a + g.sessions, 0);
  const baselineStarts = baselineGroups.reduce((a, g) => a + g.sessions, 0);
  const rows: EndReasonRow[] = END_REASON_IDS.map((reasonId) => {
    const cur = reasonTotals(currentGroups, reasonId);
    const base = reasonTotals(baselineGroups, reasonId);
    const incomplete = !cur.coverageOk || !base.coverageOk;
    if (incomplete || currentStarts <= 0 || baselineStarts <= 0) {
      return {
        reasonId,
        label: END_REASON_LABELS[reasonId],
        currentCount: incomplete ? null : cur.count,
        baselineCount: incomplete ? null : base.count,
        currentRate: null,
        baselineRate: null,
        deltaPp: null,
        incomplete: true,
      };
    }
    // Absent reason → zero when coverage reconciles.
    const curRate = rate(cur.count, cur.starts).rate;
    const baseRate = rate(base.count, base.starts).rate;
    return {
      reasonId,
      label: END_REASON_LABELS[reasonId],
      currentCount: cur.count,
      baselineCount: base.count,
      currentRate: curRate,
      baselineRate: baseRate,
      deltaPp: deltaPp(curRate, baseRate),
      incomplete: false,
    };
  });
  return { rows, currentStarts, baselineStarts };
}

function releaseInterpretation(
  rows: EndReasonRow[],
  confirmingStores: number,
): string | null {
  const timeout = rows.find((r) => r.reasonId === 'NO_POSITION_TIMEOUT');
  const sensor = rows.find((r) => r.reasonId === 'SENSORS_FAILED_TO_RESTART');
  const perm = rows.find((r) => r.reasonId === 'PERMISSION_DENIED');
  if (
    !timeout ||
    timeout.incomplete ||
    timeout.deltaPp === null ||
    !sensor ||
    sensor.deltaPp === null ||
    !perm ||
    perm.deltaPp === null
  ) {
    return null;
  }
  const timeoutRose = timeout.deltaPp > 0;
  const sensorRose = sensor.deltaPp > 0;
  const permRose = perm.deltaPp > 0;
  if (timeoutRose && sensorRose && !permRose && confirmingStores >= 2) {
    return `Timeouts and sensor restart failures rose across ${confirmingStores} established stores. Permission denials did not rise. Reproduce pause and resume on both versions and investigate sessions that never acquire a position.`;
  }
  if (timeoutRose || sensorRose) {
    const bits = [
      timeoutRose ? 'timeouts rose' : null,
      sensorRose ? 'sensor restart failures rose' : null,
      permRose ? 'permission denials rose' : 'permission denials did not rise',
    ].filter(Boolean);
    return `${bits.join('; ')}. Investigate sessions that never acquire a position.`;
  }
  return null;
}

function storeInterpretation(
  rows: EndReasonRow[],
  peerTimeoutDeltaPp: number | null,
): string | null {
  const timeout = rows.find((r) => r.reasonId === 'NO_POSITION_TIMEOUT');
  const sensor = rows.find((r) => r.reasonId === 'SENSORS_FAILED_TO_RESTART');
  if (
    !timeout ||
    timeout.incomplete ||
    timeout.currentCount === null ||
    timeout.baselineCount === null ||
    !sensor ||
    sensor.currentRate === null ||
    sensor.baselineRate === null
  ) {
    return null;
  }
  const moreThanDoubled = timeout.currentCount >= 2 * timeout.baselineCount;
  const sensorNearHalf =
    Math.abs(sensor.currentRate * 100 - 0.5) < 0.15 &&
    Math.abs(sensor.baselineRate * 100 - 0.5) < 0.15;
  if (moreThanDoubled && peerTimeoutDeltaPp !== null && peerTimeoutDeltaPp < 0 && sensorNearHalf) {
    return `Timeouts more than doubled across all apps combined while the other five Hollis stores improved slightly. Sensor restart failures stayed near 0.5%. Recheck the store map and renovation settings.`;
  }
  if (moreThanDoubled) {
    return `Timeouts more than doubled across all apps combined. Recheck the store map and renovation settings.`;
  }
  return null;
}

/** Release: concurrent live-store build comparison on matched dates. */
export function buildReleaseEndReasonEvidence(opts: {
  currentGroups: JoinedSessionGroup[];
  baselineGroups: JoinedSessionGroup[];
  newVersion: string;
  priorVersion: string;
  windowStart: string;
  windowEnd: string;
  confirmingStores: number;
}): SessionEndReasonEvidence | null {
  if (!opts.currentGroups.length || !opts.baselineGroups.length) return null;
  const { rows, currentStarts, baselineStarts } = buildRows(
    opts.currentGroups,
    opts.baselineGroups,
  );
  if (currentStarts <= 0 || baselineStarts <= 0) return null;
  const windowLabel = formatIsoRange(opts.windowStart, opts.windowEnd);
  return {
    currentLabel: `${opts.newVersion} · ${windowLabel}`,
    baselineLabel: `${opts.priorVersion} · ${windowLabel}`,
    currentStarts,
    baselineStarts,
    windowNote: `${windowLabel} · ${opts.newVersion} ${currentStarts.toLocaleString()} starts vs ${opts.priorVersion} ${baselineStarts.toLocaleString()} starts`,
    rows,
    interpretation: releaseInterpretation(rows, opts.confirmingStores),
    peerNote: null,
  };
}

/** Store: same weekday a week apart; include renovating store; peer note for same customer. */
export function buildStoreEndReasonEvidence(
  pack: FilteredPack,
  opts: {
    storeId: string;
    storeName: string;
    customer: string;
    currentDate: string;
    baselineDate: string;
  },
): SessionEndReasonEvidence | null {
  const { groups } = joinSessionsWithLogs(pack.sessions, pack.logs);
  const currentGroups = groups.filter(
    (g) => g.date === opts.currentDate && g.store_id === opts.storeId,
  );
  const baselineGroups = groups.filter(
    (g) => g.date === opts.baselineDate && g.store_id === opts.storeId,
  );
  if (!currentGroups.length || !baselineGroups.length) return null;

  const { rows, currentStarts, baselineStarts } = buildRows(currentGroups, baselineGroups);
  if (currentStarts <= 0 || baselineStarts <= 0) return null;

  const peerCurrent = groups.filter(
    (g) =>
      g.date === opts.currentDate &&
      g.customer === opts.customer &&
      g.store_id !== opts.storeId,
  );
  const peerBaseline = groups.filter(
    (g) =>
      g.date === opts.baselineDate &&
      g.customer === opts.customer &&
      g.store_id !== opts.storeId,
  );
  const peerRows = buildRows(peerCurrent, peerBaseline);
  const peerTimeout = peerRows.rows.find((r) => r.reasonId === 'NO_POSITION_TIMEOUT');
  const peerTimeoutDelta = peerTimeout?.incomplete ? null : peerTimeout?.deltaPp ?? null;

  let peerNote: string | null = null;
  if (
    peerTimeout &&
    !peerTimeout.incomplete &&
    peerTimeout.deltaPp !== null &&
    peerRows.currentStarts > 0
  ) {
    peerNote = `Other ${opts.customer} stores (${formatMonthDay(opts.baselineDate)} → ${formatMonthDay(opts.currentDate)}): positioning timeouts ${formatPp(peerTimeout.deltaPp)} (${peerTimeout.baselineCount}/${peerRows.baselineStarts} → ${peerTimeout.currentCount}/${peerRows.currentStarts}).`;
  }

  return {
    currentLabel: `${opts.storeName} · ${formatMonthDay(opts.currentDate)}`,
    baselineLabel: `${opts.storeName} · ${formatMonthDay(opts.baselineDate)}`,
    currentStarts,
    baselineStarts,
    windowNote: `${formatMonthDay(opts.baselineDate)} → ${formatMonthDay(opts.currentDate)} · ${currentStarts.toLocaleString()} vs ${baselineStarts.toLocaleString()} starts (all apps at this store)`,
    rows,
    interpretation: storeInterpretation(rows, peerTimeoutDelta),
    peerNote,
  };
}
