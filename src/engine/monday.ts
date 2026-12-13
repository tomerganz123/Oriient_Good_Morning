import {
  comparisonLabelForPreviousWeekend,
  comparisonLabelForSameWeekday,
  isMonday,
  weekendBeforeMonday,
} from './calendar';
import { comparePositioning, sessionsOnDates } from './compare';
import { detectReleaseReviews, detectStoreHealth } from './detect';
import { formatPp } from './rates';
import type {
  FilteredPack,
  IssueRecord,
  RoleId,
  WeekendHighlight,
  WeekendSummary,
} from './types';

function filterIssuesForRole(
  issues: IssueRecord[],
  role: RoleId,
  customerScope: string | null,
): IssueRecord[] {
  let list = issues;
  if (customerScope) {
    list = list.filter((i) => i.customer === customerScope);
  }
  if (role === 'hollis_hq' || role === 'kaasberg_hq') {
    list = list.map((i) => {
      if (i.kind === 'release_review') {
        return {
          ...i,
          evidence: {
            ...i.evidence,
            labels: i.evidence.labels.filter((l) => !/SENSOR|TIMEOUT|sdk/i.test(l)),
            sources: i.evidence.sources.filter(
              (s) => !/sdk_session|context_events/.test(s),
            ),
            uncertainty: [
              ...i.evidence.uncertainty,
              'Internal diagnostics omitted for customer view.',
            ],
          },
        };
      }
      return i;
    });
  }
  return list;
}

function asOfMorning(pack: FilteredPack, morning: string): FilteredPack {
  const bi = pack.bi.filter((b) => b.date < morning);
  const sessions = pack.sessions.filter((s) => s.date < morning);
  const logs = pack.logs.filter((l) => l.date < morning);
  const events = pack.events.filter((e) => e.date < morning);
  const dates = bi.map((b) => b.date).sort();
  return {
    stores: pack.stores,
    bi,
    sessions,
    logs,
    events,
    morning,
    lastCompleteDay: dates.length ? dates[dates.length - 1] : null,
  };
}

export function buildWeekendSummary(
  pack: FilteredPack,
  role: RoleId,
  customerScope: string | null,
): WeekendSummary | null {
  if (!isMonday(pack.morning)) return null;

  const { saturday, sunday, prevSaturday, prevSunday } = weekendBeforeMonday(pack.morning);

  const scopeFilter = (customer: string) =>
    customerScope ? customer === customerScope : true;

  const satRows = sessionsOnDates(pack, [saturday], (r) => scopeFilter(r.customer));
  const sunRows = sessionsOnDates(pack, [sunday], (r) => scopeFilter(r.customer));
  const prevSatRows = sessionsOnDates(pack, [prevSaturday], (r) => scopeFilter(r.customer));
  const prevSunRows = sessionsOnDates(pack, [prevSunday], (r) => scopeFilter(r.customer));
  const weekendRows = [...satRows, ...sunRows];
  const prevWeekendRows = [...prevSatRows, ...prevSunRows];

  const satVsPrev = comparePositioning(
    satRows,
    prevSatRows,
    comparisonLabelForSameWeekday(saturday),
  );
  const sunVsPrev = comparePositioning(
    sunRows,
    prevSunRows,
    comparisonLabelForSameWeekday(sunday),
  );
  const weekendVsPrev = comparePositioning(
    weekendRows,
    prevWeekendRows,
    comparisonLabelForPreviousWeekend(),
  );

  const fridayView = asOfMorning(pack, saturday);
  const sundayStore = filterIssuesForRole(detectStoreHealth(pack), role, customerScope);
  const sundayRelease = filterIssuesForRole(detectReleaseReviews(pack), role, customerScope);
  const fridayStore = filterIssuesForRole(detectStoreHealth(fridayView), role, customerScope);
  const fridayRelease = filterIssuesForRole(
    detectReleaseReviews(fridayView),
    role,
    customerScope,
  );

  const fridayIds = new Set([...fridayStore, ...fridayRelease].map((i) => i.id));
  const sundayAll = [...sundayStore, ...sundayRelease];
  const sundayIds = new Set(sundayAll.map((i) => i.id));

  const highlights: WeekendHighlight[] = [];

  for (const issue of sundayAll) {
    if (!fridayIds.has(issue.id)) {
      highlights.push({
        kind: 'new',
        title: issue.headline,
        detail: `First detected during the weekend (${issue.firstSeen}).`,
        issueId: issue.id,
      });
    }
  }

  for (const issue of sundayAll) {
    if (!fridayIds.has(issue.id)) continue;
    const fri = [...fridayStore, ...fridayRelease].find((i) => i.id === issue.id);
    if (!fri) continue;
    const sunMap = issue.evidence.counts.map_health;
    const friMap = fri.evidence.counts.map_health;
    const sunGap = issue.evidence.counts.gap_pp;
    const friGap = fri.evidence.counts.gap_pp;
    if (typeof sunMap === 'number' && typeof friMap === 'number' && sunMap < friMap - 0.01) {
      highlights.push({
        kind: 'deteriorated',
        title: issue.headline,
        detail: `Map health moved from ${friMap} to ${sunMap} over the weekend.`,
        issueId: issue.id,
      });
    } else if (
      typeof sunGap === 'number' &&
      typeof friGap === 'number' &&
      sunGap < friGap - 1
    ) {
      highlights.push({
        kind: 'deteriorated',
        title: issue.headline,
        detail: `Release gap widened from ${formatPp(friGap)} to ${formatPp(sunGap)}.`,
        issueId: issue.id,
      });
    }
  }

  for (const issue of [...fridayStore, ...fridayRelease]) {
    if (!sundayIds.has(issue.id) && issue.urgency === 'action') {
      highlights.push({
        kind: 'recovered',
        title: issue.headline,
        detail: 'No longer an action under current detectors as of Sunday.',
        issueId: issue.id,
      });
    }
  }

  for (const release of sundayRelease) {
    const newSess = Number(release.evidence.counts.new_sessions ?? 0);
    if (newSess >= 100) {
      highlights.push({
        kind: 'adoption',
        title: `${release.appName ?? 'App'} ${release.platform ?? ''} adoption`,
        detail: `${newSess} sessions on the new build in the review window through Sunday.`,
        issueId: release.id,
      });
    }
  }

  for (const issue of sundayAll.filter((i) => i.urgency === 'action')) {
    highlights.push({
      kind: 'outstanding',
      title: issue.headline,
      detail: issue.evidence.nextCheck,
      issueId: issue.id,
    });
  }

  return {
    saturday,
    sunday,
    prevSaturday,
    prevSunday,
    satVsPrev,
    sunVsPrev,
    weekendVsPrev,
    highlights,
  };
}
