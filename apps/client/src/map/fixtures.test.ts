import { describe, expect, it } from 'vitest';
import { DEFAULT_MAP_FIXTURE_ID, MAP_FIXTURES, getMapFixture } from './fixtures';

describe('synthetic map fixtures', () => {
  it('ships a mainland-China fixture and an overseas fixture', () => {
    expect(MAP_FIXTURES.map((fixture) => fixture.id)).toEqual(['mainland', 'overseas']);
    expect(getMapFixture(DEFAULT_MAP_FIXTURE_ID).id).toBe('mainland');
  });

  it('keeps WGS84 coordinate ranges and [longitude, latitude] ordering', () => {
    for (const fixture of MAP_FIXTURES) {
      expect(fixture.track.length).toBeGreaterThanOrEqual(3);

      for (const coordinate of fixture.track) {
        const [longitude, latitude] = coordinate;

        expect(longitude).toBeGreaterThanOrEqual(-180);
        expect(longitude).toBeLessThanOrEqual(180);
        expect(latitude).toBeGreaterThanOrEqual(-90);
        expect(latitude).toBeLessThanOrEqual(90);
      }
    }

    const mainland = getMapFixture('mainland');
    const overseas = getMapFixture('overseas');
    const [mainlandLongitude, mainlandLatitude] = mainland.track[0]!;
    const [overseasLongitude, overseasLatitude] = overseas.track[0]!;

    expect(mainlandLongitude).toBeGreaterThan(70);
    expect(mainlandLongitude).toBeLessThan(140);
    expect(mainlandLatitude).toBeGreaterThan(15);
    expect(mainlandLatitude).toBeLessThan(55);
    expect(overseasLongitude).toBeGreaterThan(-10);
    expect(overseasLongitude).toBeLessThan(5);
    expect(overseasLatitude).toBeGreaterThan(45);
    expect(overseasLatitude).toBeLessThan(60);
  });
});
