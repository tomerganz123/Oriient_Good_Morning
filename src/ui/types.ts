export type {
  FactPacket,
  IssueRecord,
  KpiTile,
  MorningSnapshot,
  RoleId,
  SummaryDraft,
  WeekendSummary,
} from '../engine/types';

export interface Manifest {
  defaultMorning: string;
  mornings: string[];
  roles: string[];
  /** Chains for the Ops/Mobile customer filter. */
  customers: string[];
  generatedAt: string;
}
