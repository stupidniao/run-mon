import { describe, expect, it } from 'vitest';
import type { ParsedTrack, TrackPoint, TrackSegment } from '@runmon/core';
import { prepareReplay, REPLAY_DURATION_MS, sampleReplay } from './replay';

function point(latitude: number, longitude: number, timestampMs: number | null = null): TrackPoint {
  return { latitude, longitude, timestampMs };
}

function distanceTrack(segments: readonly TrackSegment[]): ParsedTrack {
  return {
    name: null,
    segments,
    timingMode: 'distance',
    startedAtMs: null,
    durationMs: null,
    parserVersion: 1,
  };
}

function recordedTrack(segments: readonly TrackSegment[]): ParsedTrack {
  const points = segments.flat();
  const firstTimestamp = points[0]?.timestampMs;
  const lastTimestamp = points[points.length - 1]?.timestampMs;

  if (
    firstTimestamp === undefined ||
    firstTimestamp === null ||
    lastTimestamp === undefined ||
    lastTimestamp === null
  ) {
    throw new Error('recordedTrack requires non-null timestamps');
  }

  return {
    name: null,
    segments,
    timingMode: 'recorded',
    startedAtMs: firstTimestamp,
    durationMs: lastTimestamp - firstTimestamp,
    parserVersion: 1,
  };
}

describe('prepareReplay', () => {
  it('builds an immutable 30-second timeline without replacing source geometry', () => {
    const first = Object.freeze(point(0, 0, null));
    const second = Object.freeze(point(0, 1, null));
    const sourceSegment = Object.freeze([first, second]) as readonly TrackPoint[];
    const source = Object.freeze([sourceSegment]) as readonly TrackSegment[];

    const timeline = prepareReplay(distanceTrack(source));

    expect(timeline.durationMs).toBe(REPLAY_DURATION_MS);
    expect(timeline.durationMs).toBe(30000);
    expect(timeline.sections).toHaveLength(1);

    const section = timeline.sections[0]!;
    expect(section.points[0]).toBe(first);
    expect(section.points[1]).toBe(second);
    expect(section.points).not.toBe(sourceSegment);
    expect(source).toHaveLength(1);
    expect(sourceSegment).toHaveLength(2);

    expect(Object.isFrozen(timeline)).toBe(true);
    expect(Object.isFrozen(timeline.sections)).toBe(true);
    expect(Object.isFrozen(section)).toBe(true);
    expect(Object.isFrozen(section.points)).toBe(true);
    expect(Object.isFrozen(section.pointProgress)).toBe(true);
    expect(Object.isFrozen(section.pointProgress[0])).toBe(true);
  });

  it('normalizes recorded timing with the source duration and keeps it available', () => {
    const track = recordedTrack([[point(0, 0, 0), point(0, 2, 10_000), point(0, 4, 20_000)]]);

    const timeline = prepareReplay(track);
    const section = timeline.sections[0]!;

    expect(timeline.timingMode).toBe('recorded');
    expect(timeline.sourceDurationMs).toBe(20_000);
    expect(section.startProgress).toBe(0);
    expect(section.endProgress).toBe(1);
    expect(section.pointProgress.map((entry) => entry.progress)).toEqual([0, 0.5, 1]);
  });

  it('keeps source duration unknown for distance-timed tracks', () => {
    const timeline = prepareReplay(distanceTrack([[point(0, 0, null), point(0, 1, null)]]));

    expect(timeline.timingMode).toBe('distance');
    expect(timeline.sourceDurationMs).toBeNull();
  });

  it('does not invent a source duration when recorded timing metadata is unusable', () => {
    const track: ParsedTrack = {
      name: null,
      segments: [[point(0, 0, 0), point(0, 1, 10_000)]],
      timingMode: 'recorded',
      startedAtMs: null,
      durationMs: null,
      parserVersion: 1,
    };

    const timeline = prepareReplay(track);

    expect(timeline.timingMode).toBe('distance');
    expect(timeline.sourceDurationMs).toBeNull();
    expect(sampleReplay(timeline, 0.5).position.longitude).toBeCloseTo(0.5, 9);
  });

  it('lays distance-timed sections end to end and excludes gap distance', () => {
    const timeline = prepareReplay(
      distanceTrack([
        [point(0, 0, null), point(0, 1, null)],
        [point(0, 10, null), point(0, 11, null)],
      ]),
    );

    expect(timeline.sections).toHaveLength(2);
    expect(timeline.sections[0]!.startProgress).toBe(0);
    expect(timeline.sections[0]!.endProgress).toBeCloseTo(0.5, 12);
    expect(timeline.sections[1]!.startProgress).toBeCloseTo(0.5, 12);
    expect(timeline.sections[1]!.endProgress).toBe(1);
    expect(timeline.sections[1]!.pointProgress.map((entry) => entry.progress)).toEqual([
      expect.closeTo(0.5, 12),
      expect.closeTo(1, 12),
    ]);
  });

  it('splits both source-segment boundaries and long recorded gaps through splitTrack', () => {
    const timeline = prepareReplay(
      recordedTrack([
        [point(0, 0, 0), point(0, 1, 10_000)],
        [point(0, 10, 400_000), point(0, 11, 410_000)],
      ]),
    );

    expect(timeline.sections).toHaveLength(2);
    expect(timeline.sections[0]!.points).toHaveLength(2);
    expect(timeline.sections[1]!.points).toHaveLength(2);
    expect(timeline.sections[0]!.endProgress).toBeCloseTo(10_000 / 410_000, 12);
    expect(timeline.sections[1]!.startProgress).toBeCloseTo(400_000 / 410_000, 12);
  });

  it('sums only within-section distance so discontinuities add no length', () => {
    const single = prepareReplay(distanceTrack([[point(0, 0), point(0, 1)]]));
    const twoSections = prepareReplay(
      distanceTrack([
        [point(0, 0), point(0, 1)],
        [point(0, 100), point(0, 101)],
      ]),
    );

    expect(twoSections.totalDistanceMeters).toBeCloseTo(single.totalDistanceMeters * 2, 6);
    expect(twoSections.sections[0]!.pointProgress.map((entry) => entry.pointIndex)).toEqual([0, 1]);
  });

  it('represents duplicate and zero-length edges as equal point progress', () => {
    const timeline = prepareReplay(distanceTrack([[point(0, 0), point(0, 0), point(0, 2)]]));

    const section = timeline.sections[0]!;
    expect(section.pointProgress.map((entry) => entry.progress)).toEqual([0, 0, 1]);
    expect(Object.isFrozen(section.pointProgress[1])).toBe(true);
  });

  it('rejects a track without replayable points', () => {
    const track: ParsedTrack = {
      name: null,
      segments: [],
      timingMode: 'distance',
      startedAtMs: null,
      durationMs: null,
      parserVersion: 1,
    };

    expect(() => prepareReplay(track)).toThrow(RangeError);
  });

  it('is deterministic and does not mutate the parsed track', () => {
    const source: readonly TrackSegment[] = [
      [point(0, 0, 0), point(0, 1, 10_000)],
      [point(0, 10, 400_000), point(0, 11, 410_000)],
    ];
    const track = recordedTrack(source);

    const first = prepareReplay(track);
    const second = prepareReplay(track);

    expect(second).toEqual(first);
    expect(track.segments).toBe(source);
    expect(source).toHaveLength(2);
    expect(source[0]).toHaveLength(2);
  });
});

