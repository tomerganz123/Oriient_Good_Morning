import { addDays, formatIsoRange, formatMonthDay } from './calendar';
import {
  detectReleaseReviews,
  isLiveStoreDay,
  measureShopperRolloutGaps,
} from './detect';
import { poolSessions } from './compare';
import { joinSessionsWithLogs } from './parse';
import { deltaPp, formatPp, formatRatePct, rate } from './rates';
import { classifyRolloutOutcomes } from './kpis';
import {
  RELEASE_GAP_PP,
  RELEASE_REVIEW_MIN,
  RELEASE_STORE_MIN,
  RELEASE_WATCH_MIN,
  type FilteredPack,
  type SessionDaily,
} from './types';

const DATASET_OPEN = '2026-11-09';
const SENSOR_REASON = 'SENSORS_FAILED_TO_RESTART';
/** Critical restart-rise threshold for SDK health (pp). */
export const SDK_HEALTH_CRITICAL_SENSOR_PP = 5;
/** Warning restart-rise threshold for SDK health (pp). */
export const SDK_HEALTH_WARNING_SENSOR_PP = 2;
/** Warning positioning decline threshold (pp). */
export const SDK_HEALTH_WARNING_GAP_PP = 5;

export type SdkHealthStatus =
  | 'critical'
  | 'warning'
  | 'warning_early'
  | 'stable'
  | 'baseline'
  | 'insufficient';

export interface SdkHealthRow {
  id: string;
  customer: string;
  appName: string;
  bundleId: string;
  platform: string;
  appVersion: string;
  sdkVersion: string;
  status: SdkHealthStatus;
  statusLabel: string;
  /** Starts in the labeled comparison (or self) window. */
  starts: number;
  newPositioned: number;
  positioningRate: number | null;
  positioningDeltaPp: number | null;
  restartFailureRate: number | null;
  restartDeltaPp: number | null;
  /** Latest complete day share among customer+bundle+platform. */
  sessionShare: number | null;
  sessionShareDate: string;
  affectedStores: number | null;
  windowStart: string | null;
  windowEnd: string | null;
  priorAppVersion: string | null;
  priorSdkVersion: string | null;
  priorStarts: number | null;
  priorPositioned: number | null;
  priorRestartRate: number | null;
  reason: string;
  reviewEligible: boolean;
  linkedIssueId: string | null;
  /** Same-SDK peer sentence; null when none or peers hidden by scope. */
  peerComparison: string | null;
  /** True when peers exist outside the current customer scope. */
  peersHiddenByScope: boolean;
}

export interface SdkHealthPanel {
  distinctSdkVersions: number;
  activeBuildCount: number;
  rolloutsNeedingReview: number;
  headerLabel: string;
  sdkVersions: string[];
  rows: SdkHealthRow[];
}

type BuildId = {
  customer: string;
  bundle_id: string;
  platform: string;
  app_name: string;
  app_version: string;
  sdk_version: string;
};

function buildKey(b: BuildId): string {
  return `${b.customer}|${b.bundle_id}|${b.platform}|${b.app_version}|${b.sdk_version}`;
}

function statusLabel(s: SdkHealthStatus): string {
  switch (s) {
    case 'critical':
      return 'Critical';
    case 'warning':
      return 'Warning';
    case 'warning_early':
      return 'Warning · early signal';
    case 'stable':
      return 'Stable';
    case 'baseline':
      return 'Baseline';
    case 'insufficient':
      return 'Insufficient data';
  }
}

function statusRank(s: SdkHealthStatus): number {
  switch (s) {
    case 'critical':
      return 0;
    case 'warning_early':
      return 1;
    case 'warning':
      return 2;
    case 'stable':
      return 3;
    case 'insufficient':
      return 4;
    case 'baseline':
      return 5;
  }
}

function lastNDays(end: string, n: number): string[] {
  const out: string[] = [];
  for (let i = n - 1; i >= 0; i--) out.push(addDays(end, -i));
  return out;
}

function firstSeenMap(pack: FilteredPack): Map<string, string> {
  const map = new Map<string, string>();
  const sorted = [...pack.sessions].sort((a, b) => a.date.localeCompare(b.date));
  for (const s of sorted) {
    const key = buildKey(s);
    if (!map.has(key)) map.set(key, s.date);
  }
  return map;
}

