# Pharmacy Stock Tracker — CET322 Course Project

Track C: Healthcare · One Service, Four Ways · Team Lead: Mohamed Ashraf (Lab D1)

A small Node.js web application connected to a PostgreSQL database. Pharmacy staff in a simulated clinic can view medicine stock, add stock, dispense one unit, add a new medicine item, and see low-stock items highlighted. Synthetic data only — no real patient or personal records.

## The two components

1. **Web application (Node.js + Express)** — `app/` — routes: `GET /`, `POST /add-stock`, `POST /dispense`, `POST /add-item`, `GET /health`. Listens on `PORT` (3000).
2. **Database (PostgreSQL)** — one `medicines` table (`id`, `name`, `quantity`, `low_stock_threshold`), created and seeded by `db/init.sql`.

The app reads its database settings from environment variables (`DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD`) — never hard-coded. Only placeholder values belong in Git.

## Run it four ways

| Stage | Where | How |
|---|---|---|
| 1 — VM (Week 10) | Ubuntu VM on VMware, Nginx reverse proxy | Follow `stage1-vm/INSTALL.md` |
| 2 — Containers (Week 10) | Docker, two containers, one network, named volume | `docker compose -f stage2-containers/docker-compose.yml up --build` |
| 3 — Kubernetes (Week 11) | minikube, Deployment (2 replicas) + Service | YAML files in `stage3-kubernetes/` (added in Week 11) |
| 4 — Hybrid (Week 12) | App on Kubernetes, database on the Stage 1 VM | `stage4-hybrid/ARCHITECTURE.md` (written in Week 12) |

Week 10 execution plan: `CHECKPOINT1.md` — Stage 1 and Stage 2 run in
parallel, with the evidence each stage must save.

## Acceptance tests (run in every stage)

- **T1** Add stock of 10 → quantity rises by exactly 10 and PostgreSQL agrees.
- **T2** Dispense one unit → quantity drops by exactly 1; dispensing an item at 0 is refused and it stays 0.
- **T3** Add a new item → it appears in the list and is still there after reopening the page.
- **T4** Items at or below their threshold are highlighted LOW STOCK; items above are not.

Stage proofs: Stage 2 data survives a database container restart; Stage 3 a deleted Pod is replaced and scaling 2 → 4 works; Stage 4 data survives Pod deletion.

## Team

Mohamed Ashraf — leader, app, and Docker · Eman Nashaat — virtual machine · Zeyad Mohamed Abdelaleem — Kubernetes and hybrid · Youssef Farouk — report and measurements

Measurements live in `measurements/table7.md`. Screenshots go in `report/screenshots/` (one per stage).
