# Task 5B implementation report: replay geometry and sampling

- Task: Task 5B (deterministic replay geometry and sampling)
- Worker: DeepSeek implementation worker
- Date: 2026-12-08
- Branch: `stupidniao/runmon-task-5b-geometry`
- Dispatch baseline: `a1ed284` (controller dispatch state) merged with the prerequisite Task 3 delivery `4d4e6e5` (`feat: portable GPX parsing and continuous-track validation (#6)`) and the later Task 2 delivery `ad30dbc` (`Task 2: Android packaging and early map PoC (#4)`)
- Status: implementation and local checks complete; PR/CI/review and Task 6 integration pending

## Scope delivered

Created or modified only these files:

- `packages/geo-engine/src/replay.ts` (new)
- `packages/geo-engine/src/replay.test.ts` (new)
- `packages/geo-engine/src/index.ts` (exports)
- `docs/execution/task-5b-report.md` (this report)
- `README.md` (merge-conflict resolution and documentation link only)

No App, map, client controls, core contract, storage, worker, platform, native, lockfile, dependency, or CI file was changed. Task 5A owns clock/controls and Task 2 owns the map; Task 6 owns all wiring.

## Exported contracts

`packages/geo-engine/src/index.ts` now re-exports the accepted `splitTrack` API and the new replay API:

```ts
const REPLAY_DURATION_MS = 30000;

type ReplayTimingMode = 'recorded' | 'distance';

type ReplayPointProgress = {
  readonly pointIndex: number;
  readonly progress: number;
};

type ReplaySection = {
  readonly points: readonly TrackPoint[];
  readonly pointProgress: readonly ReplayPointProgress[];
  readonly startProgress: number;
  readonly endProgress: number;
  readonly sourceSegmentIndex: number;
  readonly sourcePointOffset: number;
};

type ReplayTimeline = {
  readonly durationMs: typeof REPLAY_DURATION_MS; // literal 30000
  readonly timingMode: ReplayTimingMode;
  readonly sourceDurationMs: number | null;
  readonly totalDistanceMeters: number;
  readonly sections: readonly ReplaySection[];
};

type ReplayPosition = { readonly latitude: number; readonly longitude: number };

type ReplayFrame = {
  readonly position: ReplayPosition;
  readonly completedSectionCount: number;
  readonly activeSectionIndex: number;
  readonly activePointIndex: number;
};

function prepareReplay(track: ParsedTrack): ReplayTimeline;
function sampleReplay(timeline: ReplayTimeline, progress: number): ReplayFrame;
```

The timeline, section list, each section, each points array, each point-progress array, each point-progress entry, each frame, and each frame position are frozen. The original `TrackPoint` objects are reused, not cloned, so stored source geometry and point identity are preserved. Source arrays are never mutated or frozen.

## Section and index semantics for Task 6

A **section** is one continuous, never-bridged piece of source geometry produced by `splitTrack`. Sections come from a source-segment boundary or an adjacent recorded gap greater than `300000` ms. `sections` is ordered by source order. `sourceSegmentIndex` and `sourcePointOffset` locate the section inside the original `ParsedTrack.segments`; `points` keeps the original points in order.

`startProgress`/`endProgress` are the normalized timeline progress of the first/last point in `[0, 1]`. `pointProgress[j].progress` is the normalized progress at which point `j` is reached. In distance timing, the sum of within-section distances normalizes point progress; gap distance is never added. In recorded timing, `(timestampMs - startedAtMs) / durationMs` normalizes point progress.

`sampleReplay(timeline, progress)`:

- Rejects `NaN`, `Infinity`, and `-Infinity` with `RangeError('progress must be a finite number')`, matching Task 5A's `seek`.
- Clamps every other finite value to `[0, 1]`.
- Always returns the exact first point at `0` and the exact last point at `1`, overriding all boundary rules.
- `activeSectionIndex` is the section being traversed. In recorded timing it is the last section whose `startProgress <= progress`; while a recorded gap is held it is the preceding section. In distance timing it is the section containing the progress, and at an exact section boundary it is the immediate next section, including a zero-length one.
- `activePointIndex` is the earlier point of the edge currently being interpolated. While a section's last point is held it is that last index. At `0` it is `0`; at `1` it is the last index of the last section.
- `completedSectionCount` counts sections whose final point has been reached. It is `0` at progress `0`; inside a section and at an ordinary distance boundary it equals `activeSectionIndex`; while a recorded gap holds the preceding section it equals `activeSectionIndex + 1`; at progress `1` it is `sections.length`. A recorded zero-length singleton also counts as complete at the instant it is reached and while it is held.

Recommended Task 6 drawing contract:

1. Precompute one polyline per `timeline.sections[i].points` once; never connect section `i` to section `i + 1` and never sample a bridge position.
2. Draw sections `[0, completedSectionCount)` in full.
3. Draw the active section partially only when `activeSectionIndex >= completedSectionCount`; otherwise the completed set already includes it during a hold or at the end.
4. Use `activePointIndex` plus `position` for the partial edge and marker; do not rebuild the full trail per frame.
5. Treat `sourceDurationMs === null` as unknown. Do not derive or display an activity duration from the 30-second replay duration.

Zero-length edges and sections: duplicate adjacent points contribute zero distance and therefore equal `pointProgress` values. Sampling uses a binary search for the last point at or before the progress, so no division by zero, `NaN`, or `Infinity` occurs. A zero-length section has `startProgress === endProgress` and is visited only at that exact boundary (or as a forced endpoint); it is retained in `sections` for static geometry.

## Timing behavior

