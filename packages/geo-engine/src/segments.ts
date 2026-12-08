import type { TrackPoint, TrackSegment } from '@runmon/core';

/** Adjacent recorded timestamps further apart than this start a new section. */
export const MAX_CONTINUOUS_GAP_MS = 300_000;

/**
 * Derives continuous replay sections from source segments.
 *
 * Source segments are never joined. Each segment is split where two adjacent
 * points have known timestamps more than 300000 ms apart. Point objects and
 * their order are preserved, and the supplied arrays are never mutated.
 */
export function splitTrack(segments: readonly TrackSegment[]): readonly TrackSegment[] {
  const sections: TrackSegment[] = [];

  for (const segment of segments) {
    if (segment.length === 0) continue;

    let current: TrackPoint[] = [segment[0]!];

    for (let index = 1; index < segment.length; index += 1) {
      const previous = segment[index - 1]!;
      const point = segment[index]!;
      const isLongGap =
        previous.timestampMs !== null &&
        point.timestampMs !== null &&
        point.timestampMs - previous.timestampMs > MAX_CONTINUOUS_GAP_MS;

      if (isLongGap) {
        sections.push(current);
        current = [point];
      } else {
        current.push(point);
      }
    }

    sections.push(current);
  }

  return sections;
}
