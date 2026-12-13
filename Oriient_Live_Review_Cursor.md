# Oriient Good Morning | Fixes for the live demo

Paste this instruction into Cursor with this file attached.

> Inspect the existing project and run its current tests. Fix the issues below in priority order. Reproduce each data defect with a failing test before changing the shared calculation or summary code. Regenerate every derived snapshot, draft and fallback that depends on changed evidence. Keep the working role selector, historical replay, same-weekday logic, walk-length analysis and visual identity. Source all displayed facts from the inputs. Keep the numbers in this document in tests only. Finish with test results, remaining uncertainties and screenshots of the working desktop and phone flows. Do not deploy automatically.

## 1. Correct Houston Heights before sharing the demo

**Reproduce.** Open Oriient Ops on Dec 7. Read the opening text, Houston card, Review evidence and Copy handoff. Repeat in Hollis HQ. Check the dates and the explanation independently.

- The live page shows Nov 20 as the recheck deadline. That is the date the remodel began. The Nov 20 renovation event says the check is due Dec 4. The separate Dec 4 map_recheck_due event confirms it was incomplete. Resolve the store-specific event type and planned date separately from the event creation date. Do not use a generic first matching date. Keep the calendar day distinct from the timestamp when the result became available.
- In replay, use only records available through the preceding local day. On Dec 2 Houston is below 0.70 and mode is on. On Dec 3 mode is off. On Dec 4 the check is due today, with completion unconfirmed. On Dec 5 it is overdue. On Dec 7 the due date remains Dec 4. The live overdue count changed on the correct morning, while the displayed date was wrong.
- The evidence panel and editable draft attribute the Houston decline to a release. A difference from the walk-length estimate only shows that the two walk-length groups do not fully explain the change. It cannot identify the cause. The weekly drop was already visible Nov 28, before the Nov 30 Hollis Shopper release. The associate app also worsened. Other Hollis stores achieved 83.5% on Dec 6. Map health was 0.570, the store was under renovation and the recheck was overdue.
- Make evidence selection depend on issue type and audience. A store issue can recommend a map check. Release-related language requires a comparison between actual builds and supporting evidence. For release issues, say that the behavior is associated with a build and leave root cause open. Apply this to headings, explanations, AI-assisted drafts, standard summaries and copied text. Reject stale drafts when role, date, issue, evidence or wording rules change.

**Proposed Ops opening**

> Recheck Houston Heights today. Positioning fell from 78.2% to 66.0% since last Sunday. The Dec 4 map check is overdue and renovation mode is off.

**Proposed Ops evidence**

> Map health fell below 0.70 on Dec 1, before the first observed mode change on Dec 2. Fewer sessions found a position even among people who walked at least 100 m. Verify the store layout and protection setting. The cause is still unconfirmed.

## 2. Make HQ usable by a customer

Both customer views showed their own chain’s figures during the walkthrough. The language, evidence and copy output still include engineering details.

- Build the customer version from a small set of approved fields before generating the summary. Apply that same selection to the weekend recap, evidence, expanded counts, draft, clipboard and history. Keep the evaluator switcher outside the product.
- In Kaasberg HQ, remove pause/resume debugging instructions, SDK internals and counter names such as sensor_new, timeout_old and residual_pp. In both HQ views omit source filenames, model path, internal owner codes and the caveat explaining which fields were hidden. Never present a policy note as customer advice.
- In the customer view, keep the affected app or store, dates, plain-language comparison, counts, impact and next contact. Distinguish all shopper sessions on Sunday from one Android build across five days. Indicate that the pilot has too few sessions for a weekly store comparison.
- Reset the previous role's content while changing accounts. Verify no previous customer data appears during loading, in evidence, in a copied draft or after replay. The public identity selector demonstrates views only. Treat real authorization as a separate production concern.

**Proposed Kaasberg HQ opening**

> Fewer shoppers found a reliable location on Android. On Sunday, 68.0% of Android sessions positioned, down from 85.2% the Sunday before. Ask your mobile lead to review the latest update before expanding it.

**Proposed Hollis HQ opening**

> Houston Heights needs a map check after layout changes. On Sunday, 529 of 801 sessions found a reliable position. Confirm the current layout with the store and arrange a check with Oriient.

## 3. Put the decision on the first screen

