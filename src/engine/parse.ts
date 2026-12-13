import fs from 'node:fs';
import path from 'node:path';
import Papa from 'papaparse';
import { z } from 'zod';
import type {
  BiStoreDay,
  ContextEvent,
  DataPack,
  FilteredPack,
  SdkLogRow,
  SessionDaily,
  Store,
} from './types';
import { lastCompleteDay } from './calendar';

const storeSchema = z.object({
  customer: z.string(),
  store_id: z.string(),
  store_name: z.string(),
  country: z.string(),
});

const biSchema = z.object({
  date: z.string(),
  customer: z.string(),
  store_id: z.string(),
  store_name: z.string(),
  country: z.string(),
  store_status: z.enum(['Live', 'Renovation']),
  renovation_mode: z.enum(['on', 'off']),
  map_health_score: z.coerce.number(),
  sessions: z.coerce.number(),
  positioning_rate: z.coerce.number(),
  blue_dot_availability_p50: z.coerce.number(),
});

const sessionSchema = z.object({
  date: z.string(),
  customer: z.string(),
  store_id: z.string(),
  app_name: z.string(),
  bundle_id: z.string(),
  platform: z.string(),
  app_version: z.string(),
  sdk_version: z.string(),
  sessions: z.coerce.number(),
  unique_devices: z.coerce.number(),
  positioned_sessions: z.coerce.number(),
  sessions_walked_100m: z.coerce.number(),
  positioned_sessions_walked_100m: z.coerce.number(),
  avg_walk_distance_m: z.coerce.number(),
  avg_session_duration_min: z.coerce.number(),
  median_meters_to_position: z.coerce.number(),
});

const eventSchema = z.object({
  date: z.string(),
  customer: z.string(),
  store_id: z.string().optional().default(''),
  type: z.string(),
  title: z.string(),
  details: z.string(),
});

const logSchema = z.object({
  date: z.string(),
  level: z.string(),
  service: z.string(),
  event: z.string(),
  customer: z.string(),
  store_id: z.string(),
  bundle_id: z.string(),
  platform: z.string(),
  app_version: z.string(),
  sdk_version: z.string(),
  end_reason: z.string(),
  count: z.number(),
});

function parseCsv<T>(filePath: string, schema: z.ZodType<T>): T[] {
  const text = fs.readFileSync(filePath, 'utf8');
  const parsed = Papa.parse<Record<string, string>>(text, {
    header: true,
    skipEmptyLines: true,
  });
  if (parsed.errors.length) {
    throw new Error(`CSV parse errors in ${filePath}: ${parsed.errors[0]?.message}`);
  }
  return parsed.data.map((row, i) => {
    const result = schema.safeParse(row);
    if (!result.success) {
      throw new Error(`Invalid row ${i + 2} in ${filePath}: ${result.error.message}`);
    }
    return result.data;
  });
}

function parseJsonl(filePath: string): SdkLogRow[] {
  const lines = fs.readFileSync(filePath, 'utf8').trim().split(/\r?\n/);
  return lines.map((line, i) => {
    const result = logSchema.safeParse(JSON.parse(line));
    if (!result.success) {
      throw new Error(`Invalid log line ${i + 1}: ${result.error.message}`);
    }
    return result.data;
  });
}

/** Pull app and platform from release/context text during ingestion. */
export function enrichContextEvent(
  e: Pick<ContextEvent, 'date' | 'customer' | 'store_id' | 'type' | 'title' | 'details'>,
): ContextEvent {
  const blob = `${e.title} ${e.details}`;
  let app_name: string | null = null;
  if (/Hollis Shopper/i.test(blob)) app_name = 'Hollis Shopper';
  else if (/Hollis Associate/i.test(blob)) app_name = 'Hollis Associate';
  else if (/Kaasberg Go/i.test(blob)) app_name = 'Kaasberg Go';
  else if (/Kaasberg Associate/i.test(blob)) app_name = 'Kaasberg Associate';

  let platform: ContextEvent['platform'] = null;
  const androidOnly = /Android only|\(Android\)/i.test(blob) && !/iOS/i.test(blob);
  const iosOnly = /iOS only|\(iOS\)/i.test(blob) && !/Android/i.test(blob);
  if (androidOnly) platform = 'Android';
  else if (iosOnly) platform = 'iOS';
  else if (/iOS and Android|both platforms/i.test(blob)) platform = 'both';
  else if (e.type === 'app_release' && app_name && /Shopper|Go/i.test(app_name)) {
    platform = 'both';
  }

  return { ...e, app_name, platform };
}

