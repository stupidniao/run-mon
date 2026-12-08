import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { generateSyntheticGpx } from '../../../scripts/generate-fixtures';
import { MAX_GPX_BYTES, MAX_TRACK_POINTS, parseGpx } from './gpx';

const UTC_2026 = Date.UTC(2026, 0, 1);
const GPX_NAMESPACE = 'http://www.topografix.com/GPX/1/1';

function encode(xml: string): Uint8Array {
  return new TextEncoder().encode(xml);
}

function gpx(inner: string): string {
  return `<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="RunMon tests" xmlns="${GPX_NAMESPACE}">\n${inner}\n</gpx>`;
}

function trkSeg(points: string): string {
  return `<trk><trkseg>${points}</trkseg></trk>`;
}

function trkPt(latitude: string, longitude: string, time?: string): string {
  const timeElement = time === undefined ? '' : `<time>${time}</time>`;
  return `<trkpt lat="${latitude}" lon="${longitude}">${timeElement}</trkpt>`;
}

function readFixture(name: string): Uint8Array {
  return new Uint8Array(readFileSync(new URL(`../../../fixtures/gpx/${name}`, import.meta.url)));
}

function expectNoReplayableSection(xml: string): void {
  expect(() => parseGpx(encode(xml))).toThrow('没有可回放的连续轨迹段');
}

