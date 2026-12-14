# Good Morning incident priorities for Cursor

Work in the existing Good Morning app. Use the supplied files as the source of truth. The examples below describe the Dec 7 briefing with data through Dec 6, 2026. They are test cases. Compute every value and label from the selected morning, identity and scope.

Start with incident grouping, severity and ownership. If time is short, ship that first and keep the existing same-weekday calculation clearly labelled. Make the seven-day comparison a second, independently tested change. Preserve historical replay, Draft message, editable copy, customer filters and the existing evidence panel.

## 1. Group before ranking or writing copy

- Build a common incident list from the observations available to the selected customer and morning. Give a release a stable key built from customer, app bundle, platform, app version, SDK version and rollout start. A map issue has a separate store and episode key. Count distinct open incidents. Use one record for the lead, priority list, detail panel and draft. Scope content to the audience before rendering or drafting.
- Attach a store observation to a release when the store has the matching app and platform during the rollout, the same-date build gap is material, and there is enough evidence at that store. For a corroborating store use at least 30 sessions per build and a decline of at least 10 percentage points. Preserve other stores in details with the reason they cannot confirm the signal.
- Check whether the decline persists outside the affected build, keeping the time window and population comparable. If another signal warrants action, such as map health below 0.70, an overdue map check, or persistent deterioration outside this build, keep a separate issue with its own owner. Never suppress a whole store merely because it runs the app.
- Group related watches under the release as expandable evidence. Retain a short reason for linking them. Avoid duplicate cards, counts and drafts. The connection supports investigation. It does not establish that the SDK caused the failures.
- Sort by action required first, then watch, then information. Within a severity level, prioritize issues owned by the current role, then urgency, affected volume and a stable tie-breaker. A cross-team action must outrank a local watch. Apply the top-three limit after grouping. A lead already shown in full needs no duplicate card.
- On Dec 7, Ops across both customers should see Houston and the Android release as two actionable incidents. Houston can lead because both require action and Ops owns Houston. Mobile should lead with the release. Both teams must see both actions before any watch.
- In Kaasberg-only Ops the first item must be the Android incident. Show a clickable “Mobile owns this” that opens its details without changing customer or date. Remove the competing line suggesting that Ops owns Utrecht. Kaasberg HQ sees one customer-safe update with the stores in details, without internal routing controls or raw error codes.

### Evidence to verify

Kaasberg Go is the shopper app. Compare Android 5.2.0 with SDK 4.8.0 against 5.1.3 with SDK 4.7.2 during Dec 2–6. Count sessions that found a reliable position divided by all starts on the same dates. Aggregate first and round last.

| Store | Prior build | New build | Difference |
|---|---|---|---|
| Amsterdam Centrum, KB-201 | 435/506 | 181/323 | −29.9 pp |
| Utrecht Station, KB-202 | 409/475 | 175/310 | −29.7 pp |
| Rotterdam Zuid, KB-203 | 313/368 | 132/237 | −29.4 pp |
| Haarlem Pilot, KB-204 | 16/17 | 6/11 | Insufficient sample |
| All four stores | 1,173/1,366 | 494/881 | −29.8 pp |

Three stores independently support a release review. Haarlem contributes to pooled session counts, with too few sessions to corroborate the store-level signal. KB-203 is Rotterdam Zuid. Deduplicate by store ID.

The Sunday watches and the release comparison measure different things. Excluding 5.2.0 from the Dec 6 all-app population reduces Utrecht’s Sunday decline from 8.3 to 2.8 pp and Rotterdam’s from 5.7 to about 0 pp. This is a useful sensitivity check. It cannot prove what would have happened without the release.

## 2. Make the next decision clear

Use one primary comparison per lead. Keep the owner, recommendation, date range and one sentence of evidence visible. The build evidence should precede the all-version daily trend in release details.

**Kaasberg Ops**

> Kaasberg Go on Android needs a rollout review  
> The new version found a position in 56.1% of sessions, down from 85.9% on the previous version. Three stores show the same pattern.  
> Mobile owns this

