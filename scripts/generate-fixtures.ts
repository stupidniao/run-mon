import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const MAX_GENERATED_POINTS = 100_000;
const START_MS = Date.UTC(2026, 0, 1);

interface GenerateOptions {
  readonly points: number;
  readonly seed: number;
}

type Random = () => number;

/** Small deterministic linear congruential generator so fixtures are reproducible. */
function createRandom(seed: number): Random {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1_664_525) + 1_013_904_223) >>> 0;
    return state / 0x1_0000_0000;
  };
}

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.min(maximum, Math.max(minimum, value));
}

function wrapLongitude(longitude: number): number {
  if (longitude > 180) return longitude - 360;
  if (longitude < -180) return longitude + 360;
  return longitude;
}

/**
 * Builds a synthetic GPX 1.1 document with strictly increasing recorded times.
 * The random walk starts near Shanghai but contains no real or private track.
 */
export function generateSyntheticGpx({ points, seed }: GenerateOptions): string {
  const pointCount = Math.round(clamp(points, 2, MAX_GENERATED_POINTS));
  const random = createRandom(seed);
  const lines = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<gpx version="1.1" creator="RunMon synthetic fixture generator" xmlns="http://www.topografix.com/GPX/1/1">',
    '  <metadata>',
    `    <name>Synthetic ${pointCount} point track</name>`,
    '  </metadata>',
    '  <trk>',
    '    <trkseg>',
  ];

  let latitude = 31.2304;
  let longitude = 121.4737;

  for (let index = 0; index < pointCount; index += 1) {
    latitude = clamp(latitude + (random() - 0.5) * 0.0004, -89.9, 89.9);
    longitude = wrapLongitude(longitude + (random() - 0.5) * 0.0004);
    const timestamp = new Date(START_MS + index * 5_000).toISOString();
    lines.push(
      `      <trkpt lat="${latitude.toFixed(7)}" lon="${longitude.toFixed(7)}"><time>${timestamp}</time></trkpt>`,
    );
  }

  lines.push('    </trkseg>', '  </trk>', '</gpx>', '');
  return lines.join('\n');
}

function readOption(argv: readonly string[], name: string, fallback: string): string {
  const index = argv.indexOf(name);
  if (index === -1) return fallback;
  const value = argv[index + 1];
  if (value === undefined) throw new Error(`Missing value for ${name}`);
  return value;
}

function main(): void {
  const argv = process.argv.slice(2);
  const points = Number(readOption(argv, '--points', '1000'));
  const seed = Number(readOption(argv, '--seed', '42'));
  const out = resolve(readOption(argv, '--out', 'fixtures/gpx/generated/synthetic-1000.gpx'));

  if (!Number.isInteger(points) || points < 2 || points > MAX_GENERATED_POINTS) {
    throw new Error(`--points must be an integer between 2 and ${MAX_GENERATED_POINTS}`);
  }
  if (!Number.isInteger(seed) || seed < 0) {
    throw new Error('--seed must be a non-negative integer');
  }

  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, generateSyntheticGpx({ points, seed }), 'utf8');
  console.log(`Wrote ${points} synthetic points to ${out}`);
}

const entryPoint = process.argv[1];
if (entryPoint !== undefined && import.meta.url === pathToFileURL(entryPoint).href) {
  main();
}