export function loadDataPack(dataDir: string): DataPack {
  const stores = parseCsv(path.join(dataDir, 'stores.csv'), storeSchema) as Store[];
  const bi = parseCsv(path.join(dataDir, 'bi_store_daily.csv'), biSchema) as BiStoreDay[];
  const sessions = parseCsv(
    path.join(dataDir, 'sessions_daily.csv'),
    sessionSchema,
  ) as SessionDaily[];
  const events = parseCsv(path.join(dataDir, 'context_events.csv'), eventSchema).map((e) =>
    enrichContextEvent({ ...e, store_id: e.store_id ?? '' }),
  ) as ContextEvent[];
  const logs = parseJsonl(path.join(dataDir, 'sdk_session_end_logs.jsonl'));
  return { stores, bi, sessions, logs, events };
}

export function filterPackAsOf(pack: DataPack, morning: string): FilteredPack {
  const bi = pack.bi.filter((r) => r.date < morning);
  const sessions = pack.sessions.filter((r) => r.date < morning);
  const logs = pack.logs.filter((r) => r.date < morning);
  // Keep known bugs / events dated before morning; Nov 1 bug stays when sessions start Nov 9.
  const events = pack.events.filter((r) => r.date < morning);
  const dates = bi.map((r) => r.date);
  return {
    stores: pack.stores,
    bi,
    sessions,
    logs,
    events,
    morning,
    lastCompleteDay: lastCompleteDay(morning, dates),
  };
}

export function sessionGroupKey(r: {
  date: string;
  customer: string;
  store_id: string;
  bundle_id: string;
  platform: string;
  app_version: string;
  sdk_version: string;
}): string {
  return [
    r.date,
    r.customer,
    r.store_id,
    r.bundle_id,
    r.platform,
    r.app_version,
    r.sdk_version,
  ].join('|');
}

export interface JoinedSessionGroup {
  key: string;
  date: string;
  customer: string;
  store_id: string;
  app_name: string;
  bundle_id: string;
  platform: string;
  app_version: string;
  sdk_version: string;
  sessions: number;
  positioned_sessions: number;
  sessions_walked_100m: number;
  positioned_sessions_walked_100m: number;
  median_meters_to_position: number;
  endReasons: Record<string, number>;
  logsMatched: boolean;
}

/** Aggregate logs by seven-field key + reason, pivot, join to sessions. */
export function joinSessionsWithLogs(
  sessions: SessionDaily[],
  logs: SdkLogRow[],
): {
  groups: JoinedSessionGroup[];
  unmatchedLogGroups: string[];
  duplicateSessionKeys: string[];
} {
  const sessionMap = new Map<string, SessionDaily>();
  const duplicateSessionKeys: string[] = [];
  for (const s of sessions) {
    const key = sessionGroupKey(s);
    if (sessionMap.has(key)) duplicateSessionKeys.push(key);
    sessionMap.set(key, s);
  }

  const logTotals = new Map<string, Map<string, number>>();
  for (const log of logs) {
    const key = sessionGroupKey(log);
    if (!logTotals.has(key)) logTotals.set(key, new Map());
    const reasons = logTotals.get(key)!;
    reasons.set(log.end_reason, (reasons.get(log.end_reason) ?? 0) + log.count);
  }

  const groups: JoinedSessionGroup[] = [];
  for (const [key, s] of sessionMap) {
    const reasons = logTotals.get(key);
    const endReasons: Record<string, number> = {};
    let reasonSum = 0;
    if (reasons) {
      for (const [reason, count] of reasons) {
        endReasons[reason] = count;
        reasonSum += count;
      }
    }
    groups.push({
      key,
      date: s.date,
      customer: s.customer,
      store_id: s.store_id,
      app_name: s.app_name,
      bundle_id: s.bundle_id,
      platform: s.platform,
      app_version: s.app_version,
      sdk_version: s.sdk_version,
      sessions: s.sessions,
      positioned_sessions: s.positioned_sessions,
      sessions_walked_100m: s.sessions_walked_100m,
      positioned_sessions_walked_100m: s.positioned_sessions_walked_100m,
      median_meters_to_position: s.median_meters_to_position,
      endReasons,
      logsMatched: reasons !== undefined && reasonSum === s.sessions,
    });
  }

  const unmatchedLogGroups: string[] = [];
  for (const key of logTotals.keys()) {
    if (!sessionMap.has(key)) unmatchedLogGroups.push(key);
  }

  return { groups, unmatchedLogGroups, duplicateSessionKeys };
}