At 1363 × 936 the Ops greeting, methodology, KPI row and weekend recap pushed both evidence and handoff actions below the fold.

1. Keep the date and role compact. Lead with one role-specific decision, its owner and one comparison. Immediately show Review evidence and Prepare handoff. The existing Copy handoff button opens an editor, so reserve Copy for the final step.
2. Keep three compact KPIs and one line about the other team's issue. Move the repeated paragraph beginning “Separate user behavior” into the methodology disclosure. Remove duplicated assessment text and repeated “vs. last Sunday” labels. Use “down 8.3 pp” or “−8.3 pp”.
3. Make the weekend recap a one-line disclosure below the priority action. Show the actual change in rollout exposure. On Kaasberg Go Android, 5.2.0 rose from 41.7% of sessions Friday to 62.3% Sunday. There were 530 new-build sessions over the weekend and 881 across Dec 2–6. Label the windows distinctly.
4. Turn “+1 more outside the top three” into a working “Show all 4” control. Rotterdam Zuid should be reachable without changing identity. Keep both watch items subordinate to the main incidents and avoid implying separate confirmed causes.
5. Use distinct labels for the two ≥100 m bars, including each version. Format percentages and changes to one decimal, except very small error rates where two decimals help. Hide raw keys and machine precision. Replace “vs. last 2026-11-29” with “vs. Sun, Nov 29”.

## 4. Check historical denominators and aggregation

- On Mobile replay on Dec 1 and 2, the live view displays “0 of 3”. Only Hollis Shopper iOS and Android had rolled out by the respective cutoffs. Kaasberg Go Android first appears in Dec 2 data, available the next morning. Count only platform rollouts observed by the cutoff. If only fully eligible builds are counted, show pending comparisons separately. The three-build denominator cannot include a future release.
- Keep the existing Kaasberg transition from Watch on Dec 3 to Action on Dec 4. At that point the comparison is 97/171 vs 679/792. Keep future sessions and context out of earlier drafts as well as charts.
- The Houston figure labeled “Median meters to position” matches a positioned-session-weighted mean of row medians (25.9 m vs 25.4 m). A true pooled median is unavailable. Prefer individual app/platform/build medians, or explicitly label the weighted summary as an estimate and explain its calculation. Omit aggregate estimates from customer summaries.
- The Mobile overview should make the two other rollout comparisons easy to inspect. Across five live Hollis stores, Android 24.48 positioned at 85.2% vs 85.1% for 24.46 during Nov 30–Dec 6. It also uses SDK 4.8.0. This is useful evidence against a universal SDK problem.
- If time remains, add an internal All customers selector with each chain as a choice. Recompute all numbers and evidence in scope. Do not add this selector to HQ.

## Regression checks to keep

| Check | Expected |
| --- | --- |
| Ops on Dec 7 | 9/10 maps meet threshold, 3/9 eligible stores declined, one incomplete recheck |
| Combined weekend change | −2.5 percentage points, based on total positioned divided by total sessions in each weekend |
| Kaasberg Android, Dec 2–6 | 494/881 vs 1,173/1,366. Gap of 29.8 points |
| Walks of at least 100 m | 424/673 vs 1,011/1,076. Success among sessions reaching 100 m, regardless of when they positioned |
| Session behavior | 195 m vs 315 m, 7.7 vs 13.9 minutes. Weight row averages by sessions |
| Sensor restart errors | 145/881 vs 3/1,366. Increase of 16.2 percentage points |
| Mix-adjusted estimate | 85.0% expected vs 56.1% observed. No causal conclusion from the residual alone |
| HQ on Dec 7 | Hollis shopper 83.2%, associate 68.8%. Kaasberg shopper 78.6%, associate 72.4% |
| Presentation | Test 1366 × 768, 390 × 844 and 360 px. Verify first action, drawer scrolling, Back, keyboard focus, replay and no clipping |
| Copy | Edit a draft, copy it and paste into a blank temporary field. On denied clipboard access show a manual fallback. Never create a ticket or send a message |

## Useful build-log evidence

Preserve the original Houston draft and its inputs. Trace whether the unsupported release attribution came from model output or a shared text template. Document the actual source, the test that caught it and the corrected result. A visible “AI-assisted” label alone does not establish how the sentence was generated.
