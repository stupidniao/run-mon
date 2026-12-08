import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { App } from './App';

afterEach(cleanup);

describe('App', () => {
  it('renders the RunMon heading', () => {
    render(<App />);

    expect(screen.getByRole('heading', { level: 1, name: 'RunMon' })).toBeDefined();
  });

  it('renders the empty library message', () => {
    render(<App />);

    expect(screen.getByText('No activities yet.')).toBeDefined();
  });

  it('renders a disabled Import GPX entry with a note that import is upcoming', () => {
    render(<App />);

    const importButton = screen.getByRole('button', { name: 'Import GPX' });

    expect(importButton).toBeInstanceOf(HTMLButtonElement);
    expect((importButton as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText(/import arrives in a later task/i)).toBeDefined();
  });
});
