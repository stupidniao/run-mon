import { describe, expect, it } from 'vitest';
import {
  OPENFREEMAP_LIBERTY_STYLE_URL,
  buildLineFeature,
  buildStartMarker,
  getTrackBounds,
  resolveMapStyleUrl,
} from './map-config';

const mainlandTrack = [
  [116.39, 40.01],
  [116.395, 40.012],
  [116.4, 40.011],
] as const;

const overseasTrack = [
  [-0.176, 51.507],
  [-0.172, 51.508],
  [-0.168, 51.506],
] as const;

describe('map-config', () => {
  it('keeps fixture coordinates in [longitude, latitude] order', () => {
    const line = buildLineFeature(mainlandTrack);

    expect(line?.geometry.coordinates).toEqual([
      [116.39, 40.01],
      [116.395, 40.012],
      [116.4, 40.011],
    ]);
    expect(buildStartMarker(mainlandTrack)?.geometry.coordinates).toEqual([116.39, 40.01]);

    const overseasLine = buildLineFeature(overseasTrack);

    expect(overseasLine?.geometry.coordinates[0]).toEqual([-0.176, 51.507]);
  });

  it('computes bounded fit boxes around the mainland and overseas routes', () => {
    expect(getTrackBounds(mainlandTrack)).toEqual({
      southwest: [116.39, 40.01],
      northeast: [116.4, 40.012],
    });
    expect(getTrackBounds(overseasTrack)).toEqual({
      southwest: [-0.176, 51.506],
      northeast: [-0.168, 51.508],
    });
  });

  it('does not emit a route for an empty track', () => {
    expect(buildLineFeature([])).toBeNull();
    expect(buildStartMarker([])).toBeNull();
    expect(getTrackBounds([])).toBeNull();
  });

  it('uses a configured style URL and otherwise defaults to OpenFreeMap Liberty', () => {
    expect(resolveMapStyleUrl('https://maps.example.test/style.json')).toBe(
      'https://maps.example.test/style.json',
    );
    expect(resolveMapStyleUrl(undefined)).toBe(OPENFREEMAP_LIBERTY_STYLE_URL);
    expect(resolveMapStyleUrl('   ')).toBe(OPENFREEMAP_LIBERTY_STYLE_URL);
  });
});
