# Task 3 report — portable GPX parsing and continuous-track validation

- Status: implementation and local checks complete; controller review, CI, and merge pending.
- Worker branch: `stupidniao/runmon-task-3-gpx`
- Baseline: `1f2f82c` (task branch created by Orca from the orchestration baseline)
- Implementation commit: `e982578dd65168a60f68411f78686e9ecec00c1f`
- PR: <https://github.com/stupidniao/run-mon/pull/6> (base `main`, open)
- Toolchain: Node `24.23.0`, pnpm `11.9.0` (pinned toolchain at `/tmp/runmon-toolchain/node-v24.23.0-darwin-arm64/bin`)
- Parser version: `fast-xml-parser` `5.12.1`, `parserVersion: 1` in the domain contract.

## Delivered scope

- `@runmon/core` exposes `TrackPoint`, `TrackSegment`, and `ParsedTrack` exactly as specified in the task brief.
- `@runmon/activity-engine` exposes `parseGpx(bytes: Uint8Array): ParsedTrack`, plus the tested limits `MAX_GPX_BYTES` and `MAX_TRACK_POINTS`.
- `@runmon/geo-engine` exposes `splitTrack(segments)` and `MAX_CONTINUOUS_GAP_MS`.
- Source track segments remain the original ordered `trk/trkseg/trkpt` extraction. `splitTrack` derives separate continuous sections without joining tracks or source segments, and does not mutate its input.
- Small synthetic fixtures and a deterministic generator were added under `fixtures/gpx/` and `scripts/generate-fixtures.ts`.

This change does not wire import UI, file selection, workers, persistence, replay geometry, maps, native code, storage, or CI. There is no new app entry point; downstream tasks still own those integrations.

## Parser dependency evaluation

`fast-xml-parser` was evaluated from the current npm registry and upstream documentation on 2026-12-08:

- Registry `latest` is `5.12.1`, published `2026-11-13T09:55:51.043Z`, MIT licensed, with provenance attestations on the registry entry: <https://www.npmjs.com/package/fast-xml-parser>.
- Upstream repository: <https://github.com/NaturalIntelligence/fast-xml-parser>.
- Parser options and entity behavior: <https://github.com/NaturalIntelligence/fast-xml-parser/blob/master/docs/v4%2C%20v5/2.XMLparseOptions.md> and <https://github.com/NaturalIntelligence/fast-xml-parser/blob/master/docs/v4%2C%20v5/5.Entities.md>.
- Validator behavior and options: <https://github.com/NaturalIntelligence/fast-xml-parser/blob/master/docs/v4%2C%20v5/4.XMLValidator.md>.
- The package is pure JavaScript and runs under Node without a browser DOM or native addon. Its declared runtime dependencies are `strnum`, `is-unsafe`, `xml-naming`, `fast-xml-builder`, `@nodable/entities`, and `path-expression-matcher`; the release is pinned exactly in the workspace lockfile.

Selected configuration and compensating checks:

- `processEntities: false`; `preserveOrder: true`; `parseTagValue: false`; `parseAttributeValue: false`; attributes retained with `ignoreAttributes: false`.
- DOCTYPE and entity declarations are rejected by a pre-parse scanner before the validator runs, case-insensitively. Unknown named entities are rejected; only `amp`, `lt`, `gt`, `quot`, `apos`, and valid numeric character references are accepted, and they are decoded after parsing.
- The upstream validator is strict about tag structure but, as observed in evaluation, accepts multiple root elements and trailing character data after the root. A document-envelope scan enforces exactly one root element and rejects content outside it, so malformed documents do not produce a partial tree.
- Comments, CDATA, and processing instructions are skipped by the security scan rather than treated as markup. CDATA is only accepted inside the root element.
- The parser never uses the host timezone: timestamp normalization is manual UTC arithmetic from the ISO components and explicit offset. Timezone-less timestamps are unknown (`null`).

## Enforced limits and semantics

