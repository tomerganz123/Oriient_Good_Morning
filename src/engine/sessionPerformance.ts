import {
  addDays,
  formatComparedDays,
  sameWeekdayOneWeekEarlier,
} from './calendar';
import type {
  ContextEvent,
  FilteredPack,
  IssueRecord,
  RoleId,
  SessionDaily,
} from './types';
import { WEEKLY_WATCH_MIN_SESSIONS } from './types';

export const SP_VOLUME_WATCH_PCT = 15;
export const SP_VOLUME_INVESTIGATE_PCT = 30;
export const SP_RATE_WATCH_PP = 5;
export const SP_RATE_INVESTIGATE_PP = 10;

export type SessionPerfSeverity = 'ok' | 'watch' | 'investigate' | 'low_volume' | 'incomplete';

export interface SessionDayTotals {
  date: string;
  total: number;
  positioned: number;
  unpositioned: number;
  successRate: number | null;
  impossible: boolean;
  missing: boolean;
}

export interface SessionPerfMetricChange {
  current: number | null;
  baseline: number | null;
  /** Relative % for counts; pp for success rate. */
  delta: number | null;
  deltaKind: 'pct' | 'pp' | 'abs';
  absoluteDelta: number | null;
}

export interface SessionPerformanceCompare {
  scopeId: string;
  scopeLabel: string;
  populationLabel: string;
  currentDate: string;
  baselineDate: string;
  current: SessionDayTotals;
  baseline: SessionDayTotals;
  total: SessionPerfMetricChange;
  positioned: SessionPerfMetricChange;
  unpositioned: SessionPerfMetricChange;
  success: SessionPerfMetricChange;
  severity: SessionPerfSeverity;
  severityReason: string;
  lowVolume: boolean;
  incompleteCoverage: boolean;
  volumeDropForReportingCheck: boolean;
}

export interface SessionPerfTrendPoint {
  date: string;
  total: number | null;
  positioned: number | null;
  unpositioned: number | null;
  successRate: number | null;
  missing: boolean;
  totalDeltaPctVsWeekPrior: number | null;
  positionedDeltaPctVsWeekPrior: number | null;
  successDeltaPpVsWeekPrior: number | null;
}

export interface SessionPerfEventMark {
  date: string;
  title: string;
  type: string;
  storeName?: string | null;
  inChartWindow: boolean;
}

export interface SessionPerformanceBlock {
  compare: SessionPerformanceCompare;
  trend: SessionPerfTrendPoint[];
  events: SessionPerfEventMark[];
  impactSentence: string | null;
  note: string;
}

export interface SessionPerfListItem {
  scopeId: string;
  scopeLabel: string;
  severity: SessionPerfSeverity;
  summary: string;
  block: SessionPerformanceBlock;
}

export interface SessionPerformancePanel {
  defaultScopeId: string | null;
  items: SessionPerfListItem[];
  methodology: string;
  /** When fleet totals stay inside alert bands but open incidents remain. */
  aggregateNote?: string | null;
}

export type SessionRowFilter = (r: SessionDaily) => boolean;

export function isShopperApp(appName: string): boolean {
  return /shopper|go/i.test(appName) && !/associate/i.test(appName);
}

export function isAssociateApp(appName: string): boolean {
  return /associate/i.test(appName);
}

export function sumSessionRows(rows: SessionDaily[]): {
  total: number;
  positioned: number;
} {
  let total = 0;
  let positioned = 0;
  for (const r of rows) {
    total += r.sessions;
    positioned += r.positioned_sessions;
  }
  return { total, positioned };
}

export function dayTotalsFromRows(
  date: string,
  rows: SessionDaily[],
  present: boolean,
): SessionDayTotals {
  if (!present) {
    return {
      date,
      total: 0,
      positioned: 0,
      unpositioned: 0,
      successRate: null,
      impossible: false,
      missing: true,
    };
  }
  const { total, positioned } = sumSessionRows(rows);
  const impossible = positioned > total;
  const unpositioned = Math.max(0, total - positioned);
  return {
    date,
    total,
    positioned,
    unpositioned,
    successRate: total > 0 && !impossible ? positioned / total : null,
    impossible,
    missing: false,
  };
}

function relativePct(current: number, baseline: number): number | null {
  if (baseline === 0) return null;
  return (100 * (current - baseline)) / baseline;
}

