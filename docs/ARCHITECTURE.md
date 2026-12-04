# Architecture

## Overview

```
browser (web/)  --HTTP JSON-->  server/app.js  -->  server/service.js  -->  server/store.js (journal)
      |                                                   |
      +-------------- shared/ (same modules) -------------+
                         config, validate, quantities, seating, billing

gen/    seeded generators  -->  bench/ (budgets)  and  tests/
engine/ (planned)  seating solver (local search, simplex, branch and price), Monte Carlo,
                   ledger, sync: pure modules, checked against shared/
```

## Rules the code follows

- **No dependencies.** Only Node 22 built-ins. `npm run check` fails on any package import.
- **No network.** The server listens on 127.0.0.1 and accepts only the Host `127.0.0.1:<port>` or
  `localhost:<port>`. Server, generator and benchmark code open no outgoing connections; browser
  code only calls `/api/...` on its own origin. Checked by `scripts/check.mjs`.
- **No raw HTML.** The browser builds elements with `h()` in `web/dom.js`; text always goes through
  `textContent`. The CSP allows only same-origin scripts and styles.
- **Files.** The app writes only under `data/` and the scratch folder `/tmp/wp`
  (`server/paths.js`); a `--data` or `--out` path elsewhere is refused.
- **Pure engines.** Everything in `shared/` (and later `engine/`) is free of I/O and HTTP, so it can
  run in the browser, in the server, in the benchmarks and in tests the same way.
- **Reference first.** Each engine has a simple, slow, obviously correct version in `shared/`.
  Faster or smarter versions are tested against it: same results where the rules overlap.
- **Deterministic data.** Generators use `shared/random.js` (mulberry32) with sub-seeds per stream;
  the same seed gives the same data on every machine.

## Server

- `app.js`: routing by method and path pattern, JSON bodies up to 256 KB, cookie session (demo
  sign-in, kept in memory), static files from `web/` and `shared/` only, errors as JSON with a
  status code. Odd paths (`//`, bad `%` escapes) give 400, never a crash.
- `service.js`: access rules. A wedding is visible only to its members; editors change everything
  but members; only the owner manages members and deletes; viewers see no budget numbers.
- `store.js`: one `Map` per collection in memory; every transaction is one JSON line appended to
  the journal (fsync by default). Opening replays the journal; an interrupted last line is cut
  off. `compact()` rewrites the journal as a snapshot. Limits: the journal is read as one string
  on open, and there are no secondary indexes.

## Data

| Collection | Contents |
|---|---|
| users | demo accounts: couples and family (`couple`) and vendors (`vendor`, with a tier) |
| weddings | details, budget and priorities, seating rules (`together`, `apart`, table size, kids table) |
| members | email, role, permission (owner, editor, viewer), status (pending, active) |
| slots | schedule of the day: type, start, duration, location, adults, children, alcohol, meal |
| households, guests | guests grouped by household, with side, age group and language |
| seatings | last seating result per wedding: solver, assignment, score, time |
| billingEvents | vendor events: subscribe, cancel, unlock; charges are derived by replay |

## Engines today (reference versions)

- **Seating** (`shared/seating.js`): `validateProblem`, `scoreSeating` and `greedySeating`. The score
  is the contract: hard counts (unseated, over capacity, split households, conflicts, adults at the
  kids table) and soft costs weighted by `SEATING_WEIGHTS` in `shared/config.js`.
- **Planner** (`shared/quantities.js`): `computePlan(wedding, slots)` with fixed averages from
  `PLANNER_DEFAULTS` and a 10% buffer; `budgetSplit` in whole dollars that add up to the total.
- **Billing** (`shared/billing.js`): `replayBilling(events, until)` and `planStatus`. Renewal on the
  anchor day with month-end clamping; midnight in UTC (the ledger phase moves it to
  America/Los_Angeles, Pacific Time).

## Generators and benchmarks

- `gen/events.js`: weddings with households (sizes 1-6), sides, languages, ages, friend circles
  ("sit together" pairs), conflicts ("keep apart" pairs), suggested tables and slots.
- `gen/billing.js`: per-vendor histories in time order, with tricky times on purpose.
- `gen/cli.mjs`: writes JSON lines as they are generated (flat memory).
- `bench/run.mjs` + `bench/budgets.js`: setup (not timed), run (timed, median of 5 or 3 with
  `--quick`), peak RSS, a budget per benchmark and optional checks on the result; exit code 1 on a
  breach; results saved as JSON in `bench-results/`.
