import type { ParsedTrack, TrackPoint } from '@runmon/core';
import { splitTrack } from './segments';

/** The fixed replay length for every activity in V1. */
export const REPLAY_DURATION_MS = 30_000;

export type ReplayTimingMode = 'recorded' | 'distance';

/**
 * Normalized replay progress for one original source point.
 *
 * `pointIndex` is the point's index inside its `ReplaySection`; `progress` is
 * the timeline progress in `[0, 1]` at which that point is reached.
 */
export type ReplayPointProgress = {
  readonly pointIndex: number;
  readonly progress: number;
};

/**
 * One continuous, never-bridged section of the replay timeline.
 *
 * Points are the original `TrackPoint` objects, in source order. A section is
 * formed by `splitTrack`: it never joins source segments and never spans a
 * recorded gap longer than 300000 ms. Sections are sampled independently, so
 * Task 6 must draw each section as a separate polyline.
 */
export type ReplaySection = {
  readonly points: readonly TrackPoint[];
  readonly pointProgress: readonly ReplayPointProgress[];
  /** Timeline progress of the first point. */
  readonly startProgress: number;
  /** Timeline progress of the last point. */
  readonly endProgress: number;
  /** Zero-based index of the original `ParsedTrack.segments` entry. */
  readonly sourceSegmentIndex: number;
  /** Zero-based point offset inside that original source segment. */
  readonly sourcePointOffset: number;
};

/**
 * Immutable preprocessed replay timeline.
 *
 * `durationMs` is always the fixed 30000 ms V1 replay length. `sourceDurationMs`
 * is the original recorded duration only when recorded timing is usable; it is
 * `null` for distance-timed or otherwise unknown timing.
 */
export type ReplayTimeline = {
  readonly durationMs: typeof REPLAY_DURATION_MS;
  readonly timingMode: ReplayTimingMode;
  readonly sourceDurationMs: number | null;
  readonly totalDistanceMeters: number;
  readonly sections: readonly ReplaySection[];
};

export type ReplayPosition = {
  readonly latitude: number;
  readonly longitude: number;
};

/**
 * One sampled replay frame.
 *
 * Semantics:
 * - `position` is the interpolated marker position, or an exact source point at
 *   the forced `0`/`1` endpoints.
 * - `activeSectionIndex` is the section the marker is traversing, or the
 *   preceding section whose last point is held during a recorded gap. It is the
 *   next section exactly at a distance-mode boundary.
 * - `activePointIndex` is the index inside that section of the earlier endpoint
 *   of the edge currently being interpolated. During a hold it is the section's
 *   last point index. At progress `1` it is the final point index.
 * - `completedSectionCount` counts sections whose final point has been reached.
 *   It equals `activeSectionIndex` inside a section and at distance-mode
 *   boundaries, equals `activeSectionIndex + 1` while a recorded gap holds the
 *   preceding section, and equals `sections.length` at progress `1`.
 */
export type ReplayFrame = {
  readonly position: ReplayPosition;
  readonly completedSectionCount: number;
  readonly activeSectionIndex: number;
  readonly activePointIndex: number;
};

const EARTH_RADIUS_METERS = 6_371_008.8;
const DEGREES_TO_RADIANS = Math.PI / 180;

type RawSection = {
  readonly points: readonly TrackPoint[];
  readonly sourceSegmentIndex: number;
  readonly sourcePointOffset: number;
};

type RecordedTiming = {
  readonly startedAtMs: number;
  readonly durationMs: number;
};

function shortestLongitudeDelta(fromLongitude: number, toLongitude: number): number {
  let delta = toLongitude - fromLongitude;
  while (delta > 180) delta -= 360;
  while (delta < -180) delta += 360;
  return delta;
}

function normalizeLongitude(longitude: number): number {
  let normalized = longitude;
  if (normalized > 180) normalized -= 360;
  if (normalized < -180) normalized += 360;
  return normalized === 0 ? 0 : normalized;
}

