export type TrackPoint = {
  latitude: number;
  longitude: number;
  timestampMs: number | null;
};

export type TrackSegment = readonly TrackPoint[];

export type ParsedTrack = {
  name: string | null;
  segments: readonly TrackSegment[];
  timingMode: 'recorded' | 'distance';
  startedAtMs: number | null;
  durationMs: number | null;
  parserVersion: 1;
};

/**
 * A fully imported activity. The original file bytes and the parsed source
 * segments are both retained: `segments` is the parser output, not a derived
 * replay representation.
 *
 * V1 imports one GPX file per activity, so `id` is the lowercase hexadecimal
 * SHA-256 of `rawBytes` and therefore always equals `sha256`.
 */
export interface Activity extends ParsedTrack {
  id: string;
  sha256: string;
  fileName: string;
  rawBytes: Uint8Array;
  importedAtMs: number;
}

/**
 * List projection. It deliberately excludes `rawBytes` and `segments` so a
 * library query never has to load track data.
 */
export type ActivitySummary = Pick<
  Activity,
  'id' | 'name' | 'fileName' | 'startedAtMs' | 'importedAtMs'
>;
