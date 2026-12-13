# Architecture

## Problem and users

A small pharmacy needs to know how much of each medicine it has and which ones are running low.
Pharmacy staff open a web page, see the stock table (low-stock rows highlighted), record deliveries
and dispense units. The service must stay available, which is why the deployment models matter.

## Components

| | Component 1: web app | Component 2: database |
|---|---|---|
| Technology | Node.js 22 / Express (port 3000) | PostgreSQL 16 (port 5432) |
| State | **stateless**: it can be copied, restarted or moved freely | **stateful**: holds the data |
| Configuration | `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD` | user `pharmacy`, database `pharmacy` |

## The four models

| | Stage 1 VM | Stage 2 Containers | Stage 3 Kubernetes | Stage 4 Hybrid |
|---|---|---|---|---|
| App runs as | systemd service | container from `pharmacy-app:1.0` | Deployment, 2 replicas | Deployment, 2 replicas (same image) |
| Entry point | Nginx :80 | port 8080 | Service (NodePort 30080) | Service (NodePort 30080) |
| Database | PostgreSQL on the VM | `postgres:16-alpine` container | postgres Pod + PersistentVolumeClaim | **PostgreSQL on the Stage 1 VM** |
| How the app finds the DB | `127.0.0.1` | container name `pharmacy-db` on `pharmacy-net` | Service name `postgres` | VM IP address |
| Data kept in | `/var/lib/postgresql` | volume `pharmacy-data` | PVC `postgres-data` | `/var/lib/postgresql` on the VM |
| If the app dies | restarted by systemd (crash only) | restarted by Docker (crash only) | Pod replaced, other replica keeps serving | same as Kubernetes |

## Hybrid design: why each part is where it is

```mermaid
flowchart LR
  U[Host browser] --> S[Service pharmacy-app]
  subgraph K[Kubernetes - minikube]
    S --> P1[app Pod 1]
    S --> P2[app Pod 2]
  end
  P1 -- "DB_HOST = VM IP : 5432" --> DB[(PostgreSQL)]
  P2 -- "DB_HOST = VM IP : 5432" --> DB
  subgraph V[Stage 1 virtual machine]
    DB
  end
  I[Image pharmacy-app:1.0 from Stage 2] -. used by .-> P1 & P2
```

- **Database on the VM.** It is the one part that must not be lost or duplicated. A VM gives it a fixed IP address and its own disk, managed apart from the cluster, as databases often are in real clouds.
- **App as a container image.** It is built once in Stage 2 and the same tested package is used by the cluster, so nothing is installed by hand.
- **App on Kubernetes.** The app holds no data, so the cluster can replace a deleted Pod and scale from 2 to 4 replicas with one command. Deleting Pods loses nothing because the data is on the VM.

Layout: the minikube cluster runs inside the same Ubuntu VM. The project description lists this as
the accepted alternative for Stage 4, to be agreed with the TA in Week 11; record the TA's reply with the report evidence.