describe('sampleReplay recorded timing', () => {
  const timeline = prepareReplay(
    recordedTrack([[point(0, 0, 0), point(0, 2, 10_000), point(0, 4, 20_000)]]),
  );

  it('returns the exact first source point at progress 0', () => {
    const frame = sampleReplay(timeline, 0);

    expect(frame.position).toEqual({ latitude: 0, longitude: 0 });
    expect(frame.activeSectionIndex).toBe(0);
    expect(frame.activePointIndex).toBe(0);
    expect(frame.completedSectionCount).toBe(0);
  });

  it('returns the exact last source point at progress 1', () => {
    const frame = sampleReplay(timeline, 1);

    expect(frame.position).toEqual({ latitude: 0, longitude: 4 });
    expect(frame.activeSectionIndex).toBe(0);
    expect(frame.activePointIndex).toBe(2);
    expect(frame.completedSectionCount).toBe(1);
  });

  it('interpolates within a section using recorded time', () => {
    const quarter = sampleReplay(timeline, 0.25);
    expect(quarter.position.longitude).toBeCloseTo(1, 9);
    expect(quarter.activeSectionIndex).toBe(0);
    expect(quarter.activePointIndex).toBe(0);
    expect(quarter.completedSectionCount).toBe(0);

    const middle = sampleReplay(timeline, 0.5);
    expect(middle.position.longitude).toBeCloseTo(2, 9);
    expect(middle.activeSectionIndex).toBe(0);
    expect(middle.activePointIndex).toBe(1);
    expect(middle.completedSectionCount).toBe(0);
  });

  it('uses recorded time rather than point count for uneven timestamps', () => {
    const uneven = prepareReplay(
      recordedTrack([[point(0, 0, 0), point(0, 1, 5_000), point(0, 4, 20_000)]]),
    );

    expect(sampleReplay(uneven, 0.25).position.longitude).toBeCloseTo(1, 9);
    expect(sampleReplay(uneven, 0.5).position.longitude).toBeCloseTo(2, 9);
  });

  it('holds the preceding position through a recorded gap, then jumps at the next section start', () => {
    const gapped = prepareReplay(
      recordedTrack([
        [point(0, 0, 0), point(0, 1, 10_000)],
        [point(0, 10, 400_000), point(0, 11, 410_000)],
      ]),
    );
    const nextStart = 400_000 / 410_000;

    const duringGap = sampleReplay(gapped, 0.5);
    expect(duringGap.position).toEqual({ latitude: 0, longitude: 1 });
    expect(duringGap.activeSectionIndex).toBe(0);
    expect(duringGap.activePointIndex).toBe(1);
    expect(duringGap.completedSectionCount).toBe(1);

    const justBefore = sampleReplay(gapped, nextStart - 1e-9);
    expect(justBefore.position).toEqual({ latitude: 0, longitude: 1 });

    const atJump = sampleReplay(gapped, nextStart);
    expect(atJump.position).toEqual({ latitude: 0, longitude: 10 });
    expect(atJump.activeSectionIndex).toBe(1);
    expect(atJump.activePointIndex).toBe(0);
    expect(atJump.completedSectionCount).toBe(1);

    const justAfter = sampleReplay(gapped, nextStart + 1e-9);
    expect(justAfter.position.longitude).toBeCloseTo(10, 6);
    expect(justAfter.activeSectionIndex).toBe(1);
  });

  it('holds across a source-segment discontinuity and never bridges it', () => {
    const segmented = prepareReplay(
      recordedTrack([
        [point(0, 0, 0), point(0, 1, 10_000)],
        [point(0, 10, 11_000), point(0, 11, 21_000)],
      ]),
    );
    const nextStart = 11_000 / 21_000;

    const duringGap = sampleReplay(segmented, 0.5);
    expect(duringGap.position).toEqual({ latitude: 0, longitude: 1 });
    expect(duringGap.activeSectionIndex).toBe(0);
    expect(duringGap.completedSectionCount).toBe(1);

    const atJump = sampleReplay(segmented, nextStart);
    expect(atJump.position).toEqual({ latitude: 0, longitude: 10 });
    expect(atJump.activeSectionIndex).toBe(1);
    expect(atJump.activePointIndex).toBe(0);

    expect(sampleReplay(segmented, 0).position).toEqual({ latitude: 0, longitude: 0 });
    expect(sampleReplay(segmented, 1).position).toEqual({ latitude: 0, longitude: 11 });
  });

  it('marks the active section complete exactly when its final point is reached', () => {
    const gapped = prepareReplay(
      recordedTrack([
        [point(0, 0, 0), point(0, 1, 10_000)],
        [point(0, 10, 400_000), point(0, 11, 410_000)],
      ]),
    );
    const sectionEnd = 10_000 / 410_000;
    const frame = sampleReplay(gapped, sectionEnd);

    expect(frame.position).toEqual({ latitude: 0, longitude: 1 });
    expect(frame.activeSectionIndex).toBe(0);
    expect(frame.activePointIndex).toBe(1);
    expect(frame.completedSectionCount).toBe(1);
  });
});

