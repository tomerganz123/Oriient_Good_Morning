import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { detectReleaseReviews } from './detect';
import { filterPackAsOf, loadDataPack } from './parse';
import { buildMorningSnapshot } from './snapshot';
import { DEFAULT_MORNING } from './types';

const dataDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../data');

describe('Incident priorities', () => {
  it('attaches confirming Kaasberg stores to the Android release with Haarlem insufficient', () => {
    const pack = filterPackAsOf(loadDataPack(dataDir), DEFAULT_MORNING);
    const release = detectReleaseReviews(pack).find(
      (r) =>
        r.customer === 'Kaasberg' &&
        r.platform === 'Android' &&
        r.urgency === 'action',
    );
    expect(release).toBeTruthy();
    const attached = release!.evidence.attachedStores ?? [];
    const byId = Object.fromEntries(attached.map((s) => [s.storeId, s]));
    expect(byId['KB-201']?.status).toBe('confirming');
    expect(byId['KB-202']?.status).toBe('confirming');
    expect(byId['KB-203']?.status).toBe('confirming');
    expect(byId['KB-204']?.status).toBe('insufficient_sample');
    expect(byId['KB-201']?.gapPp).toBeCloseTo(-29.9, 0);
    expect(byId['KB-202']?.gapPp).toBeCloseTo(-29.7, 0);
    expect(byId['KB-203']?.gapPp).toBeCloseTo(-29.4, 0);
    expect(release!.evidence.counts.confirming_stores).toBe(3);
  });

  it('Ops all-customers shows Houston and Android actions before watches', () => {
    const ops = buildMorningSnapshot(dataDir, DEFAULT_MORNING, 'ops');
    expect(ops.issues.map((i) => i.kind)).toEqual(['store_health', 'release_review']);
    expect(ops.issues.every((i) => i.urgency === 'action')).toBe(true);
  });

  it('Mobile leads with the release and only links Ops for independent map actions', () => {
    const mobile = buildMorningSnapshot(dataDir, DEFAULT_MORNING, 'mobile');
    expect(mobile.issues[0]?.kind).toBe('release_review');
    expect(mobile.secondaryTeamLine).toMatch(/Houston Heights/i);
    expect(mobile.secondaryIssueId).toMatch(/store_health:HM-104/);

    const mobileKaas = buildMorningSnapshot(dataDir, DEFAULT_MORNING, 'mobile', 'Kaasberg');
    expect(mobileKaas.issues[0]?.kind).toBe('release_review');
    expect(mobileKaas.secondaryTeamLine).toBeNull();
    expect(mobileKaas.allIssues.some((i) => /Utrecht/i.test(i.headline))).toBe(false);
  });

  it('Kaasberg HQ keeps one customer-safe release update with stores in details', () => {
    const hq = buildMorningSnapshot(dataDir, DEFAULT_MORNING, 'kaasberg_hq');
    expect(hq.issues[0]?.kind).toBe('release_review');
    expect(hq.issues.filter((i) => i.kind === 'weekly_watch')).toHaveLength(0);
    expect(hq.issues[0]?.summary).toMatch(/stores show the same pattern/i);
    expect(hq.issues[0]?.evidence.attachedStores?.some((s) => s.storeId === 'KB-204')).toBe(true);
    expect(hq.decisionLine).not.toMatch(/sensor|SDK|pause\/resume/i);
  });
});
