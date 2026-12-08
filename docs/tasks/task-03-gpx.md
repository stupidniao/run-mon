# Task 3: Portable GPX parsing and continuous-track validation

You are the DeepSeek implementation worker for Task 3 only. Follow [parallel worker rules](parallel-worker-rules.md). Task 2 owns Android/map/App; Task 5A owns playback clock/controls. Your deliverable is independently tested pure packages, synthetic fixtures, updated docs, and a PR to `main`, without enabling import UI.

## Files and contracts

Create `packages/core/src/{activity.ts,index.ts}`, `packages/activity-engine/src/{gpx.ts,gpx.test.ts,index.ts}`, `packages/geo-engine/src/{segments.ts,segments.test.ts,index.ts}`, their consumed package/config files, `fixtures/gpx/README.md`, small synthetic fixtures, `scripts/generate-fixtures.ts`, and `docs/execution/task-3-report.md`. Root quality config/lockfile changes are allowed to run these packages. Do not edit app code, native files, CI, storage, or replay geometry. Use package names `@runmon/core`, `@runmon/activity-engine`, `@runmon/geo-engine`, with `workspace:*` dependencies and public exports.

Define/export in core:

```ts
type TrackPoint = { latitude: number; longitude: number; timestampMs: number | null };
type TrackSegment = readonly TrackPoint[];
type ParsedTrack = {
  name: string | null;
  segments: readonly TrackSegment[];
  timingMode: 'recorded' | 'distance';
  startedAtMs: number | null;
  durationMs: number | null;
  parserVersion: 1;
};
```

Export `parseGpx(bytes: Uint8Array): ParsedTrack` from activity-engine and `splitTrack(segments: readonly TrackSegment[]): readonly TrackSegment[]` from geo-engine. Preserve original source segments/order in ParsedTrack; splitting creates derived continuous sections without changing source arrays.

## Required behavior and test cycle

- [ ] Write and run failing tests for GPX 1.0/1.1, default/prefixed GPX namespaces, multiple tracks/segments in one activity, ignored extensions, malformed XML, route-only input, empty/single/all-stationary tracks, coordinate validation, declarations/entities, size/count boundaries, and timestamps. Use a strict maintained pure-JS XML parser; evaluate fast-xml-parser with current official/registry evidence, disable entity processing and reject DOCTYPE/entity declarations before parsing. Reject syntactically malformed documents rather than accepting a partial tree.
- [ ] Enforce a raw-byte maximum of `20 * 1024 * 1024` before decoding and at most `100000` points while extracting; test exact limit and one over, without committing huge files. Reject nonfinite/missing/empty coordinates and latitude outside `[-90,90]`, longitude outside `[-180,180]`; zero is valid. Preserve duplicate coordinates but require a replayable continuous section with at least two geometrically distinct positions/positive distance after gap splitting. Equivalent +/-180 longitudes and same-pole positions do not create movement; preserve their original coordinates and keep real short antimeridian movement valid.
- [ ] Test and implement gap splitting only when adjacent valid timestamp difference is `>300000` ms; exactly `300000` remains continuous. Two distinct points `301000` ms apart must cause parse rejection with `没有可回放的连续轨迹段`. Do not join source segments or tracks, including when their boundary timestamps look continuous.
- [ ] Missing, invalid, or non-increasing timestamps select global `distance` timing and `durationMs: null`; geometry can remain valid. Only fully valid strictly increasing timestamps across all points select `recorded` and last-minus-first source duration. `startedAtMs` reflects the first point only when valid. Explicit UTC/offset timestamps normalize deterministically; timezone-less timestamps are unknown (`null`), never interpreted using the host timezone. Preserve unknown timestamps as null and never fabricate source duration.
- [ ] Implement the minimal passing parser and split functions. Test offsets, mixed timing, duplicate points, malformed numeric text, extension names that resemble track elements, and repeat execution determinism. Do not mutate supplied arrays or use browser DOMParser. Resolve namespace URIs with inherited/rebound xmlns declarations; foreign element/attribute local names must not substitute for GPX names or unqualified lat/lon. Wholly namespace-free legacy GPX may be supported as a documented compatibility mode, but foreign or unbound root namespaces are rejected. Enforce XML 1.0 legal literal/reference characters; preserve CDATA literally and decode ordinary references exactly once. Add namespace, illegal-character, and mixed text/CDATA regressions. Handle antimeridian coordinates without rejecting valid geometry.
- [ ] Run `pnpm --filter @runmon/activity-engine test`, `pnpm --filter @runmon/geo-engine test`, and `pnpm check` under the pinned toolchain; show failing-then-passing evidence. Document parser version, limits, synthetic fixture generation, dependency choice, and unimplemented UI/storage. Commit, refresh from main, push, create PR, report per shared rules.

Reference: [original Task 3](../superpowers/plans/2026-12-08-runmon-v1-initialization.md#task-3-portable-gpx-and-continuous-track-validation) and [V1 design](../superpowers/specs/2026-12-07-v1-replay-design.md).

Placement: this machine (local), this project and its existing orchestration Run are set up here.