describe('parseGpx track structure', () => {
  it('parses a GPX 1.1 default-namespace fixture with metadata and recorded time', () => {
    const track = parseGpx(readFixture('valid-recorded.gpx'));

    expect(track).toEqual({
      name: 'Synthetic Recorded Run',
      segments: [
        [
          { latitude: 31.2304, longitude: 121.4737, timestampMs: UTC_2026 },
          { latitude: 31.231, longitude: 121.4742, timestampMs: UTC_2026 + 10_500 },
          { latitude: 31.2316, longitude: 121.4748, timestampMs: UTC_2026 + 21_000 },
        ],
      ],
      timingMode: 'recorded',
      startedAtMs: UTC_2026,
      durationMs: 21_000,
      parserVersion: 1,
    });
  });

  it('parses a prefixed GPX 1.0 fixture and normalizes its explicit offset', () => {
    const track = parseGpx(readFixture('valid-prefixed-v10.gpx'));

    expect(track.name).toBe('Synthetic Prefixed 1.0');
    expect(track.segments).toHaveLength(1);
    expect(track.segments[0]?.map((point) => point.timestampMs)).toEqual([
      UTC_2026,
      UTC_2026 + 5_000,
    ]);
    expect(track.timingMode).toBe('recorded');
    expect(track.startedAtMs).toBe(UTC_2026);
    expect(track.durationMs).toBe(5_000);
  });

  it('keeps multiple tracks and segments in source order without joining boundaries', () => {
    const track = parseGpx(readFixture('valid-multisegment.gpx'));

    expect(track.name).toBe('Synthetic Multi Segment');
    expect(track.segments.map((segment) => segment.length)).toEqual([2, 2, 1]);
    expect(track.segments[0]?.map((point) => point.timestampMs)).toEqual([
      UTC_2026,
      UTC_2026 + 1_000,
    ]);
    expect(track.segments[1]?.map((point) => point.timestampMs)).toEqual([
      UTC_2026 + 2_000,
      UTC_2026 + 3_000,
    ]);
    expect(track.segments[2]?.map((point) => point.timestampMs)).toEqual([UTC_2026 + 4_000]);
    expect(track.timingMode).toBe('recorded');
    expect(track.durationMs).toBe(4_000);
  });

  it('ignores extension elements whose names resemble track elements', () => {
    const xml = gpx(
      `<trk><trkseg>${trkPt('1', '2')}${trkPt('1.001', '2.001')}</trkseg></trk>` +
        `<extensions xmlns:x="urn:runmon:test">` +
        `<trkpt lat="50" lon="50"/>` +
        `<x:trkseg><x:trkpt lat="60" lon="60"/></x:trkseg>` +
        `<track><trkpt lat="70" lon="70"/></track>` +
        `<x:time>not-a-timestamp</x:time>` +
        `</extensions>`,
    );

    const track = parseGpx(encode(xml));

    expect(track.segments).toHaveLength(1);
    expect(track.segments[0]).toEqual([
      { latitude: 1, longitude: 2, timestampMs: null },
      { latitude: 1.001, longitude: 2.001, timestampMs: null },
    ]);
  });

  it('preserves empty source segments between non-empty ones', () => {
    const xml = gpx(
      `<trk><trkseg/><trkseg>${trkPt('0', '0')}${trkPt('0', '0.001')}</trkseg></trk>`,
    );

    const track = parseGpx(encode(xml));

    expect(track.segments.map((segment) => segment.length)).toEqual([0, 2]);
  });

  it('prefers metadata name, then GPX 1.0 root name, then the first track name', () => {
    const metadataName = parseGpx(
      encode(
        gpx(
          `<metadata><name>Metadata Name</name></metadata>` +
            trkSeg(`${trkPt('0', '0')}${trkPt('0', '0.001')}`),
        ),
      ),
    );
    expect(metadataName.name).toBe('Metadata Name');

    const rootName = parseGpx(
      encode(
        `<?xml version="1.0"?><gpx version="1.0" xmlns="${GPX_NAMESPACE}"><name>Root Name</name>${trkSeg(
          `${trkPt('0', '0')}${trkPt('0', '0.001')}`,
        )}</gpx>`,
      ),
    );
    expect(rootName.name).toBe('Root Name');

    const trackName = parseGpx(
      encode(
        `<gpx version="1.1" xmlns="${GPX_NAMESPACE}"><trk><name>Track Name</name><trkseg>${trkPt(
          '0',
          '0',
        )}${trkPt('0', '0.001')}</trkseg></trk></gpx>`,
      ),
    );
    expect(trackName.name).toBe('Track Name');

    const unnamed = parseGpx(encode(gpx(trkSeg(`${trkPt('0', '0')}${trkPt('0', '0.001')}`))));
    expect(unnamed.name).toBeNull();
  });

  it('falls back to the track name when the metadata name is empty', () => {
    const xml = gpx(
      `<metadata><name>   </name></metadata>` +
        `<trk><name>Track Name</name><trkseg>${trkPt('0', '0')}${trkPt('0', '0.001')}</trkseg></trk>`,
    );

    expect(parseGpx(encode(xml)).name).toBe('Track Name');
  });

  it('keeps source text inert and decodes predefined and numeric entities', () => {
    const xml = gpx(
      `<trk><name>&lt;script&gt;A &amp; B &quot;C&quot; &#65;&#x42;</name>` +
        `<trkseg>${trkPt('0', '0')}${trkPt('0', '0.001')}</trkseg></trk>`,
    );

    expect(parseGpx(encode(xml)).name).toBe('<script>A & B "C" AB');
  });

  it('accepts comments and CDATA without treating them as markup', () => {
    const xml = gpx(
      `<!-- <!DOCTYPE ignored-in-comment> -->` +
        `<trk><name><![CDATA[A < B]]></name><trkseg>${trkPt(
          '0',
          '0',
        )}${trkPt('0', '0.001')}</trkseg></trk>`,
    );

    expect(parseGpx(encode(xml)).name).toBe('A < B');
  });

  it('parses deterministic output from the synthetic fixture generator', () => {
    const first = generateSyntheticGpx({ points: 1_000, seed: 42 });
    const second = generateSyntheticGpx({ points: 1_000, seed: 42 });

    expect(first).toBe(second);

    const track = parseGpx(encode(first));
    expect(track.segments[0]).toHaveLength(1_000);
    expect(track.timingMode).toBe('recorded');
    expect(track.durationMs).toBe(999 * 5_000);
  });

  it('is deterministic across repeated execution and returns fresh objects', () => {
    const bytes = readFixture('valid-recorded.gpx');

    const first = parseGpx(bytes);
    const second = parseGpx(bytes);

    expect(first).toEqual(second);
    expect(first.segments[0]).not.toBe(second.segments[0]);
    expect(first.segments[0]?.[0]).not.toBe(second.segments[0]?.[0]);
  });
});

