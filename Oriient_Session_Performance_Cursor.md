# Cursor task | Add Session performance to Oriient Good Morning

Implement and test this change in the existing repository. Start by tracing the data pipeline, role and customer filters, briefing date, evidence panel, issue ranking and handoff generation. Reuse the existing components, chart library, data model and test framework. Preserve the three headline KPIs, current priorities, blue-dot availability, weekend recap and human review before sharing. Keep unrelated changes intact.

## 1. Make the scale of the problem visible

A user should be able to tell whether fewer sessions started, a smaller share found a position, or both happened.

- In **Review evidence**, add a compact **Session performance** block immediately after the scope and main finding. Label the exact population and both dates. Show four values with changes, in a single row on desktop and a 2 × 2 grid at phone width.
- On the main briefing, add at most one short impact sentence to the lead issue when the change is material. Keep the main action visible. Avoid repeating the same statistic in the headline, priority card and handoff.
- Reuse the same component in a collapsed **Session performance** disclosure below the existing headline measures so users can inspect volume even on a quiet day. Load the chart only on expansion. Do not add another page or a fourth headline card.

| View | Default in the disclosure | Scope in evidence |
| --- | --- | --- |
| Oriient Ops | All stores within the current customer filter. Allow drilldown by store. | A store issue shows all apps and platforms at that store. |
| Oriient Mobile | List customer, app and platform combinations within the filter, largest material decline first. Select one to inspect. | A rollout issue shows that customer, app and platform across all versions for the daily comparison. Keep the existing build comparison separate. |
| Customer HQ | Only the signed-in or demo customer's stores. Default to Shopper across platforms. Allow Associate and a store filter. | For a store issue name the store and apps included. For a release issue name the app and platform. Use plain language. |

Follow the issue's actual scope when an internal user opens another team's evidence. Apply customer restrictions before aggregation, including chart points, events, supporting counts and drafts. Never expose other customers to HQ. Reset stale selections when changing role, customer or date.

## 2. Calculate once and reuse everywhere

Use `sessions_daily.csv`. Filter first, then aggregate the rows for each store-local calendar date. Keep the two input counts in the result so the chart, text, tooltip, thresholds and tests can all use the same facts. Avoid joins that duplicate session rows.

| Display label | Calculation | Change shown |
| --- | --- | --- |
| Total sessions | T = SUM(sessions) | Relative % |
| Positioned | P = SUM(positioned_sessions) | Relative % |
| Unpositioned | U = T − P | Relative % and absolute difference in details |
| Positioning success | R = P / T | Percentage points |

- For briefing morning M use D = M minus one calendar day. Compare D with D minus seven days in the identical scope. Use calendar arithmetic. Preserve the existing weekend-to-weekend recap separately.
- Count change = 100 × (current − previous) / previous. Rate change = 100 × (R current − R previous). Calculate from raw totals, round only for display. Never average row percentages. Format counts as integers, rates and deltas to one decimal, and arrows from earlier to later.
- A session is positioned if it achieved a reliable position at least once. An unpositioned session may have ended early. Avoid framing the count as technical failures, lost customers or unique users. Blue-dot availability remains a separate store-day median.
- Missing dates stay missing. A recorded zero is valid. For zero total, leave success undefined. For zero baseline count, show the absolute change and omit relative change. Flag impossible inputs such as P > T. Never print NaN or infinity.

## 3. Add the trend and clarify the comparison

Show a 14-day chart ending on D, with daily Total and Positioned counts on one shared count axis. Draw two distinguishable lines and leave gaps for missing dates. Provide a compact keyboard- and touch-accessible data table or equivalent. Show the date, T, P, U and R on selection. Mark scoped releases and renovation events from `context_events.csv` only through D. If tooltips show weekly changes for earlier points, read seven extra days for their baselines.

For a rollout, explicitly distinguish **daily change across all versions** from **new vs prior version over the same rollout dates**. A new build has no prior-week baseline before launch. Never compare its new traffic with zero. Retain the existing ≥100 m results, walk distance, duration and sensor restart evidence.

## 4. Apply configurable pilot thresholds

| Decline from the same weekday last week | Watch | Investigate |
| --- | --- | --- |
| Total sessions | ≥15% | ≥30% |
| Positioned sessions | ≥15% | ≥30% |
| Positioning success | ≥5 pp | ≥10 pp |

Use the highest matching level, including exact boundaries. Apply thresholds before rounding. Treat them as pilot settings. Leave existing release confirmation and map health rules intact.

- For volume comparisons, require at least 100 total sessions on the baseline day and comparable reporting coverage. For success-rate flags, require at least 100 sessions on both days. Keep low-volume values visible with a label. If a previously busy scope falls below 100, flag the volume drop for a reporting check and suppress the rate alert. If expected store data is missing, flag incomplete coverage instead of asserting a usage decline.
- Combine related signals into one issue per affected store or rollout. A rising unpositioned count adds context. It should never trigger a separate incident. Keep volume-only changes in the disclosure as checks until corroborated. Verify reporting and session starts before suggesting a cause.
- Generate numbers and status deterministically. Use the same scoped facts in any AI summary and editable handoff. Regenerate precomputed results for every replay date. Keep all actions human-approved.

## 5. Test against the original data

Use these examples as regression tests only. For the Dec 7, 2026 briefing, compare Sunday Nov 29 → Sunday Dec 6.

| Scope | Total | Positioned | Unpositioned | Success |
| --- | --- | --- | --- | --- |
| Kaasberg Go Android, all versions | 667 → 435 (−34.8%) | 568 → 296 (−47.9%) | 99 → 139 (+40.4%) | 85.2% → 68.0% (−17.1 pp) |
| Houston Heights, all apps | 781 → 801 (+2.6%) | 611 → 529 (−13.4%) | 170 → 272 (+60.0%) | 78.2% → 66.0% (−12.2 pp) |
| Kaasberg HQ, Shopper across platforms | 1,356 → 1,091 (−19.5%) | 1,165 → 858 (−26.4%) | 191 → 233 (+22.0%) | 85.9% → 78.6% (−7.3 pp) |

The Android rate change is −17.1 pp from the raw fractions. The displayed endpoints are rounded. The separate Dec 2–6 Android build comparison must still show 494/881 (56.1%) on 5.2.0 vs 1,173/1,366 (85.9%) on 5.1.3.

Use these examples to guide the wording of data-driven lead sentences.

- **Mobile** — “Across all Kaasberg Go Android versions, 296 sessions found a position on Sunday, down 47.9% from the prior Sunday. Session starts fell 34.8%.”
- **Ops** — “At Houston Heights, 272 of 801 sessions ended without a position, up from 170 of 781 the previous Sunday.”

### Completion checks

- Test threshold boundaries, missing dates, zero denominators, a 100-to-0 volume drop, partial coverage and the Haarlem pilot (22 → 12 sessions, no volume alert).
- Verify Dec 7 shows Nov 23–Dec 6 in the chart. Replay Dec 2 and confirm the last point is Dec 1 with no Dec 2 release marker. Test Return to today and scope switching.
- Check all four demo identities, both internal customer filters, evidence and drafts at desktop and 390 px width. Verify the three original Ops headline values remain 9 of 10, 3 of 9 and 1 of 9 on Dec 7 across all customers.
- Run the project's tests, type checks and production build. Report changed files, checks actually run, any remaining gaps and how to reproduce the two primary examples. Leave deployment to the user.
