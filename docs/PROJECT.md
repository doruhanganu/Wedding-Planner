# Project overview

## Who it is for

- **Couples** planning a wedding, often months before anything is decided. They want to know what
  to buy and how much, how big the venue must be, whether a band fits the budget, how to split
  the budget, and where everyone sits.
- **Family members** helping them: parents and witnesses who may edit, or only look.
- **Vendors** (venues, musicians, florists, photographers) who pay a monthly plan or per lead.

## Main ideas

- **Nothing is required at the start** except a name and a region. The date can be fixed, a season,
  or undecided; the budget can be missing. The plan works with what it has and says what is missing.
- **A wedding is a schedule of slots** (civil ceremony, religious ceremony, reception,
  after-party), each with its own guests and duration, because quantities depend on both.
- **Households are the unit of seating.** People who came together sit together; children may go
  to a kids table instead.
- **Every number comes from configuration**, never from the calculation code, so it can be tuned
  per region and checked.
- **Couples never pay.** Only vendors are charged, and in this project every payment is simulated.

## What makes it a good test of engineering

Each of the three engines has a reference version that is easy to trust and a target version that
is hard to build: a seating solver that proves its quality gap with its own simplex and branch and
price, a calibrated simulation with a latency budget, and a ledger whose invariants must hold over
millions of generated events. All three are measured by seeded benchmarks with budgets, so
progress is a number, not an impression.

## Data and privacy

All data is synthetic: invented names, `.example` email addresses, invented regions and prices.
Any dataset can be rebuilt from the generator and a seed. The app makes no network calls and
stores nothing outside its own `data/` folder and `/tmp/wp`.
