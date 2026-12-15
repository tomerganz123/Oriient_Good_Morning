export type DayKind = 'weekday' | 'saturday' | 'sunday' | 'weekend';

export type RoleId = 'ops' | 'mobile' | 'hollis_hq' | 'kaasberg_hq';

export type IssueOwner = 'ops' | 'mobile';

export type AlertKind =
  | 'expected_usage'
  | 'unusual_traffic'
  | 'positioning_degradation'
  | 'release_regression'
  | 'insufficient_evidence'
  | 'map_health'
  | 'recheck_overdue';

export type IssueKind = 'store_health' | 'release_review' | 'weekly_watch';

export type IssueUrgency = 'action' | 'watch';

/** Display severity separate from urgency enum. */
export type IssueSeverityLabel = 'Act today' | 'Watch' | 'Information';

/** Replay-safe status relative to prior mornings. */
export type IssueContextLabel = 'New today' | 'Ongoing' | 'Known' | 'Expected';

export interface Store {
  customer: string;
  store_id: string;
  store_name: string;
  country: string;
}

export interface BiStoreDay {
  date: string;
  customer: string;
  store_id: string;
  store_name: string;
  country: string;
  store_status: 'Live' | 'Renovation';
  renovation_mode: 'on' | 'off';
  map_health_score: number;
  sessions: number;
  positioning_rate: number;
  blue_dot_availability_p50: number;
}

export interface SessionDaily {
  date: string;
  customer: string;
  store_id: string;
  app_name: string;
  bundle_id: string;
  platform: string;
  app_version: string;
  sdk_version: string;
  sessions: number;
  unique_devices: number;
  positioned_sessions: number;
  sessions_walked_100m: number;
  positioned_sessions_walked_100m: number;
  avg_walk_distance_m: number;
  avg_session_duration_min: number;
  median_meters_to_position: number;
}

export interface SdkLogRow {
  date: string;
  level: string;
  service: string;
  event: string;
  customer: string;
  store_id: string;
  bundle_id: string;
  platform: string;
  app_version: string;
  sdk_version: string;
  end_reason: string;
  count: number;
}

export interface ContextEvent {
  date: string;
  customer: string;
  store_id: string;
  type: string;
  title: string;
  details: string;
  /** Parsed from title/details at ingestion. Null = general customer/store context. */
  app_name?: string | null;
  platform?: 'Android' | 'iOS' | 'both' | null;
}

export interface RateResult {
  numerator: number;
  denominator: number;
  rate: number | null;
}

export interface ComparisonResult {
  current: RateResult;
  baseline: RateResult;
  deltaPp: number | null;
  deltaPct: number | null;
  currentPeriod: { start: string; end: string };
  baselinePeriod: { start: string; end: string };
  comparisonLabel: string;
  calendarClass: DayKind | 'mixed';
  sampleAdequate: boolean;
}

export interface VolumeComparison {
  currentSessions: number;
  baselineSessions: number;
  deltaPct: number | null;
  currentPeriod: { start: string; end: string };
  baselinePeriod: { start: string; end: string };
  comparisonLabel: string;
  alertKind: AlertKind;
}

export interface DataPack {
  stores: Store[];
  bi: BiStoreDay[];
  sessions: SessionDaily[];
  logs: SdkLogRow[];
  events: ContextEvent[];
}

export interface FilteredPack extends DataPack {
  morning: string;
  lastCompleteDay: string | null;
}

export type MetricVisibility = 'primary' | 'supporting' | 'detail' | 'hidden';

export interface WalkMetricRow {
  id: string;
  label: string;
  current: string;
  baseline: string;
  delta: string;
  visibility: MetricVisibility;
}

/** Store-level evidence folded under a release incident. */
export interface AttachedStoreEvidence {
  storeId: string;
  storeName: string;
  newPositioned: number;
  newSessions: number;
  oldPositioned: number;
  oldSessions: number;
  gapPp: number | null;
  status: 'confirming' | 'insufficient_sample' | 'no_material_gap';
  reason?: string;
}

export interface IssueEvidence {
  labels: string[];
  counts: Record<string, string | number | null>;
  comparisonLabel?: string;
  chart?: {
    kind: 'map_trend' | 'version_compare';
    points: Array<{ label: string; value: number | null; series?: string }>;
  };
  uncertainty: string[];
  sources: string[];
  nextCheck: string;
  /** Behavior vs technical assessment from walk/duration KPIs. */
  assessment?: {
    interpretation: string;
    label: string;
    summary: string;
    overallTrend: string;
    walk100Trend: string;
    behaviorTrend: string;
    expectedOverall: number | null;
    mixExplainedPp: number | null;
    residualPp: number | null;
  };
  walkMetrics?: WalkMetricRow[];
  /** Weekly session volume / success block for evidence and disclosures. */
  sessionPerformance?: import('./sessionPerformance').SessionPerformanceBlock;
  /** Confirming and non-confirming stores under a release review. */
  attachedStores?: AttachedStoreEvidence[];
  /** Internal evidence: how sessions ended vs comparator (from SDK logs). */
  sessionEndReasons?: import('./sessionEndReasons').SessionEndReasonEvidence;
  /** Compact milestone timeline for priority/evidence (Ops store issues). */
  timeline?: Array<{ date: string; label: string }>;
}

