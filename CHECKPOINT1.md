# Checkpoint 1 runbook — Week 10 (Stages 1 + 2 in parallel)

Pass criteria: the service opens in the host browser from the VM through
Nginx; two containers run and communicate on one network; data survives a
database container restart. Tests T1–T4 (repo README) pass in both stages.
Coordinator: Mohamed Ashraf. Start Table 7 measurements this week.
Stage owners send their numbers to Youssef Farouk the same day — do not
leave measurements to Week 12.

## Before either stage starts (Week 9 leftovers)

- [ ] Team machine named (or lab machine confirmed with the TA).
- [ ] Shared Git repo ready; every member has accepted the invite or can
      clone the public repo.
- [ ] Roles confirmed by everyone (Mohamed Ashraf: leader, app, and Docker;
      Eman Nashaat: virtual machine; Zeyad Mohamed Abdelaleem: Kubernetes
      and hybrid; Youssef Farouk: report and measurements).

## Stage 2 — Containers (Mohamed Ashraf)

From the repo root on the team machine:

```bash
docker compose -f stage2-containers/docker-compose.yml up --build -d
docker compose -f stage2-containers/docker-compose.yml ps
curl http://localhost:3000/health    # expected: OK
```

Run T1–T4 in the browser at `http://localhost:3000` using the seed data:

- **T1** Add stock 10 to Paracetamol (42 → 52).
- **T2** Dispense Cetirizine at 0 → refused, stays 0; dispense Ibuprofen (8 → 7).
- **T3** Add a new medicine → it appears, and is still there after reloading.
- **T4** Ibuprofen, Cetirizine and Salbutamol (exactly at threshold) show
  LOW STOCK; Paracetamol, Amoxicillin and Vitamin D3 do not.

Persistence proof (the Stage 2 checkpoint evidence):

```bash
# 1. Write down the quantities on the page (after T1–T3).
# 2. Restart only the database container, as the guide asks:
docker compose -f stage2-containers/docker-compose.yml restart db
curl http://localhost:3000/health    # wait until this returns OK
# 3. Reload the page: every quantity must be unchanged.
# 4. Stronger volume proof: replace the database container itself.
#    A plain restart keeps the same container filesystem, so recreation is
#    what shows the named volume (pgdata) is carrying the data:
docker compose -f stage2-containers/docker-compose.yml up -d --force-recreate db
curl http://localhost:3000/health    # wait until this returns OK
# 5. Reload the page again: every quantity must still be unchanged.
```

The app container is expected to stay up through both steps: a database
restart ends its idle pooled connections, and the app logs that and
reconnects on the next query instead of exiting. If `/health` does not
return OK, check `docker compose ps` and the app logs before reloading.

Evidence to save: `docker compose ps` output showing both containers up,
the before/after quantities around the restart and recreation, and a
screenshot → `report/screenshots/stage2-containers.png`.

Table 7, Containers column: start time = `docker compose up` until the page
loads (twice, averaged); disk = `docker system df` + image sizes; idle
memory = `docker stats` after 2 idle minutes; stopped behaviour =
`docker compose stop app`, record what the browser shows and the recovery
time after `docker compose start app`; four copies = run four app containers
from the image on host ports 3001–3004 and count the steps/commands/time
(the compose `app` service binds host port 3000, so `--scale` alone cannot
bind four copies).

## Stage 1 — VM (Eman Nashaat)

Follow `stage1-vm/INSTALL.md` end to end. Evidence: stock page open in the
host browser through Nginx, T1–T4 passed there, screenshot →
`report/screenshots/stage1-vm.png`, and the VM column of Table 7 filled
(start time to page load, VM disk size, `free -h` after 2 idle minutes,
stopped-app behaviour, four-copies effort).

## Rehearse before the lab session (Mohamed Ashraf)

- [ ] Both stages run from a stopped state without fixing anything live.
- [ ] Every member can explain the whole system, not only their stage —
      including the guarded dispense rule and why PostgreSQL is the single
      source of truth.
- [ ] Screenshots and notes from both stage owners handed to Youssef Farouk
      for the documentation file and report outline.
- [ ] Ready for the TA's Week 9/10 questions: "What is the smallest version
      of this service that still works?" and how recreating the database
      container (not just restarting it) shows the volume worked.
