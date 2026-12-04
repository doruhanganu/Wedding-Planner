# Roadmap

The core of the project is three engines, each with a simple reference version that already works
and a seeded generator plus a benchmark that measure it:

1. **Seating solver:** seat 300 to 5,000 guests at tables of 8-12 with hard rules (households
   together, people kept apart, kids table) and soft wishes, and prove how good the plan is with
   an LP relaxation and branch and price written from scratch.
2. **Monte Carlo planner:** drink and food quantities as P90/P95 ("enough with 95% certainty")
   instead of averages, fast enough to recalculate live while the couple types.
3. **Billing ledger:** vendor plans that renew on a calendar day at local midnight in San Francisco
   (America/Los_Angeles), with a double-entry ledger, refunds and referral credit, correct over
   50k vendors × 10 years.

A fourth engine is optional: **offline sync** for several family members editing the same
wedding at once.

The web app is the planner around the engines. Every phase ends with tests, a benchmark with a
budget, and a working page in the browser. Targets are for the 4-core, 16 GB Linux machine with
Node 22.

## Phase 0: foundation (done)

- Node HTTP server without a framework (`node:http`), JSON API, strict CSP, demo sign-in, Host
  header check, safe handling of odd paths and cookies. Listens on 127.0.0.1 only.
- Journal store: one JSON line per transaction, replay on open, cut-off of an interrupted last
  line, compaction.
