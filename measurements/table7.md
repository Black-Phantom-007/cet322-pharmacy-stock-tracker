# Table 7 — four-way comparison (team's own measurements)

Start in Week 10 for Stages 1–2; do not leave all measurements to Week 12. Use the same method every time and note the command used.

| Measure | VM | Containers | Kubernetes | Hybrid |
|---|---|---|---|---|
| Time to start the service | | | | |
| Disk space used | | | | |
| Memory used when idle | | | | |
| Behaviour when the application is stopped | | | | |
| Effort to run four copies of the application | | | | |

Methods: start time — stopwatch from stopped state until the stock page loads, twice, averaged. Disk — VM disk files / `df -h`; `docker system df` and image sizes; minikube disk. Idle memory — after 2 idle minutes: `free -h`, `docker stats`, `kubectl top pods`. Stopped behaviour — stop the app and record exactly what happens and any recovery time. Four copies — actually do it; count steps, commands, and time.
