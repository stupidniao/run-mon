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