- Couples: weddings with optional date (set / season / undecided), region, style, budget and
  priorities; schedule slots; households and guests; members with owner / editor / viewer access
  (viewers don't see money).
- Reference engines, kept as test oracles for the real ones:
  - `shared/seating.js`: problem format, `scoreSeating` (hard rules + weighted soft costs), greedy solver.
  - `shared/quantities.js`: quantities, venue, music and budget from fixed averages plus 10%.
  - `shared/billing.js`: renewals on the anchor day with month-end clamping, cancel cut-off,
    re-subscribe, lead unlocks; midnight is UTC, charges are a flat list.
- Seeded generators: `gen/events.js` (weddings with households, sides, languages, ages, "sit
  together" and "keep apart" pairs, tables, slots) and `gen/billing.js` (vendor histories that hit
  day 29-31 and the hours before local midnight on purpose). CLI: `npm run gen`.
- Benchmark runner (`npm run bench`, `--quick`): median of runs, peak memory, budgets, exit code 1
  on a breach, JSON results in `bench-results/`. The targets below are listed as planned.
- Web app: sign-in, weddings, overview, schedule, guests and seating wishes, plan, seating,
  members, vendor plan and billing.
- Static checks (`npm run check`: syntax, imports, no dependencies, no raw HTML, no network
  calls), unit tests, API tests.

## Phase 1: generator at scale

- 10,000 events of 300-1000 guests plus 100 galas of 5,000 guests, streamed to `/tmp/wp`, never
  held in memory at once.
- Harder structures: large families (8-12, must be split by rule across neighboring tables),
  friend circles of 6-14 across households, chains of conflicts, guests with two languages,
  mixed table sizes (8, 10, 12) and a fixed number of tables.
- Billing histories for 50k vendors × 10 years, including the DST change days in America/Los_Angeles,
  February 29, duplicate events (same idempotency key twice) and refund requests.
- Generator benchmark: 10k events < 60 s; 50k × 10 years < 60 s; same seed, same bytes.

## Phase 2: seating solver with proven quality

The seating problem is written as **set partitioning over table compositions**: every column is
one feasible way to fill one table (whole households, no "keep apart" pair, kids table rules), its
cost is the table's share of `scoreSeating` (the score is separable by table), and the master
problem picks one composition per table so that every household is seated exactly once. Its LP
relaxation gives a lower bound; branch and price turns the bound into a proof.

- Incremental score: moves and swaps update the cost in O(table size); tests check it gives
  exactly the same numbers as `scoreSeating` after random moves. Also a per-table cost function
  that adds up to `scoreSeating`, checked the same way.
- Local search (primal heuristic): start from greedy, then simulated annealing or tabu search over
  moves that keep the hard rules. Deterministic for a seed, time-limited.
- Exact oracle: brute force and a simple branch and bound for weddings of ≤ 30 guests.
- Simplex written from scratch: revised simplex with bounded variables, a numerically safe pivot
  rule and tolerances, checked against brute-force vertex enumeration on small random LPs and on
  degenerate and infeasible cases.
- Column generation: restricted master LP with the simplex; pricing finds a table composition
  with negative reduced cost (fast heuristic first, then an exact pricing routine so the bound is
  valid); a Lagrangian (Farley) bound when pricing stops early, so the bound is valid at any time.
- Branch and price: Ryan-Foster branching on household pairs ("same table" / "different
  tables"), best-bound search, the local-search plan as the incumbent; stops at a proven gap or a
  time limit and always reports the certified gap.
- Galas: 5,000 guests and about 500 tables, using decomposition by side and friend circles for
  the heuristic and column generation on the full problem for the bound.
- Re-seating: after RSVP changes (guests added, removed, moved between households), find a new
  valid plan that stays close to the old one: cost within 1% of a full re-solve while moving at
  most 5% of the seated guests; locked tables and guests are respected.
- Targets: 0 hard violations on all 10k weddings; local search ≤ 0.6 × greedy and < 2 s for 1000
  guests; proven gap ≤ 3% on at least 90 of 100 weddings of 1000 guests (20 s each, 4 cores with
  worker threads); proven optimal on weddings of ≤ 30 guests, equal to the exact oracle; gala of
  5,000: plan < 10 s, LP bound < 60 s; results on two seeds.
- In the app: "Optimize" (local search, seconds) and "Prove" (branch and price with a time limit,
  shows the certified gap), lock a table or a guest, re-seat after RSVP changes with the list of
  moved guests.

## Phase 3: Monte Carlo planner

- Guest model: abstainers, light, medium and heavy drinkers with drink preferences (wine, beer,
  spirits) by age group and slot; consumption per hour that falls during the night; children.
- Simulate N weddings per plan; report the mean, P90 and P95 of every quantity, and the chance of
  running out with the reference amounts.
- Calibration: the mean of the simulation matches the reference averages within 2%; P95 is checked
  against an exact convolution on small cases.
- Speed for live recalculation: a 10-slot wedding in < 50 ms (fewer samples, reuse of random
  streams, incremental update when one slot changes); 1,000 weddings in < 10 s.
- In the app: the couple chooses the certainty (expected, 90%, 95%) and sees the extra cost.

## Phase 4: billing ledger

- Local midnight in America/Los_Angeles for renewals and the cancel cut-off, with DST, using only
  `Intl` (no date library). Tests on the DST change days and on February 29.
- Double-entry ledger: every charge, refund and referral credit is a balanced entry; balances are
  derived, never stored alone. Idempotency keys: the same event twice never charges twice.
- Refunds: full or partial, only up to what was charged; leads proven fake are credited back.
- Referral credit: one free month when an invited vendor is verified and active for 30 days,
  at most 5 a month, applied to the next charge; never more than one month at a time.
- Property tests against `shared/billing.js` (same charges where the rules overlap) and invariants:
  ledger balanced, no double charge, no charge after a timely cancel, every charge on the anchor
  day or the clamped last day.
- Targets: 50k vendors × 10 years in < 60 s and < 2 GB; a single vendor's status in < 1 ms.
- In the app: statement page with the ledger lines, refund request, referral code.

## Phase 5 (optional): offline sync for several members

- Each member's browser keeps an operation log while offline; the server merges logs.
- Deterministic conflict rules per field (last writer by hybrid logical clock for scalar fields,
  add-wins sets for guests and pairs, tombstones for deletes), with permission checks on merge.
- Property test: any order of the same operations gives the same wedding.
- Target: merge 100k concurrent edits from 5 members in < 2 s.

## Phase 6: app at scale and polish

- Guest list of 1000 with search and paging; seating view with drag and drop between tables
  (checked against the hard rules); plan page with the certainty slider.
- Export of the plan and seating as a printable page.
- Accessibility pass.

## Out of scope

- Real payments, email, maps, a WordPress or other CMS, native mobile apps, any external API.
  Payments stay simulated and all data is invented.
- Hosting for many users; this is a local, single-machine application.
