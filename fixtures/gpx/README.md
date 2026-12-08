# Synthetic GPX fixtures

Every file here is small, generated content owned by this repository. No real,
private, or third-party track is stored. The fixtures exercise the parser and
continuous-section rules described in the task 3 contract; they are not
production data and must not be replaced with private GPS exports.

| File                                | Purpose                                                                       |
| ----------------------------------- | ----------------------------------------------------------------------------- |
| `valid-recorded.gpx`                | GPX 1.1 default namespace, metadata name, recorded timestamps.                |
| `valid-prefixed-v10.gpx`            | GPX 1.0 with a `gpx:` prefix and explicit `+08:00` offsets.                   |
| `valid-multisegment.gpx`            | Two tracks and three segments that stay separate in source order.             |
| `valid-distance-unknown-time.gpx`   | Timezone-less timestamps become unknown, so timing falls back to distance.    |
| `valid-namespace-free-legacy.gpx`   | Namespace-free legacy compatibility mode: unqualified GPX elements are read. |
| `reject-foreign-namespace.gpx`      | A default-namespace root bound to an unrelated URI, which is rejected.        |
| `reject-gap-301s.gpx`               | Two distinct points 301 seconds apart, with no replayable section.            |
| `reject-route-only.gpx`             | Route-only input, which is unsupported.                                       |
| `reject-stationary.gpx`             | Repeated positions with no positive distance, which is rejected.              |

The committed fixtures are intentionally tiny. Larger deterministic scenarios
are generated on demand instead of being committed:

```sh
pnpm generate:fixtures --points 10000 --seed 42 --out fixtures/gpx/generated/synthetic-10000.gpx
```

`scripts/generate-fixtures.ts` uses a seeded random walk, emits GPX 1.1 with
strictly increasing UTC timestamps, and caps output at the parser's 100,000
point limit. Generated files under `fixtures/gpx/generated/` are ignored by Git.

Parser constants for tests and callers are exported from
`@runmon/activity-engine`:

- `MAX_GPX_BYTES = 20 * 1024 * 1024` raw bytes, checked before decoding.
- `MAX_TRACK_POINTS = 100000` points, checked while extracting track points.

The parser is `fast-xml-parser` `5.12.1` (MIT). Entity processing is disabled,
DOCTYPE/entity declarations and unknown entity references are rejected before
parsing, and the parser's strict XML validator plus an exact single-root check
reject malformed documents rather than returning a partial tree. Element names
are resolved with in-scope `xmlns` bindings: only the GPX 1.0/1.1 namespace URIs
count as GPX, unqualified `lat`/`lon` attributes are required, and foreign
namespaces are ignored as extensions. A root element in no namespace keeps
namespace-free legacy GPX working as a documented compatibility mode; explicitly
foreign or unbound root namespaces are rejected. XML 1.0 character ranges are
enforced for literal and numeric-reference characters, and CDATA text stays
literal while ordinary text is entity-decoded once. Replayability compares
geographic positions (including `+/-180` longitude spellings and pole
longitudes) rather than coordinate spelling. See
`docs/execution/task-3-report.md` for the dependency evidence and full test
results.