describe('sampleReplay distance timing', () => {
  const timeline = prepareReplay(
    distanceTrack([
      [point(0, 0), point(0, 1)],
      [point(0, 10), point(0, 11)],
    ]),
  );

  it('returns exact first and last endpoints even with multiple sections', () => {
    expect(sampleReplay(timeline, 0)).toEqual({
      position: { latitude: 0, longitude: 0 },
      completedSectionCount: 0,
      activeSectionIndex: 0,
      activePointIndex: 0,
    });
    expect(sampleReplay(timeline, 1)).toEqual({
      position: { latitude: 0, longitude: 11 },
      completedSectionCount: 2,
      activeSectionIndex: 1,
      activePointIndex: 1,
    });
  });

  it('interpolates distance within a section', () => {
    const frame = sampleReplay(timeline, 0.25);

    expect(frame.position.latitude).toBeCloseTo(0, 9);
    expect(frame.position.longitude).toBeCloseTo(0.5, 9);
    expect(frame.activeSectionIndex).toBe(0);
    expect(frame.activePointIndex).toBe(0);
    expect(frame.completedSectionCount).toBe(0);
  });

  it('selects the next section at an exact distance boundary', () => {
    const frame = sampleReplay(timeline, 0.5);

    expect(frame.position).toEqual({ latitude: 0, longitude: 10 });
    expect(frame.activeSectionIndex).toBe(1);
    expect(frame.activePointIndex).toBe(0);
    expect(frame.completedSectionCount).toBe(1);
  });

  it('stays in the previous section just before the boundary', () => {
    const frame = sampleReplay(timeline, 0.5 - 1e-9);

    expect(frame.position.longitude).toBeCloseTo(1, 6);
    expect(frame.activeSectionIndex).toBe(0);
    expect(frame.activePointIndex).toBe(0);
    expect(frame.completedSectionCount).toBe(0);
  });

  it('interpolates in the next section just after the boundary', () => {
    const frame = sampleReplay(timeline, 0.5 + 1e-9);

    expect(frame.position.longitude).toBeCloseTo(10, 6);
    expect(frame.activeSectionIndex).toBe(1);
    expect(frame.activePointIndex).toBe(0);
    expect(frame.completedSectionCount).toBe(1);
  });

  it('selects the immediate zero-length next section at a distance boundary', () => {
    const timeline = prepareReplay(
      distanceTrack([[point(0, 0), point(0, 1)], [point(0, 10)], [point(0, 20), point(0, 21)]]),
    );
    const boundary = timeline.sections[0]!.endProgress;

    const atBoundary = sampleReplay(timeline, boundary);
    expect(atBoundary.position).toEqual({ latitude: 0, longitude: 10 });
    expect(atBoundary.activeSectionIndex).toBe(1);
    expect(atBoundary.activePointIndex).toBe(0);
    expect(atBoundary.completedSectionCount).toBe(1);

    const afterBoundary = sampleReplay(timeline, boundary + 1e-9);
    expect(afterBoundary.position.longitude).toBeCloseTo(20, 6);
    expect(afterBoundary.activeSectionIndex).toBe(2);
    expect(afterBoundary.completedSectionCount).toBe(2);
  });

  it('never draws a bridge between source-segment sections', () => {
    const justBefore = sampleReplay(timeline, 0.5 - 1e-9);
    const atBoundary = sampleReplay(timeline, 0.5);
    const justAfter = sampleReplay(timeline, 0.5 + 1e-9);

    expect(justBefore.position.longitude).toBeGreaterThan(0.99);
    expect(justBefore.position.longitude).toBeLessThanOrEqual(1);
    expect(atBoundary.position.longitude).toBe(10);
    expect(justAfter.position.longitude).toBeGreaterThanOrEqual(10);
    expect(justAfter.position.longitude).toBeLessThan(10.01);
  });

  it('interpolates a 179 to -179 crossing along the short antimeridian path', () => {
    const crossing = prepareReplay(distanceTrack([[point(0, 179), point(0, -179)]]));
    const midpoint = sampleReplay(crossing, 0.5);

    expect(midpoint.position.latitude).toBeCloseTo(0, 9);
    expect(Math.abs(midpoint.position.longitude)).toBeCloseTo(180, 9);
    expect(crossing.totalDistanceMeters).toBeGreaterThan(200_000);
    expect(crossing.totalDistanceMeters).toBeLessThan(230_000);
  });

  it('interpolates the reverse -179 to 179 crossing along the short path', () => {
    const crossing = prepareReplay(distanceTrack([[point(0, -179), point(0, 179)]]));
    const midpoint = sampleReplay(crossing, 0.5);

    expect(midpoint.position.latitude).toBeCloseTo(0, 9);
    expect(Math.abs(midpoint.position.longitude)).toBeCloseTo(180, 9);
  });

  it('does not allocate NaN or divide by zero on duplicate zero-length edges', () => {
    const duplicated = prepareReplay(
      distanceTrack([[point(0, 0), point(0, 0), point(0, 2), point(0, 2)]]),
    );

    for (let step = 0; step <= 100; step += 1) {
      const frame = sampleReplay(duplicated, step / 100);
      expect(Number.isFinite(frame.position.latitude)).toBe(true);
      expect(Number.isFinite(frame.position.longitude)).toBe(true);
      expect(frame.position.longitude).toBeGreaterThanOrEqual(0);
      expect(frame.position.longitude).toBeLessThanOrEqual(2);
      expect(frame.completedSectionCount).toBeGreaterThanOrEqual(0);
      expect(frame.activeSectionIndex).toBe(0);
      expect(frame.activePointIndex).toBeGreaterThanOrEqual(0);
      expect(frame.activePointIndex).toBeLessThan(4);
    }
  });

  it('keeps midpoint interpolation after a duplicated leading edge', () => {
    const duplicated = prepareReplay(distanceTrack([[point(0, 0), point(0, 0), point(0, 2)]]));

    expect(sampleReplay(duplicated, 0).activePointIndex).toBe(0);
    expect(sampleReplay(duplicated, 0.5).position.longitude).toBeCloseTo(1, 9);
    expect(sampleReplay(duplicated, 0.5).activePointIndex).toBe(1);
  });

  it('uses the last point as the forced endpoint even when its section has zero length', () => {
    const trailingSingleton = prepareReplay(
      distanceTrack([[point(0, 0), point(0, 1)], [point(0, 10)]]),
    );

    expect(sampleReplay(trailingSingleton, 1)).toEqual({
      position: { latitude: 0, longitude: 10 },
      completedSectionCount: 2,
      activeSectionIndex: 1,
      activePointIndex: 0,
    });
  });
});