function priorOnDates(
  pack: FilteredPack,
  neu: BuildId,
  dates: Set<string>,
): BuildId | null {
  const volumes = new Map<string, { pair: BuildId; sessions: number }>();
  for (const s of pack.sessions) {
    if (!dates.has(s.date)) continue;
    if (s.customer !== neu.customer || s.bundle_id !== neu.bundle_id || s.platform !== neu.platform)
      continue;
    if (s.app_version === neu.app_version && s.sdk_version === neu.sdk_version) continue;
    if (!isLiveStoreDay(pack, s.date, s.store_id)) continue;
    const key = buildKey(s);
    const cur = volumes.get(key) ?? {
      pair: {
        customer: s.customer,
        bundle_id: s.bundle_id,
        platform: s.platform,
        app_name: s.app_name,
        app_version: s.app_version,
        sdk_version: s.sdk_version,
      },
      sessions: 0,
    };
    cur.sessions += s.sessions;
    volumes.set(key, cur);
  }
  let best: { pair: BuildId; sessions: number } | null = null;
  for (const v of volumes.values()) {
    if (!best || v.sessions > best.sessions) best = v;
  }
  return best?.pair ?? null;
}

function filterBuild(
  rows: SessionDaily[],
  b: BuildId,
  dates: Set<string>,
  pack: FilteredPack,
): SessionDaily[] {
  return rows.filter(
    (r) =>
      dates.has(r.date) &&
      r.customer === b.customer &&
      r.bundle_id === b.bundle_id &&
      r.platform === b.platform &&
      r.app_version === b.app_version &&
      r.sdk_version === b.sdk_version &&
      isLiveStoreDay(pack, r.date, r.store_id),
  );
}

function sensorStats(
  groups: ReturnType<typeof joinSessionsWithLogs>['groups'],
  b: BuildId,
  dates: Set<string>,
  pack: FilteredPack,
  logsPresent: boolean,
): { rate: number | null; count: number; sessions: number } {
  const matched = groups.filter(
    (g) =>
      dates.has(g.date) &&
      g.customer === b.customer &&
      g.bundle_id === b.bundle_id &&
      g.platform === b.platform &&
      g.app_version === b.app_version &&
      g.sdk_version === b.sdk_version &&
      isLiveStoreDay(pack, g.date, g.store_id),
  );
  const sessions = matched.reduce((a, g) => a + g.sessions, 0);
  if (!logsPresent) return { rate: null, count: 0, sessions };
  const count = matched.reduce((a, g) => a + (g.endReasons[SENSOR_REASON] ?? 0), 0);
  return { rate: rate(count, sessions).rate, count, sessions };
}

function confirmingStoreCount(
  pack: FilteredPack,
  neu: BuildId,
  prior: BuildId,
  dates: string[],
): number {
  const byStore = new Map<string, { nPos: number; nSes: number; oPos: number; oSes: number }>();
  for (const d of dates) {
    const dayStores = new Set(
      pack.sessions
        .filter(
          (s) =>
            s.date === d &&
            s.customer === neu.customer &&
            s.bundle_id === neu.bundle_id &&
            s.platform === neu.platform &&
            isLiveStoreDay(pack, s.date, s.store_id),
        )
        .map((s) => s.store_id),
    );
    for (const storeId of dayStores) {
      const nRows = pack.sessions.filter(
        (s) =>
          s.date === d &&
          s.store_id === storeId &&
          s.app_version === neu.app_version &&
          s.sdk_version === neu.sdk_version,
      );
      const oRows = pack.sessions.filter(
        (s) =>
          s.date === d &&
          s.store_id === storeId &&
          s.app_version === prior.app_version &&
          s.sdk_version === prior.sdk_version,
      );
      const n = poolSessions(nRows);
      const o = poolSessions(oRows);
      if (n.sessions < RELEASE_STORE_MIN || o.sessions < RELEASE_STORE_MIN) continue;
      const gap = deltaPp(rate(n.positioned, n.sessions).rate, rate(o.positioned, o.sessions).rate);
      if (gap === null || gap > -RELEASE_GAP_PP) continue;
      const cur = byStore.get(storeId) ?? { nPos: 0, nSes: 0, oPos: 0, oSes: 0 };
      cur.nPos += n.positioned;
      cur.nSes += n.sessions;
      cur.oPos += o.positioned;
      cur.oSes += o.sessions;
      byStore.set(storeId, cur);
    }
  }
  let count = 0;
  for (const s of byStore.values()) {
    const gap = deltaPp(rate(s.nPos, s.nSes).rate, rate(s.oPos, s.oSes).rate);
    if (gap !== null && gap <= -RELEASE_GAP_PP) count += 1;
  }
  return count;
}

