import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { mapDeclineStreak } from './detect';
import { filterPackAsOf, loadDataPack } from './parse';
import { buildMorningSnapshot } from './snapshot';
import { DEFAULT_MORNING } from './types';

const dataDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../data');

describe('Final submission fixes', () => {
  it('Hollis HQ hides empty Go Android comparisons and ownership jargon', () => {
    const hq = buildMorningSnapshot(dataDir, DEFAULT_MORNING, 'hollis_hq');
    const blob = [
      hq.decisionLine,
      ...hq.kpis.map((k) => `${k.label} ${k.value} ${k.target} ${k.detail ?? ''}`),
      ...hq.issues.flatMap((i) => [i.headline, i.summary, ...i.evidence.labels]),
    ].join('\n');
    expect(blob).not.toMatch(/Go Android 0 of 0/i);
    expect(blob).not.toMatch(/Kaasberg/i);
    expect(blob).not.toMatch(/Owned by Ops|Owned by Mobile/i);
    expect(hq.decisionLine).toMatch(/Ask the store to confirm/);
    expect(hq.leadImpactSentence).toBeNull();
    const affected = hq.kpis.find((k) => k.id === 'material_declines');
    expect(affected?.target ?? '').not.toMatch(/Go Android/);
    expect(affected?.detail ?? '').not.toMatch(/Go Android/);
  });

  it('Kaasberg HQ weekly Go Android and all-app rows stay labeled separately', () => {
    const hq = buildMorningSnapshot(dataDir, DEFAULT_MORNING, 'kaasberg_hq');
    const affected = hq.kpis.find((k) => k.id === 'material_declines')!;
    expect(affected.detail).toMatch(/Same-weekday all-app/);
    expect(affected.detail).toMatch(/Weekly all-app/);
    expect(affected.detail).toMatch(/Weekly Kaasberg Go Android|Go Android/i);
    expect(affected.detail).not.toMatch(/Hollis/i);
    expect(hq.decisionLine).not.toMatch(/Hollis|Owned by/i);
  });

  it('Houston Dec 7 streak is 14 days Nov 22 → Dec 6', () => {
    const pack = filterPackAsOf(loadDataPack(dataDir), DEFAULT_MORNING);
    const streak = mapDeclineStreak(pack, 'HM-104', pack.lastCompleteDay!);
    expect(streak.days).toBe(14);
    expect(streak.startDate).toBe('2026-11-22');
    expect(streak.startScore).toBeCloseTo(0.893, 3);
    expect(streak.endScore).toBeCloseTo(0.57, 3);

    const ops = buildMorningSnapshot(dataDir, DEFAULT_MORNING, 'ops');
    const houston = ops.allIssues.find((i) => i.storeId === 'HM-104')!;
    expect(houston.summary).toMatch(/14 straight days/);
    expect(houston.evidence.timeline?.length).toBeGreaterThan(2);
    expect(ops.decisionLine).toMatch(/3 days overdue/);
  });

  it('Dec 1 shows streak watch above threshold without breach language', () => {
    const ops = buildMorningSnapshot(dataDir, '2026-12-01', 'ops');
    const streak =
      ops.allIssues.find((i) => i.id === 'map_streak:HM-104') ??
      ops.allIssues.find((i) => i.storeId === 'HM-104');
    expect(streak).toBeTruthy();
    expect(streak!.summary).toMatch(/8 straight days|fell for 8/i);
    expect(streak!.summary).toMatch(/0\.716/);
    expect(streak!.summary).toMatch(/watch the trend|Still above/i);
    expect(streak!.summary).not.toMatch(/fell below 0\.70|breach predicted/i);
  });

  it('Mobile All-customers peer insight sits under priority controls', () => {
    const mobile = buildMorningSnapshot(dataDir, DEFAULT_MORNING, 'mobile');
    expect(mobile.controls[0]?.title).toMatch(/SDK 4\.8\.0/);
    expect(mobile.peerSdkInsight).toMatch(/Kaasberg integration/);
    expect(mobile.kpis.find((k) => k.id === 'sensor_rise')?.detail ?? '').not.toMatch(/Hollis/);
    const hollisOnly = buildMorningSnapshot(
      dataDir,
      DEFAULT_MORNING,
      'mobile',
      'Hollis Market',
    );
    expect(hollisOnly.controls).toHaveLength(0);
    expect(hollisOnly.peerSdkInsight).toBeNull();
  });

  it('Internal Associate detail surfaces BUG-2291; HQ keeps usage mix without the ID', () => {
    const ops = buildMorningSnapshot(dataDir, DEFAULT_MORNING, 'ops');
    const assoc = ops.sessionPerformance?.items.find((i) => /Associate/i.test(i.scopeLabel));
    expect(assoc?.block.note).toMatch(/BUG-2291/);
    expect(assoc?.block.note).toMatch(/Zebra|battery saver/i);

    const hq = buildMorningSnapshot(dataDir, DEFAULT_MORNING, 'hollis_hq');
    const hqAssoc = hq.sessionPerformance?.items.find((i) => /Associate/i.test(i.scopeLabel));
    expect(hqAssoc?.block.note).toMatch(/Staff sessions are usually shorter/);
    expect(hqAssoc?.block.note).not.toMatch(/BUG-2291/);
  });
});
