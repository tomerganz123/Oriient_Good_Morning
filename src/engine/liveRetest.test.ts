import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { measureShopperRolloutGaps } from './detect';
import { filterPackAsOf, loadDataPack } from './parse';
import { buildMorningSnapshot } from './snapshot';
import { DEFAULT_MORNING } from './types';

const dataDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../data');

describe('Live retest corrections', () => {
  it('Hollis Mobile shows signed live-store gaps, not false No decline', () => {
    const pack = filterPackAsOf(loadDataPack(dataDir), DEFAULT_MORNING);
    const hollis = {
      ...pack,
      stores: pack.stores.filter((s) => s.customer === 'Hollis Market'),
      bi: pack.bi.filter((b) => b.customer === 'Hollis Market'),
      sessions: pack.sessions.filter((s) => s.customer === 'Hollis Market'),
      logs: pack.logs.filter((l) => l.customer === 'Hollis Market'),
      events: pack.events.filter((e) => e.customer === 'Hollis Market'),
    };
    const measures = measureShopperRolloutGaps(hollis);
    const ios = measures.find((m) => m.platform === 'iOS');
    const android = measures.find((m) => m.platform === 'Android');
    expect(ios?.gapPp).toBeCloseTo(-0.19, 1);
    expect(android?.gapPp).toBeCloseTo(0.14, 1);
    expect(ios?.sensorRisePp).toBeCloseTo(0.122, 2);
    expect(android?.sensorRisePp).toBeCloseTo(0.121, 2);

    const mobile = buildMorningSnapshot(dataDir, DEFAULT_MORNING, 'mobile', 'Hollis Market');
    expect(mobile.kpis.find((k) => k.id === 'largest_loss')?.value).toMatch(/−0\.2 pp · iOS/);
    expect(mobile.kpis.find((k) => k.id === 'sensor_rise')?.value).toMatch(/\+0\.1 pp · iOS/);
    expect(mobile.rolloutStatuses.some((s) => /≥10 pp/.test(s.reason))).toBe(true);
    expect(mobile.rolloutStatuses.every((s) => !/≥10%/.test(s.reason))).toBe(true);
  });

  it('Dec 2 Houston evidence and draft omit future mode-off language', () => {
    const ops = buildMorningSnapshot(dataDir, '2026-12-02', 'ops');
    const houston = ops.allIssues.find((i) => i.storeId === 'HM-104');
    expect(houston).toBeTruthy();
    const blob = [
      houston!.summary,
      houston!.evidence.assessment?.summary ?? '',
      houston!.evidence.uncertainty.join(' '),
      ops.drafts[houston!.id]?.body ?? '',
    ].join(' ');
    expect(blob).not.toMatch(/mode-off|first observed mode|who changed/i);
    expect(blob).toMatch(/0\.697|scheduled for Dec 4|renovation mode was on/i);
  });

  it('Dec 7 Mobile and Ops openings match the retest copy', () => {
    const mobile = buildMorningSnapshot(dataDir, DEFAULT_MORNING, 'mobile');
    expect(mobile.decisionLine).toMatch(
      /Ask the release owner to hold the Kaasberg Go Android 5\.2\.0 rollout/i,
    );
    expect(mobile.decisionLine).toMatch(/85\.9%.*56\.1%/);
    expect(mobile.decisionLine).toMatch(/Background and reopen/i);
    expect(mobile.decisionLine).not.toMatch(/47\.9%|34\.8%/);
    expect(mobile.leadImpactSentence).toBeNull();

    const ops = buildMorningSnapshot(dataDir, DEFAULT_MORNING, 'ops');
    expect(ops.decisionLine).toMatch(/Recheck the Houston Heights map today/i);
    expect(ops.decisionLine).toMatch(/0\.57/);
    expect(ops.decisionLine).toMatch(/0\.70/);
    expect(ops.decisionLine).toMatch(/3 days overdue|overdue/i);
  });

  it('Kaasberg HQ stores-affected copy names Haarlem once', () => {
    const hq = buildMorningSnapshot(dataDir, DEFAULT_MORNING, 'kaasberg_hq');
    const tile = hq.kpis.find((k) => k.id === 'material_declines');
    expect(tile?.value).toBe(
      '3 stores show the Android issue. Haarlem Pilot has too little data.',
    );
    expect(tile?.detail ?? '').not.toMatch(/additional store/i);
  });
});
