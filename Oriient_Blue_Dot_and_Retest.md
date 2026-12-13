# Good Morning | Blue-dot availability and final review

## Prompt for Cursor

Apply these changes to the current application. Preserve the improved first screen, editable handoffs, historical replay, working Show all control and customer-specific evidence. Keep the examples below in tests only. Regenerate all derived snapshots and drafts after changes. Run the existing tests and add the cases below.

## 1. Correct the live copy first

- **Kaasberg HQ.** The opening sentence makes 56.1% sound like the result for all Android sessions. That figure covers the new build only. Use the actual build names and dates. Across both builds, 1,667 of 2,247 sessions positioned (74.2%) during Dec 2–6. Keep the separate Sunday shopper KPI of 78.6% labeled for both platforms.
- **Hollis HQ.** The headline needs to identify Houston Heights. 529 of 801 sessions refers to one store. The chain had 4,313 positioned sessions out of 5,331 that Sunday.
- **Mobile.** The control says “Both ship SDK 4.8.0” immediately after comparing two Hollis builds. Hollis 24.46 used SDK 4.7.2. Hollis 24.48 and Kaasberg Go 5.2.0 share SDK 4.8.0. Read the pairs from the source rows. The cross-customer comparison is internal only.
- **Mobile status.** Dec 7 says “2 pending comparisons”. Inspect whether the rule confuses having no regression with having too little evidence. Separate eligibility from severity. For each platform rollout classify the outcome as review, watch, no material decline or insufficient evidence, with a reason. By Dec 7 both Hollis platforms have seven days of concurrent data and thousands of sessions per build. Show both comparisons or label the displayed Android control as an example.
- **Polish.** Remove duplicate opening sentences in prepared handoffs. Use “down 8.3 pp” instead of “down -8.3 pp”. Format accessible chart values as percentages to one decimal. Keep map scores at three decimals, including supporting counts. The Houston score of 0.570 currently appears as 0.6 in one place.

### Suggested opening copy for the Dec 7 snapshot

**Hollis HQ** — At Houston Heights, 66.0% of sessions found a reliable position on Sunday, down from 78.2% a week earlier. Confirm the layout and schedule a map check with Oriient.

**Kaasberg HQ** — From Dec 2 to 6, 56.1% of Kaasberg Go Android sessions on version 5.2.0 found a reliable position, compared with 85.9% on 5.1.3. Ask your mobile lead to review the update before expanding it.

**Mobile** — Review Kaasberg Go Android 5.2.0 before the next rollout step. Positioning fell 29.8 percentage points versus 5.1.3, and sensor restart errors rose 16.2 points. Test pause and resume on both builds.

## 2. Add blue-dot availability to the store experience

Use blue_dot_availability_p50 from bi_store_daily.csv. Read one observation per customer, store and local day. Positioning rate measures the share of sessions that ever achieved reliable positioning. Blue-dot availability is the median across sessions of the fraction of each session with a reliable blue dot. A delayed first fix and subsequent interruptions can both reduce this value. These data cannot distinguish them.

- **Ops.** Keep three headline cards. Replace “Overdue map rechecks” with “Stores with declining blue-dot availability”. Keep overdue tasks in the lead action and map evidence. Count stores down at least 5 percentage points against the same weekday last week. Make the count open the affected store list. Show low-volume stores separately.
- **Customer HQ.** Add a plain-language comparison to the affected store detail and, if material, the handoff. For Houston use “In a typical session, the blue dot was reliable for 75.9% of the time, down from 86.5% last Sunday.” Keep the existing shopper and associate cards.
- **Mobile.** Show this only as store-wide context alongside individual store names. BI has no app, platform or build dimensions. No SDK attribution, app-specific availability or claims about uninterrupted tracking.
- **Evidence.** Pair “Sessions that found a position” with “Session time with a reliable blue dot (median)”. Show both dates, rates, percentage-point changes and store session counts. Do not average, sum or session-weight store-day medians to claim a customer, weekend or fleet median.
- **Alerting.** The 5-point and 100-session rules are proposed pilot settings. Compare the last complete local day with seven calendar days earlier using unrounded values. Require both readings and at least 100 sessions per day. Treat missing or insufficient data separately. Fold a qualifying decline into the existing store issue. Never count it as a second operational incident. If it is the only signal, show a watch. Keep the independent map threshold of 0.70. Do not introduce a new availability SLA.

## 3. Verify against the source files

| Check | Expected result |
| --- | --- |
| Ops, Dec 7 | 1 of 9 eligible stores down at least 5 pp in blue-dot availability. One pilot excluded. Still 3 of 9 with a positioning-rate decline |
| Hollis HQ, Dec 7 | 1 of 6 eligible. Houston 86.5% → 75.9% (−10.6 pp). Positioning 78.2% → 66.0% |
| Kaasberg HQ, Dec 7 | 0 of 3 eligible, one pilot. Utrecht 92.3% → 91.8%. Rotterdam 93.5% → 93.5%. The Android release review stays active |
| Houston replay | First 5-point availability watch on Nov 30 using Nov 29 vs Nov 22, 86.5% vs 93.8%. Map action still begins Dec 2 |
| Boundary tests | A drop of exactly 5.0 points qualifies. 4.99 does not. A day with 99 sessions is ineligible. No previous week means no weekly comparison |
| Regression | All four identities, date switching, handoff copy, customer scope and a 390 px phone viewport. No new alert for the same Houston issue |

Report the changed files, tests actually run and any unresolved assumptions. Do not claim a measured business impact from these synthetic data.
