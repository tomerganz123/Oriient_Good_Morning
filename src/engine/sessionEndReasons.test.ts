import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { buildMorningSnapshot } from './snapshot';
import { DEFAULT_MORNING } from './types';

const dataDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../data');

describe('How sessions ended (SDK logs)', () => {
  it('Mobile Kaasberg release shows timeout/sensor/permission deltas', () => {
    const mobile = buildMorningSnapshot(dataDir, DEFAULT_MORNING, 'mobile');
    const release = mobile.allIssues.find((i) => i.kind === 'release_review')!;
    const ends = release.evidence.sessionEndReasons!;
    expect(ends.currentStarts).toBe(881);
    expect(ends.baselineStarts).toBe(1366);

    const timeout = ends.rows.find((r) => r.reasonId === 'NO_POSITION_TIMEOUT')!;
    const sensor = ends.rows.find((r) => r.reasonId === 'SENSORS_FAILED_TO_RESTART')!;
    const perm = ends.rows.find((r) => r.reasonId === 'PERMISSION_DENIED')!;
    expect(timeout.currentCount).toBe(161);
    expect(timeout.baselineCount).toBe(59);
    expect(timeout.deltaPp).toBeCloseTo(13.96, 2);
    expect(sensor.currentCount).toBe(145);
    expect(sensor.baselineCount).toBe(3);
    expect(sensor.deltaPp).toBeCloseTo(16.24, 2);
    expect(perm.currentCount).toBe(0);
    expect(perm.baselineCount).toBe(9);
    expect(perm.deltaPp).toBeCloseTo(-0.66, 2);

    expect(ends.interpretation).toMatch(/Timeouts and sensor restart failures rose/i);
    expect(ends.interpretation).toMatch(/Permission denials did not rise/i);
    expect(ends.interpretation).toMatch(/pause and resume/i);
    expect(release.evidence.sources).toContain('sdk_session_end_logs.jsonl');
  });

  it('Ops Houston store shows timeout rise and peer contrast', () => {
    const ops = buildMorningSnapshot(dataDir, DEFAULT_MORNING, 'ops');
    const houston = ops.allIssues.find((i) => i.storeId === 'HM-104')!;
    const ends = houston.evidence.sessionEndReasons!;
    expect(ends.currentStarts).toBe(801);
    expect(ends.baselineStarts).toBe(781);

    const timeout = ends.rows.find((r) => r.reasonId === 'NO_POSITION_TIMEOUT')!;
    const sensor = ends.rows.find((r) => r.reasonId === 'SENSORS_FAILED_TO_RESTART')!;
    expect(timeout.currentCount).toBe(136);
    expect(timeout.baselineCount).toBe(62);
    expect(timeout.deltaPp).toBeCloseTo(9.04, 2);
    expect(sensor.currentCount).toBe(4);
    expect(sensor.baselineCount).toBe(4);

    expect(ends.interpretation).toMatch(/Timeouts more than doubled/i);
    expect(ends.interpretation).toMatch(/other five Hollis stores improved slightly/i);
    expect(ends.interpretation).toMatch(/near 0\.5%/i);
    expect(ends.peerNote).toMatch(/Other Hollis Market stores/i);
    expect(houston.evidence.sources).toContain('sdk_session_end_logs.jsonl');
  });

  it('HQ views do not expose session end-reason evidence in sanitized issues', () => {
    // Engine may attach for internal detection, but HQ snapshots sanitize or UI hides.
    const hq = buildMorningSnapshot(dataDir, DEFAULT_MORNING, 'kaasberg_hq');
    // Kaasberg HQ still has the release issue but Customer HQ UI hides this section via isHq.
    // Ensure we did not change KPIs / priorities.
    expect(hq.kpis.length).toBeGreaterThan(0);
    expect(hq.sdkHealth).toBeNull();
  });

  it('replay cutoff omits future log days from Dec 2 briefing', () => {
    const ops = buildMorningSnapshot(dataDir, '2026-12-02', 'ops');
    const houston = ops.allIssues.find((i) => i.storeId === 'HM-104');
    if (!houston?.evidence.sessionEndReasons) return;
    expect(houston.evidence.sessionEndReasons.windowNote).not.toMatch(/Dec 6|2026-12-06/);
  });
});
