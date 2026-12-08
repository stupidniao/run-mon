# RunMon Task 1 Orca Pilot

Date: 2026-12-08.

## Authorization and ownership

The user authorized Task 1 only to exercise Orca dispatch → DeepSeek implementation → controller review → fixes if needed → integration. Later tasks remain unstarted. The controller owns this record and integration; a DeepSeek Harness worker owns implementation and its report. No push, default-branch merge, publication, or Android installation is included.

## State

- Controller branch: `orchestrate/task-1-pilot`.
- Baseline: the synchronized design, plan, instructions, and task brief are committed on the controller branch before worker dispatch.
- Orca Run: `run_d77b2805de0d`.
- Orca implementation Task: `task_abf33c89a2bf` (ready for dispatch).
- Dispatch: pending startup receipt; record its identity when the controller resumes on worker mail.
- Worker placement: Orca-managed local child worktree, based on the committed controller branch.
- Agent: `dsh`, using its configured DeepSeek model; verify actual agent/model from the startup receipt/session.
- Task 1 implementation: pending.
- Controller specification/quality review: pending.
- Integration: pending review.
- Worker report destination: `docs/execution/task-1-report.md` in the worker branch.

## Preflight rulings

| Scope/interface | Check and ruling |
|---|---|
| Task 1 authorization / draft V1 design | Explicit pilot authorization covers the Web foundation only. Replay defaults and native PoCs are not needed to execute Task 1 and remain draft. |
| Task 1 tests / minimal shell | Test visible RunMon heading, empty state, and Import GPX entry. The entry may be disabled and marked as future work; actual GPX import is outside this task. |
| Task 1 / Task 2 client and build configuration | Task 1 creates the working Web baseline and scripts; Task 2 later adds Capacitor/MapLibre without removing Web checks. No native dependencies are installed now. |
| Task 1 / Tasks 3–6 workspace packages | Task 1 creates client only. Pure-package import restrictions become applicable when those packages are added. No empty packages or pass-with-no-tests substitutes. |
| Task 1 / Task 7 checks and documentation | `check` must fail if format/lint/types/tests/build fails. Later E2E/native checks extend it. Current docs must distinguish local evidence from CI/device work not run. |
| Task 1 configuration / test-first workflow | Configuration can establish the test runner. Capture the expected missing/empty App failure before implementing the shell; no extra tests merely mirroring configuration. |
| New worktree / uncommitted design documents | Commit the baseline before Orca creates the worker child, and explicitly select that branch as its base. |
| Shared workspace / code ownership | Worker changes stay in its own worktree; the controller changes only orchestration/review records until integrating an accepted commit. |
| Worker completion / review gate | Do not start Task 2 automatically from worker success. Only Task 1 is authorized, and completion still requires controller review. |

## Review and integration evidence

To be filled by the controller after the worker reports. Record base/head SHAs, the full changed-file review, requirement coverage, relevant check evidence, any fix dispatches, and the integration outcome. Keep observed results distinct from recommendations or pending checks.
