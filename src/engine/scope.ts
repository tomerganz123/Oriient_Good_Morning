import type { FilteredPack, IssueRecord, RoleId } from './types';

export interface Identity {
  id: RoleId;
  label: string;
  customerScope: string | null;
  ownerBias: 'ops' | 'mobile' | 'hq';
}

export const IDENTITIES: Identity[] = [
  { id: 'ops', label: 'Oriient Ops', customerScope: null, ownerBias: 'ops' },
  { id: 'mobile', label: 'Oriient Mobile', customerScope: null, ownerBias: 'mobile' },
  { id: 'hollis_hq', label: 'Hollis HQ', customerScope: 'Hollis Market', ownerBias: 'hq' },
  { id: 'kaasberg_hq', label: 'Kaasberg HQ', customerScope: 'Kaasberg', ownerBias: 'hq' },
];

export function identityById(id: RoleId): Identity {
  const found = IDENTITIES.find((i) => i.id === id);
  if (!found) throw new Error(`Unknown identity ${id}`);
  return found;
}

export function scopePack(pack: FilteredPack, customerScope: string | null): FilteredPack {
  if (!customerScope) return pack;
  return {
    ...pack,
    stores: pack.stores.filter((s) => s.customer === customerScope),
    bi: pack.bi.filter((b) => b.customer === customerScope),
    sessions: pack.sessions.filter((s) => s.customer === customerScope),
    logs: pack.logs.filter((l) => l.customer === customerScope),
    events: pack.events.filter((e) => e.customer === customerScope),
  };
}

export function sanitizeIssueForHq(issue: IssueRecord): IssueRecord {
  return {
    ...issue,
    evidence: {
      ...issue.evidence,
      labels: issue.evidence.labels.filter(
        (l) => !/SENSOR|BUG-|TIMEOUT|sdk 4|raw/i.test(l),
      ),
      sources: issue.evidence.sources.filter(
        (s) => s !== 'sdk_session_end_logs.jsonl' && s !== 'context_events.csv',
      ),
      uncertainty: [
        'Customer view omits cross-account baselines, internal bugs, raw logs and operational controls.',
        ...issue.evidence.uncertainty.filter((u) => !/SDK caused|rollback/i.test(u)),
      ],
      nextCheck:
        issue.owner === 'ops'
          ? 'Speak with your Oriient Ops contact about store service and any scheduled map work.'
          : 'Speak with your Oriient contact about app service in your stores.',
    },
  };
}

export function scopeIssues(
  issues: IssueRecord[],
  role: RoleId,
  customerScope: string | null,
): IssueRecord[] {
  let list = customerScope
    ? issues.filter((i) => i.customer === customerScope)
    : issues;

  if (role === 'hollis_hq' || role === 'kaasberg_hq') {
    list = list.map(sanitizeIssueForHq);
  }
  return list;
}
