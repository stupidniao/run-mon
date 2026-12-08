import { useEffect, useState } from 'react';
import type { JSX } from 'react';
import type { ContractReport } from '@runmon/storage';

/**
 * Marker rendered only by the isolated native contract bundle. The production
 * storage guard fails if this string appears in a normal Web or Android build.
 */
export const NATIVE_STORAGE_CONTRACT_MARKER = 'RUNMON_NATIVE_STORAGE_HARNESS_V1';

export type StorageContractRunner = () => Promise<ContractReport>;

const runNativeContract: StorageContractRunner = async () => {
  const [{ createCapacitorSqliteHarness }, { runRepositoryContract }] = await Promise.all([
    import('@runmon/storage/native-harness'),
    import('@runmon/storage'),
  ]);
  return runRepositoryContract(createCapacitorSqliteHarness());
};

type ContractState =
  | { status: 'running' }
  | { status: 'done'; report: ContractReport }
  | { status: 'error'; message: string };

/**
 * Debug-only native storage contract screen. It is loaded by the isolated
 * `contract.html` entry and is never part of the product App entry.
 */
export function StoragePoc({
  runContract = runNativeContract,
}: {
  runContract?: StorageContractRunner;
}): JSX.Element {
  const [state, setState] = useState<ContractState>({ status: 'running' });

  useEffect(() => {
    let active = true;
    setState({ status: 'running' });
    runContract().then(
      (report) => {
        if (active) {
          // Capacitor forwards console output to Android logcat, which lets a
          // debug device/emulator run capture the report without a DOM bridge.
          console.info(`${NATIVE_STORAGE_CONTRACT_MARKER} ${JSON.stringify(report)}`);
          setState({ status: 'done', report });
        }
      },
      (error: unknown) => {
        if (active) {
          const message = error instanceof Error ? error.message : String(error);
          console.error(`${NATIVE_STORAGE_CONTRACT_MARKER} ERROR ${message}`);
          setState({ status: 'error', message });
        }
      },
    );
    return () => {
      active = false;
    };
  }, [runContract]);

  const passed = state.status === 'done' && state.report.failures.length === 0;

  return (
    <main className="app-shell" data-contract-marker={NATIVE_STORAGE_CONTRACT_MARKER}>
      <header className="app-header">
        <h1 className="app-title">RunMon native storage contract</h1>
        <p className="app-subtitle">
          Debug-only Android SQLite contract runner. This page is not part of the product app.
        </p>
      </header>

      {state.status === 'running' ? (
        <p role="status">Running the shared repository contract against Capacitor SQLite…</p>
      ) : null}

      {state.status === 'error' ? (
        <section aria-labelledby="contract-error">
          <h2 id="contract-error">Contract runner failed</h2>
          <pre>{state.message}</pre>
        </section>
      ) : null}

      {state.status === 'done' ? (
        <section aria-labelledby="contract-result">
          <h2 id="contract-result">Contract result</h2>
          <p data-contract-ok={passed ? 'true' : 'false'}>
            {passed ? 'PASS' : 'FAIL'} — {state.report.passed} scenarios passed
          </p>
          {state.report.failures.length > 0 ? (
            <ul>
              {state.report.failures.map((failure) => (
                <li key={failure}>{failure}</li>
              ))}
            </ul>
          ) : null}
        </section>
      ) : null}

      <p className="note">
        Force-stop, same-signature APK upgrade and bridge performance are separate physical-device
        gates and are not claimed by this runner.
      </p>
    </main>
  );
}