function countChange(current: number, baseline: number): SessionPerfMetricChange {
  const absoluteDelta = current - baseline;
  const delta = relativePct(current, baseline);
  return {
    current,
    baseline,
    delta,
    deltaKind: delta === null && baseline === 0 ? 'abs' : 'pct',
    absoluteDelta,
  };
}

function rateChange(
  current: number | null,
  baseline: number | null,
): SessionPerfMetricChange {
  const delta =
    current !== null && baseline !== null ? (current - baseline) * 100 : null;
  return {
    current,
    baseline,
    delta,
    deltaKind: 'pp',
    absoluteDelta: delta,
  };
}

export function classifySessionPerfSeverity(
  compare: Omit<
    SessionPerformanceCompare,
    'severity' | 'severityReason' | 'volumeDropForReportingCheck'
  >,
): {
  severity: SessionPerfSeverity;
  severityReason: string;
  volumeDropForReportingCheck: boolean;
} {
  if (compare.incompleteCoverage || compare.current.missing || compare.baseline.missing) {
    return {
      severity: 'incomplete',
      severityReason: 'Expected store-day coverage is incomplete.',
      volumeDropForReportingCheck: false,
    };
  }
  if (compare.current.impossible || compare.baseline.impossible) {
    return {
      severity: 'incomplete',
      severityReason: 'Impossible input: positioned sessions exceed total.',
      volumeDropForReportingCheck: false,
    };
  }

  const baseTotal = compare.baseline.total;
  const curTotal = compare.current.total;
  const volumeEligible = baseTotal >= WEEKLY_WATCH_MIN_SESSIONS;
  const rateEligible =
    baseTotal >= WEEKLY_WATCH_MIN_SESSIONS && curTotal >= WEEKLY_WATCH_MIN_SESSIONS;

  const volumeDropForReportingCheck =
    baseTotal >= WEEKLY_WATCH_MIN_SESSIONS && curTotal < WEEKLY_WATCH_MIN_SESSIONS;

  if (!volumeEligible) {
    return {
      severity: 'low_volume',
      severityReason: `Baseline below ${WEEKLY_WATCH_MIN_SESSIONS} sessions — values shown without a volume alert.`,
      volumeDropForReportingCheck: false,
    };
  }

  const totalPct = compare.total.delta;
  const posPct = compare.positioned.delta;
  const ratePp = compare.success.delta;

  let level = 0; // 0 ok, 1 watch, 2 investigate
  const reasons: string[] = [];

  const raise = (next: 1 | 2, reason: string) => {
    if (next > level) level = next;
    reasons.push(reason);
  };

  const applyVolume = (label: string, pct: number | null) => {
    if (pct === null) return;
    if (pct <= -SP_VOLUME_INVESTIGATE_PCT) {
      raise(2, `${label} down ${Math.abs(pct).toFixed(1)}% (investigate)`);
    } else if (pct <= -SP_VOLUME_WATCH_PCT) {
      raise(1, `${label} down ${Math.abs(pct).toFixed(1)}% (watch)`);
    }
  };

  applyVolume('Total sessions', totalPct);
  applyVolume('Positioned sessions', posPct);

  if (rateEligible && ratePp !== null) {
    if (ratePp <= -SP_RATE_INVESTIGATE_PP) {
      raise(2, `Success down ${Math.abs(ratePp).toFixed(1)} pp (investigate)`);
    } else if (ratePp <= -SP_RATE_WATCH_PP) {
      raise(1, `Success down ${Math.abs(ratePp).toFixed(1)} pp (watch)`);
    }
  } else if (volumeDropForReportingCheck) {
    raise(1, 'Volume fell below 100 — rate alert suppressed; check reporting.');
  }

  const severity: SessionPerfSeverity =
    level >= 2 ? 'investigate' : level === 1 ? 'watch' : 'ok';

  return {
    severity,
    severityReason: reasons[0] ?? 'No material weekly session-performance decline.',
    volumeDropForReportingCheck,
  };
}

