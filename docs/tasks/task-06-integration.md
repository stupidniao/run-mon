# Task 6: Complete import, library, and replay integration

Queued assignment; start only after controller review and observed merges for Task 2 engineering, 4B, 5A, and 5B (3/4A transitively). Follow [parallel worker rules](parallel-worker-rules.md), original [Task 6](../superpowers/plans/2026-12-08-runmon-v1-initialization.md#task-6-complete-import-library-and-replay-flow), and V1 design. Controller refreshes this brief against accepted concrete APIs before dispatch.

Own app entry/navigation, `apps/client/src/platform/{files.ts,hash.ts,lifecycle.ts}`, `apps/client/src/workers/{activity.worker.ts,activity-worker-client.ts}`, `apps/client/src/features/activities/{import-activity.ts,import-activity.test.ts,ActivityList.tsx,ActivityList.test.tsx}`, `apps/client/src/features/replay/ReplayPage.tsx`, map replay integration, E2E config/tests and consumed plugin/config/CI updates. Preserve all accepted APIs, tests, storage/native guards. Write `docs/execution/task-6-report.md` and consistent product/setup docs.

Use the original plan's pickGpx/sha256/parseInWorker/importActivity signatures. Preserve raw bytes across transferable Worker use, hash original bytes lowercase SHA-256, parse/prepare off the main thread, insert atomically before announcing success. Native picker supports content URIs without location permission. Cancellation settles worker transport and prevents late insertion. An unsupported/corrupt/oversize GPX leaves no partial activity; display names are text, never HTML.

- [ ] Write failing unit/E2E tests for cancel, limits/bad input, worker late replies/cancellation, storage errors, renamed duplicate, summary list/delete/reopen, and full synthetic import-to-replay controls.
- [ ] Integrate actual platform repository, import worker, library, replay sampling/controller, map source updates, lifecycle pause/dispose, and persistent data independent of map availability. Keep section gaps unconnected; precompute static route, update bounded marker/active geometry at a measured throttle, avoid per-frame React/full-trail work.
- [ ] Add Playwright happy/error/reload coverage using synthetic GPX. Run `pnpm check`, Web E2E, native-config guards, real Android build/CI; provide APK artifact evidence. Exercise offline/provider/GPU error paths with a usable library/retry.
- [ ] Record exact completed engineering paths and phone checks still pending. Commit, refresh main, create PR; do not claim V1/device release complete.

Placement: this machine (local), this project and its existing orchestration Run are set up here.
