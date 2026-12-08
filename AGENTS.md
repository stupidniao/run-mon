# Project instructions

- Always create a new branch before making any change in this git repository.
- Always keep docs inside the project consistent when making a change. Review the affected documentation and update it in the same change as the behavior, scope, architecture, or workflow it describes.
- When a decision is still proposed or awaiting approval, preserve that status across documents. Do not describe planned or unverified behavior as implemented or verified.

## Project context and documentation

RunMon is an Android-first, local-first running application. The repository currently contains product and technical design documents; application code has not been initialized.

## Orca execution workflow

- The current controller session owns planning, task briefs, design decisions, code review, progress tracking, and integration.
- DeepSeek Harness (`dsh`) workers perform implementation, tests, code fixes, and related documentation updates through Orca supervised orchestration. The controller reviews their changes rather than writing application code itself.
- Start each implementation task in an Orca-managed child worktree on a new task branch based on the committed project baseline. Do not push, publish, merge into the default branch, or start later tasks unless included in the authorized scope.
- Workers must not delegate to additional agents or review their own work as the controller. Send questions and completion reports through Orca's dispatch context. Return branch, commit IDs, checks with outcomes, limitations, and the report path.
- A worker completion report starts controller review; it is not review acceptance. Fixes return to the assigned DeepSeek worker. Integrate only after review passes.
- Current authorization: run Task 1 as a pilot of the complete dispatch, implementation, review, and integration loop. Tasks 2–7 remain unstarted; their design details remain draft.

- `README.md`: project entry point and documentation index.
- `docs/PRD.md`: product vision, release scope, and roadmap.
- `docs/TECH_DECISION.md`: architectural direction and technical validation gates.
- `docs/superpowers/specs/2026-12-07-v1-replay-design.md`: current V1 GPX replay design and its approval status.
- `docs/superpowers/plans/2026-12-08-runmon-v1-initialization.md`: draft initialization and replay execution plan; keep its assumptions aligned with the design.
- `docs/reviews/2026-12-08-tech-decision-review.md`: technical review and its disposition in the V1 design.
- `docs/tasks/task-01-web-foundation.md`: self-contained DeepSeek Task 1 brief.
- `docs/execution/task-1-pilot.md`: controller-owned pilot status and review record.

When implementation plans are added, keep them consistent with the approved design. If documents conflict, reconcile the conflict explicitly rather than silently treating one document as approval of a different scope.
