# Cursor task | Fix dates and event filters in Good Morning

Implement these fixes in the existing app. Keep the three headline measures, session calculations, 14-day chart, thresholds and role-specific priorities intact. The values here are test fixtures only. Rebuild any generated briefings and handoffs after fixing the templates.

## 1. Fix historical statements before the demo

The live app used the current observation date as the prior comparison label in 16 of 20 historical openings. Hollis HQ also called weekday data “Sunday” in the Dec 2–5 replays. The Dec 4 handoff repeats that error.

Derive both display labels from the dates of the two records being compared. For briefing day M, use the last complete local day D = M − 1 calendar day and baseline B = D − 7 calendar days. Use one date formatter in the opening, evidence, caveats, chart details and handoff. Use “on Thu, Dec 3, compared with Thu, Nov 26” or “a week earlier”. Remove fixed weekday strings from the Kaasberg evidence too. Keep the rollout comparison on its own observed date range.

| Replay | Expected behavior |
| --- | --- |
| Dec 2 · Ops | Houston had 190 of 753 unpositioned on Tue, Dec 1 vs 127 of 725 on Tue, Nov 24. Mode is on. The Dec 4 check is scheduled. Omit any claim about a subsequent mode change until observed. |
| Dec 2 · Mobile | Render Houston Heights as a store. Remove “Across all Houston Heights versions”. Use the issue type to choose the sentence template. |
| Dec 3 · Kaasberg HQ | Use Wed, Dec 2 throughout. Keep the 33/58 preliminary watch and avoid references to Sunday. |
| Dec 4 · Hollis HQ | Use Thu, Dec 3 vs Thu, Nov 26. Success was 70.5% vs 80.3%. Unpositioned counts were 210/713 vs 59/300. Check the editable draft. |
| Dec 7 · Mobile | Keep 296/435 across Android versions on Dec 6 distinct from 494/881 on version 5.2.0 over Dec 2–6. |

## 2. Match event markers to the selected app and platform

Use one event filter for chart dots and event lists. Filter by customer, included stores, data cutoff, app and platform. Extract app and platform metadata from the release context during ingestion. Treat ambiguous events as general context only.

- Kaasberg Go 5.2.0 belongs on Android and relevant combined shopper views. Exclude it from Kaasberg Go iOS and Kaasberg Associate.
- Hollis Shopper 24.48 belongs on both shopper platforms. Exclude it from Hollis Associate.
- Keep store-specific events within the affected store and relevant aggregates. Label the store in multi-store views. Keep out-of-window history separate from chart markers.
- In Mobile → Session performance, include the two Associate Android apps available in the source. This must leave the rollout review denominator unchanged. On Dec 6 Hollis Associate had 582/846 positioned and Kaasberg Associate had 155/214.

## 3. Tighten the evidence drawer

Keep the short finding and the evidence for the recommended action above the full trend chart. Use a two-column KPI grid when the drawer is narrow, even on desktop. Align the bars to one baseline and show fewer date ticks to prevent wrapping. Keep the theme switch clear of Back. Remove the repeated “low volume” and use “+1 session” for Haarlem Pilot.

## Verify

Test all four identities on Dec 1, 2, 3, 4, 5 and 7. Inspect each lead, evidence panel and available draft. Check switching customer, app, platform and date with the disclosure open. Check a desktop viewport and 390 px width. Run the existing tests and production build. Report files changed, checks run and any remaining gaps.
