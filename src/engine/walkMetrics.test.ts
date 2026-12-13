import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { filterPackAsOf, loadDataPack } from './parse';
import { detectReleaseReviews } from './detect';
import { buildMorningSnapshot } from './snapshot';
import {
  assessAnomaly,
  compareWalkKpis,
  computeWalkKpis,
  mixAdjustedExpectation,
} from './walkMetrics';
import { DEFAULT_MORNING } from './types';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const dataDir = path.join(root, 'data');

describe('usage mix vs technical performance', () => {
  const pack = filterPackAsOf(loadDataPack(dataDir), DEFAULT_MORNING);

  it('Scenario A — Hollis Android shopper vs associate is mostly usage mix', () => {
    const dates = pack.sessions
      .map((s) => s.date)
      .filter((d) => d >= '2026-11-30' && d <= '2026-12-06');
    const dateSet = new Set(dates);

    const live = (storeId: string, date: string) => {
      const bi = pack.bi.find((b) => b.store_id === storeId && b.date === date);
      return bi?.store_status === 'Live';
    };

    const shopper = pack.sessions.filter(
      (r) =>
        dateSet.has(r.date) &&
        r.customer === 'Hollis Market' &&
        r.platform === 'Android' &&
        /shopper/i.test(r.app_name) &&
        live(r.store_id, r.date),
    );
    const associate = pack.sessions.filter(
      (r) =>
        dateSet.has(r.date) &&
        r.customer === 'Hollis Market' &&
        r.platform === 'Android' &&
        /associate/i.test(r.app_name) &&
        live(r.store_id, r.date),
    );

    const s = computeWalkKpis(shopper);
    const a = computeWalkKpis(associate);

    expect(s.sessions).toBeGreaterThan(10000);
    expect(a.sessions).toBeGreaterThan(6000);
    expect(s.avgWalkDistanceM).toBeCloseTo(321, 0);
    expect(a.avgWalkDistanceM).toBeCloseTo(86, 0);
    expect((s.walk100Share ?? 0) * 100).toBeCloseTo(77.4, 0);
    expect((a.walk100Share ?? 0) * 100).toBeCloseTo(30.3, 0);
    expect((s.overallPositioning ?? 0) * 100).toBeCloseTo(85.2, 0);
    expect((a.overallPositioning ?? 0) * 100).toBeCloseTo(71.4, 0);
    expect((s.walk100Positioning ?? 0) * 100).toBeCloseTo(94.0, 0);
    expect((a.walk100Positioning ?? 0) * 100).toBeCloseTo(93.5, 0);

    const overallGap = ((s.overallPositioning ?? 0) - (a.overallPositioning ?? 0)) * 100;
    const walkGap = ((s.walk100Positioning ?? 0) - (a.walk100Positioning ?? 0)) * 100;
    expect(overallGap).toBeCloseTo(13.8, 0);
    expect(Math.abs(walkGap)).toBeLessThan(1);

    // Comparing associate as "current" vs shopper baseline would look like a decline,
    // but ≥100m stable + behavior declining ⇒ usage investigation, not release action.
    const cmp = compareWalkKpis(a, s);
    const assessment = assessAnomaly(cmp);
    expect(assessment.walk100Trend).toBe('stable');
    expect(['investigate_usage', 'engagement_or_termination', 'normal']).toContain(
      assessment.interpretation,
    );
  });

  it('Scenario B — Kaasberg Go Android mix explains ~1 pp; residual is technical', () => {
    const releases = detectReleaseReviews(pack);
    const ka = releases.find(
      (r) =>
        r.customer === 'Kaasberg' &&
        r.platform === 'Android' &&
        r.appName?.includes('Go'),
    );
    expect(ka).toBeTruthy();
    expect(ka!.urgency).toBe('action');
    expect(ka!.evidence.assessment).toBeTruthy();

    const newRows = pack.sessions.filter(
      (r) =>
        r.customer === 'Kaasberg' &&
        r.platform === 'Android' &&
        /go/i.test(r.app_name) &&
        r.app_version === '5.2.0' &&
        r.date >= '2026-12-02' &&
        r.date <= '2026-12-06' &&
        pack.bi.find((b) => b.store_id === r.store_id && b.date === r.date)?.store_status ===
          'Live',
    );
    const oldRows = pack.sessions.filter(
      (r) =>
        r.customer === 'Kaasberg' &&
        r.platform === 'Android' &&
        /go/i.test(r.app_name) &&
        r.app_version === '5.1.3' &&
        r.date >= '2026-12-02' &&
        r.date <= '2026-12-06' &&
        pack.bi.find((b) => b.store_id === r.store_id && b.date === r.date)?.store_status ===
          'Live',
    );

    const neu = computeWalkKpis(newRows);
    const old = computeWalkKpis(oldRows);
    const mix = mixAdjustedExpectation(neu, old);

    expect((neu.overallPositioning ?? 0) * 100).toBeCloseTo(56.1, 0);
    expect((old.overallPositioning ?? 0) * 100).toBeCloseTo(85.9, 0);
    expect((neu.walk100Positioning ?? 0) * 100).toBeCloseTo(63.0, 0);
    expect((old.walk100Positioning ?? 0) * 100).toBeCloseTo(94.0, 0);
    expect(neu.avgWalkDistanceM).toBeCloseTo(195, 0);
    expect(old.avgWalkDistanceM).toBeCloseTo(315, 0);

    expect(mix.expectedOverall).not.toBeNull();
    expect((mix.expectedOverall ?? 0) * 100).toBeCloseTo(85.0, 0);
    expect(mix.mixExplainedPp).not.toBeNull();
    expect(Math.abs(mix.mixExplainedPp!)).toBeLessThan(2);
    expect(mix.residualPp!).toBeLessThan(-20);

    const assessment = assessAnomaly(compareWalkKpis(neu, old));
    expect([
      'positioning_degradation',
      'technical_and_early_termination',
    ]).toContain(assessment.interpretation);

    expect(ka!.evidence.assessment!.residualPp).not.toBeNull();
    expect(ka!.evidence.assessment!.residualPp!).toBeLessThan(-20);
  });

  it('Mobile AI draft explains mix residual for Kaasberg release', () => {
    const snap = buildMorningSnapshot(dataDir, DEFAULT_MORNING, 'mobile');
    const release = snap.issues.find((i) => i.kind === 'release_review');
    expect(release).toBeTruthy();
    const draft = snap.drafts[release!.id];
    expect(draft.body.toLowerCase()).toMatch(/100 m|mix|technical|residual|walk/);
    expect(draft.path).toBe('ai_assisted');
  });
});
