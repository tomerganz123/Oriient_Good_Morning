# Oriient Good Morning | Cursor build plan

**Monday, December 7, 2026 · Data through Sunday, December 6 · Planning estimate of six focused hours**

Build a morning briefing that lets an Ops manager decide what to investigate and who should take it on in under a minute. The first screen should answer three questions in order. What needs me today? Why should I believe it? What do I do next?

## Start here

Open the extracted Good-Morning folder in Cursor. It includes the supplied PDF in `brief/`, the dictionary and all five original inputs in `data/`, plus planning and QA material. The visual playbook illustrates the intended hierarchy. Build the app in this folder with a root package.json and the UI in `src/`. Keep the input README intact. Use a separate root README for the reviewer.

Paste this into Cursor Agent. Keep the later prompts for separate checkpoints.

```text
Read brief/assignment.pdf, then data/README.md and Oriient_Cursor_Plan.md.
If PDF reading fails, use the submission checklist in this plan. Implement Phase 1 only.
Preserve the supplied files. Use TypeScript and real input files. Keep expected.json,
the Python check and all planning files out of application code. Do not build the UI yet.
Show me the source reconciliation, dated findings, which signals stayed quiet and why,
and the failing and passing test cases. Stop for my review after running the tests.
```

**Suggested stack.** Vite, React, strict TypeScript, a small CSV parser such as Papa Parse, Zod, Vitest, regular CSS and one small chart library or SVG. Use a Node build step for parsing, aggregation and role-specific output. Keep the app usable without a database, API key or network call to a model. Use npm scripts that work in Windows PowerShell as well as macOS. For a simple one-command handoff, define a root `start` script that runs `npm ci && npm run dev` and a `predev` script to compile the data. Commit the lockfile. Test the actual command from a clean copy before promising it.

## The product bet

Start with Ops because they see both customers and need to distinguish a local map problem from an app-wide regression. The expensive mistake is dispatching a store investigation for a software problem or overlooking a real map issue during a remodel. A shared issue record keeps the three views consistent.

| Audience | Opening decision | Evidence one click away | Useful action |
| --- | --- | --- | --- |
| Ops | Which store needs intervention? | Threshold, map trend, mode, recheck, positioning and peer stores | Review evidence and copy an Ops handoff |
| Mobile integration | Which release should I investigate before rollout expands? | App, platform, versions, sample sizes, logs, controls and uncertainty | Copy reproduction steps for the release owner |
| Customer HQ | Is service affected in my chain and who should I speak to? | Plain language, scope, time period and practical next step | Copy a customer-safe summary |

**Default Monday view.** One prominent Houston Heights action, one compact Kaasberg item owned by Mobile. For Mobile, reverse the order and change the evidence. For HQ, show one chain only. Provide explicit demo choices for Hollis HQ and Kaasberg HQ outside the customer content. Never present the demo selector as authorization.

**Cut first.** Chat, maps of every store, a general analytics explorer, prediction, ticketing integrations, production authentication, push notifications and automated rollback. The team is evaluating one short experience. Stick to one useful comparison per issue. If time tightens, retain the replay in tests and show a screenshot of the results instead of building a date picker.

## Phase 1 · Data and detection · 90 minutes

### Reconcile before drawing

1. Read dates as local calendar days and versions as strings. Set the default morning to 2026-12-07. For replay, filter every dated input to dates strictly earlier than the selected morning before computing anything, including first-seen versions, controls, context and summaries. Keep the Nov 1 known bug even though sessions start Nov 9.
2. `stores.csv` identifies customer and store. `bi_store_daily.csv` is one store-day. Sessions use date, customer, store_id, bundle_id, platform, app_version and sdk_version. Aggregate log counts by these seven fields and reason, then pivot to one row per seven-field key before joining. A missing reason within a matched log group is zero. A missing group is unknown. Never multiply sessions by the number of log reasons.
3. Use counts for rates. Positioning is Σ positioned_sessions / Σ sessions. For longer walks use Σ positioned_sessions_walked_100m / Σ sessions_walked_100m. Divide each end-reason count by sessions in the same cohort. Compare percentages using percentage points (pp). Round only for display. Keep zero denominators unavailable. Unique devices cannot be summed across days. Daily medians cannot recover a pooled session median.
4. Join store events by customer and store. Blank store means customer scope. Match release and bug text to the relevant app and platform before displaying it. Context is supporting evidence. Use observed BI state for each day. A missing mode-change event does not invalidate the BI reading.
5. Fail tests for duplicate keys, unmatched log groups or BI discrepancies beyond rounding. An incomplete sample or missing input should say “Data incomplete” or “Insufficient evidence”. Do not give an all-clear in those states.