describe('parseGpx namespace identity', () => {
  it('accepts namespace-free legacy GPX only as a documented compatibility mode', () => {
    const track = parseGpx(readFixture('valid-namespace-free-legacy.gpx'));

    expect(track.name).toBe('Synthetic Namespace-Free Legacy');
    expect(track.segments[0]).toHaveLength(2);
    expect(track.timingMode).toBe('recorded');
    expect(track.durationMs).toBe(5_000);
  });

  it('rejects default and prefixed foreign-namespace roots', () => {
    expect(() => parseGpx(readFixture('reject-foreign-namespace.gpx'))).toThrow(/命名空间/);

    const prefixed = `<x:gpx xmlns:x="urn:unrelated"><x:trk><x:trkseg>${trkPt(
      '0',
      '0',
    )}${trkPt('0', '0.001')}</x:trkseg></x:trk></x:gpx>`;

    expect(() => parseGpx(encode(prefixed))).toThrow(/命名空间/);
  });

  it('rejects an unbound namespace prefix', () => {
    const unboundRoot = `<x:gpx><x:trk><x:trkseg>${trkPt('0', '0')}${trkPt(
      '0',
      '0.001',
    )}</x:trkseg></x:trk></x:gpx>`;

    expect(() => parseGpx(encode(unboundRoot))).toThrow(/命名空间/);
  });

  it('ignores foreign-namespaced tracks, segments, and points', () => {
    const xml =
      `<gpx version="1.1" xmlns="${GPX_NAMESPACE}" xmlns:x="urn:extension">` +
      `<x:trk><x:trkseg><x:trkpt lat="10" lon="10"/></x:trkseg></x:trk>` +
      `<trk>` +
      `<trkseg>${trkPt('0', '0')}${trkPt('0', '0.001')}</trkseg>` +
      `<trkseg xmlns="urn:extension"><trkpt lat="20" lon="20"/></trkseg>` +
      `</trk>` +
      `</gpx>`;

    const track = parseGpx(encode(xml));

    expect(track.segments).toHaveLength(1);
    expect(track.segments[0]).toHaveLength(2);
    expect(track.segments[0]?.[0]).toEqual({ latitude: 0, longitude: 0, timestampMs: null });
  });

  it('does not let a foreign-prefixed latitude satisfy the unqualified lat attribute', () => {
    const xml =
      `<gpx version="1.1" xmlns="${GPX_NAMESPACE}" xmlns:e="urn:extension"><trk><trkseg>` +
      `<trkpt e:lat="0" lon="0"/><trkpt e:lat="0" lon="0.001"/>` +
      `</trkseg></trk></gpx>`;

    expect(() => parseGpx(encode(xml))).toThrow(/纬度/);
  });

  it('ignores a foreign-namespaced time before the actual GPX time', () => {
    const xml =
      `<gpx version="1.1" xmlns="${GPX_NAMESPACE}" xmlns:e="urn:extension"><trk><trkseg>` +
      `<trkpt lat="0" lon="0"><e:time>invalid extension value</e:time><time>2026-01-01T00:00:00Z</time></trkpt>` +
      `<trkpt lat="0" lon="0.001"><time>2026-01-01T00:00:01Z</time></trkpt>` +
      `</trkseg></trk></gpx>`;

    expect(parseGpx(encode(xml)).timingMode).toBe('recorded');
  });

  it('accepts prefixed GPX elements under a default-namespace root', () => {
    const xml =
      `<gpx version="1.1" xmlns="${GPX_NAMESPACE}" xmlns:g="${GPX_NAMESPACE}">` +
      `<g:trk><g:trkseg>${trkPt('0', '0')}${trkPt('0', '0.001')}</g:trkseg></g:trk>` +
      `</gpx>`;

    expect(parseGpx(encode(xml)).segments[0]).toHaveLength(2);
  });

  it('respects prefix rebinding below the root', () => {
    const xml =
      `<gpx version="1.1" xmlns="${GPX_NAMESPACE}" xmlns:p="${GPX_NAMESPACE}">` +
      `<p:trk xmlns:p="urn:extension"><p:trkseg><p:trkpt lat="10" lon="10"/></p:trkseg></p:trk>` +
      `<trk><trkseg>${trkPt('0', '0')}${trkPt('0', '0.001')}</trkseg></trk>` +
      `</gpx>`;

    const track = parseGpx(encode(xml));

    expect(track.segments).toHaveLength(1);
    expect(track.segments[0]).toHaveLength(2);
  });
});

