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
  generatedAt: string;
}
