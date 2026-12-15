import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { filterPackAsOf, loadDataPack } from './parse';
import { formatCountDelta, scopedSessionEvents } from './sessionPerformance';
import { buildMorningSnapshot } from './snapshot';
import { DEFAULT_MORNING } from './types';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const dataDir = path.join(root, 'data');

describe('Session retest: dates and event filters', () => {
  it('Dec 2 Ops map opening stays cutoff-safe; mode on; check scheduled', () => {
    const ops = buildMorningSnapshot(dataDir, '2026-12-02', 'ops');
    expect(ops.decisionLine).toMatch(/0\.697/);
    expect(ops.decisionLine).toMatch(/scheduled for Dec 4/i);
    expect(ops.decisionLine).not.toMatch(/Sunday|overdue|mode-off|first off/i);
    expect(ops.leadImpactSentence).toMatch(/190 of 753/);
    expect(ops.leadImpactSentence).toMatch(/127 of 725/);
    expect(ops.leadImpactSentence).toMatch(/Tue, Dec 1/);
    expect(ops.leadImpactSentence ?? '').not.toMatch(/mode-off|first off/i);
  });

  it('Dec 2 Mobile renders Houston as a store, not “versions”', () => {
    const mobile = buildMorningSnapshot(dataDir, '2026-12-02', 'mobile');
    expect(mobile.leadImpactSentence ?? '').not.toMatch(/Across all Houston Heights versions/i);
    expect(mobile.leadImpactSentence ?? mobile.decisionLine).toMatch(/Houston Heights/);
    const houston = mobile.allIssues.find((i) => i.storeId === 'HM-104');
    expect(houston?.evidence.sessionPerformance?.impactSentence ?? '').not.toMatch(
      /versions/i,
    );
  });

  it('Dec 3 Kaasberg HQ uses Wed Dec 2 and keeps the 33/58 watch', () => {
    const hq = buildMorningSnapshot(dataDir, '2026-12-03', 'kaasberg_hq');
    expect(hq.decisionLine).toMatch(/Wed, Dec 2|2026-12-02/);
    expect(hq.decisionLine).toMatch(/33\/58/);
    expect(hq.decisionLine).not.toMatch(/Sunday/i);
    expect(JSON.stringify(hq.drafts)).not.toMatch(/Sunday/i);
  });

  it('Dec 4 Hollis HQ uses Dec 3 vs a week earlier in opening and draft', () => {
    const hq = buildMorningSnapshot(dataDir, '2026-12-04', 'hollis_hq');
    expect(hq.decisionLine).toMatch(/on Dec 3/);
    expect(hq.decisionLine).toMatch(/a week earlier/);
    expect(hq.decisionLine).toMatch(/70\.5%/);
    expect(hq.decisionLine).toMatch(/80\.3%/);
    expect(hq.decisionLine).not.toMatch(/Sunday/i);
    expect(hq.decisionLine).not.toMatch(/Owned by|Kaasberg|Go Android 0 of 0/i);
    const draft = Object.values(hq.drafts)[0];
    expect(draft?.body).toMatch(/on Dec 3/);
    expect(draft?.body).not.toMatch(/Sunday/i);
    const sp = hq.issues[0]?.evidence.sessionPerformance?.compare;
    expect(sp?.current.unpositioned).toBe(210);
    expect(sp?.current.total).toBe(713);
    expect(sp?.baseline.unpositioned).toBe(59);
    expect(sp?.baseline.total).toBe(300);
  });

  it('Dec 7 Mobile keeps daily 296/435 distinct from build 494/881', () => {
    const mobile = buildMorningSnapshot(dataDir, DEFAULT_MORNING, 'mobile');
    const release = mobile.issues.find((i) => i.kind === 'release_review')!;
    expect(release.evidence.sessionPerformance?.compare.current.positioned).toBe(296);
    expect(release.evidence.sessionPerformance?.compare.current.total).toBe(435);
    expect(release.evidence.counts.new_positioned).toBe(494);
    expect(release.evidence.counts.new_sessions).toBe(881);
    // Daily all-version impact stays on the release evidence block, not the opening.
    expect(mobile.leadImpactSentence).toBeNull();
    expect(release.evidence.sessionPerformance?.impactSentence ?? '').toMatch(/Dec 6/);
    expect(release.evidence.sessionPerformance?.impactSentence ?? '').toMatch(/Nov 29/);
  });

  it('Kaasberg Go 5.2.0 is Android-only; Hollis 24.48 is shopper-only', () => {
    const pack = filterPackAsOf(loadDataPack(dataDir), DEFAULT_MORNING);
    const goAndroid = scopedSessionEvents(
      pack,
      (r) => r.app_name === 'Kaasberg Go' && r.platform === 'Android',
      '2026-12-06',
      '2026-11-23',
    );
    const goIos = scopedSessionEvents(
      pack,
      (r) => r.app_name === 'Kaasberg Go' && r.platform === 'iOS',
      '2026-12-06',
      '2026-11-23',
    );
    const assoc = scopedSessionEvents(
      pack,
      (r) => /Associate/i.test(r.app_name),
      '2026-12-06',
      '2026-11-23',
    );
    const hollisShopper = scopedSessionEvents(
      pack,
      (r) => r.app_name === 'Hollis Shopper',
      '2026-12-06',
      '2026-11-23',
    );
    expect(goAndroid.some((e) => /5\.2\.0/.test(e.title))).toBe(true);
    expect(goIos.some((e) => /5\.2\.0/.test(e.title))).toBe(false);
    expect(assoc.some((e) => /5\.2\.0|24\.48/.test(e.title))).toBe(false);
    expect(hollisShopper.some((e) => /24\.48/.test(e.title))).toBe(true);
  });

  it('Mobile session performance includes Associate Android apps; rollout denom unchanged', () => {
    const mobile = buildMorningSnapshot(dataDir, DEFAULT_MORNING, 'mobile');
    const items = mobile.sessionPerformance!.items;
    const hollisAssoc = items.find((i) => /Hollis Associate/i.test(i.scopeLabel));
    const kaasAssoc = items.find((i) => /Kaasberg Associate/i.test(i.scopeLabel));
    expect(hollisAssoc?.block.compare.current.positioned).toBe(582);
    expect(hollisAssoc?.block.compare.current.total).toBe(846);
    expect(kaasAssoc?.block.compare.current.positioned).toBe(155);
    expect(kaasAssoc?.block.compare.current.total).toBe(214);
    expect(mobile.kpis.find((k) => k.id === 'rollout_regressions')?.value).toBe('1 of 3');
  });

  it('Haarlem low-volume count change uses +1 session wording for unit deltas', () => {
    expect(
      formatCountDelta(
        {
          current: 23,
          baseline: 22,
          delta: (100 * 1) / 22,
          deltaKind: 'pct',
          absoluteDelta: 1,
        },
        true,
      ),
    ).toBe('+1 session');
  });
});
