# Task 5B: Replay geometry and sampling

Queued assignment; wait for controller acceptance and remote merge of Task 3. Follow [parallel worker rules](parallel-worker-rules.md), original [Task 5](../superpowers/plans/2026-12-08-runmon-v1-initialization.md#task-5-deterministic-replay-geometry-and-controls), and V1 design. Deliver tested pure replay geometry and PR. Task 5A owns clock/controls; Task 2 owns map. Do not modify App/map/client controls/core/storage.

Own `packages/geo-engine/src/{replay.ts,replay.test.ts,index.ts}` and `docs/execution/task-5b-report.md`. Consume accepted core ParsedTrack and geo splitTrack. Produce `prepareReplay(track: ParsedTrack): ReplayTimeline` and `sampleReplay(timeline: ReplayTimeline, progress: number): ReplayFrame`. Export concrete immutable timeline sections/point-progress types; timeline durationMs is 30000. Frame contains position `{latitude,longitude}`, completedSectionCount, activeSectionIndex, activePointIndex. Document exact section/index semantics for Task 6 before PR readiness.

- [ ] Write failing cases for recorded and distance timing, strict first/last endpoints, source/long-gap discontinuities, exact section boundary, duplicate/zero-length edges, antimeridian `179 -> -179`, and unknown source duration. Progress clamps finite values to [0,1]; reject nonfinite values consistently with Task 5A.
- [ ] Implement immutable preprocessing with original source geometry preserved, normalized progress and binary-search sampling, shortest antimeridian interpolation. Never draw an interpolated bridge between sections. Recorded-time gaps hold the preceding position until the next section begins. Distance-mode exact boundaries select the next section except forced 0/1 endpoints. Keep source duration unknown when unknown.
- [ ] Avoid rebuilding/copying an entire trail per frame. Return bounded index metadata so Task 6 can precompute static geometry and throttle MapLibre updates. Do not simplify or destroy stored source points.
- [ ] Pass geo tests and `pnpm check`; record algorithm/complexity and boundary evidence. Commit, refresh main, create PR and report.

Placement: this machine (local), this project and its existing orchestration Run are set up here.