function classifyStatus(opts: {
  isBaselineOnly: boolean;
  hasPrior: boolean;
  newStarts: number;
  oldStarts: number;
  overlapDates: number;
  gapPp: number | null;
  sensorRisePp: number | null;
  restartKnown: boolean;
  releaseUrgency: 'action' | 'watch' | null;
}): { status: SdkHealthStatus; reason: string } {
  if (opts.isBaselineOnly) {
    return {
      status: 'baseline',
      reason: 'This row is the comparison build for a newer release and has no comparison of its own.',
    };
  }
  if (!opts.hasPrior) {
    return {
      status: 'insufficient',
      reason: 'No comparable prior build on overlapping dates in the last seven completed days.',
    };
  }
  if (opts.newStarts < RELEASE_WATCH_MIN || opts.oldStarts < RELEASE_WATCH_MIN) {
    return {
      status: 'insufficient',
      reason: `Fewer than ${RELEASE_WATCH_MIN} starts on at least one side of the comparison.`,
    };
  }
  if (!opts.restartKnown && opts.gapPp === null) {
    return {
      status: 'insufficient',
      reason: 'Required telemetry is missing for this comparison.',
    };
  }

  const mature =
    opts.newStarts >= RELEASE_REVIEW_MIN &&
    opts.oldStarts >= RELEASE_REVIEW_MIN &&
    opts.overlapDates >= 2;

  const posCritical = opts.gapPp !== null && opts.gapPp <= -RELEASE_GAP_PP;
  const sensCritical =
    opts.sensorRisePp !== null && opts.sensorRisePp >= SDK_HEALTH_CRITICAL_SENSOR_PP;
  const posWarn = opts.gapPp !== null && opts.gapPp <= -SDK_HEALTH_WARNING_GAP_PP;
  const sensWarn =
    opts.sensorRisePp !== null && opts.sensorRisePp >= SDK_HEALTH_WARNING_SENSOR_PP;

  if (!mature) {
    if (opts.releaseUrgency === 'watch' || posWarn || sensWarn) {
      return {
        status: 'warning_early',
        reason:
          opts.releaseUrgency === 'watch'
            ? 'Early watch: sample is still building; confirmation pending.'
            : 'Material early signal before the 100-start and two-date minimum.',
      };
    }
    return {
      status: 'insufficient',
      reason: 'Too little evidence to declare stability and no material signal yet.',
    };
  }

  if (posCritical || sensCritical) {
    return {
      status: 'critical',
      reason: posCritical
        ? `Positioning fell by at least ${RELEASE_GAP_PP} pp with a mature sample.`
        : `Restart failures rose by at least ${SDK_HEALTH_CRITICAL_SENSOR_PP} pp with a mature sample.`,
    };
  }
  if (posWarn || sensWarn) {
    return {
      status: 'warning',
      reason: posWarn
        ? `Positioning fell by at least ${SDK_HEALTH_WARNING_GAP_PP} pp, below the critical threshold.`
        : `Restart failures rose by at least ${SDK_HEALTH_WARNING_SENSOR_PP} pp, below the critical threshold.`,
    };
  }
  return {
    status: 'stable',
    reason: 'Mature sample with complete evidence; neither warning threshold met.',
  };
}

