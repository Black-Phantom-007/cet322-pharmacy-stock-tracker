# Pharmacy Stock – One Service, Four Ways

**CET322 Introduction to Cloud Computing · Course project · Track C: Healthcare (Pharmacy stock)**

A pharmacy stock dashboard for 4,929 unique products from an openly published Egyptian online-pharmacy
catalogue: stock levels with low-stock alerts, prices in EGP and USD, stock value, and a monthly sales report.
It is deployed four ways: on a virtual machine, in containers, on Kubernetes, and as a hybrid of the three.
The models are then compared with our own measurements.

![Overview](docs/screenshot-overview.png)

## Features

- **Overview**: stock value, sales this month, items that need reordering, a 30-day sales chart and recent activity.
- **Inventory**: every medicine with a capsule-shaped stock gauge (green, amber when low, red when out), price and stock value. You can search, filter by category or status, sort, dispense, receive deliveries, add medicines and edit them.
- **Monthly report**: sales, units dispensed and received, a comparison with the previous month, daily sales, best sellers, sales by category and a table of all medicines. You can download it as CSV or print it / save it as PDF.
- Dark theme, animated charts and numbers, works on a phone. The page shows which host, container or Pod answered.

Still only the two components and no extra libraries: the charts are drawn in plain SVG by `app/public/app.js`.

> Openly published product catalogue; stock quantities and sales history are simulated. No patient or personal information.

## The two components

| Component | Technology | Folder |
|---|---|---|
| Web app (page + JSON API) | Node.js + Express | `app/` |
| Data store | PostgreSQL 16 | created by each stage |

The app reads its database settings from environment variables (`DB_HOST`, `DB_PASSWORD`, ...).
That is why the **same code** runs unchanged in all four models. The footer of the page shows
which machine, container or Pod answered, and which database it uses.

## Architecture

```mermaid
flowchart LR
  subgraph S1[Stage 1 - VM]
    N1[Nginx :80] --> A1[Node app] --> D1[(PostgreSQL)]
  end
  subgraph S2[Stage 2 - Containers]
    A2[app container :8080] -- pharmacy-net --> D2[(db container + volume)]
  end
  subgraph S3[Stage 3 - Kubernetes]
    SV3[Service] --> P31[app Pod] & P32[app Pod] --> PG3[(postgres Pod + PVC)]
  end
  subgraph S4[Stage 4 - Hybrid]
    SV4[Service] --> P41[app Pod] & P42[app Pod] -- VM IP:5432 --> D1
  end
```

More detail: [docs/architecture.md](docs/architecture.md)

## How to run it

Everything runs on **one Ubuntu Server VM** (2 vCPU, 4 GB RAM, 25 GB disk). Follow the stages in order:

| Stage | Week | Guide | Opens at (host browser) |
|---|---|---|---|
| 1. Virtual machine | 10 | [stage1-vm/INSTALL.md](stage1-vm/INSTALL.md) | `http://<VM-IP>/` |
| 2. Containers | 10 | [stage2-containers/RUN.md](stage2-containers/RUN.md) | `http://<VM-IP>:8080/` |
| 3. Kubernetes | 11 | [stage3-kubernetes/RUN.md](stage3-kubernetes/RUN.md) | `http://<VM-IP>:8081/` (port-forward) |
| 4. Hybrid | 12 | [stage4-hybrid/RUN.md](stage4-hybrid/RUN.md) | `http://<VM-IP>:8081/` |
| Measurements | 12 | [measurements/MEASURE.md](measurements/MEASURE.md) | – |

Demo plan and checkpoint questions: [docs/demo-and-questions.md](docs/demo-and-questions.md)

## Repository map