| Rule          | Implemented behavior                                                                                                                                                                                                                                                                                                                                                       |
| ------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Raw size      | Reject when `bytes.byteLength > 20 * 1024 * 1024`, before any decode. Exactly `20 MiB` is accepted.                                                                                                                                                                                                                                                                        |
| Point count   | Reject while extracting when point count exceeds `100000`. Exactly `100000` is accepted. Only real `gpx/trk/trkseg/trkpt` points count; extension elements are ignored.                                                                                                                                                                                                    |
| Coordinates   | `lat`/`lon` must be present, finite, decimal numeric text, within `[-90, 90]` and `[-180, 180]`. Zero is valid; malformed text such as `1.2.3`, `1e2`, `NaN`, `Infinity`, and empty values is rejected. Antimeridian coordinates are accepted.                                                                                                                             |
| Structure     | GPX 1.0 and 1.1, default and prefixed namespaces, multiple tracks/segments in source order. Route/waypoint-only files are unsupported. Malformed XML, multiple roots, trailing content, invalid UTF-8, DOCTYPE/entity declarations, and unknown entities are rejected.                                                                                                     |
| Gap splitting | A new section starts only when two adjacent points both have valid timestamps and the difference is `> 300000` ms. Exactly `300000` ms stays continuous. Null or non-increasing timestamps never split. Source segments are never joined, even across continuous timestamps.                                                                                               |
| Replayability | After splitting, at least one section must contain two distinct positions. Duplicate positions are preserved, but a single point, an empty track, or an all-stationary track is rejected with `没有可回放的连续轨迹段`. Two distinct points `301000` ms apart therefore reject with that exact message.                                                                    |
| Timing        | `recorded` only when every point has a valid timestamp and timestamps strictly increase across the whole file in source order; `durationMs` is last minus first. Any missing, invalid, or non-increasing timestamp selects global `distance` and `durationMs: null` while keeping valid geometry. `startedAtMs` is the first point timestamp when valid, otherwise `null`. |

## Synthetic fixtures and generation

Committed fixtures are tiny and synthetic; no real, private, or third-party GPX is included. `fixtures/gpx/README.md` lists each case and its purpose. Larger cases are generated rather than committed:

```sh
pnpm generate:fixtures --points 10000 --seed 42 --out fixtures/gpx/generated/synthetic-10000.gpx
```

The script uses a seeded linear congruential generator, a bounded synthetic random walk near Shanghai, strictly increasing UTC timestamps, and caps points at the parser limit. `fixtures/gpx/generated/` is gitignored. Tests generate the 20 MiB, 100,000-point, and 100,001-point cases in memory so no huge fixture enters the repository.

## Failing-then-passing evidence

Before implementation, the tests were run against stubs that threw `not implemented`:

```text
pnpm --filter @runmon/geo-engine test
Test Files  1 failed (1)
Tests  11 failed (11)
Error: splitTrack is not implemented yet

pnpm --filter @runmon/activity-engine test
Test Files  1 failed (1)
Tests  51 failed (51)
Received: "parseGpx is not implemented yet"
```

After implementing `splitTrack` and `parseGpx`, both suites pass:

```text
pnpm --filter @runmon/geo-engine test
Test Files  1 passed (1)
Tests  11 passed (11)
Duration  78ms

pnpm --filter @runmon/activity-engine test
Test Files  1 passed (1)
Tests  53 passed (53)
Duration  1.40s
```

`pnpm check` also passes under the pinned toolchain: Prettier, ESLint, recursive strict TypeScript, all workspace unit tests (client 3, geo-engine 11, activity-engine 53), and the production Web build.

## Known limitations and pending work

- No import UI, file picker, Web Worker, persistence, or Android integration is enabled here; those remain with Tasks 4/6 and the controller-led integration.
- `parserVersion` is fixed at `1`; future contract changes must bump it.
- Empty source `trkseg` elements are preserved as empty segments in `ParsedTrack`, while `splitTrack` omits empty derived sections.
- The 20 MiB and 100,000-point limits were checked in Node; Android device performance and the 100,000-point import stress case remain pending for Task 7/device acceptance.
- Physical-device, CI, and controller review gates are not claimed as passed by this report. The final PR head SHA and CI run status are reported through the Orca dispatch and the PR checks page.