export interface IssueRecord {
  id: string;
  kind: IssueKind;
  urgency: IssueUrgency;
  owner: IssueOwner;
  customer: string;
  storeId?: string;
  storeName?: string;
  bundleId?: string;
  platform?: string;
  appName?: string;
  headline: string;
  summary: string;
  firstSeen: string;
  alertKinds: AlertKind[];
  evidence: IssueEvidence;
  linkedIssueIds: string[];
  /** Human severity badge — Act today / Watch / Information. */
  severityLabel?: IssueSeverityLabel;
  /** New today / Ongoing / Known / Expected from replay-available observations. */
  contextLabel?: IssueContextLabel;
}

export interface KpiStoreRef {
  storeId: string;
  storeName: string;
  customer: string;
  detail: string;
}

export interface KpiTile {
  id: string;
  label: string;
  value: string;
  target: string;
  comparisonLabel: string;
  methodology: string;
  tone: 'ok' | 'watch' | 'action' | 'neutral';
  detail?: string;
  /** When set, UI can open this store list from the KPI. */
  storeList?: KpiStoreRef[];
}

export type RolloutOutcome =
  | 'review'
  | 'watch'
  | 'no_material_decline'
  | 'insufficient_evidence';

export interface RolloutStatus {
  customer: string;
  platform: string;
  appName: string;
  outcome: RolloutOutcome;
  reason: string;
}

export interface WeekendHighlight {
  kind: 'new' | 'deteriorated' | 'recovered' | 'adoption' | 'unresolved';
  title: string;
  detail: string;
  issueId?: string;
}

export interface WeekendSummary {
  saturday: string;
  sunday: string;
  prevSaturday: string;
  prevSunday: string;
  satVsPrev: ComparisonResult | null;
  sunVsPrev: ComparisonResult | null;
  weekendVsPrev: ComparisonResult | null;
  highlights: WeekendHighlight[];
  adoptionLine: string | null;
}

export interface FactPacket {
  issueId: string;
  role: RoleId;
  customerScope: string | null;
  morning: string;
  facts: Array<{ id: string; text: string }>;
  baselines: Array<{ id: string; label: string; value: string }>;
  comparisonPeriods: Array<{ id: string; label: string }>;
  sampleSizes: Array<{ id: string; label: string; value: string }>;
  calendarContext: string;
  nextChecks: Array<{ id: string; text: string }>;
  limitations: string[];
  unusualOptions: Array<'unusual' | 'expected' | 'insufficient'>;
  packetHash: string;
}

export interface SummaryDraft {
  path: 'ai_assisted' | 'standard';
  headline: string;
  body: string;
  unusualLabel?: 'unusual' | 'expected' | 'insufficient';
  factIds: string[];
  nextCheckId?: string;
  caveat: string;
}

export interface ControlComparison {
  id: string;
  title: string;
  detail: string;
  comparisonLabel: string;
}

export interface MorningSnapshot {
  morning: string;
  lastCompleteDay: string | null;
  role: RoleId;
  customerScope: string | null;
  briefing: string;
  decisionLine: string;
  kpis: KpiTile[];
  issues: IssueRecord[];
  allIssues: IssueRecord[];
  overflowCount: number;
  weekendSummary: WeekendSummary | null;
  weekendOneLiner: string | null;
  drafts: Record<string, SummaryDraft>;
  packets: Record<string, FactPacket>;
  /** Methodology disclosure text — not on the first fold. */
  principle: string;
  controls: ControlComparison[];
  secondaryTeamLine: string | null;
  /** When set, secondaryTeamLine opens this issue's evidence without changing scope. */
  secondaryIssueId: string | null;
  rolloutStatuses: RolloutStatus[];
  /** Collapsed Session performance disclosure under headline KPIs. */
  sessionPerformance: import('./sessionPerformance').SessionPerformancePanel | null;
  /** At most one material impact sentence for the lead issue. */
  leadImpactSentence: string | null;
  /** Mobile-only SDK & Version Health inventory (null for Ops/HQ). */
  sdkHealth: import('./sdkHealth').SdkHealthPanel | null;
  /** Mobile All-customers insight under the Kaasberg priority (Hollis SDK peer). */
  peerSdkInsight: string | null;
}

/** Optional V2 context — V1 returns empty. */
export interface CalendarContextProvider {
  holidaysFor?(country: string, date: string): string[];
  storeHoursFor?(storeId: string, date: string): { open: string; close: string } | null;
  promotionsFor?(customer: string, date: string): string[];
  weekdayMedianSessions?(
    storeId: string,
    weekday: number,
    lookbackWeeks: number,
  ): number | null;
}

export const DEFAULT_MORNING = '2026-12-07';
export const MAP_THRESHOLD = 0.7;
export const WEEKLY_WATCH_PP = 5;
export const WEEKLY_WATCH_MIN_SESSIONS = 100;
/** Seven complete local days vs prior weeks (pilot thresholds). */
export const TREND_SEVEN_DAYS = 7;
export const TREND_BASELINE_WEEKS = 3;
export const TREND_BASELINE_WEEKS_MIN = 2;
export const TREND_MIN_CURRENT_SESSIONS = 700;
export const TREND_MIN_WEEKLY_AVG_SESSIONS = 700;
export const TREND_DECLINE_PP = 5;
export const RELEASE_WATCH_MIN = 30;
export const RELEASE_REVIEW_MIN = 100;
export const RELEASE_GAP_PP = 10;
export const RELEASE_STORE_MIN = 30;
export const WALK_CORROBORATE_MIN = 50;
export const SENSOR_RISE_PP = 3;