function peerSentence(
  row: {
    customer: string;
    appName: string;
    platform: string;
    sdkVersion: string;
    positioningDeltaPp: number | null;
    windowStart: string | null;
    windowEnd: string | null;
  },
  peers: SdkHealthRow[],
): string | null {
  if (row.positioningDeltaPp === null || row.positioningDeltaPp > -SDK_HEALTH_WARNING_GAP_PP) {
    return null;
  }
  const samePlatform = peers.filter(
    (p) =>
      p.sdkVersion === row.sdkVersion &&
      p.platform === row.platform &&
      p.customer !== row.customer &&
      p.status !== 'baseline',
  );
  if (!samePlatform.length) {
    const any = peers.filter(
      (p) => p.sdkVersion === row.sdkVersion && p.customer !== row.customer && p.status !== 'baseline',
    );
    if (!any.length) return null;
  }
  const peer =
    samePlatform.find((p) => p.status === 'stable') ??
    samePlatform[0] ??
    peers.find((p) => p.sdkVersion === row.sdkVersion && p.customer !== row.customer);
  if (!peer) return null;

  // Prefer a simple same-SDK statement when peer table windows differ.
  if (
    peer.positioningDeltaPp === null ||
    peer.windowStart !== row.windowStart ||
    peer.windowEnd !== row.windowEnd
  ) {
    return `${peer.appName} on ${peer.platform} also uses SDK ${row.sdkVersion} and shows no comparable decline.`;
  }

  const selfVerb =
    row.positioningDeltaPp < 0
      ? `fell ${Math.abs(row.positioningDeltaPp).toFixed(1)} points`
      : `rose ${row.positioningDeltaPp.toFixed(1)} points`;
  const peerVerb =
    peer.positioningDeltaPp < 0
      ? `fell ${Math.abs(peer.positioningDeltaPp).toFixed(1)} points`
      : peer.positioningDeltaPp > 0
        ? `rose ${peer.positioningDeltaPp.toFixed(1)} points`
        : 'was unchanged';
  const dates =
    row.windowStart && row.windowEnd
      ? ` (${formatIsoRange(row.windowStart, row.windowEnd)})`
      : '';
  return `On SDK ${row.sdkVersion}, positioning ${selfVerb} for ${row.appName} on ${row.platform} and ${peerVerb} for ${peer.appName} on ${peer.platform}${dates}. Check how ${row.customer.split(' ')[0]} handles sensor restarts after pause and resume.`;
}

/**
 * Mobile-only SDK & Version Health inventory for the selected morning/scope.
 * Live stores only. Does not change KPIs or incident ranking.
 */