describe('parseGpx coordinate validation', () => {
  it('accepts zero coordinates, coordinate boundaries, and antimeridian geometry', () => {
    const zero = parseGpx(encode(gpx(trkSeg(`${trkPt('0', '0')}${trkPt('0', '0.001')}`))));
    expect(zero.segments[0]?.[0]).toEqual({ latitude: 0, longitude: 0, timestampMs: null });

    const boundary = parseGpx(encode(gpx(trkSeg(`${trkPt('90', '180')}${trkPt('-90', '-180')}`))));
    expect(boundary.segments[0]).toHaveLength(2);

    const antimeridian = parseGpx(
      encode(gpx(trkSeg(`${trkPt('0', '179.9999')}${trkPt('0', '-179.9999')}`))),
    );
    expect(antimeridian.segments[0]?.map((point) => point.longitude)).toEqual([
      179.9999, -179.9999,
    ]);
  });

  const invalidCoordinateCases: ReadonlyArray<
    readonly [label: string, attributes: string, message: RegExp]
  > = [
    ['a missing latitude', 'lon="0"', /纬度/],
    ['a missing longitude', 'lat="0"', /经度/],
    ['an empty latitude', 'lat="" lon="0"', /纬度/],
    ['a whitespace-only latitude', 'lat="   " lon="0"', /纬度/],
    ['an empty longitude', 'lat="0" lon=""', /经度/],
    ['a non-numeric latitude', 'lat="abc" lon="0"', /纬度/],
    ['a malformed decimal latitude', 'lat="1.2.3" lon="0"', /纬度/],
    ['an exponent latitude', 'lat="1e2" lon="0"', /纬度/],
    ['a hexadecimal longitude', 'lat="0" lon="0x10"', /经度/],
    ['a NaN latitude', 'lat="NaN" lon="0"', /纬度/],
    ['an infinite latitude', 'lat="Infinity" lon="0"', /纬度/],
    ['a latitude above 90', 'lat="90.0001" lon="0"', /纬度/],
    ['a latitude below -90', 'lat="-90.0001" lon="0"', /纬度/],
    ['a longitude above 180', 'lat="0" lon="180.0001"', /经度/],
    ['a longitude below -180', 'lat="0" lon="-180.0001"', /经度/],
    ['a sign-only latitude', 'lat="+" lon="0"', /纬度/],
    ['a period-only longitude', 'lat="0" lon="."', /经度/],
  ];

  it.each(invalidCoordinateCases)('rejects %s', (_label, attributes, message) => {
    const xml = gpx(trkSeg(`<trkpt ${attributes}/>${trkPt('0', '0.001')}`));

    expect(() => parseGpx(encode(xml))).toThrow(message);
  });

  it('preserves duplicate coordinates but rejects a track with no distinct positions', () => {
    const duplicate = parseGpx(
      encode(gpx(trkSeg(`${trkPt('5', '6')}${trkPt('5', '6')}${trkPt('5', '6.001')}`))),
    );
    expect(duplicate.segments[0]?.map((point) => [point.latitude, point.longitude])).toEqual([
      [5, 6],
      [5, 6],
      [5, 6.001],
    ]);

    expect(() => parseGpx(readFixture('reject-stationary.gpx'))).toThrow('没有可回放的连续轨迹段');
    expectNoReplayableSection(gpx(trkSeg(`${trkPt('1', '2')}${trkPt('1', '2')}`)));
  });

  it('rejects +/-180 and same-pole coordinates that denote one stationary position', () => {
    expectNoReplayableSection(gpx(trkSeg(`${trkPt('0', '180')}${trkPt('0', '-180')}`)));
    expectNoReplayableSection(gpx(trkSeg(`${trkPt('90', '0')}${trkPt('90', '120')}`)));
    expectNoReplayableSection(gpx(trkSeg(`${trkPt('-90', '10')}${trkPt('-90', '-140')}`)));
  });

  it('keeps real antimeridian and tiny movement replayable without a distance epsilon', () => {
    const antimeridian = parseGpx(
      encode(gpx(trkSeg(`${trkPt('0', '179.9999')}${trkPt('0', '-179.9999')}`))),
    );
    expect(antimeridian.segments[0]?.map((point) => point.longitude)).toEqual([
      179.9999, -179.9999,
    ]);

    const tiny = parseGpx(encode(gpx(trkSeg(`${trkPt('0', '0')}${trkPt('0', '0.000000001')}`))));
    expect(tiny.segments[0]?.map((point) => point.longitude)).toEqual([0, 0.000000001]);

    const equivalentThenRealMovement = parseGpx(
      encode(gpx(trkSeg(`${trkPt('0', '180')}${trkPt('0', '-180')}${trkPt('0', '-179.9')}`))),
    );
    expect(equivalentThenRealMovement.segments[0]).toHaveLength(3);
  });
});

