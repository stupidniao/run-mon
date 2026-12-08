# Task 5A implementation report: playback clock and controlled UI

- Task: Task 5A (playback clock and controlled React controls)
- Worker: DeepSeek implementation worker
- Date: 2026-12-08
- Branch: `stupidniao/runmon-task-5a-playback`
- Dispatch baseline: `1f2f82c` (`docs: orchestrate remaining V1 tasks with gated DeepSeek workers`)
- Status: controller review fixes applied and local checks complete; re-review, PR merge, and Task 6 integration pending

## Scope delivered

Created these files only:

- `apps/client/src/features/replay/playback-controller.ts`
- `apps/client/src/features/replay/playback-controller.test.ts`
- `apps/client/src/features/replay/ReplayControls.tsx`
- `apps/client/src/features/replay/ReplayControls.test.tsx`
- `docs/execution/task-5a-report.md`
- `README.md` (documentation index link only)

No client or root manifest, lockfile, CI, global style, `App`, map, geometry, persistence, platform, or native file was changed. There is no App integration in this task.

## Exported contracts

`playback-controller.ts` exports exactly the requested contracts:

```ts
type PlaybackStatus = 'paused' | 'playing' | 'ended';
type PlaybackSnapshot = { progress: number; status: PlaybackStatus };
type PlaybackScheduler = {
  now(): number;
  requestFrame(callback: (timestamp: number) => void): number;
  cancelFrame(handle: number): void;
};
type PlaybackController = {
  getSnapshot(): PlaybackSnapshot;
  play(): void;
  pause(): void;
  seek(progress: number): void;
  beginSeek(): void;
  endSeek(): void;
  background(): void;
  dispose(): void;
};
declare function createPlaybackController(options: {
  durationMs?: number;
  scheduler: PlaybackScheduler;
  onChange: (snapshot: PlaybackSnapshot) => void;
}): PlaybackController;
```

`ReplayControls.tsx` exports `ReplayControls` and its controlled props type:

```ts
type ReplayControlsProps = {
  snapshot: PlaybackSnapshot;
  onPlay: () => void;
  onPause: () => void;
  onSeek: (progress: number) => void;
  onBeginSeek: () => void;
  onEndSeek: () => void;
};
```

## Implemented behavior

### Clock

- Default duration is `30000` ms. Nonfinite or nonpositive durations throw `RangeError`.
- Initial snapshot is paused at `0`; construction does not emit.
- `getSnapshot()` and `onChange` receive fresh snapshot objects, so caller mutation cannot corrupt internal state.
- Playback advances from elapsed scheduler time (`timestamp - anchor`), not absolute timestamps. At exactly the duration the snapshot becomes `{ progress: 1, status: 'ended' }` and no further frame is scheduled.
- Play from ended restarts at `0`; repeated play keeps a single pending frame.
- `pause`, `beginSeek`, and `background` compute progress from the playing anchor at `scheduler.now()` before cancelling the next frame, so elapsed time between delivered frames is not lost. Reaching the duration during that gap ends playback instead of producing a paused snapshot at `1`.
- Seek while playing reanchors the clock without creating a second frame. `beginSeek` records whether playback was still playing after that between-frame freeze; `endSeek` resumes only for a recorded playing gesture whose final progress is below `1`.
- A playing seek gesture may preview `1` (shown as ended) and then move back; touching the end does not itself erase the original play intent. Only a final progress of `1`, explicit `pause`, `background`, or `dispose` prevents the expected resume. Manual pause or background during a seek clears that intent, and play during an active seek schedules only after `endSeek`. Repeated `beginSeek`/`endSeek` calls do not duplicate work or emissions.
- `background` pauses and clears resume intent; there is no automatic foreground resume. Foreground policy remains with Task 6.
- `dispose` cancels the pending frame, suppresses late callbacks with a generation token, and turns every subsequent method into a no-op. A playing snapshot becomes paused on disposal without a final emission; an ended snapshot stays ended. Repeated disposal is harmless.
- Late callbacks delivered after cancellation or disposal cannot emit or advance progress.

### Controls

