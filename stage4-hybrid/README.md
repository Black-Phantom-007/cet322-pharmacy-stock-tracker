# Stage 4 — Hybrid (Week 12, Checkpoint 3)

Owner: Zeyad Mohamed Abdelaleem. Eman Nashaat keeps the Stage 1 database VM running and confirms its IP.
This folder is filled in Week 12, after Checkpoint 2 passes.

Planned files: `app-deployment.yaml` (Stage 2 image, database host = the
Stage 1 VM's current IP, port 5432), `app-service.yaml`, and
`ARCHITECTURE.md` (hybrid diagram + placement explanation). Evidence: the
stock page served from Kubernetes while its data sits on the VM, and the
quantities before/after deleting the app Pods proving nothing was lost.
Recheck the VM IP before the demo.