describe('parseGpx XML 1.0 characters', () => {
  const nameDocument = (value: string): string =>
    gpx(
      `<trk><name>${value}</name><trkseg>${trkPt('0', '0')}${trkPt('0', '0.001')}</trkseg></trk>`,
    );

  const illegalCharacters: ReadonlyArray<readonly [label: string, value: string]> = [
    ['a numeric NUL', '&#0;'],
    ['a numeric 0x1', '&#1;'],
    ['a numeric FFFE', '&#xFFFE;'],
    ['a numeric FFFF', '&#xFFFF;'],
    ['a numeric surrogate', '&#xD800;'],
    ['a literal NUL', String.fromCharCode(0)],
    ['a literal 0x1', String.fromCharCode(1)],
    ['a literal FFFE', String.fromCharCode(0xfffe)],
    ['a literal FFFF', String.fromCharCode(0xffff)],
  ];

  it.each(illegalCharacters)('rejects %s', (_label, value) => {
    expect(() => parseGpx(encode(nameDocument(value)))).toThrow();
  });

  it('preserves legal tab, LF, CR, and astral characters', () => {
    const track = parseGpx(encode(nameDocument('A&#x9;B&#xA;C&#xD;D😀E&#x1F600;F')));

    expect(track.name).toBe('A\tB\nC\rD😀E😀F');
  });
});

describe('parseGpx CDATA text', () => {
  const nameDocument = (value: string): string =>
    gpx(
      `<trk><name>${value}</name><trkseg>${trkPt('0', '0')}${trkPt('0', '0.001')}</trkseg></trk>`,
    );

  it('preserves entity-looking text literally inside CDATA', () => {
    expect(parseGpx(encode(nameDocument('<![CDATA[A &amp; B]]>'))).name).toBe('A &amp; B');
    expect(parseGpx(encode(nameDocument('<![CDATA[A &unknown; B]]>'))).name).toBe('A &unknown; B');
  });

  it('decodes ordinary references exactly once', () => {
    expect(parseGpx(encode(nameDocument('&amp;amp;'))).name).toBe('&amp;');
  });

  it('decodes normal text once while preserving mixed text/CDATA ordering', () => {
    const track = parseGpx(encode(nameDocument('X &amp; Y<![CDATA[C &amp; D]]>Z &lt;W&gt;')));

    expect(track.name).toBe('X & YC &amp; DZ <W>');
  });

  it('keeps markup-looking CDATA inert', () => {
    const track = parseGpx(encode(nameDocument('<![CDATA[<script>alert(1)</script>]]>')));

    expect(track.name).toBe('<script>alert(1)</script>');
  });
});