```
app/                 server.js (API), dataset.js (CSV import), data/drugs.csv, public/ (dashboard), Dockerfile
stage1-vm/           INSTALL.md (repeatable steps), systemd service, Nginx config, setup.sh
stage2-containers/   RUN.md (docker run commands), optional docker-compose.yml
stage3-kubernetes/   Stage 3 YAML: postgres.yaml, app.yaml + RUN.md
stage4-hybrid/       app-hybrid.yaml (app on K8s -> DB on the VM) + RUN.md
measurements/        MEASURE.md, startup-time.sh, results-template.md, table7-results.md
docs/                architecture, demo plan, checkpoint answers and app screenshots
report/              deployment evidence screenshots and evidence status
tests/               local pre-checks (not deployment evidence)
```

## API

| Method | Path | Does |
|---|---|---|
| GET | `/health` | `{"status":"ok","db":"ok"}` when the app can reach the database |
| GET | `/api/info` | which host/Pod answered and which DB host it uses |
| GET | `/api/medicines?search=&category=&status=low\|out\|ok\|reorder&sort=name\|level\|value\|price&page=1&pageSize=50` | one page of medicines and the total |
| GET | `/api/categories` | categories with product counts |
| POST | `/api/medicines` | add `{name, category, quantity, min_level, price}` |
| PATCH | `/api/medicines/:id` | edit `{name, category, min_level, price}` |
| POST | `/api/medicines/:id/adjust` | `{change: -1}` dispense, `{change: 10}` delivery; never below 0; recorded in `stock_movements` |
| GET | `/api/summary` | figures for the Overview page |
| GET | `/api/report/months` | months that have data |
| GET | `/api/report?month=2026-11` | the monthly report |

## Data

**Source:** [Pharmacy Products – Pricing from an Egyptian Online Pharmacy (EGP & USD)](https://www.kaggle.com/datasets/abdurrahmanmorsi/pharmacy-products-pricing-egypt-egp-and-usd),
Kaggle. File `app/data/drugs.csv`: 4,930 rows, prices collected on 19 Nov 2024; one duplicate product name is skipped on import, so 4,929 unique products are loaded. Columns
`name, price_EGP, price_USD, stock, date`. The app imports it into PostgreSQL the first time it
starts (`app/dataset.js`).

| | What | How |
|---|---|---|
| Real | product names, price in EGP and USD, stock status (normal / low / out of stock) | straight from the CSV |
| Derived | category (Antibiotics, Pain & fever, Skin & hair, …) | keywords in the product name; names that are only a brand become "General medicines" |
| Generated | exact quantities and reorder levels | consistent with the real stock status: "Out Of Stock" = 0 units, "Low stock" = at or below the reorder level |
| Generated | 90 days of sales and deliveries for about 1 product in 8 | so the monthly report has data; deterministic, so every deployment gets the same numbers |

Tables:

- `medicines`: name, category, quantity, reorder level, price (EGP), price_usd, source (`kaggle` or `manual`).
- `stock_movements`: every delivery and every unit dispensed, with its price at that moment. The monthly report is SQL over this table.
- `app_meta`: records that the dataset was imported, its date, and the EGP/USD rate used for new products.

On a database made by an earlier version, the app adds the new columns and replaces the 12 old demo
medicines with the real list, and keeps anything a user added by hand.

The Inventory page is paged on the server (50 rows per request). Search, category, status and sort
are SQL `WHERE` / `ORDER BY`, so the browser never downloads all 4,929 rows.

## Passwords

No real passwords are stored in this repository. The database password is given at deploy time:
`/etc/pharmacy.env` on the VM, an environment variable or `.env` for Docker (ignored by git), and a
Kubernetes Secret created with `kubectl create secret`.

## Team

| Member | Role |
|---|---|
| Mohamed Mahmoud | Team lead and application developer |
| Eman Nashaat | VM engineer |
| Mohamed Ashraf | Container engineer |
| Omar Ahmed Wafik | Kubernetes engineer |
| Zeyad Mohamed Abdelaleem | Integration and measurement lead |
| Youssef Farouk | Documentation and demonstration lead |

## Use of AI tools

AI assistance was used to help write code and configuration, as allowed by the course rules.
Every member has reviewed the files and can explain them.
