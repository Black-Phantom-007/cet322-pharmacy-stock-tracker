# Stage 3 — Kubernetes (Week 11, Checkpoint 2)

Owner: Zeyad Mohamed Abdelaleem. This folder is filled in Week 11, after
Checkpoint 1 passes — do not start it while a Week 10 output is missing.

Planned files (saved here the same day as Checkpoint 2):
`app-deployment.yaml` (2 replicas), `app-service.yaml`, `db-deployment.yaml`,
`db-pvc.yaml`, `db-service.yaml` (port 5432). The app uses the Stage 2 image;
load it into minikube first. Evidence: `kubectl get pods` with two replicas
Running behind the Service, a deleted Pod replaced, scaling 2 → 4, T1–T4
passing, and minikube confirmed able to reach the Stage 1 VM's IP (Stage 4
depends on it).