describe('parseGpx timestamps and timing mode', () => {
  it('normalizes explicit UTC and positive offsets', () => {
    const track = parseGpx(
      encode(
        gpx(
          trkSeg(
            `${trkPt('0', '0', '2026-01-01T05:30:00+05:30')}${trkPt(
              '0',
              '0.001',
              '2026-01-01T00:00:10.250Z',
            )}`,
          ),
        ),
      ),
    );

    expect(track.timingMode).toBe('recorded');
    expect(track.startedAtMs).toBe(UTC_2026);
    expect(track.durationMs).toBe(10_250);
    expect(track.segments[0]?.[0]?.timestampMs).toBe(UTC_2026);
  });

  it('normalizes negative offsets and fractional seconds deterministically', () => {
    const track = parseGpx(
      encode(
        gpx(
          trkSeg(
            `${trkPt('0', '0', '2025-12-31T21:00:00.5000-03:00')}${trkPt(
              '0',
              '0.001',
              '2026-01-01T00:00:02.750Z',
            )}`,
          ),
        ),
      ),
    );

    expect(track.timingMode).toBe('recorded');
    expect(track.startedAtMs).toBe(UTC_2026 + 500);
    expect(track.durationMs).toBe(2_250);
  });

  it('treats timezone-less timestamps as unknown and selects distance timing', () => {
    const track = parseGpx(readFixture('valid-distance-unknown-time.gpx'));

    expect(track.segments[0]?.map((point) => point.timestampMs)).toEqual([null, null]);
    expect(track.timingMode).toBe('distance');
    expect(track.startedAtMs).toBeNull();
    expect(track.durationMs).toBeNull();
  });

  it('selects distance timing when any timestamp is missing or invalid', () => {
    const track = parseGpx(
      encode(
        gpx(
          trkSeg(
            `${trkPt('0', '0', '2026-01-01T00:00:00Z')}${trkPt(
              '0',
              '0.001',
            )}${trkPt('0', '0.002', 'not-a-time')}${trkPt('0', '0.003', '2026-01-01T00:00:03Z')}`,
          ),
        ),
      ),
    );

    expect(track.timingMode).toBe('distance');
    expect(track.startedAtMs).toBe(UTC_2026);
    expect(track.durationMs).toBeNull();
    expect(track.segments[0]?.map((point) => point.timestampMs)).toEqual([
      UTC_2026,
      null,
      null,
      UTC_2026 + 3_000,
    ]);
  });

  it('selects distance timing when timestamps are non-increasing', () => {
    const nonIncreasing = parseGpx(
      encode(
        gpx(
          trkSeg(
            `${trkPt('0', '0', '2026-01-01T00:00:02Z')}${trkPt(
              '0',
              '0.001',
              '2026-01-01T00:00:01Z',
            )}`,
          ),
        ),
      ),
    );
    expect(nonIncreasing.timingMode).toBe('distance');
    expect(nonIncreasing.startedAtMs).toBe(UTC_2026 + 2_000);
    expect(nonIncreasing.durationMs).toBeNull();

    const equal = parseGpx(
      encode(
        gpx(
          trkSeg(
            `${trkPt('0', '0', '2026-01-01T00:00:02Z')}${trkPt(
              '0',
              '0.001',
              '2026-01-01T00:00:02Z',
            )}`,
          ),
        ),
      ),
    );
    expect(equal.timingMode).toBe('distance');
    expect(equal.durationMs).toBeNull();
  });

  it('selects distance timing when timestamps decrease across a source segment boundary', () => {
    const track = parseGpx(
      encode(
        gpx(
          `<trk>` +
            `<trkseg>${trkPt('0', '0', '2026-01-01T00:00:00Z')}${trkPt(
              '0',
              '0.001',
              '2026-01-01T00:00:01Z',
            )}</trkseg>` +
            `<trkseg>${trkPt('0', '0.002', '2026-01-01T00:00:00.500Z')}${trkPt(
              '0',
              '0.003',
              '2026-01-01T00:00:01.500Z',
            )}</trkseg>` +
            `</trk>`,
        ),
      ),
    );

    expect(track.segments).toHaveLength(2);
    expect(track.timingMode).toBe('distance');
    expect(track.startedAtMs).toBe(UTC_2026);
    expect(track.durationMs).toBeNull();
  });

  it('does not report a start time when the first point timestamp is unknown', () => {
    const track = parseGpx(
      encode(
        gpx(
          trkSeg(
            `${trkPt('0', '0', '2026-01-01T00:00:00')}${trkPt(
              '0',
              '0.001',
              '2026-01-01T00:00:01Z',
            )}`,
          ),
        ),
      ),
    );

    expect(track.timingMode).toBe('distance');
    expect(track.startedAtMs).toBeNull();
    expect(track.durationMs).toBeNull();
  });
});

