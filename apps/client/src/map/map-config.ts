export type LngLat = readonly [longitude: number, latitude: number];

export interface TrackBounds {
  readonly southwest: LngLat;
  readonly northeast: LngLat;
}

export interface GeoJsonLineFeature {
  readonly type: 'Feature';
  readonly properties: { readonly kind: 'synthetic-track' };
  readonly geometry: {
    readonly type: 'LineString';
    readonly coordinates: number[][];
  };
}

export interface GeoJsonPointFeature {
  readonly type: 'Feature';
  readonly properties: { readonly kind: 'synthetic-start-marker' };
  readonly geometry: {
    readonly type: 'Point';
    readonly coordinates: number[];
  };
}

export const OPENFREEMAP_LIBERTY_STYLE_URL = 'https://tiles.openfreemap.org/styles/liberty';

export const OPENSTREETMAP_COPYRIGHT_URL = 'https://www.openstreetmap.org/copyright';
export const OPENFREEMAP_URL = 'https://openfreemap.org/';

export const TRACK_SOURCE_ID = 'runmon-synthetic-track';
export const TRACK_START_SOURCE_ID = 'runmon-synthetic-start';
export const TRACK_LINE_LAYER_ID = 'runmon-synthetic-track-line';
export const TRACK_START_LAYER_ID = 'runmon-synthetic-track-start';

/**
 * Resolve the vector style used for the remote base map. The default is a
 * no-key public style; deployments may point the build at another compatible
 * style through an ignored `.env.local` file.
 */
export function resolveMapStyleUrl(configured: string | undefined): string {
  const trimmed = configured?.trim();

  return trimmed && trimmed.length > 0 ? trimmed : OPENFREEMAP_LIBERTY_STYLE_URL;
}

export const MAP_STYLE_URL = resolveMapStyleUrl(import.meta.env.VITE_MAP_STYLE_URL);

/** Coordinates are `[longitude, latitude]` WGS84, matching GeoJSON. */
export function getTrackBounds(track: readonly LngLat[]): TrackBounds | null {
  const first = track[0];

  if (!first) {
    return null;
  }

  let minLongitude = first[0];
  let maxLongitude = first[0];
  let minLatitude = first[1];
  let maxLatitude = first[1];

  for (const [longitude, latitude] of track) {
    minLongitude = Math.min(minLongitude, longitude);
    maxLongitude = Math.max(maxLongitude, longitude);
    minLatitude = Math.min(minLatitude, latitude);
    maxLatitude = Math.max(maxLatitude, latitude);
  }

  return {
    southwest: [minLongitude, minLatitude],
    northeast: [maxLongitude, maxLatitude],
  };
}

export function buildLineFeature(track: readonly LngLat[]): GeoJsonLineFeature | null {
  if (track.length < 2) {
    return null;
  }

  return {
    type: 'Feature',
    properties: { kind: 'synthetic-track' },
    geometry: {
      type: 'LineString',
      coordinates: track.map(([longitude, latitude]) => [longitude, latitude]),
    },
  };
}

export function buildStartMarker(track: readonly LngLat[]): GeoJsonPointFeature | null {
  const start = track[0];

  if (!start) {
    return null;
  }

  return {
    type: 'Feature',
    properties: { kind: 'synthetic-start-marker' },
    geometry: {
      type: 'Point',
      coordinates: [start[0], start[1]],
    },
  };
}