- Controlled by `snapshot`; no internal clock or state machine. The action label is `Play` when paused, `Pause` when playing, and `Replay` when ended, with matching accessible names.
- Range is labeled `Replay progress`, `min=0`, `max=100`, `step=0.1`, and displays normalized progress as percent. Range changes map back to normalized progress with step-precision rounding.
- Pointer down, seek keys (`Arrow*`, `Home`, `End`, `PageUp`, `PageDown`), and range changes are the only interactions. Pointer up/cancel, seek-key keyup, or blur finishes the gesture. A local ref deduplicates completion so one gesture emits one `onBeginSeek` and one `onEndSeek`.
- The range and action remain enabled at both progress boundaries; no component-level timer is created.

## TDD evidence

The controller tests were written and run before `playback-controller.ts` existed; the controls tests were written and run before `ReplayControls.tsx` existed.

| Step                  | Command                                                                                        | Result                                                                         |
| --------------------- | ---------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| RED clock             | `pnpm --filter @runmon/client exec vitest run src/features/replay/playback-controller.test.ts` | Failed to resolve `./playback-controller`; no tests executed                   |
| GREEN clock           | same command                                                                                   | 24 tests passed                                                                |
| RED review fixes      | same command with `--reporter=dot`                                                             | 10 failed, 29 passed (the 15 added regression tests exposed both defects)      |
| GREEN review fixes    | same command                                                                                   | 39 tests passed                                                                |
| RED controls          | `pnpm --filter @runmon/client exec vitest run src/features/replay/ReplayControls.test.tsx`     | Failed to resolve `./ReplayControls`; no tests executed                        |
| GREEN controls        | same command                                                                                   | 14 tests passed                                                                |
| Focused replay suite  | `pnpm --filter @runmon/client exec vitest run src/features/replay`                             | 53 tests passed (2 files)                                                      |
| Client suite          | `pnpm --filter @runmon/client test`                                                            | 56 tests passed (3 files, including the 3 existing `App` shell tests)          |
| Client typecheck      | `pnpm --filter @runmon/client typecheck`                                                       | Passed                                                                         |
| Client lint           | `pnpm --filter @runmon/client lint`                                                            | Passed                                                                         |
| Full repository check | `pnpm check`                                                                                   | Passed: Prettier, ESLint, recursive typecheck, 56 tests, production Vite build |

All commands above used Node `24.23.0` and pnpm `11.9.0` from `/tmp/runmon-toolchain`. The existing shell tests were preserved and still pass. The controller-provided review file reproduced the same four failures before the fix; it was inspected and not copied into the repository.

The clock tests use a manual scheduler that stores frame callbacks, advances an injected `now()` both with and without delivering pending frames, and can replay callbacks that a cancel-race left behind. The controls tests use React Testing Library with real DOM events for pointer, range, keyboard, blur, and timer-count assertions.

## Out of scope and remaining checks

- No App, map, GPX/geo, persistence, worker, platform, or native lifecycle wiring. Task 6 owns the controller instance and its `background()`/`dispose()` lifecycle calls, but must bound UI snapshot updates for the controls and keep per-frame map sampling outside React rerenders, consistent with the V1 plan's single animation clock and limited React page updates. This report does not claim that integration exists.
- Map frame sampling, trail throttling, and interpolation belong to Task 5B and Task 6.
- Not yet verified: real touch scrubbing and pointer capture on Android WebView, physical keyboard behavior, screen-reader announcement in a real browser, lifecycle background/foreground cycles, and device frame pacing. Those remain Task 6/Task 7 acceptance work; no phone is available.
- CI status is recorded on the PR after push; local `pnpm check` passing is not a substitute for required remote checks.
- The 30-second duration and gesture semantics follow the V1 design defaults and remain subject to controller review.

## Delivery

- Original implementation commit: `f9e7dc9`
- Review-fix implementation commit: `c645350`
- PR: https://github.com/stupidniao/run-mon/pull/5
- Remote checks: run by the repository CI on the PR; see the PR checks tab. Local `pnpm check` passed after merging the latest `origin/main` (which was already an ancestor) and after the review fixes.
- This report-update commit is pushed after the review-fix commit; the PR contains the current head SHA and check results.
