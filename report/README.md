# Report evidence status

This folder keeps deployment evidence separate from the app screenshots in `docs/`.

## Project documentation

- `Pharmacy_Stock_Documentation__SUTech.pdf` — 19-page project documentation
  dated 13 Dec 2026. It is useful as report/demo evidence: architecture, data
  model, database walkthrough, Kubernetes explanation, demo checklist, problems
  solved, and live-run evidence for the hybrid setup (two app Pods serving
  4,929 medicines from PostgreSQL on the second VM, self-healing, and scaling
  2 to 4).

Status notes for that PDF:

- The README and stage guides remain the instruction source for running the
  project. The PDF documents a two-VM live run; keep the final demo layout
  aligned with the TA-agreed Stage 4 setup.
- The PDF measurement table is incomplete. Use
  `measurements/table7-results.md` and fresh Stage 1–4 reruns for final numbers.
- The PDF is documentation/evidence, not the final technical report. The final
  report still needs to be prepared within the course limit of up to 8 pages.

## Current evidence in `screenshots/`

- `stage1-vm.png` — Stage 1 VM evidence from Checkpoint 1.
- `stage2-containers.png`, `stage2-health.png`, `stage2-persistence.png`,
  `stage2-measurements-1.png`, `stage2-measurements-2.png`,
  `stage2-four-copies.png` — Stage 2 container evidence from Checkpoint 1.

Those Stage 1–2 screenshots and the VM/Containers columns in
`measurements/table7-results.md` were captured with the previous app version.
After replacing the app with the current catalogue dashboard, rerun Stages 1–4
with the current code and add fresh screenshots before the final report/demo:

1. Stage 1: host-browser page through Nginx, health check, T1–T3 actions.
2. Stage 2: two containers communicating, data surviving database-container recreation.
3. Stage 3: 2 app Pods + Service, scaling to 4, deleted Pod replaced, T1–T3 actions.
4. Stage 4: app Pods connected to the Stage 1 VM database by VM IP, data still present after deleting all app Pods.

Local test output in `tests/` is a pre-check only. It does not replace the
team-machine deployment evidence above.
