import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { sameWeekdayOneWeekEarlier, weekendBeforeMonday } from './calendar';
import { comparePositioning, poolSessions } from './compare';
import {
  classifyVolumeSignal,
  detectReleaseReviews,
  detectStoreHealth,
  detectWeeklyWatches,
} from './detect';
import { filterPackAsOf, loadDataPack, reconcilePack } from './parse';
import { buildMorningSnapshot, REPLAY_MORNINGS } from './snapshot';
import { applyAiSelection, buildFactPacket, negativeAiSample } from './summarize';
import { DEFAULT_MORNING } from './types';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const dataDir = path.join(root, 'data');

describe('reconciliation', () => {
  it('matches pack coverage and joins', () => {
    const pack = loadDataPack(dataDir);
    const r = reconcilePack(pack);
    expect(r.customers).toBe(2);
    expect(r.stores).toBe(10);
    expect(r.days).toBe(28);
    expect(r.sessionGroups).toBe(941);
    expect(r.biDays).toBe(280);
    expect(r.logRows).toBe(4987);
    expect(r.events).toBe(6);
    expect(r.sessionsStarted).toBe(179264);
    expect(r.positioned).toBe(147015);
    expect(r.walked100).toBe(121837);
    expect(r.positionedWalked100).toBe(113814);
    expect(r.duplicateSessionKeys).toEqual([]);
    expect(r.unmatchedLogGroups.filter((k) => !k.includes('|'))).toEqual([]);
    // All log groups should match session totals
    expect(r.biMismatches).toEqual([]);
    const unmatchedOnly = r.unmatchedLogGroups;
    expect(unmatchedOnly.length).toBe(0);
  });
});

describe('Dec 7 calendar acceptance', () => {
  const pack = filterPackAsOf(loadDataPack(dataDir), DEFAULT_MORNING);
  const lastDay = pack.lastCompleteDay!;

  it('Hollis Associate Sunday volume: large Sat drop but stable vs prior Sunday — no volume alert', () => {
    const sunday = lastDay; // 2026-12-06
    const saturday = sameWeekdayOneWeekEarlier(sunday); // wrong — need adjacent sat
    // Sunday Dec 6; Saturday is Dec 5
    const sat = '2026-12-05';
    const sun = '2026-12-06';
    const prevSun = '2026-11-29';
    void saturday;

    const assoc = (r: { app_name: string; customer: string }) =>
      r.customer === 'Hollis Market' && /associate/i.test(r.app_name);

    const sunVol = poolSessions(pack.sessions.filter((r) => r.date === sun && assoc(r))).sessions;
    const satVol = poolSessions(pack.sessions.filter((r) => r.date === sat && assoc(r))).sessions;
    const prevSunVol = poolSessions(
      pack.sessions.filter((r) => r.date === prevSun && assoc(r)),
    ).sessions;

    const vsSat = ((sunVol - satVol) / satVol) * 100;
    const vsPrevSun = ((sunVol - prevSunVol) / prevSunVol) * 100;

    expect(vsSat).toBeCloseTo(-23.4, 0);
    expect(vsPrevSun).toBeCloseTo(0.7, 0);

    const kind = classifyVolumeSignal(sunVol, prevSunVol, satVol, true);
    expect(kind).toBe('expected_usage');
  });

  it('Kaasberg Go positioning: up vs Saturday, down vs previous Sunday — deterioration visible', () => {
    const sun = '2026-12-06';
    const sat = '2026-12-05';
    const prevSun = '2026-11-29';
    const go = (r: { app_name: string; customer: string }) =>
      r.customer === 'Kaasberg' && /go/i.test(r.app_name);

    const sunRows = pack.sessions.filter((r) => r.date === sun && go(r));
    const satRows = pack.sessions.filter((r) => r.date === sat && go(r));
    const prevRows = pack.sessions.filter((r) => r.date === prevSun && go(r));

    const vsSat = comparePositioning(sunRows, satRows, 'vs Saturday');
    const vsPrev = comparePositioning(sunRows, prevRows, 'vs. last Sunday');

    expect(vsSat.deltaPp).toBeCloseTo(1.6, 0);
    expect(vsPrev.deltaPp).toBeCloseTo(-7.3, 0);
    expect(vsPrev.deltaPp!).toBeLessThan(-5);
  });

  it('Houston Heights positioning −12.2 pp vs previous Sunday', () => {
    const sun = '2026-12-06';
    const prevSun = '2026-11-29';
    const cur = pack.sessions.filter((r) => r.date === sun && r.store_id === 'HM-104');
    const base = pack.sessions.filter((r) => r.date === prevSun && r.store_id === 'HM-104');
    const cmp = comparePositioning(cur, base, 'vs. last Sunday');
    expect(cmp.deltaPp).toBeCloseTo(-12.2, 0);
  });

  it('3 of 9 eligible stores meet 5 pp weekly decline', () => {
    const { storeResults } = detectWeeklyWatches(pack);
    const eligible = storeResults.filter((s) => s.eligible);
    const meeting = eligible.filter((s) => s.meetsThreshold);
    expect(eligible.length).toBe(9);
    expect(meeting.length).toBe(3);
  });
});

