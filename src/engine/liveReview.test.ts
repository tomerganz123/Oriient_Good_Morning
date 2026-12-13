import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { filterPackAsOf, loadDataPack } from './parse';
import { detectReleaseReviews, detectStoreHealth } from './detect';
import { buildKpis } from './kpis';
import { buildMorningSnapshot } from './snapshot';
import { DEFAULT_MORNING } from './types';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const dataDir = path.join(root, 'data');

describe('Houston recheck date and store evidence', () => {
  it('uses Dec 4 as planned recheck day, not Nov 20 renovation start', () => {
    const pack = filterPackAsOf(loadDataPack(dataDir), DEFAULT_MORNING);
    const houston = detectStoreHealth(pack).find((i) => i.storeId === 'HM-104');
    expect(houston).toBeTruthy();
    expect(houston!.evidence.counts.recheck_due).toBe('2026-12-04');
    expect(houston!.evidence.counts.recheck_due).not.toBe('2026-11-20');
    expect(houston!.summary).toMatch(/Dec 4|2026-12-04/);
    expect(houston!.summary).not.toMatch(/Nov 20|2026-11-20.*overdue|overdue.*2026-11-20/);
  });

  it('replay: Dec 2 mode on; Dec 3 mode off; Dec 4 due today; Dec 5 overdue', () => {
    const d2 = detectStoreHealth(filterPackAsOf(loadDataPack(dataDir), '2026-12-02')).find(
      (i) => i.storeId === 'HM-104',
    );
    expect(d2).toBeTruthy();
    expect(d2!.evidence.counts.renovation_mode).toBe('on');
    expect(d2!.alertKinds).not.toContain('recheck_overdue');

    const d3 = detectStoreHealth(filterPackAsOf(loadDataPack(dataDir), '2026-12-03')).find(
      (i) => i.storeId === 'HM-104',
    );
    expect(d3!.evidence.counts.renovation_mode).toBe('off');
    expect(d3!.alertKinds).not.toContain('recheck_overdue');

    const d4 = detectStoreHealth(filterPackAsOf(loadDataPack(dataDir), '2026-12-04')).find(
      (i) => i.storeId === 'HM-104',
    );
    expect(d4!.evidence.counts.recheck_status).toBe('due_today');
    expect(d4!.alertKinds).not.toContain('recheck_overdue');

    const d5 = detectStoreHealth(filterPackAsOf(loadDataPack(dataDir), '2026-12-05')).find(
      (i) => i.storeId === 'HM-104',
    );
    expect(d5!.alertKinds).toContain('recheck_overdue');
    expect(d5!.evidence.counts.recheck_due).toBe('2026-12-04');
  });

  it('store issue drafts do not attribute decline to a release', () => {
    const snap = buildMorningSnapshot(dataDir, DEFAULT_MORNING, 'ops');
    const houston = snap.issues.find((i) => i.storeId === 'HM-104')!;
    const draft = snap.drafts[houston.id];
    const blob = `${houston.summary}\n${houston.evidence.labels.join('\n')}\n${draft.body}\n${draft.headline}`;
    expect(blob).not.toMatch(/release-related technical|SDK 4\.8|build 24\.48|rollout expansion/i);
    expect(blob).toMatch(/map|renovation|recheck|layout/i);
    expect(houston.evidence.assessment?.interpretation).not.toMatch(/release/i);
  });
});

describe('HQ customer-safe payloads', () => {
  it('Kaasberg HQ omits engineering keys and source filenames', () => {
    const snap = buildMorningSnapshot(dataDir, DEFAULT_MORNING, 'kaasberg_hq');
    const blob = JSON.stringify(snap);
    expect(blob).not.toMatch(/sensor_new|timeout_old|residual_pp|SENSORS_FAILED|sdk_session_end/i);
    expect(blob).not.toMatch(/pause\/resume|AI-assisted|fields were hidden|owner codes/i);
    expect(blob).not.toMatch(/bi_store_daily\.csv|context_events\.csv/);
    for (const issue of snap.issues) {
      expect(issue.evidence.sources.length).toBe(0);
      expect(draftSafe(snap.drafts[issue.id]?.body ?? '')).toBe(true);
    }
  });

  it('Hollis HQ opening focuses on Houston map check in plain language', () => {
    const snap = buildMorningSnapshot(dataDir, DEFAULT_MORNING, 'hollis_hq');
    expect(snap.briefing.toLowerCase()).toMatch(/houston|map check|layout/);
    expect(snap.briefing).not.toMatch(/residual|mix-adjusted|SDK/i);
  });
});