describe('sampleReplay bounded index metadata', () => {
  function expectBoundedFrame(timeline: ReturnType<typeof prepareReplay>, progress: number): void {
    const frame = sampleReplay(timeline, progress);
    const section = timeline.sections[frame.activeSectionIndex];

    expect(section).toBeDefined();
    expect(Number.isFinite(frame.position.latitude)).toBe(true);
    expect(Number.isFinite(frame.position.longitude)).toBe(true);
    expect(frame.activeSectionIndex).toBeGreaterThanOrEqual(0);
    expect(frame.activeSectionIndex).toBeLessThan(timeline.sections.length);
    expect(frame.activePointIndex).toBeGreaterThanOrEqual(0);
    expect(frame.activePointIndex).toBeLessThan(section!.points.length);
    expect(frame.completedSectionCount).toBeGreaterThanOrEqual(0);
    expect(frame.completedSectionCount).toBeLessThanOrEqual(timeline.sections.length);
  }

  it('keeps distance-mode indices bounded across duplicates, discontinuities and antimeridian', () => {
    const timeline = prepareReplay(
      distanceTrack([
        [point(0, 179), point(0, -179), point(0, -179)],
        [point(10, 0), point(10, 0), point(10, 1)],
      ]),
    );

    for (let step = 0; step <= 200; step += 1) {
      expectBoundedFrame(timeline, step / 200);
    }
  });

  it('keeps recorded-mode indices bounded across a held gap', () => {
    const timeline = prepareReplay(
      recordedTrack([
        [point(0, 0, 0), point(0, 1, 10_000)],
        [point(0, 10, 400_000), point(0, 11, 410_000)],
      ]),
    );

    for (let step = 0; step <= 200; step += 1) {
      expectBoundedFrame(timeline, step / 200);
    }
  });

  it('does not replace or mutate the preprocessed timeline while sampling', () => {
    const timeline = prepareReplay(distanceTrack([[point(0, 0), point(0, 2)]]));
    const sections = timeline.sections;

    sampleReplay(timeline, 0.25);
    sampleReplay(timeline, 0.75);

    expect(timeline.sections).toBe(sections);
    expect(Object.isFrozen(timeline)).toBe(true);
    expect(Object.isFrozen(timeline.sections[0]!.points)).toBe(true);
  });
});

describe('sampleReplay progress handling', () => {
  const timeline = prepareReplay(distanceTrack([[point(0, 0), point(0, 2)]]));

  it('clamps finite progress below zero to the first endpoint', () => {
    expect(sampleReplay(timeline, -10)).toEqual(sampleReplay(timeline, 0));
    expect(sampleReplay(timeline, -Number.MIN_VALUE)).toEqual(sampleReplay(timeline, 0));
  });

  it('clamps finite progress above one to the last endpoint', () => {
    expect(sampleReplay(timeline, 10)).toEqual(sampleReplay(timeline, 1));
    expect(sampleReplay(timeline, 1.5)).toEqual(sampleReplay(timeline, 1));
  });

  it.each([Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY])(
    'rejects nonfinite progress %s consistently with Task 5A',
    (value) => {
      expect(() => sampleReplay(timeline, value)).toThrow(RangeError);
      expect(() => sampleReplay(timeline, value)).toThrow(/finite number/);
    },
  );
});
