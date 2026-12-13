# Good Morning | Role-specific KPIs and access

## Cursor implementation note

Read this alongside the original Cursor plan. Apply it to Phases 1 and 2. Keep the earlier two action rules, replay, real input data and evidence checks. Add a weekly comparison as a watch signal. Replace the shared role tab bar inside the page with an evaluator-only preview selector outside it. Build one configurable page, two access scopes and three role layouts. The examples below are acceptance checks only.

## Who sees what

| View | Starting scope | First decision | Detail on demand |
| --- | --- | --- | --- |
| Oriient Ops | All customers and stores, including renovations | Which store needs a check? | Customer → store → map, service trend and renovation context |
| Oriient Mobile | All customers, apps, platforms and versions | Which integration needs investigation? | Customer → app → platform → concurrent builds, errors and affected stores |
| Customer HQ | Only the signed-in customer and its own stores | What service changed, where, and what should my team do? | My stores and apps → impact, dates and recommended next step |

Both internal views open on All customers. Narrowing to one customer recomputes all counts, comparisons, ranking, AI context and handoffs. Keep a compact link to the other team's issue when relevant. Mobile coverage includes all four apps even though only two apps have new builds, giving three platform rollouts.

For the exercise, offer four explicit demo identities outside the product. Production permissions would come from the authenticated session. Resolve the allowed account before querying, computing metrics, building charts or drafting summaries. A static demo with synthetic data only illustrates scoping. Never rely on a hidden tab or a customer ID in a URL for isolation. Do not send a global payload to a real customer. HQ must have no cross-account controls or comparisons, internal bugs, raw errors, unverified diagnoses or operational settings. Scope caches by role, account and date. Test direct detail requests, exported text, replay and AI drafts as well as visible cards.

## Three headline measures per view

Place scope, freshness and one row of three metrics above the primary issue. Each measure shows the current value and its target or comparison. The full definition belongs in “How these measures work.” No weighted overall health score. Preserve the distinction between a watch signal and a confirmed action under the existing rules.

| Role | Measure | Target or comparison | Dec 7 acceptance check |
| --- | --- | --- | --- |
| Ops | Stores meeting map threshold | Aim for all stores at or above 0.70 | 9 of 10 |
| Ops | Stores with a positioning decline of at least 5 percentage points | Aim for zero among eligible stores | 3 of 9, with 1 low-volume pilot |
| Ops | Overdue map rechecks | Zero | 1, Houston Heights |
| Mobile | Platform rollouts meeting the release review rule | Zero regressions | 1 of 3, Kaasberg Go Android |
| Mobile | Largest positioning loss vs concurrent prior build | Aim for parity. Investigate a loss of 10 percentage points with confirmation | −29.8 percentage points |
| Mobile | Largest sensor restart error increase | Aim for no increase. A rise of 3 percentage points corroborates a regression | +16.2 percentage points |
| HQ | Shopper app positioning | Compare with the same app one week earlier | Hollis 83.2% (−1.3 pp), Kaasberg 78.6% (−7.3 pp) |
| HQ | Associate app positioning | Compare with its own prior weekday | Hollis 68.8% (−0.8 pp), Kaasberg 72.4% (+0.7 pp) |
| HQ | Stores with material declines | Aim for zero. Show the eligible count and separate low-volume locations | Hollis 1 of 6, Kaasberg 2 of 3 eligible, 1 low-volume store |

Only the 0.70 cutoff comes from the dictionary. All other thresholds are pilot hypotheses. Agree long-run service targets with each customer after observing normal variation. Keep the success metrics for the page itself separate, such as time to correct triage and false alarms.

## Calculations and safeguards

- Use the latest complete local day before the morning and the same weekday seven days earlier. In each group, divide total positioned sessions by total sessions. Never average row rates. Calculate differences in percentage points before rounding. Each day needs at least 100 sessions for the weekly watch flag. Keep ineligible stores in the roster with an insufficient-volume label. They can still have a map alert.
- Watch when positioning is down at least 5 points for the same store across apps or the same app within its chain. Check platform, app mix and ≥100 m walk rates before inferring a cause. A watch signal alone does not add a new urgent action. Deduplicate symptoms under the relevant action. When a map breach and missing recheck affect the same store, show one action. A release affecting several stores stays one Mobile review.
- Keep the concurrent release rule from the original plan. Require a loss of at least 10 points, 100 sessions per build, at least two supporting dates and two supporting stores with at least 30 sessions per build per store. Confirm with a sensor restart error increase of 3 points or a 10-point loss among walks ≥100 m with 50 eligible sessions per version. Label the rollout dates separately from the daily KPIs. Link each worst change to the specific rollout producing it.
- Every scope must handle no data, insufficient comparison volume and no alerts as separate states. In the detail view, show store-level median blue-dot availability and long-walk positioning where relevant. Never combine daily medians into a global median.

## Replay and presentation

A 5-point watch rule flags Houston on the morning of Nov 29 using Nov 28 (622/804) versus Nov 21 (695/843). Its map score is still 0.771. The formal map action remains Dec 2 using the Dec 1 score of 0.697. Test these independently so the old action-count fixtures stay valid. The earlier watch is a retrospective example on this sample, not a measured reduction in response time.

On Dec 7, HM-104, KB-202 and KB-203 meet the daily store watch rule. KB-201 fell by 4.77 points and does not meet the threshold. It still supports the Android release comparison. The measures have different populations and time windows. KB-204 had only 12 sessions on Dec 6.

For the interview, open Ops across all customers, follow the Kaasberg issue into the Mobile comparison, then show what Kaasberg HQ sees. Switch to Hollis HQ from the demo launcher and verify the Kaasberg data is gone. At phone width, keep the same order with compact rows and one expanded issue at a time.