describe('parseGpx continuous sections', () => {
  it('keeps an adjacent gap of exactly 300000 ms continuous', () => {
    const track = parseGpx(
      encode(
        gpx(
          trkSeg(
            `${trkPt('0', '0', '2026-01-01T00:00:00Z')}${trkPt(
              '0',
              '0.001',
              '2026-01-01T00:05:00Z',
            )}`,
          ),
        ),
      ),
    );

    expect(track.segments).toHaveLength(1);
    expect(track.segments[0]).toHaveLength(2);
    expect(track.timingMode).toBe('recorded');
    expect(track.durationMs).toBe(300_000);
  });

  it('rejects two distinct points 301000 ms apart with the required message', () => {
    expect(() => parseGpx(readFixture('reject-gap-301s.gpx'))).toThrow('没有可回放的连续轨迹段');
  });

  it('accepts a long gap when both split sides remain replayable and keeps source order', () => {
    const track = parseGpx(
      encode(
        gpx(
          trkSeg(
            `${trkPt('0', '0', '2026-01-01T00:00:00Z')}${trkPt(
              '0',
              '0.001',
              '2026-01-01T00:00:01Z',
            )}${trkPt('0', '0.002', '2026-01-01T00:05:01Z')}${trkPt(
              '0',
              '0.003',
              '2026-01-01T00:05:02Z',
            )}`,
          ),
        ),
      ),
    );

    expect(track.segments).toHaveLength(1);
    expect(track.segments[0]).toHaveLength(4);
    expect(track.timingMode).toBe('recorded');
    expect(track.durationMs).toBe(302_000);
  });
});

describe('parseGpx limits', () => {
  it('accepts exactly 20 MiB of raw bytes', () => {
    const head = `<?xml version="1.0" encoding="UTF-8"?><gpx version="1.1" xmlns="${GPX_NAMESPACE}">`;
    const body = trkSeg(`${trkPt('0', '0')}${trkPt('0', '0.001')}`);
    const tail = '</gpx>';
    const paddingLength = MAX_GPX_BYTES - head.length - body.length - tail.length;

    expect(paddingLength).toBeGreaterThan(0);
    const bytes = encode(`${head}${body}${' '.repeat(paddingLength)}${tail}`);
    expect(bytes.byteLength).toBe(MAX_GPX_BYTES);

    const track = parseGpx(bytes);
    expect(track.segments[0]).toHaveLength(2);
  });

  it('rejects one byte over 20 MiB before decoding', () => {
    expect(() => parseGpx(new Uint8Array(MAX_GPX_BYTES + 1))).toThrow(/20 MiB/);
  });

  it('accepts exactly 100000 points', () => {
    const track = parseGpx(buildManyPoints(MAX_TRACK_POINTS));

    expect(track.segments[0]).toHaveLength(MAX_TRACK_POINTS);
    expect(track.timingMode).toBe('distance');
  });

  it('rejects 100001 points during extraction', () => {
    expect(() => parseGpx(buildManyPoints(MAX_TRACK_POINTS + 1))).toThrow(/100000/);
  });
});

