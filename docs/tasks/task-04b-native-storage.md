# Task 4B: SQLite adapter and native contract harness

Queued assignment; controller must accept and observe remote merges of Task 2 engineering and Task 4A before launch. Follow [parallel worker rules](parallel-worker-rules.md), original [Task 4](../superpowers/plans/2026-12-08-runmon-v1-initialization.md#task-4-atomic-local-repositories-and-persistence-gate), and V1 design. Deliver SQLite/platform wiring and real Android build evidence plus PR. No import/replay product UI.

Own `packages/storage/src/{sqlite-repository.ts,sqlite-repository.test.ts,index.ts}`, native-specific migrations/helpers as needed without changing accepted Web schema semantics, `apps/client/src/platform/repository.ts`, debug-only `apps/client/src/features/poc/StoragePoc.tsx`/native harness, focused native CI additions, storage ADR/PoC updates, `docs/execution/task-4b-report.md`.

- [ ] Verify a maintained SQLite Capacitor plugin compatible with Task 2's actual versions using upstream evidence. Preserve the Task 4A port and shared `runRepositoryContract`; no Vitest runtime in native bundle. The platform factory selects real native SQLite on Android, Dexie on Web; never fall back silently and mislabel durability.
- [ ] Write failing adapter/guard tests for atomic raw/meta/1000-point chunks, database unique hash/concurrent duplicates, rollback, deletion, close/reopen, and migration. Implement SQLite transactions/chunk transport and plugin integration; no external raw-file store or Web SQLite/WASM.
- [ ] Build an isolated debug native contract runner; test the guard that prevents test DB/failure injection/harness from entering a normal production artifact. Preserve Task 2 packaged-config safety and APK CI.
- [ ] Run package tests, `pnpm check`, real Android build/CI, and native contract on an emulator/device if available. Report actual environment/results. No phone is available now: physical force-stop, install-over-upgrade and bridge performance remain pending. Build-only evidence does not accept the full persistence ADR. A missing native execution environment must be recorded as a review limitation, never as a passed contract.
- [ ] Commit, refresh main, create PR, report CI/APK/run evidence and unresolved native gates. Controller decides engineering acceptance from actual evidence before Task 6 is released.

Placement: this machine (local), this project and its existing orchestration Run are set up here.
