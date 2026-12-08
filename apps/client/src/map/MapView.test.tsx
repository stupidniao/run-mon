import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { StrictMode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const maplibreMock = vi.hoisted(() => {
  type EventHandler = (event: unknown) => void;

  class FakeMap {
    static instances: FakeMap[] = [];
    static nextConstructorError: Error | null = null;

    readonly options: Record<string, unknown>;
    readonly sources = new Map<string, { type: string; data: unknown }>();
    readonly layers = new Map<string, { id: string; type: string }>();
    readonly styleCalls: unknown[] = [];
    readonly fitBoundsCalls: unknown[] = [];
    readonly handlers = new Map<string, Set<EventHandler>>();
    readonly canvas: HTMLCanvasElement;
    style: unknown;
    removed = false;

    constructor(options: Record<string, unknown>) {
      if (FakeMap.nextConstructorError) {
        const error = FakeMap.nextConstructorError;

        FakeMap.nextConstructorError = null;
        throw error;
      }

      this.options = options;
      this.canvas = document.createElement('canvas');
      FakeMap.instances.push(this);
    }

    on(event: string, handler: EventHandler) {
      const handlers = this.handlers.get(event) ?? new Set<EventHandler>();

      handlers.add(handler);
      this.handlers.set(event, handlers);

      return this;
    }

    off(event: string, handler: EventHandler) {
      this.handlers.get(event)?.delete(handler);

      return this;
    }

    getCanvas() {
      return this.canvas;
    }

    addSource(id: string, source: { type: string; data: unknown }) {
      this.sources.set(id, source);
    }

    removeSource(id: string) {
      this.sources.delete(id);
    }

    getSource(id: string) {
      return this.sources.get(id);
    }

    addLayer(layer: { id: string; type: string }) {
      this.layers.set(layer.id, layer);
    }

    removeLayer(id: string) {
      this.layers.delete(id);
    }

    getLayer(id: string) {
      return this.layers.get(id);
    }

    setStyle(style: unknown) {
      this.style = style;
      this.styleCalls.push(style);
    }

    isStyleLoaded() {
      return false;
    }

    fitBounds(bounds: unknown) {
      this.fitBoundsCalls.push(bounds);
    }

    remove() {
      this.removed = true;
      this.handlers.clear();
    }

    fire(event: string, payload?: unknown) {
      for (const handler of this.handlers.get(event) ?? []) {
        handler(payload);
      }
    }

    listenerCount(event: string) {
      return this.handlers.get(event)?.size ?? 0;
    }
  }

  class GPUInitializationError extends Error {
    constructor(message = 'WebGL2 is not available') {
      super(message);
      this.name = 'GPUInitializationError';
    }
  }

  return { FakeMap, GPUInitializationError };
});

vi.mock('maplibre-gl', () => ({
  Map: maplibreMock.FakeMap,
  GPUInitializationError: maplibreMock.GPUInitializationError,
  setWorkerUrl: () => {},
}));

vi.mock('./maplibre-worker', () => ({}));

import { App } from '../App';
import { MapView } from './MapView';
import { getMapFixture } from './fixtures';
import { MAP_STYLE_URL, TRACK_SOURCE_ID, TRACK_START_LAYER_ID } from './map-config';

type FakeMapInstance = InstanceType<typeof maplibreMock.FakeMap>;

const mainland = getMapFixture('mainland');
const overseas = getMapFixture('overseas');

afterEach(() => {
  cleanup();
  maplibreMock.FakeMap.instances.length = 0;
  maplibreMock.FakeMap.nextConstructorError = null;
});

function lastMap(): FakeMapInstance {
  const map = maplibreMock.FakeMap.instances.at(-1);

  if (!map) {
    throw new Error('Expected MapLibre to have been constructed.');
  }

  return map;
}

function fireStyleLoad(map: FakeMapInstance = lastMap()) {
  act(() => {
    map.fire('style.load');
  });
}

function fireStyleFailure(map: FakeMapInstance = lastMap()) {
  act(() => {
    map.fire('error', { error: new Error('Failed to load style') });
  });
}

function installedCoordinates(map: FakeMapInstance = lastMap()): unknown {
  const source = map.sources.get(TRACK_SOURCE_ID);

  if (!source) {
    throw new Error('Expected the synthetic track source to be installed.');
  }

  return (source.data as { geometry: { coordinates: unknown } }).geometry.coordinates;
}

describe('MapView', () => {
  it('installs the synthetic track and its start marker once the style loads', () => {
    render(<MapView track={mainland.track} />);

    expect(screen.getByText(/loading map/i)).toBeDefined();

    fireStyleLoad();

    expect(screen.queryByText(/loading map/i)).toBeNull();
    expect(installedCoordinates()).toEqual(mainland.track);
    expect(lastMap().layers.has(TRACK_START_LAYER_ID)).toBe(true);
    expect(lastMap().fitBoundsCalls).toHaveLength(1);
  });

  it('falls back to the bundled plain background when the remote style fails, keeping the route and retry', () => {
    render(<MapView track={mainland.track} />);

    fireStyleFailure();

    expect(screen.getByText(/plain local background/i)).toBeDefined();
    expect(screen.getByRole('button', { name: /retry map tiles/i })).toBeDefined();

    const fallbackStyle = lastMap().styleCalls.at(-1) as {
      layers: { type: string }[];
      sources: Record<string, unknown>;
      glyphs?: string;
      sprite?: string;
    };

    expect(fallbackStyle.sources).toEqual({});
    expect(fallbackStyle.layers.every((layer) => layer.type === 'background')).toBe(true);
    expect(fallbackStyle.glyphs).toBeUndefined();
    expect(fallbackStyle.sprite).toBeUndefined();

    fireStyleLoad();

    expect(installedCoordinates()).toEqual(mainland.track);
    expect(lastMap().layers.has(TRACK_START_LAYER_ID)).toBe(true);
  });

  it('retries the configured remote style from the fallback status', () => {
    render(<MapView track={mainland.track} />);

    fireStyleFailure();
    fireStyleLoad();

    fireEvent.click(screen.getByRole('button', { name: /retry map tiles/i }));

    expect(lastMap().styleCalls.at(-1)).toBe(MAP_STYLE_URL);
    expect(screen.getByText(/loading map/i)).toBeDefined();

    fireStyleLoad();

    expect(screen.queryByText(/plain local background/i)).toBeNull();
  });

  it('falls back when provider tiles fail after the remote style has loaded, keeping the route and retry', () => {
    render(<MapView track={mainland.track} />);

    fireStyleLoad();

    expect(installedCoordinates()).toEqual(mainland.track);
    expect(lastMap().styleCalls).toHaveLength(0);

    act(() => {
      lastMap().fire('error', {
        error: new Error('Failed to load tile'),
        sourceId: 'openmaptiles',
        tile: { tileID: { z: 12, x: 3371, y: 1551 } },
      });
    });

    expect(lastMap().styleCalls).toHaveLength(1);
    expect(lastMap().styleCalls.at(-1)).not.toBe(MAP_STYLE_URL);
    expect(screen.getByText(/plain local background/i)).toBeDefined();
    expect(screen.getByRole('button', { name: /retry map tiles/i })).toBeDefined();
    expect(maplibreMock.FakeMap.instances).toHaveLength(1);

    fireStyleLoad();

    expect(installedCoordinates()).toEqual(mainland.track);
    expect(lastMap().layers.has(TRACK_START_LAYER_ID)).toBe(true);
  });

  it('ignores repeated provider errors while falling back and recovers through retry', () => {
    render(<MapView track={mainland.track} />);

    fireStyleLoad();

    const providerError = {
      error: new Error('Failed to load tile'),
      sourceId: 'openmaptiles',
      tile: { tileID: { z: 12, x: 3371, y: 1551 } },
    };

    act(() => {
      lastMap().fire('error', providerError);
      lastMap().fire('error', providerError);
      lastMap().fire('error', providerError);
    });

    expect(lastMap().styleCalls).toHaveLength(1);
    expect(screen.getByText(/plain local background/i)).toBeDefined();
    expect(screen.queryByRole('alert')).toBeNull();

    fireStyleLoad();
    fireEvent.click(screen.getByRole('button', { name: /retry map tiles/i }));

    expect(lastMap().styleCalls).toHaveLength(2);
    expect(lastMap().styleCalls.at(-1)).toBe(MAP_STYLE_URL);

    fireStyleLoad();

    expect(screen.queryByText(/plain local background/i)).toBeNull();

    act(() => {
      lastMap().fire('error', providerError);
    });

    expect(lastMap().styleCalls).toHaveLength(3);
    expect(screen.getByText(/plain local background/i)).toBeDefined();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('shows an accessible retry when GPU initialization fails and keeps the library usable', () => {
    maplibreMock.FakeMap.nextConstructorError = new maplibreMock.GPUInitializationError();

    render(<App />);

    expect(screen.getByRole('alert').textContent).toMatch(/WebGL2/i);
    expect(screen.getByText(/retrying will not add GPU support/i)).toBeDefined();
    expect(screen.getByRole('button', { name: /retry map/i })).toBeDefined();
    expect(screen.getByRole('button', { name: 'Import GPX' })).toBeDefined();

    fireEvent.click(screen.getByRole('button', { name: /retry map/i }));

    expect(maplibreMock.FakeMap.instances).toHaveLength(1);
    expect(screen.queryByRole('alert')).toBeNull();

    fireStyleLoad();

    expect(screen.queryByText(/loading map/i)).toBeNull();
  });

  it('shows a retry when the WebGL context is lost and rebuilds the map on retry', () => {
    render(<MapView track={mainland.track} />);

    fireStyleLoad();

    const firstMap = lastMap();

    act(() => {
      firstMap.canvas.dispatchEvent(new Event('webglcontextlost'));
    });

    expect(screen.getByRole('alert').textContent).toMatch(/context was lost/i);
    expect(screen.getByRole('button', { name: /retry map/i })).toBeDefined();

    fireEvent.click(screen.getByRole('button', { name: /retry map/i }));

    expect(firstMap.removed).toBe(true);
    expect(maplibreMock.FakeMap.instances).toHaveLength(2);
    expect(lastMap()).not.toBe(firstMap);
    expect(lastMap().removed).toBe(false);
  });

  it('reinstalls the latest track after a style reload without stale updates', () => {
    const { rerender } = render(<MapView track={mainland.track} />);

    fireStyleLoad();
    rerender(<MapView track={overseas.track} />);

    expect(installedCoordinates()).toEqual(overseas.track);

    fireStyleLoad();

    expect(installedCoordinates()).toEqual(overseas.track);
  });

  it('keeps the latest track when a failed style falls back after a fixture switch', () => {
    const { rerender } = render(<MapView track={mainland.track} />);

    rerender(<MapView track={overseas.track} />);
    fireStyleFailure();
    fireStyleLoad();

    expect(installedCoordinates()).toEqual(overseas.track);
  });

  it('disposes the map and its listeners on unmount', () => {
    const { unmount } = render(<MapView track={mainland.track} />);

    fireStyleLoad();

    const map = lastMap();

    unmount();

    expect(map.removed).toBe(true);
    expect(map.listenerCount('error')).toBe(0);
    expect(map.listenerCount('style.load')).toBe(0);

    act(() => {
      map.fire('error', {
        error: new Error('late tile error from a disposed map'),
        sourceId: 'openmaptiles',
        tile: { tileID: { z: 12, x: 3371, y: 1551 } },
      });
    });

    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.queryByText(/plain local background/i)).toBeNull();
  });

  it('leaves exactly one live map instance under React StrictMode', () => {
    render(
      <StrictMode>
        <MapView track={mainland.track} />
      </StrictMode>,
    );

    const liveMaps = maplibreMock.FakeMap.instances.filter((map) => !map.removed);

    expect(liveMaps).toHaveLength(1);
  });
});