**Mobile**

> Pause expansion of Kaasberg Go Android 5.2.0 pending review  
> Positioning fell 29.8 percentage points compared with 5.1.3 on Dec 2–6. The new build accounted for 62.3% of Kaasberg Go Android sessions on Dec 6, up from 11.4% on Dec 2.  
> Ask the release owner to hold the next rollout step and test pause and resume on both builds.

Compute the daily share as new-build starts divided by all Kaasberg Go Android starts on that date. The endpoints are 58/507 and 271/435. This measures observed session exposure. Device adoption, configured rollout percentage and customer loss are unknown. No automatic rollback or outgoing message.

Move the Dec 6 vs Nov 29 change across all Android versions into a separate daily impact section. Starts fell 34.8% and positioned sessions fell 47.9%. Keep these relative changes separate from rate differences. Use percentage points or pp for rate differences throughout, including rule labels and thresholds.

**Houston Heights, HM-104**

> Recheck the Houston Heights map today  
> Map health is 0.57, below the 0.70 threshold. The Dec 4 recheck is three days overdue. Confirm the layout and protective setting with the store.

Show a compact timeline. The Nov 20 remodel was expected to take two weeks. The map score first fell below threshold on Dec 1. Dec 2 was the first observed day with renovation mode off. The planned Dec 4 recheck is incomplete. Dec 6 BI still reports Renovation. Do not infer a completed remodel or the cause of the decline. In the Dec 2 briefing, which only sees Dec 1 observations, remove every reference to a subsequent mode change, including caveats and draft text.

## 3. Repair the KPI cards and make their counts auditable

| View | Suggested copy |
|---|---|
| Ops, Hollis | **5 of 6 stores meet the map threshold**. Minimum 0.70. Houston Heights scored 0.57. |
| Ops, Kaasberg | **4 of 4 maps meet the threshold**. Minimum 0.70. |
| Mobile, Kaasberg | **1 rollout needs review**. 1 monitored. Kaasberg Go on Android. |
| Mobile, Hollis | **No rollout needs review**. Both shopper platforms checked. |
| Mobile, all customers | **1 of 3 rollouts needs review**. Two have no material decline. |

- Calculate Mobile KPI extremes over every comparable rollout in scope, including those below the alert threshold. Show platform, signed difference and comparison scope. If a metric literally describes loss and none declined, use “No decline”. Use “Waiting for more sessions” or “No prior build” only when true. Remove bare “n/a” and “Zero regressions”.
- For the Hollis release control across five live stores, Nov 30–Dec 6, excluding the Houston remodel, Android positioning changed by +0.14 pp and iOS by −0.19 pp. The largest decline is about 0.2 pp on iOS. The largest sensor restart increase rounds to +0.1 pp. Select the extreme before rounding. Use identical store scopes across cards and details.
- Show the population, exclusion count and reason on the card. Example for the daily view, “2 of 3 stores fell at least 5 pp. Haarlem Pilot had too few sessions.” Keep “4 maps checked” separate. Clicking the count should show the included and excluded stores, their samples and the rule.
- Replace the ambiguous HQ card with “Stores affected by an active issue” if it is intended to summarize incident impact. Use the union of corroborating store IDs, or the directly affected store for a map issue. For Kaasberg show “3 stores show the Android issue. 1 more has too little data.” Keep raw daily and seven-day declines labelled separately. Never turn three supporting stores into three incidents.
- Every item, including the first, gets one consistent evidence line with the measure, prior and current values, signed change and dates once. Use “Sunday comparison” or “Dec 6 vs Nov 29” for daily data. Reserve “weekly” for seven full days. In a grouped release, show this detail within the store list.

## 4. Use separate rules for different decisions

The 0.70 map threshold comes from the data dictionary. Treat all remaining thresholds as configurable pilot assumptions and explain them under “How these measures work”.

**Map health check.** Evaluate the latest complete store-local day and due dates immediately. A seven-day average must never delay a breached map threshold or an overdue task.

