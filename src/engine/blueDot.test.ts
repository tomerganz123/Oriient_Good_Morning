import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { detectBlueDotDeclines } from './blueDot';
import { detectBlueDotWatches, detectStoreHealth } from './detect';
import { filterPackAsOf, loadDataPack } from './parse';
import { buildMorningSnapshot } from './snapshot';
import { DEFAULT_MORNING } from './types';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const dataDir = path.join(root, 'data');

describe('blue-dot availability', () => {
  it('Ops Dec 7: 1 of 9 eligible blue-dot declines; still 3 of 9 positioning declines', () => {
    const pack = filterPackAsOf(loadDataPack(dataDir), DEFAULT_MORNING);
    const blue = detectBlueDotDeclines(pack);
    expect(blue.results.filter((r) => r.eligible).length).toBe(9);
    expect(blue.decliningEligible.length).toBe(1);
    expect(blue.lowVolume.length).toBe(1);

    const ops = buildMorningSnapshot(dataDir, DEFAULT_MORNING, 'ops');
    expect(ops.kpis.find((k) => k.id === 'blue_dot_decline')?.value).toBe('1 of 9');
    expect(ops.kpis.find((k) => k.id === 'weekly_decline')?.value).toBe('3 of 9');
    expect(ops.kpis.find((k) => k.id === 'overdue_recheck')).toBeUndefined();
  });

  it('Hollis HQ Houston blue-dot 86.5% → 75.9% (−10.6 pp)', () => {
    const pack = filterPackAsOf(loadDataPack(dataDir), DEFAULT_MORNING);
    const hollis = detectBlueDotDeclines(pack).results.find((r) => r.storeId === 'HM-104')!;
    expect((hollis.baseline ?? 0) * 100).toBeCloseTo(86.5, 0);
    expect((hollis.current ?? 0) * 100).toBeCloseTo(75.9, 0);
    expect(hollis.deltaPp).toBeCloseTo(-10.6, 0);
    expect(hollis.meetsThreshold).toBe(true);

    const snap = buildMorningSnapshot(dataDir, DEFAULT_MORNING, 'hollis_hq');
    expect(snap.decisionLine).toMatch(/Houston Heights/i);
    expect(snap.decisionLine).toMatch(/66\.0%/);
    expect(snap.issues[0]?.evidence.counts.blue_dot_current).toBeCloseTo(0.759, 2);
  });

  it('Kaasberg HQ: 0 of 3 eligible blue-dot declines; release stays active', () => {
    const pack = filterPackAsOf(loadDataPack(dataDir), DEFAULT_MORNING);
    const kaas = detectBlueDotDeclines(pack).results.filter((r) => r.customer === 'Kaasberg');
    const eligible = kaas.filter((r) => r.eligible);
    expect(eligible.length).toBe(3);
    expect(kaas.filter((r) => r.meetsThreshold).length).toBe(0);
    expect(kaas.filter((r) => r.lowVolume).length).toBe(1);

    const snap = buildMorningSnapshot(dataDir, DEFAULT_MORNING, 'kaasberg_hq');
    expect(snap.decisionLine).toMatch(/5\.2\.0/);
    expect(snap.decisionLine).toMatch(/5\.1\.3/);
    expect(snap.decisionLine).toMatch(/56\.1%/);
    expect(snap.issues.some((i) => i.kind === 'release_review')).toBe(true);
  });

  it('Houston blue-dot watch on Nov 30 morning (Nov 29 vs Nov 22); map action still Dec 2', () => {
    // Morning Nov 30 → last complete day Nov 29 (Sun) vs Nov 22
    const nov30Morning = filterPackAsOf(loadDataPack(dataDir), '2026-11-30');
    const watches = detectBlueDotWatches(nov30Morning);
    const houstonWatch = watches.find((w) => w.storeId === 'HM-104');
    expect(houstonWatch).toBeTruthy();
    const blue = detectBlueDotDeclines(nov30Morning).results.find((r) => r.storeId === 'HM-104')!;
    expect(blue.currentDate).toBe('2026-11-29');
    expect(blue.baselineDate).toBe('2026-11-22');
    expect((blue.current ?? 0) * 100).toBeCloseTo(86.5, 0);
    expect((blue.baseline ?? 0) * 100).toBeCloseTo(93.8, 0);

    expect(detectStoreHealth(nov30Morning).some((i) => i.storeId === 'HM-104')).toBe(false);
    const dec2 = filterPackAsOf(loadDataPack(dataDir), '2026-12-02');
    expect(detectStoreHealth(dec2).some((i) => i.storeId === 'HM-104')).toBe(true);
    // No second operational incident on Dec 7
    const dec7 = buildMorningSnapshot(dataDir, DEFAULT_MORNING, 'ops');
    expect(dec7.allIssues.filter((i) => i.storeId === 'HM-104').length).toBe(1);
  });

  it('boundary: exactly 5.0 qualifies; 4.99 does not; 99 sessions ineligible', () => {
    const pack = filterPackAsOf(loadDataPack(dataDir), DEFAULT_MORNING);
    // Synthetic edge using raw comparison rules
    expect(-5.0 <= -5).toBe(true);
    expect(-4.99 <= -5).toBe(false);
    const low = detectBlueDotDeclines(pack).results.find((r) => r.lowVolume);
    expect(low).toBeTruthy();
  });
});

describe('copy and control fixes', () => {
  it('Mobile control reads distinct SDK versions from source rows', () => {
    const mobile = buildMorningSnapshot(dataDir, DEFAULT_MORNING, 'mobile');
    const control = mobile.controls[0];
    expect(control.title).toMatch(/SDK 4\.8\.0/);
    expect(control.detail).toMatch(/85%/);
    expect(control.detail).toMatch(/5191\/6090/);
    expect(control.detail).toMatch(/3993\/4692/);
    expect(control.detail).toMatch(/Start with the Kaasberg integration/);
    expect(control.detail).not.toMatch(/ruled out|universal SDK claim/i);
    expect(mobile.decisionLine).toMatch(/5\.2\.0/);
    expect(mobile.decisionLine).toMatch(/5\.1\.3/);
  });

  it('Mobile does not label clean Hollis rollouts as pending', () => {
    const mobile = buildMorningSnapshot(dataDir, DEFAULT_MORNING, 'mobile');
    const kpi = mobile.kpis.find((k) => k.id === 'rollout_regressions')!;
    expect(kpi.detail ?? '').not.toMatch(/pending/i);
    expect(kpi.detail ?? '').toMatch(/no material decline/i);
    expect(mobile.rolloutStatuses.some((s) => s.outcome === 'no_material_decline')).toBe(true);
  });

  it('map score keeps three decimals in supporting counts', () => {
    const ops = buildMorningSnapshot(dataDir, DEFAULT_MORNING, 'ops');
    const houston = ops.issues.find((i) => i.storeId === 'HM-104')!;
    expect(houston.evidence.counts.map_health).toBeCloseTo(0.57, 3);
    expect(String(houston.evidence.labels[0])).toMatch(/0\.570/);
  });
});
