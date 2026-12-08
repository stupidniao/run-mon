# Task 1 PR delivery closeout

The user requires the DeepSeek worker to create the Task 1 PR and the controller session to review and merge it. This is authorized closeout of the existing Task 1, not a new feature or Task 2. The earlier local-only restriction in the original Task 1 brief is superseded for this delivery by this explicit instruction and the updated root `AGENTS.md`.

## Baseline and branch

Use the exact committed controller baseline identified in the dispatch message. It contains the accepted Task 1 application/configuration, controller records, and the approved reusable/PR workflow. In your existing worker worktree, first verify the working tree is clean; create a new task delivery branch from that exact baseline. Do not create another worktree, reset/discard unrelated work, force-push, or launch agents. Do not push your older `22d72bb` snapshot as the final PR because it lacks the controller acceptance and subsequent workflow records.

## Deliverable

1. Read root `AGENTS.md`, `docs/ORCA_WORKFLOW.md`, this brief, and the pilot/review records from the supplied baseline. Scope is Task 1 Web foundation plus its already-approved project/Orca documentation; no product code changes are requested.
2. Verify the application/configuration files match accepted worker revision `22d72bb`; inspect the full diff against current remote `main` for accidental files or secrets. Do not include local toolchains, dependency/build outputs, credentials, or private activity data. The Task 1 prerequisite documentation is intentionally part of this initial Web-foundation PR.
3. Run `pnpm install --frozen-lockfile` if needed and `pnpm check` under pinned Node `24.23.0` and pnpm `11.9.0`. Use the documented task-local toolchain if still available; do not change global defaults. Report actual results.
4. Push only your new delivery branch to `stupidniao/run-mon` and create a non-draft PR targeting `main`, unless an exact matching PR already exists. Suggested title: `chore: initialize RunMon web workspace and Orca workflow`. Write the PR body to a temporary file and use `gh pr create --body-file`; describe the Web shell, quality/CI setup, task workflow, local validation, and remaining Android/map/storage/replay scope. Do not claim GitHub CI has passed until observed.
5. Append a delivery section to `docs/execution/task-1-report.md` with PR URL, base branch, branch name, tested revision and validation results; preserve earlier handoff evidence as historical. Clarify that controller review/merge is pending. Commit and push this documentation update, run the applicable final check including formatting, and report the final head SHA. Do not change controller-owned review/pilot verdicts or claim merge completion.
6. Return through Orca with PR URL/number, branch, final head SHA, check evidence, and any blocker. Do not merge/approve the PR yourself, delete branches/worktrees, modify repository settings, publish, or start Task 2. The controller handles the latest-head review, required CI, and squash merge.

If GitHub rejects a push/PR or validation fails, report the actual error rather than bypassing rules, force-pushing, or weakening checks. Authentication credentials must never be printed. Do not re-create a PR blindly after an ambiguous result; inspect the existing exact head/PR first.

Placement: this machine (local), this Run already works there.