function haversineMeters(from: TrackPoint, to: TrackPoint): number {
  const fromLatitude = from.latitude * DEGREES_TO_RADIANS;
  const toLatitude = to.latitude * DEGREES_TO_RADIANS;
  const deltaLatitude = (to.latitude - from.latitude) * DEGREES_TO_RADIANS;
  const deltaLongitude = shortestLongitudeDelta(from.longitude, to.longitude) * DEGREES_TO_RADIANS;
  const sinLatitude = Math.sin(deltaLatitude / 2);
  const sinLongitude = Math.sin(deltaLongitude / 2);
  const haversine =
    sinLatitude * sinLatitude +
    Math.cos(fromLatitude) * Math.cos(toLatitude) * sinLongitude * sinLongitude;

  return 2 * EARTH_RADIUS_METERS * Math.asin(Math.min(1, Math.sqrt(Math.max(0, haversine))));
}

function interpolatePosition(from: TrackPoint, to: TrackPoint, fraction: number): ReplayPosition {
  if (fraction <= 0) {
    return { latitude: from.latitude, longitude: from.longitude };
  }
  if (fraction >= 1) {
    return { latitude: to.latitude, longitude: to.longitude };
  }

  const deltaLongitude = shortestLongitudeDelta(from.longitude, to.longitude);

  return {
    latitude: from.latitude + (to.latitude - from.latitude) * fraction,
    longitude: normalizeLongitude(from.longitude + deltaLongitude * fraction),
  };
}

/**
 * Splits source segments through the accepted `splitTrack` implementation,
 * keeping provenance for each derived section.
 */
function extractSections(segments: ParsedTrack['segments']): readonly RawSection[] {
  const sections: RawSection[] = [];

  for (let segmentIndex = 0; segmentIndex < segments.length; segmentIndex += 1) {
    const segment = segments[segmentIndex]!;
    let pointOffset = 0;

    for (const points of splitTrack([segment])) {
      sections.push({
        points,
        sourceSegmentIndex: segmentIndex,
        sourcePointOffset: pointOffset,
      });
      pointOffset += points.length;
    }
  }

  return sections;
}

function cumulativeDistances(points: readonly TrackPoint[]): readonly number[] {
  const distances: number[] = [0];

  for (let index = 1; index < points.length; index += 1) {
    distances.push(distances[index - 1]! + haversineMeters(points[index - 1]!, points[index]!));
  }

  return distances;
}

function resolveRecordedTiming(
  track: ParsedTrack,
  sections: readonly RawSection[],
): RecordedTiming | null {
  if (track.timingMode !== 'recorded') return null;
  if (track.startedAtMs === null || !Number.isFinite(track.startedAtMs)) return null;
  if (track.durationMs === null || !Number.isFinite(track.durationMs)) return null;
  if (track.durationMs <= 0) return null;

  const { startedAtMs, durationMs } = track;
  let previousTimestamp = Number.NEGATIVE_INFINITY;

  for (const section of sections) {
    for (const point of section.points) {
      const timestampMs = point.timestampMs;
      if (timestampMs === null || !Number.isFinite(timestampMs)) return null;
      if (timestampMs <= previousTimestamp) return null;

      const progress = (timestampMs - startedAtMs) / durationMs;
      if (!Number.isFinite(progress) || progress < 0 || progress > 1) return null;
      previousTimestamp = timestampMs;
    }
  }

  return { startedAtMs, durationMs };
}

function clampUnit(value: number): number {
  return Math.min(1, Math.max(0, value));
}