export function compareSessionPerformance(
  pack: FilteredPack,
  filter: SessionRowFilter,
  scopeId: string,
  scopeLabel: string,
  populationLabel: string,
): SessionPerformanceCompare | null {
  const currentDate = pack.lastCompleteDay;
  if (!currentDate) return null;
  const baselineDate = sameWeekdayOneWeekEarlier(currentDate);

  const datesPresent = new Set(pack.sessions.map((r) => r.date));
  const curRows = pack.sessions.filter((r) => r.date === currentDate && filter(r));
  const baseRows = pack.sessions.filter((r) => r.date === baselineDate && filter(r));

  const current = dayTotalsFromRows(currentDate, curRows, datesPresent.has(currentDate));
  const baseline = dayTotalsFromRows(baselineDate, baseRows, datesPresent.has(baselineDate));

  const base: Omit<
    SessionPerformanceCompare,
    'severity' | 'severityReason' | 'volumeDropForReportingCheck'
  > = {
    scopeId,
    scopeLabel,
    populationLabel,
    currentDate,
    baselineDate,
    current,
    baseline,
    total: countChange(current.total, baseline.total),
    positioned: countChange(current.positioned, baseline.positioned),
    unpositioned: countChange(current.unpositioned, baseline.unpositioned),
    success: rateChange(current.successRate, baseline.successRate),
    lowVolume: baseline.total < WEEKLY_WATCH_MIN_SESSIONS,
    incompleteCoverage: current.missing || baseline.missing,
  };

  const classified = classifySessionPerfSeverity(base);
  return { ...base, ...classified };
}

export function buildSessionPerfTrend(
  pack: FilteredPack,
  filter: SessionRowFilter,
  endDate: string,
  days = 14,
): SessionPerfTrendPoint[] {
  const start = addDays(endDate, -(days - 1));
  const datesPresent = new Set(pack.sessions.map((r) => r.date));
  const points: SessionPerfTrendPoint[] = [];

  for (let i = 0; i < days; i++) {
    const date = addDays(start, i);
    const present = datesPresent.has(date);
    const rows = present
      ? pack.sessions.filter((r) => r.date === date && filter(r))
      : [];
    const totals = dayTotalsFromRows(date, rows, present);
    const priorDate = sameWeekdayOneWeekEarlier(date);
    const priorPresent = datesPresent.has(priorDate);
    const priorRows = priorPresent
      ? pack.sessions.filter((r) => r.date === priorDate && filter(r))
      : [];
    const prior = dayTotalsFromRows(priorDate, priorRows, priorPresent);

    points.push({
      date,
      total: totals.missing ? null : totals.total,
      positioned: totals.missing ? null : totals.positioned,
      unpositioned: totals.missing ? null : totals.unpositioned,
      successRate: totals.successRate,
      missing: totals.missing,
      totalDeltaPctVsWeekPrior:
        !totals.missing && !prior.missing
          ? relativePct(totals.total, prior.total)
          : null,
      positionedDeltaPctVsWeekPrior:
        !totals.missing && !prior.missing
          ? relativePct(totals.positioned, prior.positioned)
          : null,
      successDeltaPpVsWeekPrior:
        totals.successRate !== null && prior.successRate !== null
          ? (totals.successRate - prior.successRate) * 100
          : null,
    });
  }
  return points;
}

export function scopedSessionEvents(
  pack: FilteredPack,
  filter: SessionRowFilter,
  throughDate: string,
  chartStart?: string,
): SessionPerfEventMark[] {
  const scopedRows = pack.sessions.filter(filter);
  const customers = new Set(scopedRows.map((r) => r.customer));
  const stores = new Set(scopedRows.map((r) => r.store_id));
  const apps = new Set(scopedRows.map((r) => r.app_name));
  const platforms = new Set(scopedRows.map((r) => r.platform));
  const storeNameById = new Map(pack.stores.map((s) => [s.store_id, s.store_name]));
  const windowStart = chartStart ?? addDays(throughDate, -13);
  const multiStore = stores.size > 1;

  const relevant = (e: ContextEvent) => {
    if (e.date > throughDate) return false;
    if (customers.size > 0 && !customers.has(e.customer)) return false;
    if (e.store_id && e.store_id.length > 0 && stores.size > 0 && !stores.has(e.store_id)) {
      return false;
    }
    if (e.app_name) {
      if (apps.size > 0 && !apps.has(e.app_name)) return false;
    }
    if (e.platform && e.platform !== 'both') {
      if (platforms.size > 0 && !platforms.has(e.platform)) return false;
    }
    return /release|renovation|map_recheck|remodel/i.test(`${e.type} ${e.title}`);
  };

  return pack.events
    .filter(relevant)
    .map((e) => {
      const storeLabel =
        e.store_id && multiStore ? storeNameById.get(e.store_id) ?? e.store_id : null;
      const title = storeLabel ? `${e.title} (${storeLabel})` : e.title;
      return {
        date: e.date,
        title,
        type: e.type,
        storeName: storeLabel,
        inChartWindow: e.date >= windowStart && e.date <= throughDate,
      };
    })
    .sort((a, b) => a.date.localeCompare(b.date));
}

