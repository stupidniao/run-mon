import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { NATIVE_STORAGE_CONTRACT_MARKER, StoragePoc } from './StoragePoc';

afterEach(cleanup);

describe('StoragePoc', () => {
  it('renders a passing native contract report and the debug-only marker', async () => {
    render(<StoragePoc runContract={async () => ({ passed: 7, failures: [] })} />);

    expect(await screen.findByText(/PASS — 7 scenarios passed/)).toBeDefined();
    expect(screen.getByText(/not part of the product app/i)).toBeDefined();
    expect(screen.getByText(/Force-stop, same-signature APK upgrade/i)).toBeDefined();
    expect(
      document.querySelector(`[data-contract-marker="${NATIVE_STORAGE_CONTRACT_MARKER}"]`),
    ).not.toBeNull();
  });

  it('shows failure details instead of a false pass', async () => {
    render(
      <StoragePoc
        runContract={async () => ({
          passed: 6,
          failures: ['legacy migration: missing chunk'],
        })}
      />,
    );

    expect(await screen.findByText(/FAIL — 6 scenarios passed/)).toBeDefined();
    expect(screen.getByText('legacy migration: missing chunk')).toBeDefined();
  });

  it('shows a runner error instead of claiming the contract passed', async () => {
    render(
      <StoragePoc
        runContract={async () => {
          throw new Error('CapacitorSQLite plugin is not available');
        }}
      />,
    );

    expect(await screen.findByText(/Contract runner failed/)).toBeDefined();
    await waitFor(() => {
      expect(screen.getByText(/CapacitorSQLite plugin is not available/)).toBeDefined();
    });
    expect(screen.queryByText(/PASS/)).toBeNull();
  });
});
