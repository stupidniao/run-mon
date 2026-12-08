# Task 3 report — portable GPX parsing and continuous-track validation

- Status: controller review fixes implemented; local checks green; refreshed-head CI and controller re-review pending.
- Worker branch: `stupidniao/runmon-task-3-gpx`
- Baseline: `1f2f82c` (task branch created by Orca from the orchestration baseline)
- Initial implementation commit: `e982578dd65168a60f68411f78686e9ecec00c1f`
- Review-fix commit: `af70ffe8ce8dc75acad6bd7fbb62dc87de3ed330`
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

## Controller review follow-up (2026-12-08)

Controller review of PR #6 head `5f2107ee` requested four P2 corrections. All four are fixed in review-fix commit `af70ffe8`, with focused permanent regressions added to `packages/activity-engine/src/gpx.test.ts`.

1. **Namespace identity is now resolved per element.** The parser maintains in-scope `xmlns` bindings, applies default-namespace inheritance and rebinding at the element that declares it, and treats only the GPX 1.0 URI (`http://www.topografix.com/GPX/1/0`) and GPX 1.1 URI (`http://www.topografix.com/GPX/1/1`) as GPX. Foreign or unbound root namespaces are rejected. Foreign elements are ignored where GPX structure is matched, so foreign `trk`/`trkseg`/`trkpt`/`time` names no longer leak into parsing. Coordinate attributes must be genuinely unqualified: `e:lat` does not satisfy `lat`, and unqualified attributes never inherit an element default namespace. A root element in no namespace remains accepted only as a documented namespace-free legacy compatibility mode; arbitrary explicitly foreign namespaces do not use that path.
2. **Replayability now compares geographic positions.** Adjacent points count as stationary when they have the same latitude and either the same longitude, longitudes differing by `360` degrees (`+180`/`-180`), or the same pole latitude (`+/-90`). This rejects equivalent stationary spellings after gap splitting while keeping real antimeridian movement and arbitrarily small non-zero movement. No distance epsilon was introduced, and source coordinates/source points are unchanged.
3. **XML 1.0 character ranges are enforced.** Literal characters and numeric character references must match the XML 1.0 `Char` production: tab, LF, CR, `U+0020-U+D7FF`, `U+E000-U+FFFD`, and `U+10000-U+10FFFF`. This rejects NUL, `&#1;`, FFFE/FFFF, lone surrogates, and other forbidden controls while preserving legitimate control references and astral characters. Declaration/entity prohibitions and the byte/point limits remain.
4. **CDATA text is no longer double-interpreted.** The parser now preserves CDATA nodes with `cdataPropName`, decodes only ordinary XML text once, and keeps entity-looking CDATA content literal. Mixed ordinary-text/CDATA ordering is preserved, and markup-looking CDATA remains inert text.

Red evidence at old head `5f2107ee`: the controller's exact regression file (`src/controller-review.test.ts`) failed all 7 assertions, covering foreign root, foreign `lat`, foreign `time`, `+/-180` stationary geometry, `&#1;`, raw NUL, and CDATA `A &amp; B`. The expanded permanent suite also showed 16 failures against the old parser. Green evidence after the fix: the exact controller file passes 7/7, the permanent activity-engine suite passes 77/77, geo-engine passes 11/11, and `pnpm check` passes under the pinned toolchain.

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