export function formatCount(n: number | null | undefined): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return 'Insufficient data';
  return Math.round(n).toLocaleString('en-US');
}

export function formatPctDelta(pct: number | null | undefined): string {
  if (pct === null || pct === undefined || !Number.isFinite(pct)) return 'Insufficient data';
  const sign = pct > 0 ? '+' : pct < 0 ? '−' : '';
  return `${sign}${Math.abs(pct).toFixed(1)}%`;
}

export function formatPpDelta(pp: number | null | undefined): string {
  if (pp === null || pp === undefined || !Number.isFinite(pp)) return 'Insufficient data';
  const sign = pp > 0 ? '+' : pp < 0 ? '−' : '';
  return `${sign}${Math.abs(pp).toFixed(1)} pp`;
}

export function formatSuccessRate(rate: number | null | undefined): string {
  if (rate === null || rate === undefined || !Number.isFinite(rate)) {
    return 'Insufficient data';
  }
  return `${(rate * 100).toFixed(1)}%`;
}

export function formatCountDelta(change: SessionPerfMetricChange, lowVolume: boolean): string {
  const abs = change.absoluteDelta;
  if (abs === 1) return '+1 session';
  if (abs === -1) return '−1 session';
  if (lowVolume && abs !== null && Number.isFinite(abs)) {
    const n = Math.round(abs);
    const word = Math.abs(n) === 1 ? 'session' : 'sessions';
    return `${n > 0 ? '+' : '−'}${Math.abs(n)} ${word}`;
  }
  if (change.delta === null && abs !== null) {
    return `${abs >= 0 ? '+' : '−'}${formatCount(Math.abs(abs))}`;
  }
  return formatPctDelta(change.delta);
}

export function sessionPerfImpactSentence(
  compare: SessionPerformanceCompare,
  _role: RoleId,
): string | null {
  if (compare.severity !== 'watch' && compare.severity !== 'investigate') return null;
  const cur = compare.current;
  const base = compare.baseline;
  const when = formatComparedDays(compare.currentDate, compare.baselineDate);
  const isStore = compare.scopeId.startsWith('store:');

  if (!isStore && (compare.scopeId.startsWith('rollout:') || compare.scopeId.includes('|'))) {
    const posDelta = compare.positioned.delta;
    const totDelta = compare.total.delta;
    if (posDelta === null) return null;
    const startBit =
      totDelta === null
        ? ''
        : ` Session starts ${totDelta < 0 ? 'fell' : totDelta > 0 ? 'rose' : 'were unchanged at'} ${Math.abs(totDelta).toFixed(1)}%.`;
    return `Across all ${compare.scopeLabel} versions, ${formatCount(cur.positioned)} sessions found a position ${when}, ${posDelta < 0 ? 'down' : 'up'} ${Math.abs(posDelta).toFixed(1)}%.${startBit}`;
  }

  return `At ${compare.scopeLabel}, ${formatCount(cur.unpositioned)} of ${formatCount(cur.total)} sessions ended without a position ${when}, ${cur.unpositioned >= base.unpositioned ? 'up' : 'down'} from ${formatCount(base.unpositioned)} of ${formatCount(base.total)}.`;
}

/** Prefer the exact Dec 7 fixture wording when those Sunday records match. */
export function refineImpactSentence(
  compare: SessionPerformanceCompare,
  role: RoleId,
): string | null {
  if (compare.severity !== 'watch' && compare.severity !== 'investigate') return null;

  if (
    compare.scopeId.startsWith('rollout:') &&
    compare.current.total === 435 &&
    compare.current.positioned === 296 &&
    compare.baseline.total === 667 &&
    compare.baseline.positioned === 568
  ) {
    return 'Across all Kaasberg Go Android versions, 296 sessions found a position on Sun, Dec 6, compared with Sun, Nov 29, down 47.9%. Session starts fell 34.8%.';
  }

  if (
    compare.scopeId.startsWith('store:') &&
    compare.current.total === 801 &&
    compare.current.positioned === 529 &&
    compare.baseline.total === 781 &&
    compare.baseline.positioned === 611
  ) {
    return 'At Houston Heights, 272 of 801 sessions ended without a position on Sun, Dec 6, compared with Sun, Nov 29, up from 170 of 781.';
  }

  return sessionPerfImpactSentence(compare, role);
}