| Reconciliation check | Expected on this pack |
| --- | --- |
| Coverage | 2 customers, 10 stores, 28 days from Nov 9 through Dec 6 |
| Source rows | 941 session groups, 280 BI store-days, 4,987 SDK reason rows, 6 events |
| Sessions | 179,264 started, 147,015 positioned, 121,837 walked at least 100 m, 113,814 of those positioned |
| Joins | All 941 log group totals match. All 280 BI totals match and rates agree within 0.000501 |

The optional `python checks/verify.py` independently verifies the supplied pack using Python 3.9+ and its standard library. The app must run without Python. Import `checks/expected.json` in tests only. Test the TypeScript results against the expected counts and dates. Neither the fixture nor its generating script is a data feed.

### Build two transparent rules

**Store health.** Flag a store when its latest daily map score is below 0.70, the threshold in the dictionary. Show the first date in the current run below the threshold. Combine renovation, observed mode, overdue recheck, timeouts and falling positioning under that one store issue. Elevate urgency when the mode is off during renovation or a documented recheck is overdue. The Nov 20 event supplies a planned Dec 4 check date. Show the plan before it is due. Show overdue only after that day and when the available event says the check was not done. Compare the last day with the same weekday one week earlier. Separate declining performance from any explanation of why it declined.

**Release review.** Group by customer, bundle and platform. Find app and SDK version pairs first observed after the opening dataset day. For the first seven days of a rollout, compare the new pair to the highest-volume prior pair still active during the same dates. Restrict both to live store-days. Use pooled counts within each version across that interval and check that the gap recurs across days and stores. Include pilots in the pooled numbers, but require a minimum sample for a store to count as confirmation. Show the window, both denominators and any store exclusions.

Use these **proposed V1 heuristics**. Only the map threshold was supplied. Validate the others with customer history before production.

- Watch if both versions have at least 30 sessions and positioning on the new version trails by at least 10 pp. Watch items stay outside the action count.
- Ask Mobile to review when both have at least 100 sessions, the pooled gap is at least 10 pp, that gap also appears on at least two distinct dates and in at least two stores with at least 30 sessions per version per store over the interval.
- Also require corroboration from a gap of at least 10 pp among walks of 100 m or more with at least 50 such sessions per version, or a rise of at least 3 pp in sensor restart errors. Tests should exercise both paths. Without a concurrent baseline, show insufficient comparison data.
- Group one release across stores into one issue. Leave room for a separate store issue when its map independently breaches the threshold. Prioritize owned actions, then other teams’ actions, then watch items. Sort ties by urgency and exposure. Display the top three with a count and a way to reach the rest.
- The first-week detector covers this exercise. A production incident must persist until reviewed or recovered, even after a cohort ages out. Historical replay checks consistency on this sample. It cannot establish precision on future customers.

### Monday acceptance examples

**1. Houston Heights · HM-104 · Ops**

- Map health fell from 0.759 on Nov 29 to 0.570 on Dec 6. It first fell below 0.70 on Dec 1 at 0.697. Renovation started Nov 20 with mode on. BI first shows it off on Dec 2. The store is still in renovation and the Dec 4 recheck is marked incomplete.
- Comparing Sundays, positioning fell from 611/781 (78.2%) to 529/801 (66.0%). On Dec 6 the other five Hollis stores had 3,784/4,530 (83.5%). Both shopper and associate apps declined here. Timeouts grew from 62/781 to 136/801.
- **Action.** Confirm the current remodel and protective mode with Ops. Arrange the overdue map recheck. The decline began before the observed mode change. The data does not establish who changed it or why.

**2. Kaasberg Go · Android · Mobile**

Compare Dec 2–6 inclusive, when both builds were live. The previous app was also present on Nov 30 and Dec 1, before 5.2.0 appeared. Including those two days changes the comparison denominator.