describe('detectors Dec 7', () => {
  const pack = filterPackAsOf(loadDataPack(dataDir), DEFAULT_MORNING);

  it('flags Houston store health and Kaasberg Android release', () => {
    const stores = detectStoreHealth(pack);
    const releases = detectReleaseReviews(pack);
    expect(stores.some((s) => s.storeId === 'HM-104')).toBe(true);
    const ka = releases.find(
      (r) =>
        r.customer === 'Kaasberg' &&
        r.platform === 'Android' &&
        r.urgency === 'action',
    );
    expect(ka).toBeTruthy();
  });

  it('Ops snapshot ranks Houston primary; Android release is the second action', () => {
    const snap = buildMorningSnapshot(dataDir, DEFAULT_MORNING, 'ops');
    expect(snap.issues[0]?.storeId).toBe('HM-104');
    expect(snap.issues[0]?.kind).toBe('store_health');
    expect(snap.issues[1]?.kind).toBe('release_review');
    expect(snap.issues[1]?.customer).toBe('Kaasberg');
    expect(snap.issues[1]?.urgency).toBe('action');
    // Confirming release stores are folded under the release, not separate watch cards.
    expect(snap.allIssues.some((i) => i.storeId === 'KB-202' && i.kind !== 'release_review')).toBe(
      false,
    );
    expect(snap.secondaryTeamLine).toMatch(/Mobile owns/i);
    expect(snap.secondaryIssueId).toBe(snap.issues[1]?.id);
    expect(snap.weekendSummary).not.toBeNull();
    const { saturday, sunday } = weekendBeforeMonday(DEFAULT_MORNING);
    expect(snap.weekendSummary?.saturday).toBe(saturday);
    expect(snap.weekendSummary?.sunday).toBe(sunday);
  });
});

describe('replay and scope', () => {
  it('never includes future dates in filtered packs', () => {
    for (const morning of REPLAY_MORNINGS) {
      const pack = filterPackAsOf(loadDataPack(dataDir), morning);
      expect(pack.bi.every((b) => b.date < morning)).toBe(true);
      expect(pack.sessions.every((s) => s.date < morning)).toBe(true);
      expect(pack.logs.every((l) => l.date < morning)).toBe(true);
      if (pack.lastCompleteDay) {
        expect(pack.lastCompleteDay < morning).toBe(true);
      }
    }
  });

  it('HQ snapshots exclude other customer', () => {
    const hollis = buildMorningSnapshot(dataDir, DEFAULT_MORNING, 'hollis_hq');
    const kaasberg = buildMorningSnapshot(dataDir, DEFAULT_MORNING, 'kaasberg_hq');
    expect(hollis.issues.every((i) => i.customer === 'Hollis Market')).toBe(true);
    expect(kaasberg.issues.every((i) => i.customer === 'Kaasberg')).toBe(true);
    expect(hollis.issues.some((i) => i.customer === 'Kaasberg')).toBe(false);
  });

  it('Ops/Mobile customer filter recomputes scope and KPIs', () => {
    const all = buildMorningSnapshot(dataDir, DEFAULT_MORNING, 'ops');
    const hollis = buildMorningSnapshot(dataDir, DEFAULT_MORNING, 'ops', 'Hollis Market');
    const kaas = buildMorningSnapshot(dataDir, DEFAULT_MORNING, 'ops', 'Kaasberg');
    expect(all.customerScope).toBeNull();
    expect(hollis.customerScope).toBe('Hollis Market');
    expect(kaas.customerScope).toBe('Kaasberg');
    expect(hollis.allIssues.every((i) => i.customer === 'Hollis Market')).toBe(true);
    expect(kaas.allIssues.every((i) => i.customer === 'Kaasberg')).toBe(true);
    expect(hollis.kpis.find((k) => k.id === 'blue_dot_decline')?.value).toBe('1 of 6');
    expect(kaas.kpis.find((k) => k.id === 'blue_dot_decline')?.value).toBe('0 of 3');
    expect(all.kpis.find((k) => k.id === 'blue_dot_decline')?.value).toBe('1 of 9');

    const mobileKaas = buildMorningSnapshot(dataDir, DEFAULT_MORNING, 'mobile', 'Kaasberg');
    expect(mobileKaas.allIssues.every((i) => i.customer === 'Kaasberg')).toBe(true);
    expect(mobileKaas.controls.length).toBe(0);
    expect(mobileKaas.decisionLine).toMatch(/Kaasberg Go/);
  });

  it('Dec 1 has no store/release actions under detectors', () => {
    const pack = filterPackAsOf(loadDataPack(dataDir), '2026-12-01');
    const stores = detectStoreHealth(pack).filter((i) => i.urgency === 'action');
    const releases = detectReleaseReviews(pack).filter((i) => i.urgency === 'action');
    expect(stores.length).toBe(0);
    expect(releases.length).toBe(0);
  });

  it('Dec 2 flags Houston map first below', () => {
    const pack = filterPackAsOf(loadDataPack(dataDir), '2026-12-02');
    const stores = detectStoreHealth(pack);
    const houston = stores.find((s) => s.storeId === 'HM-104');
    expect(houston).toBeTruthy();
    expect(houston!.firstSeen).toBe('2026-12-01');
  });
});

describe('AI validation', () => {
  it('rejects bad selection and falls back', () => {
    const snap = buildMorningSnapshot(dataDir, DEFAULT_MORNING, 'ops');
    const issue = snap.issues[0];
    expect(issue).toBeTruthy();
    const packet = buildFactPacket(issue, 'ops', null, DEFAULT_MORNING, snap.weekendSummary);
    const draft = applyAiSelection(issue, packet, negativeAiSample());
    expect(draft.path).toBe('standard');
  });

  it('accepts curated selection as ai_assisted', () => {
    const snap = buildMorningSnapshot(dataDir, DEFAULT_MORNING, 'ops');
    expect(snap.drafts[snap.issues[0].id]?.path).toBe('ai_assisted');
  });
});
