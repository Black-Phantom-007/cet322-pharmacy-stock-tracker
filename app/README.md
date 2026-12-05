# Application — Pharmacy Stock Tracker (Week 10)

Status: `server.js` and `views/index.ejs` are built to the frozen contract below.
Owner: Mohamed Ashraf (leader, app, and Docker) — review the code so you can
explain every route at the checkpoints; nobody rewrites the app per stage.

Start with `npm install`, then `npm start`; listens on `PORT` (default 3000).
Connects to PostgreSQL with the `pg` package using `DB_HOST`, `DB_PORT` (5432),
`DB_NAME`, `DB_USER`, `DB_PASSWORD` from the environment — never hard-coded.

## Routes (five actions, nothing more)

| Route | Behaviour |
|---|---|
| `GET /` | Stock list: name, quantity, threshold, status. Items with quantity at or below threshold are highlighted LOW STOCK. |
| `POST /add-stock` | Increase one existing item's quantity by the amount entered (whole number ≥ 0). |
| `POST /dispense` | Decrease quantity by exactly 1. At quantity 0, refuse and leave it at 0. One guarded update: `UPDATE medicines SET quantity = quantity - 1 WHERE id = $1 AND quantity > 0`. |
| `POST /add-item` | Insert a new medicine (name, starting quantity, low-stock threshold). |
| `GET /health` | Returns `OK` when the app can reach PostgreSQL, otherwise 503. |

## Rules

- Quantities and thresholds are whole numbers ≥ 0; validated before writing. The database CHECK constraints in `db/init.sql` back this up.
- PostgreSQL is the single source of truth — the page never stores stock itself.
- No login, no patient fields, no extra features. Extra features earn no marks.

## Test status

Acceptance tests T1–T4 (see the repo README) plus input-validation and
`/health` checks pass against an in-memory stub of the database layer
(2026-11-29). On 2026-11-29 `db/init.sql` and the app's SQL statements
(add-stock, guarded dispense, add-item, low-stock selection, and the
quantity CHECK constraint) were also executed successfully against a real
PostgreSQL engine (PGlite, the WASM build of PostgreSQL): the schema and
seed load cleanly, T1–T4 SQL results match expectations, dispensing at
quantity 0 changes nothing, and a negative quantity is rejected.

On 2026-11-30 the full HTTP routes were exercised against the same real
engine over the PostgreSQL wire protocol (`tests/http-integration.test.mjs`,
16 checks, all passing): `/health` OK, T1 42 → 52 with PostgreSQL agreeing,
T2 dispense at 0 refused and Ibuprofen 8 → 7, T3 new medicine persists
across reloads, T4 low-stock set correct, and invalid quantities rejected.
That run also caught and fixed a startup bug: Express resolved `views/`
relative to the working directory, so `node app/server.js` from the repo
root returned HTTP 500; `server.js` now resolves views from its own folder.

Still to do before Checkpoint 1: run T1–T4 through the app against
PostgreSQL in the Stage 1 VM and the Stage 2 containers, including the
database-restart persistence proof — pre-checks here are not checkpoint
evidence.