- `recorded` is used only when `ParsedTrack.timingMode === 'recorded'`, `startedAtMs` and `durationMs` are finite, `durationMs > 0`, every point timestamp is finite, timestamps strictly increase in source order, and every normalized timestamp lies in `[0, 1]`. Any failure falls back to distance timing and keeps `sourceDurationMs: null`; a source duration is never invented.
- `sourceDurationMs` is `track.durationMs` only for accepted recorded timing. It is `null` for distance timing and unknown timing. The replay `durationMs` is always exactly `30000`.
- Recorded gaps hold the preceding section's last position until the next section's `startProgress`, then jump to its first point. The marker never interpolates across the gap.
- Distance-mode boundaries are contiguous in progress. At the exact boundary the next section is selected, so the marker jumps to its first point; just before/after it stays in the previous/next section respectively, with no bridge.
- Within a section, interpolation is linear in recorded time or in distance and uses the shortest longitude delta across the antimeridian. `179 -> -179` has a `+2`-degree short path and a midpoint longitude of `180`; the reverse crossing yields `-180`.

## Algorithm and complexity

Preprocessing (`prepareReplay`), where `P` is the total point count and `S` the section count:

1. Split each source segment through the accepted `splitTrack`; preserve source order and provenance. `O(P)`.
2. Compute one haversine distance per adjacent point inside each section, excluding all gap distance. `O(P)`.
3. Normalize point/section progress from recorded time or cumulative within-section distance. `O(P)`.
4. Freeze the derived timeline structures once. `O(P + S)` memory, with original points referenced rather than copied.

Sampling (`sampleReplay`):

1. Binary search section start/end boundaries: `O(log S)`.
2. Binary search point progress inside the selected section: `O(log K)`, `K` points in that section.
3. One interpolation and one frame allocation: `O(1)`.
4. The timeline and trail arrays are never copied, rebuilt, or mutated per frame.

Earth radius is the mean `6371008.8` m and distance uses the haversine formula with a normalized shortest longitude delta. The radius cancels in normalized progress; it is used for the reported `totalDistanceMeters`.

## Failing-then-passing evidence

The replay tests were written before `replay.ts` existed and run against the missing module:

| Step                  | Command                                      | Result                                                                                         |
| --------------------- | -------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| RED                   | `pnpm --filter @runmon/geo-engine test`      | Failed to resolve `./replay`; 0 replay tests, 11 segment tests                                 |
| GREEN (initial)       | `pnpm --filter @runmon/geo-engine test`      | 43 tests passed (32 replay + 11 segment)                                                       |
| GREEN (final)         | `pnpm --filter @runmon/geo-engine test`      | 48 tests passed (37 replay + 11 segment)                                                       |
| Typecheck             | `pnpm --filter @runmon/geo-engine typecheck` | Passed                                                                                         |
| Formatting (changed)  | `pnpm exec prettier --check <changed files>` | Passed                                                                                         |
| Full repository check | `pnpm check`                                 | Passed: Prettier, ESLint, recursive typecheck, 82 client + 48 geo + 77 parser tests, Web build |

All commands use Node `24.23.0` and pnpm `11.9.0` from `/tmp/runmon-toolchain`. The final full-check output is captured in the delivery handoff below.

## Boundary evidence covered by permanent tests

| Requirement                  | Evidence                                                                                                                         |
| ---------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| Recorded timing              | Uneven timestamps interpolate by recorded time, not point count; `sourceDurationMs` retained.                                    |
| Distance timing              | Timestamp-less points normalize by within-section distance; equal-length sections boundary at `0.5`.                             |
| Strict first/last endpoints  | `0` returns the exact first source point and `1` the exact last source point with their indices, including a trailing singleton. |
| Source-segment discontinuity | Sections stay separate; recorded crossing holds the previous point then jumps; distance crossing selects the next section.       |
| Long recorded gap            | `splitTrack` sections drive a held position and a jump at the next `startProgress`.                                              |
| Exact section boundary       | Distance mode selects the immediate next section at `endProgress`; zero-length next sections are covered.                        |
| Duplicate/zero-length edges  | Equal point progress, bounded indices, finite positions over a 101-step sweep, no divide-by-zero.                                |
| Antimeridian `179 -> -179`   | Short-path midpoint `                                                                                                            | longitude | = 180`; reverse crossing `-180`; distance remains about 222 km. |
| Unknown source duration      | Distance and unusable-recorded-metadata tracks report `sourceDurationMs: null` and distance timing.                              |
| Progress handling            | Finite values clamp to both endpoints; `NaN`/`±Infinity` throw the Task 5A `RangeError`.                                         |
| Bounded frame metadata       | Multi-hundred-step sweeps over discontinuity, duplicate, and antimeridian tracks keep section/point indices in range.            |
| Immutability and reuse       | Frozen derived structures; original point references preserved; sampling does not replace or mutate the timeline.                |

## Out of scope and remaining checks

- No App/map/React/Task 5A clock/Task 6 wiring, no worker transport, no persistence, and no device performance claim.
- The 30-second duration, 300-second split threshold, and timing rules follow the approved design defaults and remain subject to controller review.
- Physical-device frame pacing, MapLibre source updates, scrub-to-render latency, and 100,000-point device stress remain Task 6/Task 7 acceptance work.
- CI status is recorded on the PR after push; local `pnpm check` is not a substitute for required remote checks.

## Delivery

- Branch: `stupidniao/runmon-task-5b-geometry`
- Prerequisite merge commits: `d304e75` (Task 3 delivery) and `90da2b3` (Task 2 delivery)
- Implementation commit: `5427a8a` (`feat: add deterministic replay geometry and sampling`)
- PR: <https://github.com/stupidniao/run-mon/pull/7>
- Local final check on the merged tree: `pnpm check` passed with Prettier, ESLint, recursive typecheck, 82 client tests, 48 geo-engine tests, 77 parser tests, and the production Web build. Remote CI status is recorded on the PR after push.