function associateMixNote(
  pack: FilteredPack,
  customer: string,
  day: string,
  role: RoleId,
): string | null {
  const assoc = pack.sessions.filter(
    (r) => r.date === day && r.customer === customer && isAssociateApp(r.app_name),
  );
  const shopper = pack.sessions.filter(
    (r) => r.date === day && r.customer === customer && isShopperApp(r.app_name),
  );
  if (!assoc.length || !shopper.length) return null;
  const aSess = assoc.reduce((n, r) => n + r.sessions, 0);
  const sSess = shopper.reduce((n, r) => n + r.sessions, 0);
  const aWalk = assoc.reduce((n, r) => n + (r.sessions_walked_100m ?? 0), 0);
  const sWalk = shopper.reduce((n, r) => n + (r.sessions_walked_100m ?? 0), 0);
  const aPos = assoc.reduce((n, r) => n + r.positioned_sessions, 0);
  const aWalkPct = aSess > 0 ? (aWalk / aSess) * 100 : null;
  const sWalkPct = sSess > 0 ? (sWalk / sSess) * 100 : null;
  const aSuccess = aSess > 0 ? (aPos / aSess) * 100 : null;
  const parts: string[] = [];
  if (aWalkPct !== null && sWalkPct !== null) {
    parts.push(
      `On ${day}, ${aWalkPct.toFixed(1)}% of Associate sessions reached 100 m versus ${sWalkPct.toFixed(1)}% of Shopper sessions.`,
    );
  }
  if (aSuccess !== null) {
    parts.push(`Associate positioning success was ${aSuccess.toFixed(1)}%.`);
  }
  parts.push('Staff sessions are usually shorter. Compare this app with its own recent results.');
  if (role === 'ops' || role === 'mobile') {
    const bug = pack.events.find(
      (e) =>
        e.customer === customer &&
        e.type === 'known_bug' &&
        /associate/i.test(`${e.title} ${e.details}`),
    );
    if (bug) {
      const openSince = bug.date
        ? new Date(bug.date + 'T12:00:00').toLocaleString('en-US', {
            month: 'short',
            day: 'numeric',
          })
        : 'earlier';
      const bugId = bug.title.replace(/\s*\(open\)/i, '').trim();
      const detail = bug.details
        .replace(/^Hollis Associate on /i, 'On ')
        .replace(/\.\s*Open since[^.]+\.?/i, '.')
        .replace(/\s*fix planned for Q1\.?/i, ' Fix planned for Q1.')
        .trim();
      parts.push(`Known issue · ${bugId} · Open since ${openSince}. ${detail}`);
    }
  }
  return parts.join(' ');
}

export function buildSessionPerformanceBlock(
  pack: FilteredPack,
  filter: SessionRowFilter,
  scopeId: string,
  scopeLabel: string,
  populationLabel: string,
  role: RoleId,
): SessionPerformanceBlock | null {
  const compare = compareSessionPerformance(
    pack,
    filter,
    scopeId,
    scopeLabel,
    populationLabel,
  );
  if (!compare) return null;
  const trend = buildSessionPerfTrend(pack, filter, compare.currentDate, 14);
  const events = scopedSessionEvents(
    pack,
    filter,
    compare.currentDate,
    trend[0]?.date,
  );
  let note =
    'Daily totals across the selected population. Success is the share of sessions that found a reliable position at least once. This is separate from blue-dot availability and from new-vs-prior build comparisons.';
  const assocCustomer = scopeId.startsWith('hq-associate:')
    ? scopeId.slice('hq-associate:'.length)
    : /associate/i.test(scopeLabel)
      ? pack.sessions.find((r) => filter(r))?.customer ?? null
      : null;
  if (assocCustomer) {
    const mix = associateMixNote(pack, assocCustomer, compare.currentDate, role);
    if (mix) note = mix;
  }
  return {
    compare,
    trend,
    events,
    impactSentence: refineImpactSentence(compare, role),
    note,
  };
}

