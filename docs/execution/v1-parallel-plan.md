# V1 Parallel Execution and Controller Ledger

Date: 2026-12-08. Controller-owned, read-only to implementation workers.

## Authorization and execution policy

The user authorized orchestration of the remaining V1 tasks across separate DeepSeek workers, then said to continue. This extends the Task 2 Run to Tasks 3–7, using the existing V1 design/plan as implementation defaults and the phase briefs below as file/interface boundaries. The controller plans, dispatches, reviews and squash merges; `dsh` workers implement, test, fix, and create PRs. No repeated merge permission is needed under the standing policy. Release publication, deployment, backup/restore and later exploration/game scope remain outside this authorization.

No physical phone is currently available. APK-first engineering work proceeds; physical performance, lifecycle, upgrade, GPU/WebView and mainland/overseas field checks stay pending. Neither an engineering merge nor successful APK compilation accepts a device PoC or completes V1.

## Dependency graph

```mermaid
flowchart LR
  T2[Task 2 Android and map] --> T4B[Task 4B SQLite]
  T3[Task 3 GPX] --> T4A[Task 4A Dexie and contract]
  T3 --> T5B[Task 5B replay geometry]
  T4A --> T4B
  T2 --> T6[Task 6 integration]
  T4B --> T6
  T5A[Task 5A clock and controls] --> T6
  T5B --> T6
  T6 --> T7[Task 7 acceptance tooling]
```

Each arrow means **controller acceptance and observed remote PR merge**, not only Orca task completion. Initial concurrency is three implementation workers: existing Task 2 plus new Task 3 and Task 5A. Keep at most three implementation assignments active; use freed capacity for ready phases after resolving their gates. Review and merges are serialized by the controller.

## Task registry