function buildTimeline(
  sections: readonly RawSection[],
  recorded: RecordedTiming | null,
): ReplayTimeline {
  const sectionDistances = sections.map((section) => cumulativeDistances(section.points));
  const sectionLengths = sectionDistances.map((distances) => distances[distances.length - 1] ?? 0);
  const totalDistanceMeters = sectionLengths.reduce((total, length) => total + length, 0);
  const replaySections: ReplaySection[] = [];
  let distanceOffset = 0;

  for (let sectionIndex = 0; sectionIndex < sections.length; sectionIndex += 1) {
    const raw = sections[sectionIndex]!;
    const distances = sectionDistances[sectionIndex]!;
    const points = Object.freeze([...raw.points]);
    let startProgress: number;
    let endProgress: number;
    const progressAt = (pointIndex: number): number => {
      if (recorded) {
        const timestampMs = raw.points[pointIndex]!.timestampMs;
        return clampUnit((timestampMs! - recorded.startedAtMs) / recorded.durationMs);
      }
      if (totalDistanceMeters === 0) return 0;
      return clampUnit((distanceOffset + distances[pointIndex]!) / totalDistanceMeters);
    };

    if (recorded) {
      startProgress = progressAt(0);
      endProgress = progressAt(raw.points.length - 1);
    } else if (totalDistanceMeters === 0) {
      startProgress = 0;
      endProgress = 0;
    } else {
      startProgress = clampUnit(distanceOffset / totalDistanceMeters);
      endProgress = clampUnit(
        (distanceOffset + sectionLengths[sectionIndex]!) / totalDistanceMeters,
      );
    }

    const pointProgress = Object.freeze(
      raw.points.map((_point, pointIndex) =>
        Object.freeze({
          pointIndex,
          progress: progressAt(pointIndex),
        }),
      ),
    );

    replaySections.push(
      Object.freeze({
        points,
        pointProgress,
        startProgress,
        endProgress,
        sourceSegmentIndex: raw.sourceSegmentIndex,
        sourcePointOffset: raw.sourcePointOffset,
      }),
    );

    distanceOffset += sectionLengths[sectionIndex]!;
  }

  return Object.freeze({
    durationMs: REPLAY_DURATION_MS,
    timingMode: recorded ? 'recorded' : 'distance',
    sourceDurationMs: recorded ? recorded.durationMs : null,
    totalDistanceMeters,
    sections: Object.freeze(replaySections),
  });
}

/**
 * Preprocesses a parsed track into an immutable 30-second replay timeline.
 *
 * Source point objects are preserved and never mutated. Recorded timing is used
 * only when the track's timing metadata is complete and every timestamp is
 * finite, in range, and strictly increasing; otherwise the timeline falls back
 * to distance timing without inventing a source duration.
 */
export function prepareReplay(track: ParsedTrack): ReplayTimeline {
  const sections = extractSections(track.segments);
  const pointCount = sections.reduce((count, section) => count + section.points.length, 0);

  if (pointCount === 0) {
    throw new RangeError('track has no replayable points');
  }

  return buildTimeline(sections, resolveRecordedTiming(track, sections));
}

function findLastAtOrBefore<T>(
  items: readonly T[],
  value: number,
  selector: (item: T) => number,
): number {
  let low = 0;
  let high = items.length - 1;
  let result = -1;

  while (low <= high) {
    const middle = Math.floor((low + high) / 2);
    if (selector(items[middle]!) <= value) {
      result = middle;
      low = middle + 1;
    } else {
      high = middle - 1;
    }
  }

  return result;
}

function findFirstGreaterThan<T>(
  items: readonly T[],
  value: number,
  selector: (item: T) => number,
): number {
  let low = 0;
  let high = items.length;

  while (low < high) {
    const middle = Math.floor((low + high) / 2);
    if (selector(items[middle]!) > value) {
      high = middle;
    } else {
      low = middle + 1;
    }
  }

  return low;
}

function findFirstAtOrAfter<T>(
  items: readonly T[],
  value: number,
  selector: (item: T) => number,
): number {
  let low = 0;
  let high = items.length;

  while (low < high) {
    const middle = Math.floor((low + high) / 2);
    if (selector(items[middle]!) >= value) {
      high = middle;
    } else {
      low = middle + 1;
    }
  }

  return low;
}

function createFrame(
  position: ReplayPosition,
  completedSectionCount: number,
  activeSectionIndex: number,
  activePointIndex: number,
): ReplayFrame {
  return Object.freeze({
    position: Object.freeze({
      latitude: position.latitude,
      longitude: position.longitude,
    }),
    completedSectionCount,
    activeSectionIndex,
    activePointIndex,
  });
}