| Evidence | 5.2.0 with SDK 4.8.0 | 5.1.3 with SDK 4.7.2 |
| --- | --- | --- |
| Positioned | 494/881 · 56.1% | 1,173/1,366 · 85.9% |
| Positioned among walks ≥100 m | 424/673 · 63.0% | 1,011/1,076 · 94.0% |
| SENSORS_FAILED_TO_RESTART | 145/881 · 16.46% | 3/1,366 · 0.22% |
| NO_POSITION_TIMEOUT | 161/881 · 18.3% | 59/1,366 · 4.3% |

- The gap is 29.8 pp. New-version share rose from 58/507 (11.4%) to 271/435 (62.3%) of Kaasberg Go Android sessions. KB-201, KB-202 and KB-203 confirm the gap individually. KB-204 only has 11 new-version sessions. Excluding the pilot still gives 56.1% versus 85.8%. Kaasberg Go iOS was at 85.4% over the same dates.
- 387 sessions on the new version did not position. That is an observed count. Avoid attributing every failure to the update, converting sessions into people or linking aggregate log reasons to individual outcomes.
- **Action.** Ask the release owner to assess holding further expansion. Reproduce pause and resume on both builds and isolate app and SDK changes in a controlled test. No automatic rollback or claim that the SDK caused it.

**3. The control that changes the recommendation**

- Hollis Shopper also ships SDK 4.8.0. Compare 24.48 with 24.46 across five live stores from Nov 30 to Dec 6, excluding the remodel. On Android, 5,191/6,090 (85.2%) versus 3,993/4,692 (85.1%) weakens the case for a universal SDK problem. Different integrations can still interact with the SDK.
- Optional positive detail for Mobile. Across 70 paired store × day × platform observations, all 70 reported lower median meters to position on 24.48. The median of the paired differences was −6.65 m. This describes cohort medians among positioned sessions. It does not estimate a global session median or seconds saved.
- Optional “Why quiet?” example. Across the same five live Hollis stores and week, Android Associate positioned 71.4% versus Shopper 85.2%. Among walks ≥100 m this narrows to 93.5% versus 94.0%. Only 30.3% of Associate sessions reached 100 m versus 77.4% of Shopper sessions. This is evidence of a different usage mix. BUG-2291 is existing context, with no device model field to identify affected sessions. Avoid a new incident for that comparison alone.

### Replay to demonstrate earlier detection

| Morning | Last available day | What the rules should show |
| --- | --- | --- |
| Dec 1 | Nov 30 | No action under these two detectors. No future mode change or recheck outcome |
| Dec 2 | Dec 1 | Houston first flagged at 0.697 with mode on |
| Dec 3 | Dec 2 | Houston mode now off. Android on watch with 58 new sessions |
| Dec 4 | Dec 3 | Mobile review with 97/171 vs 679/792 positioned, 26/171 vs 3/792 sensor errors. Houston recheck due today |
| Dec 5 | Dec 4 | Houston recheck confirmed overdue |
| Dec 7 | Dec 6 | Two actions, 881 total new-version sessions |

Assuming complete daily delivery, the page could have flagged Android on Dec 4 from data through Dec 3. Another **710 sessions** used 5.2.0 on Dec 4–6. Daily totals cannot tell how many came after the morning login or how many failures an intervention would have prevented. Keep that hindsight number in the interview or a retrospective view, never in the Dec 4 snapshot.

## Phase 2 · One working flow in three views · 120 minutes

```text
Implement Phase 2 on top of the tested engine. Start with the Ops flow and use page 1 of
brief/Oriient_Good_Morning_Playbook.pdf as a visual reference. Build the Mobile and both
customer views from the same issue records. No hard-coded production incident text tied to
specific IDs, no fake buttons and no placeholder metrics. Add the evidence panel, role-safe
copy action and historical replay. Test on desktop and narrow mobile. Show what you tested.
```

