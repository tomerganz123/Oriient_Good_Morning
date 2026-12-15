import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { baselineWeeksBefore, sevenDayWindowEnding } from './calendar';
import { filterPackAsOf, loadDataPack } from './parse';
import { buildMorningSnapshot } from './snapshot';
import {
  evaluateAppPlatformSevenDayTrends,
  evaluateStoreSevenDayTrends,
  trendWindowsForPack,
} from './trend';
import { DEFAULT_MORNING } from './types';

const dataDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../data');

describe('Seven-day trend windows', () => {
  it('builds Nov 30–Dec 6 vs Nov 9–29 for Dec 7', () => {
    const pack = filterPackAsOf(loadDataPack(dataDir), DEFAULT_MORNING);
    const windows = trendWindowsForPack(pack)!;
    expect(windows.current).toEqual(sevenDayWindowEnding('2026-12-06'));
    expect(windows.current.start).toBe('2026-11-30');
    expect(windows.baseline.start).toBe('2026-11-09');
    expect(windows.baseline.end).toBe('2026-11-29');
    expect(windows.baseline.weeks).toBe(3);
    expect(baselineWeeksBefore('2026-11-30', 3, 2, '2026-11-09')?.weeks).toBe(3);
  });

  it('matches the Kaasberg regression table at 5 pp', () => {
    const pack = filterPackAsOf(loadDataPack(dataDir), DEFAULT_MORNING);
    const all = evaluateStoreSevenDayTrends(pack);
    const byId = Object.fromEntries(all.map((s) => [s.storeId, s]));
    expect(byId['KB-201']?.deltaPp).toBeCloseTo(-3.0, 0);
    expect(byId['KB-202']?.deltaPp).toBeCloseTo(-3.5, 0);
    expect(byId['KB-203']?.deltaPp).toBeCloseTo(-3.4, 0);
    expect(byId['HM-104']?.deltaPp).toBeCloseTo(-11.2, 0);
    expect(byId['KB-204']?.currentSessions).toBe(106);
    expect(byId['KB-204']?.eligible).toBe(false);

    const kaasbergEligible = all.filter(
      (s) => s.customer === 'Kaasberg' && s.storeId !== 'KB-204' && s.eligible,
    );
    expect(kaasbergEligible.filter((s) => s.meetsThreshold)).toHaveLength(0);

    const android = evaluateAppPlatformSevenDayTrends(pack).filter(
      (s) =>
        s.customer === 'Kaasberg' &&
        /go/i.test(s.appName ?? '') &&
        s.platform === 'Android' &&
        s.storeId !== 'KB-204',
    );
    expect(android).toHaveLength(3);
    expect(android.every((s) => s.meetsThreshold)).toBe(true);
    expect(android.find((s) => s.storeId === 'KB-201')?.deltaPp).toBeCloseTo(-7.6, 0);
    expect(android.find((s) => s.storeId === 'KB-202')?.deltaPp).toBeCloseTo(-7.6, 0);
    expect(android.find((s) => s.storeId === 'KB-203')?.deltaPp).toBeCloseTo(-8.5, 0);
  });
});

describe('Status labels and KPI copy', () => {
  it('marks Android release New today on Dec 4 and Ongoing on Dec 7', () => {
    const d4 = buildMorningSnapshot(dataDir, '2026-12-04', 'mobile');
    const release4 = d4.issues.find((i) => i.kind === 'release_review');
    expect(release4?.urgency).toBe('action');
    expect(release4?.severityLabel).toBe('Act today');
    expect(release4?.contextLabel).toBe('New today');

    const d7 = buildMorningSnapshot(dataDir, DEFAULT_MORNING, 'mobile');
    const release7 = d7.issues.find((i) => i.kind === 'release_review');
    expect(release7?.severityLabel).toBe('Act today');
    expect(release7?.contextLabel).toBe('Ongoing');
  });

  it('rewrites Mobile and HQ KPI copy without bare n/a', () => {
    const mobile = buildMorningSnapshot(dataDir, DEFAULT_MORNING, 'mobile');
    expect(mobile.kpis.find((k) => k.id === 'rollout_regressions')?.value).toBe('1 of 3');
    expect(mobile.kpis.find((k) => k.id === 'largest_loss')?.value).not.toBe('n/a');
    expect(mobile.kpis.find((k) => k.id === 'sensor_rise')?.value).not.toBe('n/a');

    const mobileHollis = buildMorningSnapshot(
      dataDir,
      DEFAULT_MORNING,
      'mobile',
      'Hollis Market',
    );
    expect(mobileHollis.kpis.find((k) => k.id === 'rollout_regressions')?.value).toBe('0 of 2');
    expect(mobileHollis.kpis.find((k) => k.id === 'rollout_regressions')?.target).toMatch(
      /No rollout needs review/i,
    );

    const hq = buildMorningSnapshot(dataDir, DEFAULT_MORNING, 'kaasberg_hq');
    const affected = hq.kpis.find((k) => k.id === 'material_declines');
    expect(affected?.label).toMatch(/Stores affected by an active issue/i);
    expect(affected?.value).toBe(
      '3 stores show the Android issue. Haarlem Pilot has too little data.',
    );
  });

  it('keeps Ops daily decline count and labels seven-day separately', () => {
    const ops = buildMorningSnapshot(dataDir, DEFAULT_MORNING, 'ops');
    const weekly = ops.kpis.find((k) => k.id === 'weekly_decline');
    expect(weekly?.value).toBe('3 of 9');
    expect(weekly?.comparisonLabel).toMatch(/same weekday/i);
    expect(weekly?.detail).toMatch(/Weekly all-app/i);
    expect(ops.kpis.find((k) => k.id === 'map_threshold')?.target).toMatch(/0\.70|0\.57/);
  });
});
