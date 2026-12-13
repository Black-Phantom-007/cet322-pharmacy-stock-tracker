# Report evidence status

This folder keeps deployment evidence separate from the app screenshots in `docs/`.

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
