# Table 7 — four-way comparison (team's own measurements)

> Status note (2026-12-13): the VM and Containers values below were measured with the previous app version at Checkpoint 1. Rerun all four columns with the current app before the final report; Kubernetes and Hybrid are still to be measured.

Start in Week 10 for Stages 1–2; do not leave all measurements to Week 12. Use the same method every time and note the command used.

| Measure | VM | Containers | Kubernetes | Hybrid |
|---|---|---|---|---|
| Time to start the service | 0.439s average (0.433s and 0.444s; timed service start until stock page responded through Nginx using curl) | 5.941s (`time docker compose -f stage2-containers/docker-compose.yml up -d` after `down`; `/health` returned `OK`) | | |
| Disk space used | 12G used out of 40G (df -h /); project folder 11M (du -sh) | App image 255MB; PostgreSQL image 420MB; `stage2-containers_pgdata` volume 48.52MB | | |
| Memory used when idle | 1.4 GiB used out of 3.8 GiB (`free -h` after 120 seconds of idle time; application health confirmed `OK` before waiting); whole VM | App 28.37MiB; database 19.03MiB (`docker stats --no-stream`) | | |
| Behaviour when the application is stopped | 502 Bad Gateway from Nginx; manual restart restored health check in 0.430s | `curl http://localhost:3000/health` failed to connect to port 3000 while the app container was stopped; after `start app`, `/health` returned `OK` | | |
| Effort to run four copies of the application | 4 steps and 4 command blocks; systemd template service; ports 3000-3003; all health checks OK; 0.985s to start and verify additional instances after template setup | 4 app copies total: Compose app on port 3000 plus 3 extra Docker containers on ports 3001-3003; 4 commands after copy 1 was running (3 `docker run` commands + 1 combined `curl` health check); all four health checks returned `OK`; 23.68s stopwatch time to add and verify copies 2-4 | | |

Methods: start time — stopwatch from stopped state until the stock page loads, twice, averaged. Disk — VM disk files / `df -h`; `docker system df` and image sizes; minikube disk. Idle memory — after 2 idle minutes: `free -h`, `docker stats`, `kubectl top pods`. Stopped behaviour — stop the app and record exactly what happens and any recovery time. Four copies — actually do it; count steps, commands, and time.

Stage 2 evidence screenshots: `report/screenshots/stage2-containers.png`, `report/screenshots/stage2-persistence.png`, `report/screenshots/stage2-measurements-1.png`, `report/screenshots/stage2-measurements-2.png`, and `report/screenshots/stage2-health.png`.
