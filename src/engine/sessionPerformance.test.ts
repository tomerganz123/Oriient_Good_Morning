import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { filterPackAsOf, loadDataPack } from './parse';
import {
  SP_RATE_INVESTIGATE_PP,
  SP_RATE_WATCH_PP,
  SP_VOLUME_INVESTIGATE_PCT,
  SP_VOLUME_WATCH_PCT,
  buildSessionPerfTrend,
  buildSessionPerformancePanel,
  classifySessionPerfSeverity,
  compareSessionPerformance,
  dayTotalsFromRows,
} from './sessionPerformance';
import { buildMorningSnapshot } from './snapshot';
import { DEFAULT_MORNING } from './types';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const dataDir = path.join(root, 'data');

describe('session performance numerics (Dec 7)', () => {
  const pack = filterPackAsOf(loadDataPack(dataDir), DEFAULT_MORNING);

  it('Kaasberg Go Android all versions matches fixture', () => {
    const cmp = compareSessionPerformance(
      pack,
      (r) =>
        r.customer === 'Kaasberg' &&
        r.app_name === 'Kaasberg Go' &&
        r.platform === 'Android',
      'rollout:kaas-android',
      'Kaasberg Go Android',
      'Kaasberg Go Android all versions',
    )!;
    expect(cmp.baselineDate).toBe('2026-11-29');
    expect(cmp.currentDate).toBe('2026-12-06');
    expect(cmp.baseline.total).toBe(667);
    expect(cmp.current.total).toBe(435);
    expect(cmp.baseline.positioned).toBe(568);
    expect(cmp.current.positioned).toBe(296);
    expect(cmp.baseline.unpositioned).toBe(99);
    expect(cmp.current.unpositioned).toBe(139);
    expect(cmp.total.delta).toBeCloseTo(-34.8, 1);
    expect(cmp.positioned.delta).toBeCloseTo(-47.9, 1);
    expect(cmp.unpositioned.delta).toBeCloseTo(40.4, 1);
    expect(cmp.success.delta).toBeCloseTo(-17.1, 1);
    expect((cmp.baseline.successRate! * 100).toFixed(1)).toBe('85.2');
    expect((cmp.current.successRate! * 100).toFixed(1)).toBe('68.0');
  });

  it('Houston Heights all apps matches fixture', () => {
    const cmp = compareSessionPerformance(
      pack,
      (r) => r.store_id === 'HM-104',
      'store:HM-104',
      'Houston Heights',
      'Houston Heights all apps',
    )!;
    expect(cmp.baseline.total).toBe(781);
    expect(cmp.current.total).toBe(801);
    expect(cmp.baseline.positioned).toBe(611);
    expect(cmp.current.positioned).toBe(529);
    expect(cmp.baseline.unpositioned).toBe(170);
    expect(cmp.current.unpositioned).toBe(272);
    expect(cmp.total.delta).toBeCloseTo(2.6, 1);
    expect(cmp.positioned.delta).toBeCloseTo(-13.4, 1);
    expect(cmp.unpositioned.delta).toBeCloseTo(60.0, 1);
    expect(cmp.success.delta).toBeCloseTo(-12.2, 1);
  });

  it('Kaasberg HQ Shopper across platforms matches fixture', () => {
    const cmp = compareSessionPerformance(
      pack,
      (r) => r.customer === 'Kaasberg' && /shopper|go/i.test(r.app_name) && !/associate/i.test(r.app_name),
      'hq-shopper',
      'Kaasberg Shopper',
      'Shopper across platforms',
    )!;
    expect(cmp.baseline.total).toBe(1356);
    expect(cmp.current.total).toBe(1091);
    expect(cmp.baseline.positioned).toBe(1165);
    expect(cmp.current.positioned).toBe(858);
    expect(cmp.baseline.unpositioned).toBe(191);
    expect(cmp.current.unpositioned).toBe(233);
    expect(cmp.total.delta).toBeCloseTo(-19.5, 1);
    expect(cmp.positioned.delta).toBeCloseTo(-26.4, 1);
    expect(cmp.unpositioned.delta).toBeCloseTo(22.0, 1);
    expect(cmp.success.delta).toBeCloseTo(-7.3, 1);
  });

  it('keeps Dec 2–6 build comparison separate on Mobile lead', () => {
    const mobile = buildMorningSnapshot(dataDir, DEFAULT_MORNING, 'mobile');
    const release = mobile.issues.find((i) => i.kind === 'release_review')!;
    expect(release.evidence.counts.new_positioned).toBe(494);
    expect(release.evidence.counts.new_sessions).toBe(881);
    expect(release.evidence.counts.old_positioned).toBe(1173);
    expect(release.evidence.counts.old_sessions).toBe(1366);
    const sp = release.evidence.sessionPerformance!;
    expect(sp.compare.current.total).toBe(435);
    expect(sp.compare.current.positioned).toBe(296);
    expect(mobile.leadImpactSentence).toBeNull();
    expect(sp.impactSentence ?? '').toMatch(/296 sessions found a position on Sun, Dec 6/);
    expect(sp.impactSentence ?? '').toMatch(/34\.8%/);
    expect(mobile.decisionLine).toMatch(/Ask the release owner to hold/i);
    expect(mobile.decisionLine).not.toMatch(/47\.9%|34\.8%/);
  });

  it('Ops Houston lead impact and Ops KPIs unchanged', () => {
    const ops = buildMorningSnapshot(dataDir, DEFAULT_MORNING, 'ops');
    expect(ops.kpis.find((k) => k.id === 'map_threshold')?.value).toBe('9 of 10');
    expect(ops.kpis.find((k) => k.id === 'weekly_decline')?.value).toBe('3 of 9');
    expect(ops.kpis.find((k) => k.id === 'blue_dot_decline')?.value).toBe('1 of 9');
    expect(ops.leadImpactSentence).toMatch(/272 of 801/);
    expect(ops.leadImpactSentence).toMatch(/170 of 781/);
  });
});