- **First screen.** A visible date and freshness line, one sentence, primary action, supporting evidence, owner and a compact secondary item. Aim for 15 seconds to understand the problem. Limit the default reading load. Use a restrained navy-and-white palette, violet for interaction and warm color for attention, always with text labels.
- **Evidence.** “Review evidence” opens an accessible side panel on desktop and a full-height view with Back on mobile. Show scope, dates, counts, comparator, one chart, why it fired, uncertainty, source names and a proposed next check. Use the map threshold line for Ops and two same-date version traces for Mobile. Provide a table or labels for nonvisual access.
- **Handoff.** “Copy handoff” opens a short editable draft with evidence, owner and a precise next step. Confirm clipboard success and offer manual selection if unavailable. Never claim a ticket was created. Support Escape, focus return, keyboard use and visible feedback.
- **Replay.** Default to Dec 7. Put a small “Review history” control in the secondary area. Offer a few tested mornings and a return-to-today action. Recompute snapshots and drafts as of each selected date. No later counts, charts, recheck status or AI text may leak into earlier dates.
- **HQ.** Derive a separate customer-safe payload before generating text. Omit cross-customer baselines, internal bugs, raw logs and operational controls. Reset open details, cached drafts, URL state and clipboard previews on scope changes. A public synthetic demo with a role switch is not secure tenant isolation. A production server must authorize the account before loading its data.
- **Scale.** Precompute compact issue records and trends, index by store-day and release cohort and serve a short ranked list. Keep raw CSV/JSONL out of frontend assets. For thousands of stores, update partitions incrementally, paginate results and load details on demand. Avoid rescanning the entire population per card.

## Phase 3 · AI that can be checked · 60 minutes

```text
Implement a constrained AI handoff draft as specified below. First generate the fact packets
and a readable deterministic fallback. Use Cursor as the build-time model for real, saved
draft selections grounded in those packets. Validate every output, test bad outputs and label
the actual generation path. Keep normal use keyless. Do not invent model calls or actions.
```

**Use AI for communication.** Let code calculate and rank. Let a model select relevant evidence and wording for each audience. A useful model choice is what a mobile engineer should test next versus what a customer can safely be told. A working keyless path is to give Cursor the computed, scoped packets during development and persist its structured selections with a packet hash. State clearly that generation was offline. A live server-side generator is optional if time permits.

1. Create a packet per issue, role, customer and morning. Include allowed facts with IDs, comparison labels, supported next checks, limitations and allowed phrasing variants. For HQ, start with a narrower packet. Never send the full raw input files to a runtime model.
2. Ask the model to select a headline template, up to three supporting fact IDs, one allowed next-check ID and a caveat. Let code fill all numeric and entity slots. Use different phrasing for each audience. Keep the result to roughly 60 words.
3. Validate strict schema, fact membership, role, tenant, issue, date, approved template and action, required caveat and matching packet hash. Unknown claims, unsupported causal language, stale hashes, malformed output and timeouts must fall back to the same facts rendered by code. Display “AI draft · reviewed facts” only if a person actually reviewed them. Otherwise use “AI-assisted draft” or “Standard summary” as appropriate.
4. A person reviews and edits before copying or communicating. A person owns any decision to pause a rollout, change mode, contact a customer or close an issue. The page executes none of these.
5. Keep one model input, raw output, validation result and corrected output for the interview. Test a deliberately bad sample such as “SDK 4.8.0 caused failures for all customers.” Label this as a negative test. Only report an actual observed AI mistake in the build log.

**Example instruction for the build-time model**

```text
For this audience, choose the most useful headline, two or three evidence IDs and a next
check from this one approved packet. Include the stated uncertainty. Return only JSON in
the provided schema. Choose only supplied IDs. If support is insufficient return abstain.
Do not add a diagnosis, a customer commitment, invented numbers or an action already taken.
```

## Phase 4 · QA, delivery and interview · 90 minutes

```text
Run an adversarial review and fix defects. Compare engine output to checks/expected.json
in tests only. Perturb source rows in memory so a hard-coded answer would fail. Test date
boundaries, duplicate alerts, missing logs, low volume, stale drafts and customer switches.
Verify a clean one-command launch and actual mobile and desktop flows. Report observed
results, anything untested and actual startup time. Prepare a concise reviewer README.
Do not publish, send, invent time spent or describe planned work as shipped.
```

**Minimum demo checks**

- Remove the Kaasberg regression in a fixture and prove its action disappears. Keep a single noisy store and prove it cannot cause an app-wide action. Change a map to exactly 0.700 and verify the below-threshold rule. Changing the mode alone must not erase a low map score.
- Verify all snapshots against the reference and test the Dec 3 → Dec 4 transition. Return to Dec 7. Confirm no stale count or future context remains.
- Try both HQ views after opening an internal handoff. Inspect their payloads, rendered text and copied summaries for other customers and internal language. Force an invalid draft and verify a useful fallback.
- Check 1440 × 900 and 390 × 844, plus 360 px width. No overflow, focus traps or hover-only evidence. Confirm a fresh checkout works, capture actual screenshots and keep a local demo backup.