export function buildSdkHealthPanel(pack: FilteredPack): SdkHealthPanel | null {
  const lastDay = pack.lastCompleteDay;
  if (!lastDay) return null;

  const reviewCount = classifyRolloutOutcomes(pack).filter((s) => s.outcome === 'review').length;
  const releases = detectReleaseReviews(pack);
  const releaseByKey = new Map(
    releases.map((r) => [
      `${r.customer}|${r.bundleId ?? ''}|${r.platform ?? ''}|${String(r.evidence.counts.new_version ?? '')}|${String(r.evidence.counts.new_sdk ?? '')}`,
      r,
    ]),
  );
  // Also index without requiring exact sdk match for linking.
  const releaseByApp = new Map(
    releases.map((r) => [`${r.customer}|${r.bundleId ?? ''}|${r.platform ?? ''}`, r]),
  );

  const firstSeen = firstSeenMap(pack);
  const seven = lastNDays(lastDay, 7);
  const sevenSet = new Set(seven);
  const { groups } = joinSessionsWithLogs(pack.sessions, pack.logs);

  // Active builds: ≥1 live-store start on last complete day.
  const activeMap = new Map<string, BuildId & { dayStarts: number }>();
  for (const s of pack.sessions) {
    if (s.date !== lastDay) continue;
    if (!isLiveStoreDay(pack, s.date, s.store_id)) continue;
    const key = buildKey(s);
    const cur = activeMap.get(key) ?? {
      customer: s.customer,
      bundle_id: s.bundle_id,
      platform: s.platform,
      app_name: s.app_name,
      app_version: s.app_version,
      sdk_version: s.sdk_version,
      dayStarts: 0,
    };
    cur.dayStarts += s.sessions;
    activeMap.set(key, cur);
  }
  const active = [...activeMap.values()];
  if (!active.length) return null;

  // Which keys are priors for a newer active build?
  const usedAsPrior = new Set<string>();
  const measures = measureShopperRolloutGaps(pack);
  for (const m of measures) {
    // Find active new build matching measure
    const neu = active.find(
      (a) =>
        a.customer === m.customer &&
        a.platform === m.platform &&
        a.app_name === m.appName &&
        a.app_version === m.newVersion,
    );
    if (!neu) continue;
    const prior = active.find(
      (a) =>
        a.customer === m.customer &&
        a.platform === m.platform &&
        a.app_version === m.priorVersion &&
        a.bundle_id === neu.bundle_id,
    );
    if (prior) usedAsPrior.add(buildKey(prior));
  }

  const rows: SdkHealthRow[] = [];

  for (const b of active) {
    const key = buildKey(b);
    const seen = firstSeen.get(key) ?? lastDay;
    const isNewRollout = seen > DATASET_OPEN;

    // Comparison window: release-style when new; else last seven days (self only).
    let windowStart: string;
    let windowEnd: string;
    if (isNewRollout) {
      const endCap = addDays(seen, 6);
      windowStart = seen;
      windowEnd = endCap < lastDay ? endCap : lastDay;
    } else {
      windowStart = seven[0];
      windowEnd = lastDay;
    }
    // Overlap with last seven completed days for prior matching.
    const overlapDates = seven.filter((d) => d >= windowStart && d <= windowEnd);
    const dateSet = new Set(overlapDates.length ? overlapDates : [windowEnd]);
    if (isNewRollout) {
      // Keep full release window for totals (matches existing rollout KPIs).
      const fullDates = [
        ...new Set(
          pack.sessions
            .map((s) => s.date)
            .filter((d) => d >= windowStart && d <= windowEnd),
        ),
      ].sort();
      for (const d of fullDates) dateSet.add(d);
    }

    const dates = [...dateSet].sort();
    const dateSetFinal = new Set(dates);
    const prior = isNewRollout ? priorOnDates(pack, b, dateSetFinal) : null;
    const isBaselineOnly = usedAsPrior.has(key) && !isNewRollout;

    const newRows = filterBuild(pack.sessions, b, dateSetFinal, pack);
    const newPool = poolSessions(newRows);
    const logsForBuild = pack.logs.some(
      (l) =>
        l.customer === b.customer &&
        l.bundle_id === b.bundle_id &&
        l.platform === b.platform &&
        l.app_version === b.app_version &&
        l.sdk_version === b.sdk_version &&
        dateSetFinal.has(l.date),
    );
    const newSensor = sensorStats(groups, b, dateSetFinal, pack, logsForBuild);

    let priorPool = { positioned: 0, sessions: 0 };
    let priorSensor = { rate: null as number | null, count: 0, sessions: 0 };
    if (prior) {
      const oldRows = filterBuild(pack.sessions, prior, dateSetFinal, pack);
      priorPool = poolSessions(oldRows);
      const priorLogs = pack.logs.some(
        (l) =>
          l.customer === prior.customer &&
          l.bundle_id === prior.bundle_id &&
          l.platform === prior.platform &&
          l.app_version === prior.app_version &&
          l.sdk_version === prior.sdk_version &&
          dateSetFinal.has(l.date),
      );
      priorSensor = sensorStats(groups, prior, dateSetFinal, pack, priorLogs);
    }

    const newRate = rate(newPool.positioned, newPool.sessions).rate;
    const oldRate = prior
      ? rate(priorPool.positioned, priorPool.sessions).rate
      : null;
    const gapPp = prior ? deltaPp(newRate, oldRate) : null;
    const sensorRisePp =
      prior && newSensor.rate !== null && priorSensor.rate !== null
        ? deltaPp(newSensor.rate, priorSensor.rate)
        : null;

    // Latest-day session share among customer+bundle+platform (live).
    const dayPeers = pack.sessions.filter(
      (s) =>
        s.date === lastDay &&
        s.customer === b.customer &&
        s.bundle_id === b.bundle_id &&
        s.platform === b.platform &&
        isLiveStoreDay(pack, s.date, s.store_id),
    );
    const dayTotal = dayPeers.reduce((a, s) => a + s.sessions, 0);
    const dayBuild = dayPeers
      .filter((s) => s.app_version === b.app_version && s.sdk_version === b.sdk_version)
      .reduce((a, s) => a + s.sessions, 0);
    const sessionShare = dayTotal > 0 ? dayBuild / dayTotal : null;

    const release =
      releaseByKey.get(key) ??
      releaseByApp.get(`${b.customer}|${b.bundle_id}|${b.platform}`) ??
      null;
    const releaseUrgency =
      release &&
      String(release.evidence.counts.new_version ?? '') === b.app_version
        ? (release.urgency as 'action' | 'watch')
        : null;

    const overlapCount = dates.filter((d) => sevenSet.has(d)).length;
    const { status, reason: baseReason } = classifyStatus({
      isBaselineOnly: isBaselineOnly || (!isNewRollout && usedAsPrior.has(key)),
      hasPrior: Boolean(prior) && !isBaselineOnly,
      newStarts: newPool.sessions,
      oldStarts: priorPool.sessions,
      overlapDates: Math.max(overlapCount, dates.length),
      gapPp,
      sensorRisePp,
      restartKnown: logsForBuild,
      releaseUrgency,
    });

    let affectedStores: number | null = null;
    if (prior && status !== 'baseline' && status !== 'insufficient') {
      affectedStores = confirmingStoreCount(pack, b, prior, dates);
    } else if (status === 'insufficient' || status === 'baseline') {
      affectedStores = null;
    }

    const reviewEligible = releaseUrgency === 'action';
    let reason = baseReason;
    if (reviewEligible && status === 'critical') {
      reason += ' Existing detectors mark this rollout for review (pause recommendation).';
    } else if (status === 'critical' && !reviewEligible) {
      reason +=
        ' Severity reflects the measured change; confirmation rules for a rollout review are not fully met.';
    }

    // Align window labels with measure when available (Hollis live totals).
    const measure = measures.find(
      (m) =>
        m.customer === b.customer &&
        m.platform === b.platform &&
        m.appName === b.app_name &&
        m.newVersion === b.app_version,
    );
    if (measure && isNewRollout) {
      windowStart = measure.windowStart;
      windowEnd = measure.windowEnd;
    }

    rows.push({
      id: key,
      customer: b.customer,
      appName: b.app_name,
      bundleId: b.bundle_id,
      platform: b.platform,
      appVersion: b.app_version,
      sdkVersion: b.sdk_version,
      status,
      statusLabel: statusLabel(status),
      starts: newPool.sessions,
      newPositioned: newPool.positioned,
      positioningRate: newRate,
      positioningDeltaPp: isBaselineOnly ? null : gapPp,
      restartFailureRate: newSensor.rate,
      restartDeltaPp: isBaselineOnly ? null : sensorRisePp,
      sessionShare,
      sessionShareDate: lastDay,
      affectedStores,
      windowStart: isNewRollout || prior ? windowStart : seven[0],
      windowEnd: isNewRollout || prior ? windowEnd : lastDay,
      priorAppVersion: prior?.app_version ?? null,
      priorSdkVersion: prior?.sdk_version ?? null,
      priorStarts: prior ? priorPool.sessions : null,
      priorPositioned: prior ? priorPool.positioned : null,
      priorRestartRate: prior ? priorSensor.rate : null,
      reason,
      reviewEligible,
      linkedIssueId: releaseUrgency ? release?.id ?? null : null,
      peerComparison: null,
      peersHiddenByScope: false,
    });
  }

  // Peer sentences (same scope only).
  for (const row of rows) {
    if (row.status !== 'critical' && row.status !== 'warning' && row.status !== 'warning_early') {
      continue;
    }
    row.peerComparison = peerSentence(row, rows);
  }

  rows.sort((a, b) => {
    const r = statusRank(a.status) - statusRank(b.status);
    if (r !== 0) return r;
    const da = a.positioningDeltaPp ?? 0;
    const db = b.positioningDeltaPp ?? 0;
    if (da !== db) return da - db;
    return a.appName.localeCompare(b.appName) || a.platform.localeCompare(b.platform);
  });

  const sdkVersions = [...new Set(rows.map((r) => r.sdkVersion))].sort();
  const headerLabel = `${sdkVersions.length} SDK version${sdkVersions.length === 1 ? '' : 's'} · ${rows.length} active build${rows.length === 1 ? '' : 's'} · ${reviewCount} rollout${reviewCount === 1 ? '' : 's'} need${reviewCount === 1 ? 's' : ''} review`;

  return {
    distinctSdkVersions: sdkVersions.length,
    activeBuildCount: rows.length,
    rolloutsNeedingReview: reviewCount,
    headerLabel,
    sdkVersions,
    rows,
  };
}

/** Mark peers-hidden when a customer-scoped panel lacks same-SDK peers for a flagged row. */
export function annotateSdkHealthPeersHidden(
  scoped: SdkHealthPanel,
  allCustomers: SdkHealthPanel | null,
): SdkHealthPanel {
  if (!allCustomers) return scoped;
  const rows = scoped.rows.map((row) => {
    if (row.status !== 'critical' && row.status !== 'warning' && row.status !== 'warning_early') {
      return row;
    }
    if (row.peerComparison) return row;
    const hasExternal = allCustomers.rows.some(
      (p) =>
        p.sdkVersion === row.sdkVersion &&
        p.customer !== row.customer &&
        p.status !== 'baseline',
    );
    return hasExternal
      ? {
          ...row,
          peersHiddenByScope: true,
          peerComparison: null,
        }
      : row;
  });
  return { ...scoped, rows };
}

export function formatSdkHealthShare(share: number | null, date: string): string {
  if (share === null) return '—';
  return `${formatRatePct(share)} on ${formatMonthDay(date)}`;
}

export function formatSdkHealthRate(r: number | null): string {
  return formatRatePct(r);
}

export function formatSdkHealthDelta(pp: number | null): string {
  if (pp === null) return '—';
  return formatPp(pp);
}