function draftSafe(body: string): boolean {
  return !/sensor_new|timeout_old|residual_pp|pause\/resume|SDK 4/i.test(body);
}

describe('Mobile historical rollout denominator', () => {
  it('Dec 1 and Dec 2 do not use a fixed 3-build denominator with future Kaasberg', () => {
    const d1 = buildMorningSnapshot(dataDir, '2026-12-01', 'mobile');
    const d2 = buildMorningSnapshot(dataDir, '2026-12-02', 'mobile');
    const kpi1 = d1.kpis.find((k) => k.id === 'rollout_regressions')!;
    const kpi2 = d2.kpis.find((k) => k.id === 'rollout_regressions')!;
    expect(kpi1.value).not.toMatch(/of 3/);
    expect(kpi2.value).not.toMatch(/of 3/);
    // Only Hollis Shopper platforms observed
    expect(kpi1.value).toMatch(/of 2/);
  });

  it('Dec 3 watch → Dec 4 action for Kaasberg with 97/171 vs 679/792 window', () => {
    const d3 = filterPackAsOf(loadDataPack(dataDir), '2026-12-04'); // morning Dec 4 → data through Dec 3
    const d3releases = detectReleaseReviews(filterPackAsOf(loadDataPack(dataDir), '2026-12-03'));
    const d4releases = detectReleaseReviews(d3);
    const w3 = d3releases.find((r) => r.platform === 'Android' && r.customer === 'Kaasberg');
    const w4 = d4releases.find((r) => r.platform === 'Android' && r.customer === 'Kaasberg');
    expect(w3?.urgency).toBe('watch');
    expect(w4?.urgency).toBe('action');
    expect(w4?.evidence.counts.new_positioned).toBe(97);
    expect(w4?.evidence.counts.new_sessions).toBe(171);
    expect(w4?.evidence.counts.old_positioned).toBe(679);
    expect(w4?.evidence.counts.old_sessions).toBe(792);
  });
});

describe('Dec 7 regression anchors', () => {
  it('Ops KPIs and Kaasberg gap remain', () => {
    const ops = buildMorningSnapshot(dataDir, DEFAULT_MORNING, 'ops');
    expect(ops.kpis.find((k) => k.id === 'map_threshold')?.value).toBe('9 of 10');
    expect(ops.kpis.find((k) => k.id === 'weekly_decline')?.value).toBe('3 of 9');
    expect(ops.kpis.find((k) => k.id === 'blue_dot_decline')?.value).toBe('1 of 9');

    const pack = filterPackAsOf(loadDataPack(dataDir), DEFAULT_MORNING);
    const ka = detectReleaseReviews(pack).find(
      (r) => r.customer === 'Kaasberg' && r.platform === 'Android',
    )!;
    expect(ka.evidence.counts.new_positioned).toBe(494);
    expect(ka.evidence.counts.new_sessions).toBe(881);
    expect(ka.evidence.counts.old_positioned).toBe(1173);
    expect(ka.evidence.counts.old_sessions).toBe(1366);
  });

  it('Mobile includes Hollis control comparison against universal SDK claim', () => {
    const mobile = buildMorningSnapshot(dataDir, DEFAULT_MORNING, 'mobile');
    expect(mobile.controls?.length ?? 0).toBeGreaterThan(0);
    const hollis = mobile.controls!.find((c) => /Hollis/i.test(c.title));
    expect(hollis?.detail).toMatch(/85\.2|85\.1/);
  });
});

describe('KPI label formatting', () => {
  it('comparison labels use readable weekday dates not raw ISO alone', () => {
    const kpis = buildKpis(filterPackAsOf(loadDataPack(dataDir), DEFAULT_MORNING), 'ops');
    const weekly = kpis.find((k) => k.id === 'weekly_decline')!;
    expect(weekly.comparisonLabel).toMatch(/Sun|Sunday|Nov/);
    expect(weekly.comparisonLabel).not.toMatch(/vs\. last 2026-11-29/);
  });
});
