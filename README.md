# Wedding Planner

A local-first wedding planner built around three engines that are hard to get right:

- a **seating solver** that seats 300 to 5,000 guests at tables with hard rules (households
  together, people kept apart, a kids table) and soft wishes, and *proves* how close each plan is
  to the best possible one, with an LP relaxation and branch and price written from scratch;
- a **Monte Carlo planner** that answers "how many bottles so we don't run out, with 95%
  certainty" instead of "how many on average", fast enough to recalculate while the couple types;
- a **billing ledger** for vendor plans that renew on a calendar day at local midnight in
  San Francisco (Pacific Time), with refunds and referral credit, checked over 50k vendors × 10 years.

Around them is the planner itself: couples describe the wedding (schedule of the day, guests by
household, budget and priorities), share it with family members at different access levels, and
get quantities, venue size, music choice, a budget split and a seating plan. Vendors manage a
simulated monthly plan or pay per lead.

Everything runs on one machine with Node 22: no database server, no external services, no npm
dependencies, no network calls. All people, places and businesses are invented, and payments are
simulated.

## Why the engines are the hard part

- **Seating** is a constrained partitioning problem: hundreds or thousands of guests, households
  that can't be split, pairs that must never meet, wishes that conflict with each other and with
  table sizes. A greedy plan is easy and usually valid, but it misses most wishes. A local-search
  optimizer does much better, but it can't say how far it is from the best plan. The goal here is a
  *proof*: the problem is written as set partitioning over table compositions, its LP relaxation
  is solved by column generation with a simplex written from scratch, and branch and price closes
  the gap. Each plan comes with a certified gap, and the plan has to be updated with few moves
  when guests change their RSVP.
- **Quantities** from averages run out at about half of all weddings: real guests are a mix of
  people who don't drink and people who drink a lot, and the variance matters more than the
  mean. A simulation gives quantiles, but it has to be calibrated and fast.
- **Billing** looks simple until the dates: plans renew "on the 31st" in February, the cancel
  cut-off is local midnight on a day when the clocks change, the same event can arrive twice,
  and refunds and credits must keep the books balanced. Mistakes here are charges to real people.

## Targets

Measured on a 4-core, 16 GB Linux machine with Node 22, on data from the seeded generators.

| Area | Target |
|---|---|
| Generators | Seeded and streamed: 10k weddings of 300-1000 guests plus 100 galas of 5,000; 50k vendors × 10 years of billing events; same seed, same output |
| Seating | 0 hard violations on all 10k weddings; local search ≤ 0.6 × greedy cost, 1000 guests < 2 s; proven gap ≤ 3% on at least 90 of 100 weddings of 1000 guests (20 s each, 4 cores); proven optimal on small weddings (= exact oracle); 5,000-guest gala: plan < 10 s, LP bound < 60 s; re-seating after 10% RSVP changes within 1% of a full re-solve while moving ≤ 5% of guests |
| Planner | P90/P95 quantities; simulation mean within 2% of the reference averages; 10-slot wedding < 50 ms; 1,000 weddings < 10 s |
| Billing | Local midnight in America/Los_Angeles with DST; double-entry ledger always balanced; no double charge; 50k vendors × 10 years < 60 s and < 2 GB |
| Sync (optional) | 100k concurrent edits from 5 members merged in < 2 s; same result in any order |

Today (phase 0) the app works end to end with simple reference engines, and the generators and the
benchmark runner exist at small sizes. ROADMAP.md lists the phases that reach these targets.

## Run

Needs Node 22 or newer. Nothing to install.

```
npm start            # http://127.0.0.1:8080/ , creates demo data on first start
npm run reset        # start again from fresh demo data
npm test             # unit and API tests
npm run check        # static checks + tests
npm run bench        # benchmarks with budgets (add -- --quick for fewer runs)
npm run gen -- events  --seed 1 --count 100 --out /tmp/wp/events.jsonl
npm run gen -- billing --seed 1 --vendors 1000 --years 1 --out /tmp/wp/billing.jsonl
```

Data is kept in `data/wedding-planner.jsonl` (ignored by git). Files may only be written under
`data/` and `/tmp/wp`. Sign in from the "Sign in" page by picking one of the invented demo
accounts; there are no passwords in this local demo.

## What works now

- Weddings with an optional date (fixed, estimated season, undecided), region, style, total budget,
  budget priorities and drink mode (we buy the drinks / drinks are in the menu).
- Schedule of the day: ceremonies, reception and after-party, each with its own guests, time,
  duration and location.
- Guests by household, with side, age group and language; "sit together" and "keep apart" pairs.
- Plan: drinks, glasses, sweets and cake per slot, venue area and tables, band or DJ, budget split
  that adds up exactly, warnings (low catering budget, missing reception, guest count mismatch).
- Seating: greedy plan with the full score (hard rules and soft costs) shown per table.
- Members: owner, editors and viewers; viewers never see money.
- Vendors: simulated monthly plan that renews on the anchor day, cancel, lead unlocks.

## Layout

```
shared/   pure logic used by server and browser: config, validation, reference engines
server/   HTTP server, API, service layer, journal store, demo data
web/      browser app (plain ES modules, no build step)
gen/      seeded generators for weddings and billing histories, and their CLI
bench/    benchmark runner and budgets
scripts/  static checks
tests/    node:test unit and API tests
docs/     project overview and architecture
engine/   (planned) seating solver (local search, simplex, branch and price), Monte Carlo planner, billing ledger, sync
```

## License

[MIT](LICENSE)
