import type { Activity, TrackPoint } from '@runmon/core';
import { createDexieHarness } from '../src/dexie-harness';
import { runRepositoryContract, sha256Hex } from '../src/repository.contract';

const CONTRACT_DATABASE = 'runmon-browser-contract';
const DURABILITY_DATABASE = 'runmon-browser-durability';
const PRIOR_RESULT_KEY = 'runmon-storage-browser-evidence';
const MODE = new URLSearchParams(window.location.search).get('mode') ?? 'run';

type BrowserReport = {
  environment: 'actual-browser';
  phase: 'run' | 'reopen' | 'error';
  ok: boolean;
  contract?: {
    passed: number;
    failures: readonly string[];
  };
  persistence?: {
    sentinelFound: boolean;
    bytesEqual: boolean;
    segmentsEqual: boolean;
    schemaVersion: number | null;
  };
  priorRun?: {
    present: boolean;
    contractOk: boolean;
    passed: number;
    sentinelOk: boolean;
  };
  diagnostics: {
    userAgent: string;
    secureContext: boolean;
    indexedDb: boolean;
    webCrypto: boolean;
  };
  error?: string;
};

function bytesEqual(left: Uint8Array, right: Uint8Array): boolean {
  if (left.byteLength !== right.byteLength) return false;
  for (let index = 0; index < left.byteLength; index += 1) {
    if (left[index] !== right[index]) return false;
  }
  return true;
}

function segmentsEqual(
  left: readonly (readonly TrackPoint[])[],
  right: readonly (readonly TrackPoint[])[],
): boolean {
  if (left.length !== right.length) return false;
  for (let segmentIndex = 0; segmentIndex < left.length; segmentIndex += 1) {
    const leftSegment = left[segmentIndex] ?? [];
    const rightSegment = right[segmentIndex] ?? [];
    if (leftSegment.length !== rightSegment.length) return false;
    for (let pointIndex = 0; pointIndex < leftSegment.length; pointIndex += 1) {
      const leftPoint = leftSegment[pointIndex];
      const rightPoint = rightSegment[pointIndex];
      if (
        !leftPoint ||
        !rightPoint ||
        leftPoint.latitude !== rightPoint.latitude ||
        leftPoint.longitude !== rightPoint.longitude ||
        leftPoint.timestampMs !== rightPoint.timestampMs
      ) {
        return false;
      }
    }
  }
  return true;
}

async function buildSentinel(): Promise<Activity> {
  const rawBytes = Uint8Array.from([
    0x52, 0x75, 0x6e, 0x4d, 0x6f, 0x6e, 0x00, 0xff, 0x80, 0x0a, 0x0d, 0x1b,
  ]);
  const id = await sha256Hex(rawBytes);
  return {
    id,
    sha256: id,
    fileName: 'browser-persistence.gpx',
    name: 'Browser persistence sentinel',
    importedAtMs: 1_710_000_000_000,
    rawBytes,
    segments: [
      [
        { latitude: 31.2304, longitude: 121.4737, timestampMs: 1_700_000_000_000 },
        { latitude: 31.2305, longitude: 121.4738, timestampMs: 1_700_000_001_000 },
      ],
      [
        { latitude: 31.2306, longitude: 121.4739, timestampMs: null },
        { latitude: 31.2307, longitude: 121.474, timestampMs: null },
      ],
    ],
    timingMode: 'recorded',
    startedAtMs: 1_700_000_000_000,
    durationMs: 1_000,
    parserVersion: 1,
  };
}

function diagnostics(): BrowserReport['diagnostics'] {
  return {
    userAgent: navigator.userAgent,
    secureContext: window.isSecureContext,
    indexedDb: typeof indexedDB !== 'undefined',
    webCrypto: Boolean(globalThis.crypto?.subtle),
  };
}

function render(report: BrowserReport): void {
  const output = document.querySelector<HTMLPreElement>('#result');
  if (!output) throw new Error('result element is missing');
  output.textContent = JSON.stringify(report, null, 2);
  output.dataset.done = 'true';
  document.title = report.ok ? 'PASS' : 'FAIL';
}

async function runContractPhase(): Promise<BrowserReport> {
  const sentinel = await buildSentinel();
  const durability = createDexieHarness({ databaseName: DURABILITY_DATABASE });
  await durability.reset();
  const writer = await durability.open();
  await writer.insert(sentinel);
  await writer.close();

  const contract = await runRepositoryContract(
    createDexieHarness({ databaseName: CONTRACT_DATABASE }),
  );

  const reader = await durability.open();
  const stored = await reader.get(sentinel.id);
  const schemaVersion = durability.getDatabase()?.verno ?? null;
  await reader.close();

  const sentinelFound = stored !== null;
  const bytesOk = stored !== null && bytesEqual(stored.rawBytes, sentinel.rawBytes);
  const segmentsOk = stored !== null && segmentsEqual(stored.segments, sentinel.segments);
  const contractOk = contract.failures.length === 0;
  const sentinelOk = sentinelFound && bytesOk && segmentsOk;

  localStorage.setItem(
    PRIOR_RESULT_KEY,
    JSON.stringify({
      contractOk,
      passed: contract.passed,
      failures: contract.failures,
      sentinelOk,
      at: new Date().toISOString(),
    }),
  );

  return {
    environment: 'actual-browser',
    phase: 'run',
    ok: contractOk && sentinelOk,
    contract: { passed: contract.passed, failures: contract.failures },
    persistence: {
      sentinelFound,
      bytesEqual: bytesOk,
      segmentsEqual: segmentsOk,
      schemaVersion,
    },
    diagnostics: diagnostics(),
  };
}

async function reopenPhase(): Promise<BrowserReport> {
  const priorRaw = localStorage.getItem(PRIOR_RESULT_KEY);
  const prior = priorRaw
    ? (JSON.parse(priorRaw) as {
        contractOk: boolean;
        passed: number;
        sentinelOk: boolean;
      })
    : null;

  const sentinel = await buildSentinel();
  const durability = createDexieHarness({ databaseName: DURABILITY_DATABASE });
  const reader = await durability.open();
  const stored = await reader.get(sentinel.id);
  const schemaVersion = durability.getDatabase()?.verno ?? null;
  await reader.close();

  const sentinelFound = stored !== null;
  const bytesOk = stored !== null && bytesEqual(stored.rawBytes, sentinel.rawBytes);
  const segmentsOk = stored !== null && segmentsEqual(stored.segments, sentinel.segments);
  const sentinelOk = sentinelFound && bytesOk && segmentsOk;

  return {
    environment: 'actual-browser',
    phase: 'reopen',
    ok: sentinelOk && prior !== null && prior.contractOk && prior.sentinelOk,
    persistence: {
      sentinelFound,
      bytesEqual: bytesOk,
      segmentsEqual: segmentsOk,
      schemaVersion,
    },
    priorRun: {
      present: prior !== null,
      contractOk: prior?.contractOk ?? false,
      passed: prior?.passed ?? 0,
      sentinelOk: prior?.sentinelOk ?? false,
    },
    diagnostics: diagnostics(),
  };
}

async function main(): Promise<void> {
  if (MODE === 'reopen') {
    render(await reopenPhase());
    return;
  }
  render(await runContractPhase());
}

void main().catch((error: unknown) => {
  render({
    environment: 'actual-browser',
    phase: 'error',
    ok: false,
    diagnostics: diagnostics(),
    error: error instanceof Error ? `${error.name}: ${error.message}` : String(error),
  });
});