function sampleSection(
  section: ReplaySection,
  progress: number,
): { readonly position: ReplayPosition; readonly activePointIndex: number } {
  const pointProgress = section.pointProgress;
  let pointIndex = findLastAtOrBefore(pointProgress, progress, (entry) => entry.progress);

  if (pointIndex < 0) {
    pointIndex = 0;
  }

  const point = section.points[pointIndex]!;

  if (pointIndex >= section.points.length - 1) {
    return {
      position: { latitude: point.latitude, longitude: point.longitude },
      activePointIndex: pointIndex,
    };
  }

  const nextPoint = section.points[pointIndex + 1]!;
  const currentPointProgress = pointProgress[pointIndex]!.progress;
  const nextPointProgress = pointProgress[pointIndex + 1]!.progress;
  const span = nextPointProgress - currentPointProgress;

  if (span <= 0 || progress <= currentPointProgress) {
    return {
      position: { latitude: point.latitude, longitude: point.longitude },
      activePointIndex: pointIndex,
    };
  }

  return {
    position: interpolatePosition(point, nextPoint, (progress - currentPointProgress) / span),
    activePointIndex: pointIndex,
  };
}

/**
 * Samples an immutable replay timeline at normalized progress.
 *
 * Finite progress is clamped to `[0, 1]`; nonfinite progress throws a
 * `RangeError`, matching Task 5A's playback controller. Sampling only performs
 * binary searches and a single interpolation and never copies the trail.
 */
export function sampleReplay(timeline: ReplayTimeline, progress: number): ReplayFrame {
  if (!Number.isFinite(progress)) {
    throw new RangeError('progress must be a finite number');
  }

  const clampedProgress = Math.min(1, Math.max(0, progress));
  const sections = timeline.sections;

  if (sections.length === 0) {
    throw new RangeError('timeline has no replayable points');
  }

  if (clampedProgress === 0) {
    const section = sections[0]!;
    const point = section.points[0]!;
    return createFrame({ latitude: point.latitude, longitude: point.longitude }, 0, 0, 0);
  }

  if (clampedProgress === 1) {
    const activeSectionIndex = sections.length - 1;
    const section = sections[activeSectionIndex]!;
    const activePointIndex = section.points.length - 1;
    const point = section.points[activePointIndex]!;
    return createFrame(
      { latitude: point.latitude, longitude: point.longitude },
      sections.length,
      activeSectionIndex,
      activePointIndex,
    );
  }

  let activeSectionIndex: number;
  let completedSectionCount: number;

  if (timeline.timingMode === 'recorded') {
    const lastStartedSection = findLastAtOrBefore(
      sections,
      clampedProgress,
      (section) => section.startProgress,
    );
    activeSectionIndex = Math.max(0, lastStartedSection);
    completedSectionCount = findFirstGreaterThan(
      sections,
      clampedProgress,
      (section) => section.endProgress,
    );
  } else {
    if (timeline.totalDistanceMeters === 0) {
      activeSectionIndex = 0;
    } else {
      const containingSection = findLastAtOrBefore(
        sections,
        clampedProgress,
        (section) => section.startProgress,
      );
      const containing = containingSection >= 0 ? sections[containingSection] : undefined;

      if (
        containing !== undefined &&
        containing.startProgress < clampedProgress &&
        clampedProgress < containing.endProgress
      ) {
        activeSectionIndex = containingSection;
      } else {
        // Exact boundaries choose the immediate next section, including a
        // zero-length one; forced 0/1 endpoints were handled above.
        const nextSection = findFirstAtOrAfter(
          sections,
          clampedProgress,
          (section) => section.startProgress,
        );
        activeSectionIndex = nextSection < sections.length ? nextSection : sections.length - 1;
      }
    }

    completedSectionCount = activeSectionIndex;
  }

  const activeSection = sections[activeSectionIndex]!;
  const sample = sampleSection(activeSection, clampedProgress);

  return createFrame(
    sample.position,
    completedSectionCount,
    activeSectionIndex,
    sample.activePointIndex,
  );
}