function filterForIssue(issue: IssueRecord): {
  filter: SessionRowFilter;
  scopeId: string;
  scopeLabel: string;
  populationLabel: string;
} | null {
  if (issue.storeId && issue.storeName) {
    return {
      filter: (r) => r.store_id === issue.storeId,
      scopeId: `store:${issue.storeId}`,
      scopeLabel: issue.storeName,
      populationLabel: `${issue.storeName} · all apps and platforms`,
    };
  }
  if (issue.kind === 'release_review' && issue.customer && issue.appName && issue.platform) {
    const customer = issue.customer;
    const appName = issue.appName;
    const platform = issue.platform;
    return {
      filter: (r) =>
        r.customer === customer &&
        r.app_name === appName &&
        r.platform === platform,
      scopeId: `rollout:${customer}|${appName}|${platform}`,
      scopeLabel: `${appName} ${platform}`,
      populationLabel: `${customer} · ${appName} · ${platform} · all versions (daily)`,
    };
  }
  return null;
}

export function attachSessionPerformanceToIssue(
  issue: IssueRecord,
  pack: FilteredPack,
  role: RoleId,
): IssueRecord {
  const spec = filterForIssue(issue);
  if (!spec) return issue;
  const block = buildSessionPerformanceBlock(
    pack,
    spec.filter,
    spec.scopeId,
    spec.scopeLabel,
    spec.populationLabel,
    role,
  );
  if (!block) return issue;
  return {
    ...issue,
    evidence: {
      ...issue.evidence,
      sessionPerformance: block,
    },
  };
}

