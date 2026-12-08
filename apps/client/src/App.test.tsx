import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('./map/MapView', () => ({
  MapView: () => null,
}));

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

  it('renders the map PoC with a region switch between mainland and overseas fixtures', () => {
    render(<App />);

    expect(screen.getByRole('heading', { level: 2, name: 'Map PoC' })).toBeDefined();

    const region = screen.getByLabelText('Map region') as HTMLSelectElement;

    expect(region.value).toBe('mainland');
    expect(screen.getByText(/Beijing/i)).toBeDefined();

    fireEvent.change(region, { target: { value: 'overseas' } });

    expect(screen.getByText(/London/i)).toBeDefined();
    expect(screen.queryByText(/Beijing/i)).toBeNull();
  });

  it('keeps visible map attribution and keeps the library available', () => {
    render(<App />);

    expect(screen.getByRole('link', { name: /OpenStreetMap contributors/i })).toBeDefined();
    expect(screen.getByRole('link', { name: /OpenFreeMap/i })).toBeDefined();
    expect(screen.getByRole('button', { name: 'Import GPX' })).toBeDefined();
  });
});