export function reconcilePack(pack: DataPack): {
  customers: number;
  stores: number;
  days: number;
  sessionGroups: number;
  biDays: number;
  logRows: number;
  events: number;
  sessionsStarted: number;
  positioned: number;
  walked100: number;
  positionedWalked100: number;
  unmatchedLogGroups: string[];
  duplicateSessionKeys: string[];
  biMismatches: Array<{ key: string; detail: string }>;
} {
  const customers = new Set(pack.stores.map((s) => s.customer)).size;
  const stores = pack.stores.length;
  const daySet = new Set(pack.bi.map((b) => b.date));
  const { groups, unmatchedLogGroups, duplicateSessionKeys } = joinSessionsWithLogs(
    pack.sessions,
    pack.logs,
  );

  const sessionsStarted = groups.reduce((a, g) => a + g.sessions, 0);
  const positioned = groups.reduce((a, g) => a + g.positioned_sessions, 0);
  const walked100 = groups.reduce((a, g) => a + g.sessions_walked_100m, 0);
  const positionedWalked100 = groups.reduce(
    (a, g) => a + g.positioned_sessions_walked_100m,
    0,
  );

  // BI totals vs session sums per store-day
  const sessByStoreDay = new Map<string, { sessions: number; positioned: number }>();
  for (const g of groups) {
    const k = `${g.date}|${g.customer}|${g.store_id}`;
    const cur = sessByStoreDay.get(k) ?? { sessions: 0, positioned: 0 };
    cur.sessions += g.sessions;
    cur.positioned += g.positioned_sessions;
    sessByStoreDay.set(k, cur);
  }

  const biMismatches: Array<{ key: string; detail: string }> = [];
  for (const b of pack.bi) {
    const k = `${b.date}|${b.customer}|${b.store_id}`;
    const s = sessByStoreDay.get(k);
    if (!s) {
      biMismatches.push({ key: k, detail: 'missing session aggregate' });
      continue;
    }
    if (s.sessions !== b.sessions) {
      biMismatches.push({
        key: k,
        detail: `sessions ${s.sessions} vs bi ${b.sessions}`,
      });
    }
    const rate = s.sessions > 0 ? s.positioned / s.sessions : null;
    if (rate !== null && Math.abs(rate - b.positioning_rate) > 0.000501) {
      biMismatches.push({
        key: k,
        detail: `rate ${rate} vs bi ${b.positioning_rate}`,
      });
    }
  }

  const unmatchedInJoin = groups.filter((g) => !g.logsMatched).map((g) => g.key);

  return {
    customers,
    stores,
    days: daySet.size,
    sessionGroups: pack.sessions.length,
    biDays: pack.bi.length,
    logRows: pack.logs.length,
    events: pack.events.length,
    sessionsStarted,
    positioned,
    walked100,
    positionedWalked100,
    unmatchedLogGroups: [...unmatchedLogGroups, ...unmatchedInJoin],
    duplicateSessionKeys,
    biMismatches,
  };
}