describe('parseGpx rejections and unsafe declarations', () => {
  it('rejects malformed XML instead of accepting a partial tree', () => {
    expect(() =>
      parseGpx(
        encode(
          `<?xml version="1.0"?><gpx version="1.1"><trk><trkseg><trkpt lat="0" lon="0"></trkseg></trk></gpx>`,
        ),
      ),
    ).toThrow(/格式无效/);

    expect(() =>
      parseGpx(
        encode(
          `<?xml version="1.0"?><gpx version="1.1"><trk><trkseg><trkpt lat="0" lon="0"/></trkseg></trk>`,
        ),
      ),
    ).toThrow(/格式无效/);
  });

  it('rejects documents with more than one root element', () => {
    expect(() => parseGpx(encode('<gpx version="1.1"/><gpx version="1.1"/>'))).toThrow(/格式无效/);
  });

  it('rejects trailing character data after the root element', () => {
    expect(() => parseGpx(encode('<gpx version="1.1"/>junk'))).toThrow(/格式无效/);
    expect(() => parseGpx(encode(`<gpx version="1.1"/>${trkSeg('')}`))).toThrow(/格式无效/);
  });

  it('rejects invalid UTF-8 bytes', () => {
    const bytes = new Uint8Array([
      0x3c, 0x67, 0x70, 0x78, 0x3e, 0xff, 0x3c, 0x2f, 0x67, 0x70, 0x78, 0x3e,
    ]);

    expect(() => parseGpx(bytes)).toThrow(/格式无效/);
  });

  it('rejects a document that is not GPX', () => {
    expect(() => parseGpx(encode('<not-gpx/>'))).toThrow(/不支持的 GPX/);
  });

  it('rejects a route-only fixture with an explicit unsupported message', () => {
    expect(() => parseGpx(readFixture('reject-route-only.gpx'))).toThrow(/仅包含路线或航点/);
  });

  it('rejects empty, empty-segment, single-point, and stationary tracks', () => {
    expectNoReplayableSection(gpx(''));
    expectNoReplayableSection(gpx('<trk><trkseg/></trk>'));
    expectNoReplayableSection(gpx(trkSeg(trkPt('1', '2'))));
  });

  it('rejects DOCTYPE and entity declarations before parsing', () => {
    const declaration = `<?xml version="1.0"?>`;
    const body = trkSeg(`${trkPt('0', '0')}${trkPt('0', '0.001')}`);
    const root = `<gpx version="1.1" xmlns="${GPX_NAMESPACE}">${body}</gpx>`;

    expect(() =>
      parseGpx(encode(`${declaration}<!DOCTYPE gpx [<!ENTITY foo "bar">]>${root}`)),
    ).toThrow(/DOCTYPE 或实体声明/);

    expect(() => parseGpx(encode(`${declaration}<!doctype gpx>${root}`))).toThrow(
      /DOCTYPE 或实体声明/,
    );

    expect(() => parseGpx(encode(`${declaration}${root}<!ENTITY foo "bar">`))).toThrow(
      /DOCTYPE 或实体声明/,
    );
  });

  it('rejects unknown entity references', () => {
    const xml = gpx(
      `<trk><name>&foo;</name><trkseg>${trkPt('0', '0')}${trkPt('0', '0.001')}</trkseg></trk>`,
    );

    expect(() => parseGpx(encode(xml))).toThrow(/不支持的实体引用/);
  });
});

function buildManyPoints(count: number): Uint8Array {
  const points = new Array<string>(count);
  for (let index = 0; index < count; index += 1) {
    points[index] = `<trkpt lat="0" lon="${(index * 0.0001).toFixed(4)}"/>`;
  }
  return encode(gpx(trkSeg(points.join(''))));
}