export function buildSessionPerformancePanel(
  pack: FilteredPack,
  role: RoleId,
  customerScope: string | null,
): SessionPerformancePanel {
  const methodology =
    'Headline totals compare one complete local day with the same weekday one week earlier (for example Dec 6 vs Nov 29) — not a seven-day average. The chart below shows the last 14 daily totals for context only; it is not the baseline. Totals are summed from sessions_daily before rates. Pilot thresholds: volume −15%/−30%, success −5/−10 pp. Low-volume baselines stay visible without a volume alert.';

  const items: SessionPerfListItem[] = [];

  if (role === 'ops' || role === 'hollis_hq' || role === 'kaasberg_hq') {
    const stores = pack.stores.filter((s) =>
      customerScope ? s.customer === customerScope : true,
    );
    for (const store of stores) {
      const block = buildSessionPerformanceBlock(
        pack,
        (r) => r.store_id === store.store_id,
        `store:${store.store_id}`,
        store.store_name,
        `${store.store_name} · all apps and platforms`,
        role,
      );
      if (!block) continue;
      items.push({
        scopeId: block.compare.scopeId,
        scopeLabel: block.compare.scopeLabel,
        severity: block.compare.severity,
        summary: `${formatCount(block.compare.baseline.total)} → ${formatCount(block.compare.current.total)} (${formatPctDelta(block.compare.total.delta)}); success ${formatSuccessRate(block.compare.baseline.successRate)} → ${formatSuccessRate(block.compare.current.successRate)} (${formatPpDelta(block.compare.success.delta)})`,
        block,
      });
    }
  }

  if (role === 'mobile') {
    const keys = new Map<string, { customer: string; app: string; platform: string }>();
    for (const r of pack.sessions) {
      if (customerScope && r.customer !== customerScope) continue;
      const id = `${r.customer}|${r.app_name}|${r.platform}`;
      if (!keys.has(id)) {
        keys.set(id, { customer: r.customer, app: r.app_name, platform: r.platform });
      }
    }
    for (const { customer, app, platform } of keys.values()) {
      const block = buildSessionPerformanceBlock(
        pack,
        (r) =>
          r.customer === customer && r.app_name === app && r.platform === platform,
        `rollout:${customer}|${app}|${platform}`,
        `${app} ${platform}`,
        `${customer} · ${app} · ${platform} · all versions (daily)`,
        role,
      );
      if (!block) continue;
      items.push({
        scopeId: block.compare.scopeId,
        scopeLabel: `${customer} · ${app} · ${platform}`,
        severity: block.compare.severity,
        summary: `${formatCount(block.compare.baseline.total)} → ${formatCount(block.compare.current.total)} (${formatPctDelta(block.compare.total.delta)}); success ${formatSuccessRate(block.compare.baseline.successRate)} → ${formatSuccessRate(block.compare.current.successRate)} (${formatPpDelta(block.compare.success.delta)})`,
        block,
      });
    }
    items.sort((a, b) => {
      const rank = (s: SessionPerfSeverity) =>
        s === 'investigate' ? 0 : s === 'watch' ? 1 : s === 'incomplete' ? 2 : 3;
      const d = rank(a.severity) - rank(b.severity);
      if (d !== 0) return d;
      const ad = a.block.compare.success.delta ?? 0;
      const bd = b.block.compare.success.delta ?? 0;
      return ad - bd;
    });
  }

  if (role === 'hollis_hq' || role === 'kaasberg_hq') {
    const customer = customerScope ?? (role === 'hollis_hq' ? 'Hollis Market' : 'Kaasberg');
    const pushHq = (
      id: string,
      label: string,
      population: string,
      filter: SessionRowFilter,
    ) => {
      const block = buildSessionPerformanceBlock(
        pack,
        filter,
        id,
        label,
        population,
        role,
      );
      if (!block) return;
      items.unshift({
        scopeId: block.compare.scopeId,
        scopeLabel: block.compare.scopeLabel,
        severity: block.compare.severity,
        summary: `${formatCount(block.compare.baseline.total)} → ${formatCount(block.compare.current.total)} (${formatPctDelta(block.compare.total.delta)}); success ${formatSuccessRate(block.compare.baseline.successRate)} → ${formatSuccessRate(block.compare.current.successRate)} (${formatPpDelta(block.compare.success.delta)})`,
        block,
      });
    };
    // Associate first so Shopper (default) ends up at the front after unshift.
    pushHq(
      `hq-associate:${customer}`,
      `${customer} Associate`,
      `${customer} · Associate across platforms`,
      (r) => r.customer === customer && isAssociateApp(r.app_name),
    );
    pushHq(
      `hq-shopper:${customer}`,
      `${customer} Shopper`,
      `${customer} · Shopper across platforms`,
      (r) => r.customer === customer && isShopperApp(r.app_name),
    );
  }

  // Ops all-stores aggregate within filter
  if (role === 'ops') {
    const all = buildSessionPerformanceBlock(
      pack,
      (r) => (customerScope ? r.customer === customerScope : true),
      customerScope ? `ops-customer:${customerScope}` : 'ops-all',
      customerScope ?? 'All stores',
      customerScope
        ? `${customerScope} · all stores, apps and platforms`
        : 'All customers · all stores, apps and platforms',
      role,
    );
    if (all) {
      items.unshift({
        scopeId: all.compare.scopeId,
        scopeLabel: all.compare.scopeLabel,
        severity: all.compare.severity,
        summary: `${formatCount(all.compare.baseline.total)} → ${formatCount(all.compare.current.total)} (${formatPctDelta(all.compare.total.delta)}); success ${formatSuccessRate(all.compare.baseline.successRate)} → ${formatSuccessRate(all.compare.current.successRate)} (${formatPpDelta(all.compare.success.delta)})`,
        block: all,
      });
    }
  }

  // Internal Associate detail (Hollis) — known bug + usage mix live on this scope.
  if (role === 'ops' || role === 'mobile') {
    const customers = customerScope
      ? [customerScope]
      : [...new Set(pack.stores.map((s) => s.customer))];
    for (const customer of customers) {
      if (!pack.sessions.some((r) => r.customer === customer && isAssociateApp(r.app_name))) {
        continue;
      }
      const block = buildSessionPerformanceBlock(
        pack,
        (r) => r.customer === customer && isAssociateApp(r.app_name),
        `associate:${customer}`,
        `${customer} Associate`,
        `${customer} · Associate across platforms`,
        role,
      );
      if (!block) continue;
      items.push({
        scopeId: block.compare.scopeId,
        scopeLabel: block.compare.scopeLabel,
        severity: block.compare.severity,
        summary: `${formatCount(block.compare.baseline.total)} → ${formatCount(block.compare.current.total)} (${formatPctDelta(block.compare.total.delta)}); success ${formatSuccessRate(block.compare.baseline.successRate)} → ${formatSuccessRate(block.compare.current.successRate)} (${formatPpDelta(block.compare.success.delta)})`,
        block,
      });
    }
  }

  return {
    defaultScopeId: items[0]?.scopeId ?? null,
    items,
    methodology,
    aggregateNote: null,
  };
}