| Rule          | Implemented behavior                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Raw size      | Reject when `bytes.byteLength > 20 * 1024 * 1024`, before any decode. Exactly `20 MiB` is accepted.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| Point count   | Reject while extracting when point count exceeds `100000`. Exactly `100000` is accepted. Only real `gpx/trk/trkseg/trkpt` points count; extension elements are ignored.                                                                                                                                                                                                                                                                                                                                                                                                               |
| Coordinates   | `lat`/`lon` must be present as genuinely unqualified attributes, finite, decimal numeric text, within `[-90, 90]` and `[-180, 180]`. Zero is valid; malformed text such as `1.2.3`, `1e2`, `NaN`, `Infinity`, and empty values is rejected. Antimeridian coordinates are accepted. Prefixed attributes such as `e:lat` never satisfy `lat`.                                                                                                                                                                                                                                           |
| Structure     | GPX 1.0 and 1.1, default and prefixed namespaces, multiple tracks/segments in source order. Element names are resolved with in-scope `xmlns` bindings; only the two GPX namespace URIs count as GPX, foreign elements are ignored, and foreign/unbound roots are rejected. A root in no namespace is accepted only as the documented namespace-free legacy compatibility mode. Route/waypoint-only files are unsupported. Malformed XML, multiple roots, trailing content, invalid UTF-8, illegal XML 1.0 characters, DOCTYPE/entity declarations, and unknown entities are rejected. |
| XML text      | XML 1.0 `Char` ranges are enforced for literal and numeric-reference characters. Comments/CDATA are skipped by entity scanning; normal text is decoded once, while CDATA stays literal and mixed text/CDATA ordering is preserved.                                                                                                                                                                                                                                                                                                                                                    |
| Gap splitting | A new section starts only when two adjacent points both have valid timestamps and the difference is `> 300000` ms. Exactly `300000` ms stays continuous. Null or non-increasing timestamps never split. Source segments are never joined, even across continuous timestamps.                                                                                                                                                                                                                                                                                                          |
| Replayability | After splitting, at least one section must contain positive geometry. Adjacent equivalent positions (`+180`/`-180` longitudes, or any longitude at the same `+/-90` pole) count as stationary; real antimeridian movement and tiny non-zero movement remain replayable. Duplicate positions are preserved, but a single point, an empty track, or an all-stationary track is rejected with `没有可回放的连续轨迹段`. Two distinct points `301000` ms apart therefore reject with that exact message.                                                                                  |
| Timing        | `recorded` only when every point has a valid timestamp and timestamps strictly increase across the whole file in source order; `durationMs` is last minus first. Any missing, invalid, or non-increasing timestamp selects global `distance` and `durationMs: null` while keeping valid geometry. `startedAtMs` is the first point timestamp when valid, otherwise `null`.                                                                                                                                                                                                            |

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

After implementing `splitTrack` and `parseGpx`, both suites passed. Controller review at head `5f2107ee` then reproduced four P2 areas across seven assertions:

```text
pnpm --filter @runmon/activity-engine exec vitest run src/controller-review.test.ts --reporter=dot
Test Files  1 failed (1)
Tests  7 failed (7)
```

The expanded permanent suite also showed 16 failures against the old parser before the review fixes. After review-fix commit `af70ffe8`, the exact controller regression file passes 7/7, and the committed suites pass:

```text
pnpm --filter @runmon/geo-engine test
Test Files  1 passed (1)
Tests  11 passed (11)

pnpm --filter @runmon/activity-engine test
Test Files  1 passed (1)
Tests  77 passed (77)
```

`pnpm check` also passes under the pinned toolchain: Prettier, ESLint, recursive strict TypeScript, all workspace unit tests (client 3, geo-engine 11, activity-engine 77), and the production Web build.

## Known limitations and pending work

- No import UI, file picker, Web Worker, persistence, or Android integration is enabled here; those remain with Tasks 4/6 and the controller-led integration.
- `parserVersion` remains `1` as required by the task contract; no persisted parser output exists yet. Future contract changes must bump it.
- Namespace-free legacy GPX is intentionally accepted as a compatibility mode when the root element is in no namespace. No full XSD validation is performed.
- Empty source `trkseg` elements are preserved as empty segments in `ParsedTrack`, while `splitTrack` omits empty derived sections.
- The 20 MiB and 100,000-point limits were checked in Node; Android device performance and the 100,000-point import stress case remain pending for Task 7/device acceptance.
- Physical-device, CI, and controller review gates are not claimed as passed by this report. The final PR head SHA and CI run status are reported through the Orca dispatch and the PR checks page.
