import type { LngLat } from './map-config';

export type MapFixtureId = 'mainland' | 'overseas';

export interface MapFixture {
  readonly id: MapFixtureId;
  readonly label: string;
  readonly description: string;
  readonly track: readonly LngLat[];
}

/**
 * Synthetic WGS84 tracks only. They are hand-authored loops used to exercise the
 * map surface in both target regions; they are not imported GPX or real GPS.
 */
export const MAP_FIXTURES: readonly MapFixture[] = [
  {
    id: 'mainland',
    label: 'Mainland China',
    description: 'Synthetic WGS84 loop near the Olympic Forest Park, Beijing.',
    track: [
      [116.39, 40.01],
      [116.3915, 40.0112],
      [116.3935, 40.0122],
      [116.3955, 40.0128],
      [116.397, 40.0118],
      [116.3955, 40.0108],
      [116.3925, 40.0102],
      [116.39, 40.01],
    ],
  },
  {
    id: 'overseas',
    label: 'Overseas',
    description: 'Synthetic WGS84 loop near Hyde Park, London.',
    track: [
      [-0.176, 51.507],
      [-0.1735, 51.508],
      [-0.17, 51.5085],
      [-0.1665, 51.5078],
      [-0.168, 51.5062],
      [-0.172, 51.5058],
      [-0.175, 51.5062],
      [-0.176, 51.507],
    ],
  },
];

export const DEFAULT_MAP_FIXTURE_ID: MapFixtureId = 'mainland';

export function getMapFixture(id: MapFixtureId): MapFixture {
  const fixture = MAP_FIXTURES.find((candidate) => candidate.id === id);

  if (!fixture) {
    throw new Error(`Unknown map fixture: ${id}`);
  }

  return fixture;
}
