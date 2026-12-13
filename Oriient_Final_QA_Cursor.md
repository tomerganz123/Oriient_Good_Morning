# Oriient Good Morning | Final QA for Cursor

Fix these issues in the existing app. Preserve the current layout, three headline cards, customer scopes, thresholds and human review before sharing. Use the values below as test fixtures only. Do not hardcode dates, rates or store names in production copy. No new dashboard features.

## 1. Fix the blue-dot direction on the main screen

In Ops on Dec 7, expand the blue-dot count under All customers and Hollis Market. Both currently show “75.9% → 86.5% (down 10.6 pp)”. Use chronological order wherever there is an arrow. Show “Houston Heights · 86.5% → 75.9% (−10.6 pp)” with Nov 29 and Dec 6 available as labels. Calculate the signed difference as current minus baseline. Use either “down 8.3 pp” or “−8.3 pp” throughout.

Keep 1 of 9 eligible stores for blue-dot declines, 3 of 9 for positioning declines and 9 of 10 for map health. Keep the blue-dot measure at store-day level. It describes the median share of session time with a reliable position. Never attribute it to a build.

## 2. Make every historical briefing internally consistent

Trace how each surface gets its facts. The opening, priority card, evidence, tooltips, proposed next check and editable draft must use the same scoped data for the selected morning. Fix templates and precomputed text as well as UI formatting. If drafts are cached or generated ahead of time, regenerate affected outputs and check that keys distinguish date, identity, customer scope and issue.

- Use data through the previous completed store-local day. Derive weekday labels, comparison date and actual release window from that data. Format a one-day window as one date. Suppress references to later releases or events, including in internal controls.
- Use the latest observed renovation mode. Compare the scheduled check with the briefing date. Before the due date say “scheduled”, on it say “due today”, and afterward say “overdue” if still outstanding. The Nov 20 remodel note supplies the Dec 4 due date. The later incomplete status cannot be known early.
- On Dec 1 Hollis HQ the opening and shareable handoff show “−NaN pp”. Ops has separate blue-dot and positioning watches for the same store. Group those signals into one store review, retain both named measures with their own baselines, and use the correct metric for each. A missing or non-finite value must never be formatted as a number or silently converted to zero. If unavailable, omit that comparison or show “Insufficient data”.
- A watch is preliminary. Keep the small sample visible and distinguish it from a confirmed trigger for release review. When observations disagree with generated language, use a deterministic fallback. Preserve the human edit and copy step.

## 3. Keep the lead relevant to the selected role

- Choose the highest-priority item owned by that role, with actions ahead of watches. If nothing is owned by the role, lead with the scoped status. Put cross-team context in one secondary line. Never repeat the lead in “Also”. Show draft and evidence buttons only for a clearly named item.
- On Dec 7, Mobile → Hollis Market should lead with “Neither Hollis Shopper rollout needs review. Ops owns the Houston Heights map check.” Only show this once.
- On Dec 7, Ops → Kaasberg should surface the two positioning watches and the stable blue-dot readings. Mention the Mobile review once. Avoid inferring that the build caused those store-level declines.
- Rename “Platform rollouts meeting release review” to “Rollouts needing review”. For eligible comparisons with no material decline use a clear status or the actual measured change. Reserve unavailable values for insufficient data.

## Regression checks from the supplied data

| Morning in 2026 | View | Expected result |
| --- | --- | --- |
| Dec 1 | Hollis HQ and Ops | One Houston Heights watch. Mon Nov 23 → Mon Nov 30. Positioning 81.4% → 75.6% (−5.8 pp). Blue-dot time 92.0% → 86.0% (−6.0 pp). 726 → 742 sessions. Check the draft too. |
| Dec 1 and 2 | Mobile | Only the two Hollis platform rollouts are known. No mention of Kaasberg Go 5.2.0 in the Hollis control. |
| Dec 2 | Ops | Data through Tue Dec 1. Houston map score 0.697, mode on, check scheduled for Dec 4. No claim about a later switch. Compare positioning with Tue Nov 24. |
| Dec 3 | Mobile and Kaasberg HQ | Dec 2 only. Android 5.2.0 has 33/58 positioned (56.9%) vs 383/449 (85.3%). Watch, with the sample size visible. |
| Dec 4 | Mobile and Kaasberg HQ | Dec 2–3. Review 5.2.0 at 97/171 (56.7%) vs 679/792 (85.7%). No reference to Dec 6. |
| Dec 4 | Ops and Hollis HQ | Thu Dec 3 vs Thu Nov 26. Houston 70.5% vs 80.3%. Mode off. Check due today. |
| Dec 5 | Ops | First overdue morning for the unresolved Dec 4 check. |
| Dec 7 | All customers | Houston map 0.570. Blue-dot arrow 86.5% → 75.9%. Mobile has 1 of 3 needing review. Kaasberg Go Android 5.2.0 has 494/881 positioned (56.1%) vs 1,173/1,366 (85.9%) for Dec 2–6. |
| Dec 7 | Both HQ views | Hollis identifies Houston Heights. Kaasberg identifies the Android build and period. Customer content and drafts stay scoped to that chain. |

## Before returning

Run existing tests, add the regression cases and rebuild generated snapshots. Test all four identities across all available mornings, both internal filters, expanded cards, evidence, prepared drafts, and Return to today. Check desktop and a 390 px viewport. Verify no invalid numbers, repeated alerts, incorrect weekdays, future observations or customer data outside the selected scope. Report files changed, tests run, and anything unverified. Do not deploy automatically.