**Release review.** Retain the concurrent build comparison. No waiting for a full week. Start with a watch when both builds have at least 30 sessions and the gap reaches 10 pp. Escalate after at least 100 sessions per build, a gap of 10 pp across the pooled sample, confirmation on two dates and in two stores, and corroboration from long walks or sensor errors. Retain the existing long-walk and sensor tests. On Dec 3, 33/58 vs 383/449 warrants a watch. On Dec 4, 97/171 vs 679/792 warrants review. Carry an unresolved issue forward even when the initial rollout window ends.

**Store and app trends.** Use seven complete local days against the preceding three complete weeks, with two complete prior weeks allowed for early replay. Never include the current window in the baseline. For each population, divide summed positioned sessions by summed starts. Compare the same customer, store, app and platform scope in both windows. Evaluate all-app store health and app/platform segments separately. For volume, compare seven days with average weekly volume in the baseline. Preserve the daily comparison with the same weekday as a secondary diagnostic.

Start with a minimum of 700 current sessions and 700 per week on average in the baseline, equivalent to 100 per day on average. Require full daily coverage, distinguish missing data from true zero traffic and flag severe volume collapse separately so a disappearing feed cannot look healthy. For positioning, flag a drop of at least 5 pp. Keep the raw volume and exclusion reason visible. Validate these assumptions during a pilot. Retain the separate 30-per-build confirmation rule for store evidence within a rollout. Keep blue dot availability as a store-day median. Do not pool those medians into a session-level weekly rate.

### Regression cases for the proposed trend rule

All figures are percentage-point changes. Compare Nov 30–Dec 6 with Nov 9–29 for the seven-day columns.

| Store | All apps, Sunday vs Sunday | All apps, seven days | Kaasberg Go Android, seven days |
|---|---:|---:|---:|
| Amsterdam Centrum | −4.8 | −3.0 | −7.6 |
| Utrecht Station | −8.3 | −3.5 | −7.6 |
| Rotterdam Zuid | −5.7 | −3.4 | −8.5 |
| Haarlem Pilot | Low sample | 106 sessions, low sample | 44 sessions, low sample |
| Houston Heights | −12.2 | −11.2 | Outside scope |

At a 5 pp threshold, Kaasberg has 2 of 3 daily all-app declines, 0 of 3 seven-day all-app declines and 3 of 3 seven-day Android declines. One release still needs review. These are distinct business questions. Never adjust cutoffs to make the numbers agree.

## 5. Explain what changed and prevent stale results

- Separate severity (“Act today”, “Watch”, “Information”) from context. Show the first observed date and why the status changed. A new actionable issue or a watch that just escalated is “New today”. A previously open issue with the same key is “Ongoing”. Reserve “Known” for documented matching issues. Use “Expected” only within a dated plan and with no independent breach. The Houston remodel is expected context, while the overdue map check still requires action. A release event supplies timing information only.
- On replay derive these labels using only observations available on each morning. The Android release first warrants review on Dec 4 and remains ongoing on Dec 7. Avoid treating a known device bug as proven for any session without device evidence.
- When switching HQ identities the live preview can briefly show one chain’s briefing under the other chain’s name. Clear or hide the old content on selection until the matching role, customer and date are ready. Ignore late responses. Reset open drafts, evidence and cached selections. Test both directions with delayed responses. In production enforce customer access before returning any data.
- For larger deployments compute store, app, build and day aggregates once, retain stable incident IDs and show ranked incidents with expandable store evidence. Measure duplicate alerts, missed confirmed incidents and time to identify the owner. Four weeks and ten stores cannot validate production performance.

## Acceptance checks

Verify all four demo identities for Dec 1, 2, 3, 4, 5 and 7, both internal customer filters and All customers. Confirm one Android incident, correct owner routing, independent map escalation, accurate scope, consistent message drafts and no use of future data. Change one fixture to give a release-affected store an independent map breach and confirm both issues survive. Test at desktop and 390 px, run the existing tests and production build, and report results and remaining limitations. Update snapshots and prepared drafts after changing the detection logic.
