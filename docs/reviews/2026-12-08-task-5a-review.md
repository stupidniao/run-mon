# Task 5A Playback Review

Controller review, 2026-12-08. [PR #5](https://github.com/stupidniao/run-mon/pull/5), head `bdfff9f93dda11bd0e206897028ec2b5a48b5bad`. Initial disposition: **changes requested, not accepted or merged**.

The public API, feature ownership and independent task boundary match the brief. GitHub Web quality check [run 48014657111](https://github.com/stupidniao/run-mon/actions/runs/48014657111) passed on the reported head. The controller read both implementation files and their tests and installed a clean archive with the frozen lockfile under pinned Node/pnpm. Additional regressions in the temporary review copy exposed these missing behaviors:

1. **P2: pause/seek-start/background lose elapsed progress between frames.** These methods stop the frame but preserve last-emitted progress without consulting scheduler.now. Repro: play at time zero, advance the clock to 3000 ms without firing RAF, then invoke pause, beginSeek, or background. Expected progress is 0.1 for the 30-second duration; each returned 0. Require capture of elapsed playing time before freeze, including duration completion between frames, while preserving stale-frame cancellation and single scheduling.
2. **P2: touching the endpoint during a gesture discards play intent.** `play; beginSeek; seek(1); seek(0.5); endSeek` returns paused. The gesture began playing and ends below 1, so it should resume; merely visiting the endpoint must not clear the remembered intent. Explicit pause/background/disposal still override that intent; final progress 1 remains ended. This clarifies the phase brief's existing final-position rule.

Command: `pnpm --filter @runmon/client exec vitest run src/features/replay/controller-review.test.ts --reporter=dot` in `/tmp/runmon-task5a-review-bdfff9f`. Four controller regressions failed (three freeze methods and one gesture boundary). The temporary tests did not modify the worker's worktree and are not production changes.

Also request report guidance that Task 6 bounds React UI updates and keeps per-frame map sampling outside React rerenders, rather than subscribing every clock frame directly to UI state.

Feedback created follow-up `ctx_a730a56874e6`, task `task_844f4f3d4a55`, same worker `structworker_75b72569-06a4-45ae-9256-cc6b550107f8` and playback worktree. Worker must add regressions, fix, update docs, refresh main, pass `pnpm check` and actual new-head CI, then report for renewed review. Integration/touch/device acceptance remains pending. No dependent gate was resolved.

## Re-review and remote delivery

Accepted corrected head `af4c78869a7b66660d44a9e53895570a5630201f` after reviewing the complete correction diff: anchor-based freeze, preserved gesture intent, 15 additional permanent regressions and bounded-UI-update guidance. The controller reran its original four regressions against this exact archived head: **4 passed**. After removing only that temporary review test, the exact source passed full `pnpm check`: formatting, lint, typecheck, **56 tests**, and production Web build.

New-head Web CI [run 48015459739](https://github.com/stupidniao/run-mon/actions/runs/48015459739) passed. Effective main branch rules returned an empty list; no configured required checks/reviews were reported, squash merging was enabled, and the PR was clean/mergeable. The task's Web check was nevertheless verified as passing. No admin override was used.

The controller executed a squash merge bound to the accepted head with `--match-head-commit`. Remote PR #5 was then observed **MERGED** at `2026-12-08T08:03:06Z`, merge commit **`7cf996cc4de48d3462b817f0e5427852771fc76d`**. Task 5A engineering delivery is complete. Its reusable clock/controlled component remain unwired to App, map, and native lifecycle; Task 5B/6 and all device acceptance remain pending. Task 6's gate remains unresolved because its other prerequisites are not accepted/merged.
