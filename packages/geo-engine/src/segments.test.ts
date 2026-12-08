import { describe, expect, it } from 'vitest';
import type { TrackPoint, TrackSegment } from '@runmon/core';
import { MAX_CONTINUOUS_GAP_MS, splitTrack } from './segments';

function point(latitude: number, longitude: number, timestampMs: number | null): TrackPoint {
  return { latitude, longitude, timestampMs };
}

describe('splitTrack', () => {
  it('keeps an adjacent timestamp gap of exactly 300000 ms continuous', () => {
    const first = point(0, 0, 0);
    const second = point(0, 0.001, MAX_CONTINUOUS_GAP_MS);

    expect(splitTrack([[first, second]])).toEqual([[first, second]]);
  });

  it('splits an adjacent timestamp gap of 300001 ms', () => {
    const first = point(0, 0, 0);
    const second = point(0, 0.001, MAX_CONTINUOUS_GAP_MS + 1);

    expect(splitTrack([[first, second]])).toEqual([[first], [second]]);
  });

  it('splits a 301000 ms gap into two singleton sections', () => {
    const first = point(0, 0, 0);
    const second = point(0, 0.001, 301_000);

    const sections = splitTrack([[first, second]]);

    expect(sections).toHaveLength(2);
    expect(sections[0]).toEqual([first]);
    expect(sections[1]).toEqual([second]);
  });

  it('never joins separate source segments even when their timestamps look continuous', () => {
    const first = point(10, 20, 0);
    const second = point(10.0001, 20.0001, 1_000);
    const third = point(10.0002, 20.0002, 2_000);
    const fourth = point(10.0003, 20.0003, 3_000);

    const sections = splitTrack([
      [first, second],
      [third, fourth],
    ]);

    expect(sections).toHaveLength(2);
    expect(sections[0]).toEqual([first, second]);
    expect(sections[1]).toEqual([third, fourth]);
  });

  it('does not split when either timestamp is unknown', () => {
    const first = point(0, 0, null);
    const second = point(0, 0.001, 10_000_000);
    const third = point(0, 0.002, null);

    expect(splitTrack([[first, second, third]])).toEqual([[first, second, third]]);
  });

  it('does not split on non-increasing timestamps', () => {
    const first = point(0, 0, 5_000);
    const second = point(0, 0.001, 1_000);
    const third = point(0, 0.002, 1_000);

    expect(splitTrack([[first, second, third]])).toEqual([[first, second, third]]);
  });

  it('splits repeatedly across a segment with several long gaps', () => {
    const first = point(0, 0, 0);
    const second = point(0, 0.001, 300_001);
    const third = point(0, 0.002, 600_002);

    const sections = splitTrack([[first, second, third]]);

    expect(sections).toEqual([[first], [second], [third]]);
  });

  it('preserves source arrays and point identity without mutation', () => {
    const first = Object.freeze(point(0, 0, 0));
    const second = Object.freeze(point(0, 0.001, 1_000));
    const source = Object.freeze([Object.freeze([first, second])]) as readonly TrackSegment[];

    const sections = splitTrack(source);

    expect(source).toHaveLength(1);
    expect(source[0]).toHaveLength(2);
    expect(sections).toHaveLength(1);
    expect(sections[0]).not.toBe(source[0]);
    expect(sections[0]?.[0]).toBe(first);
    expect(sections[0]?.[1]).toBe(second);
  });

  it('drops empty source segments while preserving the order of non-empty ones', () => {
    const first = point(0, 0, 0);
    const second = point(0, 0.001, 1_000);
    const source: readonly TrackSegment[] = [[], [first, second], []];

    expect(splitTrack(source)).toEqual([[first, second]]);
  });

  it('returns no sections for empty input', () => {
    expect(splitTrack([])).toEqual([]);
  });

  it('is deterministic for repeated execution', () => {
    const source: readonly TrackSegment[] = [
      [point(0, 0, 0), point(0, 0.001, 1_000), point(0, 0.002, 400_000)],
    ];

    expect(splitTrack(source)).toEqual(splitTrack(source));
  });
});
