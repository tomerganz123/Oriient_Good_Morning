# Good Morning data pack - data dictionary

Synthetic data for two fictional grocery chains, four weeks from **2026-11-09 to 2026-12-06**. Assume "today" is **Monday 2026-12-07**, the morning the page is opened.

There are no duplicates, no missing values, and IDs are consistent across files.

## Who's in it

| Customer | Country | Stores | Apps using the Oriient SDK |
|---|---|---|---|
| Hollis Market | US | HM-101 to HM-106 | Hollis Shopper (iOS, Android) - shopper app; Hollis Associate (Android) - store associate app |
| Kaasberg | NL | KB-201 to KB-204 | Kaasberg Go (iOS, Android) - shopper app; Kaasberg Associate (Android) - store associate app |

Each **customer** is one account with many stores.

A **session** starts when someone opens indoor positioning in an app. A session is **positioned** once the SDK is confident where the person is, and from then on the blue dot on the map is reliable.

## Files

### `stores.csv` - store list
`customer`, `store_id`, `store_name`, `country`

### `sessions_daily.csv` - session data
One row per date, store, app, platform, app version and SDK version.

| Column | Meaning |
|---|---|
| `date` | Day (store local) |
| `customer`, `store_id` | Customer and store |
| `app_name`, `bundle_id`, `platform` | The client app and OS |
| `app_version`, `sdk_version` | Client app version and the Oriient SDK version inside it |
| `sessions` | Positioning sessions started |
| `unique_devices` | Distinct devices |
| `positioned_sessions` | Sessions that got a reliable position (the blue dot is reliable) |
| `sessions_walked_100m` | Sessions where the user walked at least 100 m |
| `positioned_sessions_walked_100m` | Of those, sessions that got a reliable position |
| `avg_walk_distance_m` | Average distance walked per session, meters |
| `avg_session_duration_min` | Average session length, minutes |
| `median_meters_to_position` | Median meters walked before the position became reliable (lower is better), positioned sessions only |

### `bi_store_daily.csv` - store health
One row per store per day.

| Column | Meaning |
|---|---|
| `store_status` | `Live` or `Renovation` (store is being remodeled) |
| `renovation_mode` | `on` / `off`. A protective positioning mode Ops turns on when the map may not match the store, for example during a remodel |
| `map_health_score` | 0-1 score of how well the store's map matches reality. Higher is better; below 0.70 needs attention |
| `sessions` | Total sessions, all apps |
| `positioning_rate` | Positioned sessions / all sessions |
| `blue_dot_availability_p50` | Share of the session time with a reliable blue dot (median across sessions) |

### `sdk_session_end_logs.jsonl` - SDK logs (aggregated)
One JSON line per date, store, app, platform, app version, SDK version and end reason, with a `count`.

| `end_reason` | `level` | Meaning |
|---|---|---|
| `USER_ENDED` | INFO | User closed the flow normally |
| `LEFT_BUILDING` | INFO | Session ended at the exit |
| `APP_BACKGROUNDED` | INFO | App went to the background |
| `NO_POSITION_TIMEOUT` | WARN | Never got a reliable position |
| `PERMISSION_DENIED` | WARN | Location or motion permission missing |
| `SENSORS_FAILED_TO_RESTART` | ERROR | The device's sensors didn't come back after a pause |

### `context_events.csv` - what else happened
App releases, renovations, renovation mode changes, map rechecks and known bugs. Columns: `date`, `customer`, `store_id` (blank = whole customer), `type`, `title`, `details`.

## Notes
- Shopper apps are busier on weekends; store associate apps are quieter on Sundays.
- Volumes differ a lot between stores. Some stores are pilots with very little traffic.