describe('session performance thresholds and edges', () => {
  it('exact boundaries qualify for watch and investigate', () => {
    expect(-SP_VOLUME_WATCH_PCT <= -SP_VOLUME_WATCH_PCT).toBe(true);
    expect(-14.99 <= -SP_VOLUME_WATCH_PCT).toBe(false);
    expect(-SP_VOLUME_INVESTIGATE_PCT <= -SP_VOLUME_INVESTIGATE_PCT).toBe(true);
    expect(-SP_RATE_WATCH_PP <= -SP_RATE_WATCH_PP).toBe(true);
    expect(-4.99 <= -SP_RATE_WATCH_PP).toBe(false);
    expect(-SP_RATE_INVESTIGATE_PP <= -SP_RATE_INVESTIGATE_PP).toBe(true);

    const base = {
      scopeId: 't',
      scopeLabel: 't',
      populationLabel: 't',
      currentDate: '2026-12-06',
      baselineDate: '2026-11-29',
      current: {
        date: '2026-12-06',
        total: 200,
        positioned: 100,
        unpositioned: 100,
        successRate: 0.5,
        impossible: false,
        missing: false,
      },
      baseline: {
        date: '2026-11-29',
        total: 200,
        positioned: 170,
        unpositioned: 30,
        successRate: 0.85,
        impossible: false,
        missing: false,
      },
      total: {
        current: 200,
        baseline: 200,
        delta: -15,
        deltaKind: 'pct' as const,
        absoluteDelta: 0,
      },
      positioned: {
        current: 100,
        baseline: 170,
        delta: -10,
        deltaKind: 'pct' as const,
        absoluteDelta: -70,
      },
      unpositioned: {
        current: 100,
        baseline: 30,
        delta: 100,
        deltaKind: 'pct' as const,
        absoluteDelta: 70,
      },
      success: {
        current: 0.5,
        baseline: 0.85,
        delta: -5,
        deltaKind: 'pp' as const,
        absoluteDelta: -5,
      },
      lowVolume: false,
      incompleteCoverage: false,
    };
    expect(classifySessionPerfSeverity(base).severity).toBe('watch');
    expect(
      classifySessionPerfSeverity({
        ...base,
        total: { ...base.total, delta: -30 },
      }).severity,
    ).toBe('investigate');
  });

  it('zero denominator leaves success undefined; never NaN', () => {
    const z = dayTotalsFromRows('2026-12-06', [], true);
    expect(z.total).toBe(0);
    expect(z.successRate).toBeNull();
    const missing = dayTotalsFromRows('2026-12-06', [], false);
    expect(missing.missing).toBe(true);
  });

  it('100-to-0 volume drop flags reporting check and suppresses rate alert path', () => {
    const classified = classifySessionPerfSeverity({
      scopeId: 't',
      scopeLabel: 't',
      populationLabel: 't',
      currentDate: 'd',
      baselineDate: 'b',
      current: {
        date: 'd',
        total: 0,
        positioned: 0,
        unpositioned: 0,
        successRate: null,
        impossible: false,
        missing: false,
      },
      baseline: {
        date: 'b',
        total: 100,
        positioned: 80,
        unpositioned: 20,
        successRate: 0.8,
        impossible: false,
        missing: false,
      },
      total: {
        current: 0,
        baseline: 100,
        delta: -100,
        deltaKind: 'pct',
        absoluteDelta: -100,
      },
      positioned: {
        current: 0,
        baseline: 80,
        delta: -100,
        deltaKind: 'pct',
        absoluteDelta: -80,
      },
      unpositioned: {
        current: 0,
        baseline: 20,
        delta: -100,
        deltaKind: 'pct',
        absoluteDelta: -20,
      },
      success: {
        current: null,
        baseline: 0.8,
        delta: null,
        deltaKind: 'pp',
        absoluteDelta: null,
      },
      lowVolume: false,
      incompleteCoverage: false,
    });
    expect(classified.volumeDropForReportingCheck).toBe(true);
    expect(classified.severity).toBe('investigate');
  });

  it('Haarlem pilot stays low-volume without a volume alert', () => {
    const pack = filterPackAsOf(loadDataPack(dataDir), DEFAULT_MORNING);
    const haarlem = pack.stores.find((s) => /haarlem/i.test(s.store_name));
    expect(haarlem).toBeTruthy();
    const cmp = compareSessionPerformance(
      pack,
      (r) => r.store_id === haarlem!.store_id,
      `store:${haarlem!.store_id}`,
      haarlem!.store_name,
      'pilot',
    )!;
    expect(cmp.baseline.total).toBe(22);
    expect(cmp.current.total).toBe(12);
    expect(cmp.severity).toBe('low_volume');
  });

  it('14-day trend ends on D; Dec 2 replay has no future points', () => {
    const pack = filterPackAsOf(loadDataPack(dataDir), '2026-12-02');
    expect(pack.lastCompleteDay).toBe('2026-12-01');
    const trend = buildSessionPerfTrend(pack, () => true, pack.lastCompleteDay!, 14);
    expect(trend[0]?.date).toBe('2026-11-18');
    expect(trend[trend.length - 1]?.date).toBe('2026-12-01');
    expect(trend.some((p) => p.date >= '2026-12-02')).toBe(false);

    const dec7 = filterPackAsOf(loadDataPack(dataDir), DEFAULT_MORNING);
    const t7 = buildSessionPerfTrend(dec7, () => true, dec7.lastCompleteDay!, 14);
    expect(t7[0]?.date).toBe('2026-11-23');
    expect(t7[t7.length - 1]?.date).toBe('2026-12-06');
  });

  it('panel and evidence attach for all four identities', () => {
    for (const role of ['ops', 'mobile', 'hollis_hq', 'kaasberg_hq'] as const) {
      const snap = buildMorningSnapshot(dataDir, DEFAULT_MORNING, role);
      expect(snap.sessionPerformance).toBeTruthy();
      expect(snap.sessionPerformance!.items.length).toBeGreaterThan(0);
      if (snap.issues[0]) {
        const sp = snap.issues[0].evidence.sessionPerformance;
        if (snap.issues[0].storeId || snap.issues[0].kind === 'release_review') {
          expect(sp).toBeTruthy();
        }
      }
    }
    const panel = buildSessionPerformancePanel(
      filterPackAsOf(loadDataPack(dataDir), DEFAULT_MORNING),
      'ops',
      null,
    );
    expect(panel.items[0]?.scopeId).toMatch(/ops-all/);
  });
});
