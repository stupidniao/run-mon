# Task 5A: Playback clock and controlled UI

You are the DeepSeek implementation worker for Task 5A only. Follow [parallel worker rules](parallel-worker-rules.md). Deliver a deterministic tested clock and controlled React controls plus PR. GPX/geo packages, app wiring, map, persistence, and native lifecycle wiring belong to other phases. This task needs no Task 3 types and can run beside Tasks 2 and 3.

## Files and interfaces

Create only `apps/client/src/features/replay/{playback-controller.ts,playback-controller.test.ts,ReplayControls.tsx,ReplayControls.test.tsx}` and `docs/execution/task-5a-report.md`, with focused helpers/styles/tests inside that feature if necessary. Update affected docs; avoid client/root manifests, lockfile, CI, global styles, App, map, and platform files unless a concrete test requirement is reported to the controller. Existing React/Vitest/RTL suffice.

Export these contracts from `playback-controller.ts`:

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

Default duration is `30000` ms. Invalid nonfinite/nonpositive duration throws. Seek clamps finite values to `[0,1]`; nonfinite progress throws. Initial snapshot is paused at zero; constructing does not emit a callback. Snapshots must not allow caller mutations to corrupt internal state.

`ReplayControls` is controlled: props `snapshot: PlaybackSnapshot`, `onPlay`, `onPause`, `onSeek(progress: number)`, `onBeginSeek`, `onEndSeek`, all callbacks returning void. Use accessible Play/Pause/Replay action labels, and a range labeled `Replay progress`, min 0, max 100, step 0.1, mapping to normalized progress. No internal clock, geometry, map, database, or app wiring.

## Behavior and test cycle

- [ ] Write manual scheduler/time tests first, run to meaningful failure. Play advances by elapsed time, exactly 30000 ms reaches ended/progress 1 and cancels scheduling. Play from ended restarts at zero. Repeated play never creates two frames. Pause freezes the latest elapsed progress; seek while playing reanchors the clock.
- [ ] `beginSeek` remembers whether playback was playing and freezes current elapsed progress; seek previews; `endSeek` resumes only if previously playing and final progress below 1. Seeking to 1 shows ended, but visiting 1 then moving back within the same gesture preserves the original resume intent; final progress 1 remains ended. A manual pause or background during seek clears resume intent; play during an active seek records intent but schedules only after endSeek. Repeated begin/end calls are harmless. Test both paused and playing gestures and keyboard operation, including clock advancement between animation frames.
- [ ] `background` pauses and clears resume intent, with no automatic foreground resume. Dispose cancels all work; stale callbacks after disposal or cancellation cannot emit/advance; methods after disposal are harmless. Test cancel-race callbacks and repeated dispose. Task 6 will call background/dispose on lifecycle/activity changes.
- [ ] Implement the minimal clock and controls. Pointer up/cancel, keyboard release, and blur finish a seek gesture without leaving the clock frozen or firing multiple completion callbacks. Test real controlled component interactions with RTL including labels, progress conversion, disabled/browser interaction boundaries if any, and no timer leaks.
- [ ] Run focused client tests and `pnpm check` using pinned Node/pnpm, preserving the existing shell tests. Record failing-then-passing commands, exact exported contracts, no App integration yet, and remaining integration/device checks. Commit, refresh from main, push and create PR; report per shared rules.

Reference: [original Task 5](../superpowers/plans/2026-12-08-runmon-v1-initialization.md#task-5-deterministic-replay-geometry-and-controls), [V1 design](../superpowers/specs/2026-12-07-v1-replay-design.md). Map update throttling and replay interpolation are outside Task 5A.

Placement: this machine (local), this project and its existing orchestration Run are set up here.