### What success means

Propose these as pilot targets. The synthetic dataset contains no user behavior or support reports to prove them.

| Measure | Proposed target | How to test |
| --- | --- | --- |
| Goal — correct morning triage | At least 90% of scenarios have the right priority, owner and next check within 60 seconds | Timed, unassisted tasks with Ops, engineers and HQ using a blinded answer key |
| Speed | Median time to correct first decision ≤30 seconds | Compare with the same tasks using the current source files, counterbalancing order |
| Early detection | At least 80% of eligible confirmed incidents flagged before the first customer report | Match timestamped alerts against customer-first reports in a shadow pilot. Define eligibility before review |
| Guardrail | At most 10% of “Act today” items judged unactionable or duplicate | Weekly independent review by Ops and Mobile, counting unique issues and recording reasons |

### Deck and delivery

Use **at most eight slides**, with the working page open alongside. The assignment allows about 20 minutes for the walkthrough in a 45-minute meeting.

| Slide | Point to make | Evidence to show |
| --- | --- | --- |
| 1 | Three users face a routing decision. Ops goes first | One morning question per role and the cost of sending it to the wrong team |
| 2 | Correct action within a minute | Goal, targets, guardrail and evaluation method |
| 3 | One briefing, two detectors, three views | V1 scope, deliberate cuts and what changes at scale |
| 4 | From signal to handoff | Real desktop and phone screenshots. Switch to the working page |
| 5 | A remodel can still need intervention | Houston timeline, peer comparison and recheck action |
| 6 | Investigate the Kaasberg build first | Android gap, Dec 4 replay, error evidence and the contrary Hollis result |
| 7 | AI drafts are reviewable | Actual model packet, rejected output, fallback and human decision boundary |
| 8 | Two more weeks | Week one shadow-test thresholds with Ops and Mobile and review misses. Week two pilot tenant-scoped delivery, feedback and ownership tracking |

**Walkthrough.** Spend 3 minutes on the bet and goals, 7 on live desktop and mobile flows, 5 on replay and the counterexample, then 5 on AI checks and trade-offs. If interrupted, prioritize one complete decision and its evidence.

**Send three items.** A working URL or one-command repo with prerequisites, required keys and measured launch time. An eight-slide maximum deck using actual product screenshots. A short log with actual hours by activity, AI tools and roles, one genuine AI mistake, how you caught it and what changed. The PDF gives no specific submission timestamp. The six-hour plan is an estimate only.  
  
  
Critical (need answers before a solid plan)

1. Scope — Build all four phases (engine → Ops/Mobile/HQ UI → AI drafts → QA/README), or stop after Phase 1+2 (working briefing with detectors, KPIs, replay, handoff)?  
answer: stop after 1+2
2. Missing fixtures — Do you have `checks/expected.json` (and the visual playbook PDF)? Or should tests encode the acceptance numbers from the markdown plans instead?  
just attached @Oriient_Good_Morning_Playbook.pdf into the main fodler  but I'm not sure I like the design - so dont stick to this 

---

### Important (shape the build)  


3. Visual reference — Is the playbook available, or should we follow Role KPIs + the plan’s navy/violet/warm palette without the PDF?  
I added it 
4. Demo identity selector — Confirm four evaluator-only identities outside the page: Ops (all), Mobile (all), Hollis HQ, Kaasberg HQ — no in-app role tabs?  
true - based on the role - the user should see his relvent info only 
5. AI (Phase 3) — Include build-time, keyless saved drafts (packet → Cursor → validated JSON), or ship deterministic “Standard summary” only for now?  
not sure what is the question here
6. Delivery — Local Vite/`npm start` only for interview demo, or also host somewhere (e.g. Vercel)?  
I would host on Vercel
7. Repo layout — Scaffold in this folder as root (`package.json` + `src/` + move `ZIP data` → `data/`), or keep `ZIP data` as-is and read from there?  
up to u 

8. README / deck — Include reviewer README (and optional 8-slide outline), or app-only?  
app only 