Run: `run_cec8d28439d8` (created for Task 2; expanded by the user's parallel-task request). Original remote baseline: `d909eb3fd084d3738be417bc23f5e8f87feb9c65`. Task 2 started from committed controller documentation `82e9aa5b8f6d3bbcca02b8ed8392cc648b1c1b84`. New initial workers start from the committed `orchestrate/v1-parallel-tasks` branch containing this plan; no unreviewed application prerequisite is shared.

| Phase | Orca task           | Start condition / controller gate                              | Brief                                                   | Current state                                                                    |
| ----- | ------------------- | -------------------------------------------------------------- | ------------------------------------------------------- | -------------------------------------------------------------------------------- |
| 2     | `task_3f00aedb834c` | Already authorized APK-first                                   | [Android/map](../tasks/task-02-android-map.md)          | PR #4 MERGED `ad30dbc`; Task 2 delivered                                         |
| 3     | `task_2668dc77439f` | Independent of Task 2                                          | [GPX](../tasks/task-03-gpx.md)                          | PR #6 MERGED `4d4e6e5e`; Task 3 delivered                                        |
| 5A    | `task_883e7a37d38a` | Independent clock and controlled UI                            | [Playback](../tasks/task-05a-playback.md)               | PR #5 MERGED `7cf996c`; Task 5A delivered                                        |
| 4A    | `task_222febd2c3b8` | Task 3 merged; `gate_6b7085fb1361`                             | [Web storage](../tasks/task-04a-web-storage.md)         | PR #8 MERGED `a309b17`; Web adapter accepted                                     |
| 5B    | `task_ec5e259d4d30` | Task 3 merged; `gate_54e498fdd627`                             | [Replay geometry](../tasks/task-05b-replay-geometry.md) | PR #7 MERGED `47d3eed`; Task 5B delivered                                        |
| 4B    | `task_802713fd0661` | Tasks 2 engineering + 4A merged; `gate_b79002314126`           | [Native storage](../tasks/task-04b-native-storage.md)   | Dispatched `ctx_3d3256204528` from `04360bd`; physical-device acceptance pending |
| 6     | `task_a0d647a47c59` | Tasks 2 engineering + 4B + 5A + 5B merged; `gate_ca9b1e582289` | [Integration](../tasks/task-06-integration.md)          | Queued; waits Task 4B; 2/5A/5B merged                                            |
| 7     | `task_f0834a62ca14` | Task 6 merged; `gate_f9fad39a20a0`                             | [Validation](../tasks/task-07-validation.md)            | Queued, not dispatched                                                           |

Pending gates belong to the controller and do not request new user approval. Resolve only with prerequisite PR URLs, accepted head/merge SHAs and passing validation. If review finds problems, send fixes to the owning worker; do not resolve dependent gates or label a worker report as accepted.

## Ownership and interface boundaries

| Phase | Exclusive implementation area                                                            | Downstream contract                                                         |
| ----- | ---------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| 2     | Android project, Capacitor safety, MapLibre PoC, App PoC wiring, native CI               | Packaged build commands and MapView synthetic-track interface               |
| 3     | Core track types, activity-engine GPX, geo-engine segments, synthetic fixtures           | ParsedTrack, parseGpx, splitTrack exactly as Task 3 brief                   |
| 5A    | Client features/replay clock and ReplayControls only                                     | Scheduler-injected controller and controlled props exactly as Task 5A brief |
| 4A    | Core repository port, storage shared suite, Dexie and Web migrations                     | ActivityRepository, runRepositoryContract, createDexieRepository            |
| 5B    | Geo-engine replay preparation/sampling                                                   | Immutable ReplayTimeline and indexed ReplayFrame                            |
| 4B    | SQLite adapter, platform repository factory, isolated native storage harness             | Same repository semantics on Android; native/debug guards                   |
| 6     | App/product flow, file/hash/lifecycle adapters, worker transport, map replay wiring, E2E | Working import/library/replay integration using accepted APIs               |
| 7     | Acceptance/release guards, private-data-free debug metrics, performance/upgrade handoff  | verify:v1 plus truthful automated/manual evidence                           |

Task 5 is split into 5A/5B; its map renderer integration moves to Task 6, so it cannot conflict with Task 2. Task 4 is split into independently reviewable Web contract/adapter and Android adapter/harness. Task 3 owns source track types before Task 4A extends them. No worker writes controller ledgers or implements a sibling phase.

Shared manifests, lockfile, README and current-state docs can still overlap. Before PR readiness each worker must fetch/merge latest main into its own branch, preserve already accepted changes and global authorization, resolve conflicts, and rerun checks. The controller serializes merges and rechecks a changed head. Never force-push, remove another worker's tests, or regenerate a lockfile that drops accepted dependencies. See [parallel worker rules](../tasks/parallel-worker-rules.md).

## Controller resume checklist

- [x] Create a new controller branch before edits and write bounded briefs/interfaces.
- [x] Register all phase tasks and dependency IDs in the existing local Run.
- [x] Record every downstream review/merge gate and verify only Tasks 3/5A are initially ready.
- [x] Commit consistent dispatch documents and inspect every initial startup receipt.
- [x] Notify Task 2 of sibling ownership and expanded global authorization; its assignment remains Task 2 only.
- [x] Record actual new worker identities/worktrees/dispatches from receipts.
- [ ] On Orca wake, handle the named check or complete message; read questions/reports and review exact latest PR heads. No status polling or wait loops.
- [ ] After each accepted remote merge, record PR/head/CI/merge evidence, refresh queued specs against concrete APIs, and commit a launch baseline containing all prerequisite merges. Queued specs are snapshots: explicitly direct the worker to the versioned current brief and any API corrections when launching; if scope/dependencies change materially, register a replacement task and preserve the old record.
- [ ] Resolve that phase's gate and dispatch the ready task in a fresh Orca child worktree. The controller owns all gate resolutions; ordinary completion never bypasses them.
- [ ] Keep per-task reports, PR state, main docs and this ledger consistent. Preserve all physical acceptance items as pending until actual evidence exists.

## Evidence and limitations

This is a dispatch plan, not an implementation/acceptance report. Tasks 1, 2, 3, 4A, 5A and 5B are remotely delivered. Tasks 4B, 6 and 7 have no implementation acceptance yet. Per-worker reports use `docs/execution/task-3-report.md`, `task-5a-report.md`, `task-4a-report.md`, `task-5b-report.md`, `task-4b-report.md`, `task-6-report.md`, `task-7-report.md`. The controller adds review/PR/merge records after receiving actual evidence.

Pre-dispatch checks on the documentation baseline: pinned Node/pnpm `pnpm check` passed (format, lint, typecheck, 3 existing shell tests, production Web build). `git diff --check` and local Markdown-link validation passed. The Orca registry showed only Tasks 3 and 5A ready, Task 2 dispatched, and all five downstream phases blocked by controller gates. These checks validate the dispatch baseline, not the unimplemented features.

## Initial startup receipts

Both new starts exited 0 with `state: ready`, agent `dsh`, account model `["deepseek-account","deepseek-flash"]`, kept-open structured workers, from documentation baseline `1f2f82c635226147198b9f6c838076dfdf1cc08f`. Ready is the startup receipt, not implementation success. Starts ran concurrently; all receipts/errors were inspected.

| Phase | Worker identity                                     | Orca child worktree                                             |
| ----- | --------------------------------------------------- | --------------------------------------------------------------- |
| 3     | `structworker_126d7a71-5953-4e5d-9766-ff3fb3f7792f` | `/Users/mbbljy/orca/workspaces/run-mon/runmon-task-3-gpx`       |
| 5A    | `structworker_75b72569-06a4-45ae-9256-cc6b550107f8` | `/Users/mbbljy/orca/workspaces/run-mon/runmon-task-5a-playback` |

Task 2 received coordination handoff `msg_746e12ca9dff` directing it to preserve sibling ownership/global authorization, merge the coordinator documentation baseline before PR readiness, and refresh from main before final checks. Its existing scope and pending phone gates are unchanged. No downstream task was dispatched and no review/merge gate was resolved at startup. The controller now yields for Orca messages rather than polling workers.

## Review updates

Task 2: [initial controller review](../reviews/2026-12-08-task-2-review.md) found two reproducible issues at PR #4 head `256d20e`; fixes were sent to its existing follow-up worker. CI/APK evidence was verified, but engineering acceptance/merge is pending. Task 5A reported PR #5 head `bdfff9f93dda11bd0e206897028ec2b5a48b5bad` ready with green Web CI; controller review is pending. These worker completions do not resolve downstream gates.

Task 5A: [initial controller review](../reviews/2026-12-08-task-5a-review.md) found elapsed-freeze and endpoint-gesture regressions; fix follow-up `ctx_a730a56874e6` is dispatched. Task 2 docs-only head `ac0d828` was reported with green CI, and code fixes are now running as `ctx_04521d8c985b`. Task 3 reported PR #6 head `5f2107eee77efe984ffb73a383071adbd0a10dca` ready; controller review is pending. At that initial-review point, no task in this wave was accepted/merged.

Task 5A re-review accepted head `af4c78869a7b66660d44a9e53895570a5630201f`: four controller regressions passed, full `pnpm check` passed (56 tests), and new-head Web CI passed. Controller observed PR #5 MERGED at `2026-12-08T08:03:06Z`, squash commit `7cf996cc4de48d3462b817f0e5427852771fc76d`. Task 5A engineering delivery is complete; App/map/device integration remains pending. Task 3 fixes passed fresh full `pnpm check` and GitHub Web CI run `48016940654` at `f829845c9f9f4d9eb388ef377b60146090c68a84`; PR #6 was observed merged as `4d4e6e5e24ef9f17596f039c50e5fc12b8335b6a`. PR #4 now has a merge conflict after this merge; worker `ctx_5e4b67edf561` was asked to refresh main, rerun checks/CI and return a mergeable head. Task 4A/5B prerequisite Task 3 is now merged; resolve their controller gates and dispatch from a new committed baseline. Task 4B still waits for Task 2 engineering plus Task 4A; Task 6 waits for Task 2, 4B, 5A and 5B; Task 7 waits for Task 6.

Task 2 and Task 5B delivery: PR #4 (Task 2) was observed merged as `ad30dbc`, and PR #7 (Task 5B) as `47d3eed`. Task 4A PR #8 was refreshed against `47d3eed` after becoming dirty; the refresh preserved the merged Task 5B replay code and report, resolved the README overlap, and passed `pnpm check` (215 tests) plus the Chrome storage contract (7/7, restart persistence). Controller review accepted PR #8 head `bf0b9b3cf13f1c3f2b9bc13aa33a65a30230b95f`; Web/Android CI passed and the PR was observed merged at `2026-12-08T08:33:52Z` as `a309b17c907aea7a6684a8d089ab97f3871a48af`. The Web repository adapter is accepted; native persistence and physical-device durability remain pending. Task 4B was unblocked by the accepted Task 2 and Task 4A engineering merges and dispatched from committed main baseline `04360bd` as `ctx_3d3256204528`.
