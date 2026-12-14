import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { formatPp, formatPpProse, formatRatePct } from './rates';
import { buildMorningSnapshot } from './snapshot';
import { DEFAULT_MORNING } from './types';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const dataDir = path.join(root, 'data');

describe('Final QA regressions', () => {
  it('blue-dot KPI arrows are chronological baseline → current', () => {
    const ops = buildMorningSnapshot(dataDir, DEFAULT_MORNING, 'ops');
    const detail = ops.kpis.find((k) => k.id === 'blue_dot_decline')?.storeList?.[0]?.detail ?? '';
    expect(detail).toMatch(/86\.5% → 75\.9%/);
    expect(detail).toMatch(/−10\.6 pp|down 10\.6 pp/);
    expect(detail).not.toMatch(/75\.9% → 86\.5%/);
    expect(ops.kpis.find((k) => k.id === 'blue_dot_decline')?.value).toBe('1 of 9');
    expect(ops.kpis.find((k) => k.id === 'weekly_decline')?.value).toBe('3 of 9');
    expect(ops.kpis.find((k) => k.id === 'map_threshold')?.value).toBe('9 of 10');
  });

  it('Dec 1 Hollis HQ / Ops: one Houston store review without NaN', () => {
    const hollis = buildMorningSnapshot(dataDir, '2026-12-01', 'hollis_hq');
    const ops = buildMorningSnapshot(dataDir, '2026-12-01', 'ops');
    expect(hollis.decisionLine).not.toMatch(/NaN/i);
    expect(JSON.stringify(hollis.drafts)).not.toMatch(/NaN/i);
    const houstonHq = hollis.allIssues.filter((i) => i.storeId === 'HM-104');
    expect(houstonHq.length).toBe(1);
    const hqText = `${houstonHq[0]?.summary} ${houstonHq[0]?.evidence.labels.join(' ')}`;
    expect(hqText).toMatch(/81\.4% → 75\.6%/);
    expect(hqText).toMatch(/92\.0% → 86\.0%/);
    expect(hqText).toMatch(/726 → 742/);

    const houstonOps = ops.allIssues.filter((i) => i.storeId === 'HM-104');
    expect(houstonOps.length).toBe(1);
    expect(houstonOps[0]?.kind).toBe('weekly_watch');
  });

  it('Dec 1–2 Mobile Hollis control omits Kaasberg Go 5.2.0', () => {
    for (const morning of ['2026-12-01', '2026-12-02'] as const) {
      const mobile = buildMorningSnapshot(dataDir, morning, 'mobile');
      const detail = mobile.controls.map((c) => c.detail).join(' ');
      expect(detail).not.toMatch(/Kaasberg Go 5\.2\.0/);
      expect(mobile.rolloutStatuses.every((s) => s.customer === 'Hollis Market')).toBe(true);
    }
  });

  it('Dec 2 Ops: scheduled Dec 4 check, mode on, no overdue claim', () => {
    const ops = buildMorningSnapshot(dataDir, '2026-12-02', 'ops');
    expect(ops.lastCompleteDay).toBe('2026-12-01');
    const houston = ops.issues.find((i) => i.storeId === 'HM-104')!;
    expect(houston.evidence.counts.map_health).toBeCloseTo(0.697, 3);
    expect(houston.evidence.counts.renovation_mode).toBe('on');
    expect(houston.evidence.counts.recheck_status).toBe('planned');
    expect(ops.decisionLine).toMatch(/scheduled/i);
    expect(ops.decisionLine).not.toMatch(/overdue/i);
    expect(ops.decisionLine).toMatch(/0\.697/);
    expect(ops.decisionLine).toMatch(/renovation setting/i);
    expect(houston.summary).toMatch(/renovation mode was on/i);
    expect(houston.evidence.assessment?.summary ?? '').toMatch(/scheduled for 2026-12-04/i);
  });

  it('Dec 3 Kaasberg release is a watch with visible sample; one-day window', () => {
    const mobile = buildMorningSnapshot(dataDir, '2026-12-03', 'mobile');
    const hq = buildMorningSnapshot(dataDir, '2026-12-03', 'kaasberg_hq');
    const release = mobile.issues.find(
      (i) => i.kind === 'release_review' && i.customer === 'Kaasberg',
    )!;
    expect(release.urgency).toBe('watch');
    expect(release.summary).toMatch(/33\/58/);
    expect(release.summary).toMatch(/383\/449/);
    expect(release.summary).toMatch(/preliminary watch/i);
    expect(release.evidence.labels.some((l) => /Window 2026-12-02$/.test(l) || l.includes('2026-12-02'))).toBe(
      true,
    );
    expect(hq.decisionLine).toMatch(/33\/58|56\.9%/);
    expect(hq.decisionLine).not.toMatch(/Dec 2 to 6|Dec 2–6/);
  });

  it('Dec 4 Kaasberg is review for Dec 2–3 window only', () => {
    const mobile = buildMorningSnapshot(dataDir, '2026-12-04', 'mobile');
    const release = mobile.issues.find(
      (i) => i.kind === 'release_review' && i.customer === 'Kaasberg',
    )!;
    expect(release.urgency).toBe('action');
    expect(release.evidence.counts.new_positioned).toBe(97);
    expect(release.evidence.counts.new_sessions).toBe(171);
    expect(release.evidence.counts.old_positioned).toBe(679);
    expect(release.evidence.counts.old_sessions).toBe(792);
    expect(release.evidence.labels.join(' ')).toMatch(/97\/171/);
    expect(release.summary).not.toMatch(/2026-12-06|Dec 6/);
    expect(String(release.evidence.counts.window_end)).toBe('2026-12-03');
  });

  it('Dec 4 Ops/Hollis: due today, mode off; Dec 5 first overdue', () => {
    const ops4 = buildMorningSnapshot(dataDir, '2026-12-04', 'ops');
    const houston4 = ops4.issues.find((i) => i.storeId === 'HM-104')!;
    expect(houston4.evidence.counts.renovation_mode).toBe('off');
    expect(houston4.evidence.counts.recheck_status).toBe('due_today');
    expect(ops4.decisionLine).toMatch(/due today/i);
    expect(ops4.decisionLine).not.toMatch(/overdue/i);

    const ops5 = buildMorningSnapshot(dataDir, '2026-12-05', 'ops');
    expect(ops5.decisionLine).toMatch(/overdue/i);
    expect(ops5.issues[0]?.alertKinds).toContain('recheck_overdue');
  });

  it('Dec 7 role leads stay relevant and unduplicated', () => {
    const mobileHollis = buildMorningSnapshot(
      dataDir,
      DEFAULT_MORNING,
      'mobile',
      'Hollis Market',
    );
    expect(mobileHollis.decisionLine).toMatch(/Neither Hollis Shopper rollout needs review/i);
    expect(mobileHollis.decisionLine).toMatch(/Houston Heights/i);
    expect(mobileHollis.secondaryTeamLine).toBeNull();

    const opsKaas = buildMorningSnapshot(dataDir, DEFAULT_MORNING, 'ops', 'Kaasberg');
    expect(opsKaas.issues[0]?.kind).toBe('release_review');
    expect(opsKaas.issues[0]?.owner).toBe('mobile');
    expect(opsKaas.issues[0]?.urgency).toBe('action');
    expect(opsKaas.decisionLine).toMatch(/needs a rollout review/i);
    expect(opsKaas.secondaryTeamLine).toMatch(/Mobile owns this/i);
    expect(opsKaas.secondaryIssueId).toBe(opsKaas.issues[0]?.id);
    expect(opsKaas.allIssues.some((i) => i.kind === 'weekly_watch' && i.storeId === 'KB-202')).toBe(
      false,
    );

    const mobile = buildMorningSnapshot(dataDir, DEFAULT_MORNING, 'mobile');
    expect(mobile.kpis.find((k) => k.id === 'rollout_regressions')?.label).toBe(
      'Rollouts needing review',
    );
    expect(mobile.kpis.find((k) => k.id === 'rollout_regressions')?.value).toBe('1 of 3');
  });

  it('formatters never emit NaN', () => {
    expect(formatPp(Number.NaN)).toBe('Insufficient data');
    expect(formatRatePct(undefined)).toBe('Insufficient data');
    expect(formatPpProse(null)).toBe('Insufficient data');
  });
});
