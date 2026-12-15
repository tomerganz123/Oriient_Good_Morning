import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { buildMorningSnapshot } from './snapshot';
import { DEFAULT_MORNING } from './types';
import { compactReleaseComparison } from '../ui/IssueCard';

const dataDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../data');

describe('Submission fixes', () => {
  it('Ops secondary release card uses structured deltas, not period-trimmed prose', () => {
    for (const morning of ['2026-12-04', '2026-12-05', '2026-12-07'] as const) {
      const ops = buildMorningSnapshot(dataDir, morning, 'ops');
      const release = ops.allIssues.find((i) => i.kind === 'release_review')!;
      const compact = compactReleaseComparison(release)!;
      expect(compact).toMatch(/Overall positioning/);
      expect(compact).toMatch(/≥100 m positioning/);
      expect(compact).not.toMatch(/\.\.0%/);
      expect(compact).not.toMatch(/2026-12-0[0-9]\.\./);
    }

    const ops7 = buildMorningSnapshot(dataDir, DEFAULT_MORNING, 'ops');
    const release7 = ops7.allIssues.find((i) => i.kind === 'release_review')!;
    expect(compactReleaseComparison(release7)).toBe(
      'Overall positioning −29.8 pp · ≥100 m positioning −31.0 pp',
    );
    expect(release7.evidence.counts.walk_new).toBe(424);
    expect(release7.evidence.counts.walk_new_den).toBe(673);
    expect(release7.evidence.counts.walk_old).toBe(1011);
    expect(release7.evidence.counts.walk_old_den).toBe(1076);

    const ops4 = buildMorningSnapshot(dataDir, '2026-12-04', 'ops');
    const r4 = ops4.allIssues.find((i) => i.kind === 'release_review')!;
    expect(r4.evidence.counts.walk_new).toBe(84);
    expect(r4.evidence.counts.walk_new_den).toBe(132);
    expect(r4.evidence.counts.walk_old).toBe(586);
    expect(r4.evidence.counts.walk_old_den).toBe(624);

    const ops5 = buildMorningSnapshot(dataDir, '2026-12-05', 'ops');
    const r5 = ops5.allIssues.find((i) => i.kind === 'release_review')!;
    expect(r5.evidence.counts.walk_new).toBe(169);
    expect(r5.evidence.counts.walk_new_den).toBe(269);
    expect(r5.evidence.counts.walk_old).toBe(773);
    expect(r5.evidence.counts.walk_old_den).toBe(822);
  });

  it('Houston opening uses briefing deadlines without day-count noise on Dec 7', () => {
    const ops4 = buildMorningSnapshot(dataDir, '2026-12-04', 'ops');
    expect(ops4.decisionLine).toMatch(/due today/i);
    expect(ops4.decisionLine).not.toMatch(/overdue/i);
    expect(ops4.decisionLine).toMatch(/0\.654/);

    const ops5 = buildMorningSnapshot(dataDir, '2026-12-05', 'ops');
    expect(ops5.decisionLine).toMatch(/The Dec 4 map check is overdue/);
    expect(ops5.decisionLine).not.toMatch(/day[s]? overdue/i);

    const ops7 = buildMorningSnapshot(dataDir, DEFAULT_MORNING, 'ops');
    expect(ops7.decisionLine).toMatch(/The Dec 4 map check is overdue/);
    expect(ops7.decisionLine).not.toMatch(/2 days|3 days|day overdue/i);
    expect(ops7.decisionLine).toMatch(/0\.570/);
  });

  it('Hollis rollout status totals match five live-store KPI population', () => {
    const hollis = buildMorningSnapshot(
      dataDir,
      DEFAULT_MORNING,
      'mobile',
      'Hollis Market',
    );
    const android = hollis.rolloutStatuses.find((s) => s.platform === 'Android')!;
    const ios = hollis.rolloutStatuses.find((s) => s.platform === 'iOS')!;
    expect(android.reason).toMatch(/10782 sessions/);
    expect(ios.reason).toMatch(/13004 sessions/);
    expect(android.reason).not.toMatch(/12656/);
    expect(ios.reason).not.toMatch(/15323/);
    expect(hollis.kpis.find((k) => k.id === 'rollout_regressions')?.value).toBe('0 of 2');

    const all = buildMorningSnapshot(dataDir, DEFAULT_MORNING, 'mobile');
    const hollisAndroid = all.rolloutStatuses.find(
      (s) => s.customer === 'Hollis Market' && s.platform === 'Android',
    )!;
    const hollisIos = all.rolloutStatuses.find(
      (s) => s.customer === 'Hollis Market' && s.platform === 'iOS',
    )!;
    expect(hollisAndroid.reason).toMatch(/10782 sessions/);
    expect(hollisIos.reason).toMatch(/13004 sessions/);
    expect(all.issues.some((i) => i.kind === 'release_review' && i.customer === 'Kaasberg')).toBe(
      true,
    );
  });
});
