import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { buildSdkHealthPanel } from './sdkHealth';
import { filterPackAsOf, loadDataPack } from './parse';
import { scopePack } from './scope';
import { buildMorningSnapshot } from './snapshot';
import { DEFAULT_MORNING } from './types';

const dataDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../data');

describe('SDK & Version Health', () => {
  it('Dec 7 inventory: 9 builds, 3 SDKs, 1 review; Hollis 5 / Kaasberg 4', () => {
    const all = buildSdkHealthPanel(filterPackAsOf(loadDataPack(dataDir), DEFAULT_MORNING))!;
    expect(all.activeBuildCount).toBe(9);
    expect(all.distinctSdkVersions).toBe(3);
    expect(all.rolloutsNeedingReview).toBe(1);
    expect(all.headerLabel).toBe(
      '3 SDK versions · 9 active builds · 1 rollout needs review',
    );
    expect(all.sdkVersions.sort()).toEqual(['4.6.1', '4.7.2', '4.8.0']);
    expect(all.rows.filter((r) => r.sdkVersion === '4.8.0')).toHaveLength(3);
    expect(all.rows.filter((r) => r.sdkVersion === '4.7.2')).toHaveLength(5);
    expect(all.rows.filter((r) => r.sdkVersion === '4.6.1')).toHaveLength(1);

    const hollis = buildSdkHealthPanel(
      scopePack(filterPackAsOf(loadDataPack(dataDir), DEFAULT_MORNING), 'Hollis Market'),
    )!;
    expect(hollis.activeBuildCount).toBe(5);
    const kaas = buildSdkHealthPanel(
      scopePack(filterPackAsOf(loadDataPack(dataDir), DEFAULT_MORNING), 'Kaasberg'),
    )!;
    expect(kaas.activeBuildCount).toBe(4);

    const unscored = all.rows.filter(
      (r) =>
        /Associate/i.test(r.appName) ||
        (r.customer === 'Kaasberg' && /go/i.test(r.appName) && r.platform === 'iOS'),
    );
    expect(unscored.every((r) => r.status === 'insufficient')).toBe(true);
    expect(unscored.every((r) => r.statusLabel !== 'Stable')).toBe(true);
  });

  it('SDK 4.8.0 filter rows match Dec 7 fixtures', () => {
    const all = buildSdkHealthPanel(filterPackAsOf(loadDataPack(dataDir), DEFAULT_MORNING))!;
    const rows = all.rows.filter((r) => r.sdkVersion === '4.8.0');
    expect(rows).toHaveLength(3);

    const kaas = rows.find((r) => r.appVersion === '5.2.0')!;
    expect(kaas.status).toBe('critical');
    expect(kaas.starts).toBe(881);
    expect(kaas.newPositioned).toBe(494);
    expect(kaas.positioningRate).toBeCloseTo(0.561, 2);
    expect(kaas.positioningDeltaPp).toBeCloseTo(-29.8, 1);
    expect(kaas.restartFailureRate).toBeCloseTo(0.1646, 3);
    expect(kaas.restartDeltaPp).toBeCloseTo(16.24, 1);
    expect(kaas.sessionShare).toBeCloseTo(0.623, 2);
    expect(kaas.affectedStores).toBe(3);
    expect(kaas.priorStarts).toBe(1366);
    expect(kaas.priorPositioned).toBe(1173);
    expect(kaas.reviewEligible).toBe(true);
    expect(kaas.peerComparison).toMatch(/Hollis Shopper on Android also uses SDK 4\.8\.0/i);

    const and = rows.find((r) => r.customer === 'Hollis Market' && r.platform === 'Android')!;
    expect(and.status).toBe('stable');
    expect(and.starts).toBe(6090);
    expect(and.priorStarts).toBe(4692);
    expect(and.positioningDeltaPp).toBeCloseTo(0.1, 1);
    expect(and.restartFailureRate).toBeCloseTo(0.0053, 3);

    const ios = rows.find((r) => r.customer === 'Hollis Market' && r.platform === 'iOS')!;
    expect(ios.status).toBe('stable');
    expect(ios.starts).toBe(7368);
    expect(ios.priorStarts).toBe(5636);
    expect(ios.positioningDeltaPp).toBeCloseTo(-0.2, 1);
    expect(and.starts + and.priorStarts!).toBe(10782);
    expect(ios.starts + ios.priorStarts!).toBe(13004);
  });

  it('replay: Dec 1–2 have 8 builds; Dec 3 watch; Dec 4 review', () => {
    expect(
      buildSdkHealthPanel(filterPackAsOf(loadDataPack(dataDir), '2026-12-01'))!.activeBuildCount,
    ).toBe(8);
    expect(
      buildSdkHealthPanel(filterPackAsOf(loadDataPack(dataDir), '2026-12-02'))!.activeBuildCount,
    ).toBe(8);

    const d3 = buildSdkHealthPanel(filterPackAsOf(loadDataPack(dataDir), '2026-12-03'))!;
    const w = d3.rows.find((r) => r.appVersion === '5.2.0')!;
    expect(w.starts).toBe(58);
    expect(w.priorStarts).toBe(449);
    expect(w.status).toBe('warning_early');
    expect(w.reviewEligible).toBe(false);

    const d4 = buildSdkHealthPanel(filterPackAsOf(loadDataPack(dataDir), '2026-12-04'))!;
    const r = d4.rows.find((x) => x.appVersion === '5.2.0')!;
    expect(r.starts).toBe(171);
    expect(r.priorStarts).toBe(792);
    expect(r.status).toBe('critical');
    expect(r.reviewEligible).toBe(true);

    const d5 = buildSdkHealthPanel(filterPackAsOf(loadDataPack(dataDir), '2026-12-05'))!;
    expect(d5.rows.find((x) => x.appVersion === '5.2.0')?.reviewEligible).toBe(true);

    const d7 = buildSdkHealthPanel(filterPackAsOf(loadDataPack(dataDir), DEFAULT_MORNING))!;
    expect(d7.rows.find((x) => x.appVersion === '5.2.0')?.reviewEligible).toBe(true);
  });

  it('Mobile snapshot includes sdkHealth; Ops and HQ omit it', () => {
    const mobile = buildMorningSnapshot(dataDir, DEFAULT_MORNING, 'mobile');
    expect(mobile.sdkHealth?.activeBuildCount).toBe(9);
    expect(buildMorningSnapshot(dataDir, DEFAULT_MORNING, 'ops').sdkHealth).toBeNull();
    expect(buildMorningSnapshot(dataDir, DEFAULT_MORNING, 'hollis_hq').sdkHealth).toBeNull();
    expect(buildMorningSnapshot(dataDir, DEFAULT_MORNING, 'kaasberg_hq').sdkHealth).toBeNull();
  });

  it('customer scope hides peer numbers and offers all-customers path', () => {
    const snap = buildMorningSnapshot(dataDir, DEFAULT_MORNING, 'mobile', 'Kaasberg');
    const row = snap.sdkHealth!.rows.find((r) => r.appVersion === '5.2.0')!;
    expect(row.peerComparison).toBeNull();
    expect(row.peersHiddenByScope).toBe(true);
    expect(row.peerComparison ?? '').not.toMatch(/Hollis|85\.|0\.3/);
  });

  it('handles empty filter edge by keeping full inventory available', () => {
    const all = buildSdkHealthPanel(filterPackAsOf(loadDataPack(dataDir), DEFAULT_MORNING))!;
    expect(all.rows.every((r) => typeof r.appVersion === 'string')).toBe(true);
    expect(all.rows.some((r) => r.status === 'baseline')).toBe(true);
  });
});
