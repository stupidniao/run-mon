# Task 5A implementation report: playback clock and controlled UI

- Task: Task 5A (playback clock and controlled React controls)
- Worker: DeepSeek implementation worker
- Date: 2026-12-08
- Branch: `stupidniao/runmon-task-5a-playback`
- Dispatch baseline: `1f2f82c` (`docs: orchestrate remaining V1 tasks with gated DeepSeek workers`)
- Status: implementation and local checks complete; controller review, PR merge, and Task 6 integration pending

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
- Pause freezes the latest elapsed progress. Seek while playing reanchors the clock without creating a second frame.
- `beginSeek` freezes playback and remembers whether it was playing. Seek previews while frozen. `endSeek` resumes only when the gesture began while playing and progress is below `1`; progress `1` ends.
- Manual pause or `background` during a seek clears resume intent. Play during an active seek records intent and schedules only after `endSeek`. Repeated `beginSeek`/`endSeek` calls do not duplicate work or emissions.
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
| RED controls          | `pnpm --filter @runmon/client exec vitest run src/features/replay/ReplayControls.test.tsx`     | Failed to resolve `./ReplayControls`; no tests executed                        |
| GREEN controls        | same command                                                                                   | 14 tests passed                                                                |
| Focused replay suite  | `pnpm --filter @runmon/client exec vitest run src/features/replay`                             | 38 tests passed (2 files)                                                      |
| Client suite          | `pnpm --filter @runmon/client test`                                                            | 41 tests passed (3 files, including the 3 existing `App` shell tests)          |
| Client typecheck      | `pnpm --filter @runmon/client typecheck`                                                       | Passed                                                                         |
| Client lint           | `pnpm --filter @runmon/client lint`                                                            | Passed                                                                         |
| Full repository check | `pnpm check`                                                                                   | Passed: Prettier, ESLint, recursive typecheck, 41 tests, production Vite build |

All commands above used Node `24.23.0` and pnpm `11.9.0` from `/tmp/runmon-toolchain`. The existing shell tests were preserved and still pass.

The clock tests use a manual scheduler that stores frame callbacks, advances an injected `now()`, and can replay callbacks that a cancel-race left behind. The controls tests use React Testing Library with real DOM events for pointer, range, keyboard, blur, and timer-count assertions.

## Out of scope and remaining checks

- No App, map, GPX/geo, persistence, worker, platform, or native lifecycle wiring. Task 6 must own the controller instance, subscribe its snapshot to React state, pass the handlers to `ReplayControls`, and call `background()`/`dispose()` on lifecycle and activity changes. This report does not claim that integration exists.
- Map frame sampling, trail throttling, and interpolation belong to Task 5B and Task 6.
- Not yet verified: real touch scrubbing and pointer capture on Android WebView, physical keyboard behavior, screen-reader announcement in a real browser, lifecycle background/foreground cycles, and device frame pacing. Those remain Task 6/Task 7 acceptance work; no phone is available.
- CI status is recorded on the PR after push; local `pnpm check` passing is not a substitute for required remote checks.
- The 30-second duration and gesture semantics follow the V1 design defaults and remain subject to controller review.

## Delivery

- Implementation commit: `f9e7dc9`
- PR: https://github.com/stupidniao/run-mon/pull/5
- Remote checks: run by the repository CI on the PR; see the PR checks tab. Local `pnpm check` passed after merging the latest `origin/main` (which was already an ancestor).
- This report-update commit is pushed after the implementation commit; the PR contains the current head SHA and check results.
