import { useEffect, useRef, useState } from 'react';
import type { JSX } from 'react';
import { GPUInitializationError, Map as MapLibreMap } from 'maplibre-gl';
import type { StyleSpecification } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import './maplibre-worker';
import offlineStyle from './offline-style.json';
import {
  MAP_STYLE_URL,
  TRACK_LINE_LAYER_ID,
  TRACK_SOURCE_ID,
  TRACK_START_LAYER_ID,
  TRACK_START_SOURCE_ID,
  buildLineFeature,
  buildStartMarker,
  getTrackBounds,
  type LngLat,
} from './map-config';

export interface MapViewProps {
  /** Synthetic route as `[longitude, latitude]` WGS84 pairs. */
  track: readonly LngLat[];
}

type MapStatus =
  | { readonly kind: 'loading' }
  | { readonly kind: 'ready' }
  | { readonly kind: 'fallback' }
  | { readonly kind: 'error'; readonly reason: 'gpu' | 'context' | 'unknown' };

const LOCAL_FALLBACK_STYLE = offlineStyle as unknown as StyleSpecification;

interface MapLibreErrorLike {
  readonly error?: { readonly message?: unknown };
  readonly sourceId?: unknown;
  readonly tile?: unknown;
}

/**
 * A provider failure is either a style that never finished loading or a
 * source/tile error after the style loaded. Once the local fallback is active,
 * later errors are ignored so repeated tile failures cannot reset in a loop.
 */
function isProviderFailure(event: unknown, styleReady: boolean): boolean {
  if (!styleReady) {
    return true;
  }

  if (!event || typeof event !== 'object') {
    return false;
  }

  const { error, sourceId, tile } = event as MapLibreErrorLike;

  if (typeof sourceId === 'string' && sourceId.length > 0) {
    return true;
  }

  if (tile) {
    return true;
  }

  const message = error?.message;

  return typeof message === 'string' && /style|tile|source|network|fetch|load/i.test(message);
}

const ERROR_MESSAGES: Record<Extract<MapStatus, { kind: 'error' }>['reason'], string> = {
  gpu: 'The map engine could not start because WebGL2 is unavailable on this device or WebView. Retrying will not add GPU support; the rest of RunMon still works.',
  context:
    'The map graphics context was lost. Retry to rebuild the map; the rest of RunMon still works.',
  unknown: 'The map could not start. Retry to rebuild the map; the rest of RunMon still works.',
};

function fitMapToTrack(map: MapLibreMap, track: readonly LngLat[]): void {
  const bounds = getTrackBounds(track);

  if (!bounds) {
    return;
  }

  map.fitBounds(
    [
      [bounds.southwest[0], bounds.southwest[1]],
      [bounds.northeast[0], bounds.northeast[1]],
    ],
    { padding: 48, duration: 0, maxZoom: 15 },
  );
}

/**
 * Reinstall the synthetic line and start marker from the current track. Layers
 * are removed first so a style reset or fallback cannot leave stale features.
 */
function installSyntheticTrack(map: MapLibreMap, track: readonly LngLat[]): void {
  const line = buildLineFeature(track);
  const marker = buildStartMarker(track);

  if (map.getLayer(TRACK_START_LAYER_ID)) {
    map.removeLayer(TRACK_START_LAYER_ID);
  }

  if (map.getLayer(TRACK_LINE_LAYER_ID)) {
    map.removeLayer(TRACK_LINE_LAYER_ID);
  }

  if (map.getSource(TRACK_START_SOURCE_ID)) {
    map.removeSource(TRACK_START_SOURCE_ID);
  }

  if (map.getSource(TRACK_SOURCE_ID)) {
    map.removeSource(TRACK_SOURCE_ID);
  }

  if (line) {
    map.addSource(TRACK_SOURCE_ID, { type: 'geojson', data: line });
    map.addLayer({
      id: TRACK_LINE_LAYER_ID,
      type: 'line',
      source: TRACK_SOURCE_ID,
      layout: {
        'line-cap': 'round',
        'line-join': 'round',
      },
      paint: {
        'line-color': '#e4572e',
        'line-width': 4,
        'line-opacity': 0.95,
      },
    });
  }

  if (marker) {
    map.addSource(TRACK_START_SOURCE_ID, { type: 'geojson', data: marker });
    map.addLayer({
      id: TRACK_START_LAYER_ID,
      type: 'circle',
      source: TRACK_START_SOURCE_ID,
      paint: {
        'circle-radius': 8,
        'circle-color': '#ffd166',
        'circle-stroke-color': '#10231c',
        'circle-stroke-width': 2,
      },
    });
  }
}

export function MapView({ track }: MapViewProps): JSX.Element {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const trackRef = useRef<readonly LngLat[]>(track);
  const modeRef = useRef<'remote' | 'offline'>('remote');
  const styleReadyRef = useRef(false);
  const [status, setStatus] = useState<MapStatus>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);

  trackRef.current = track;

  useEffect(() => {
    const container = containerRef.current;

    if (!container) {
      return undefined;
    }

    let disposed = false;
    let map: MapLibreMap | null = null;

    modeRef.current = 'remote';
    styleReadyRef.current = false;

    const install = () => {
      if (!map || disposed) {
        return;
      }

      installSyntheticTrack(map, trackRef.current);
      fitMapToTrack(map, trackRef.current);
    };

    const handleStyleLoad = () => {
      if (disposed) {
        return;
      }

      styleReadyRef.current = true;
      install();
      setStatus(modeRef.current === 'remote' ? { kind: 'ready' } : { kind: 'fallback' });
    };

    const handleMapError = (event: unknown) => {
      if (!map || disposed) {
        return;
      }

      // Errors while already on the local fallback (including repeated tile
      // failures and late events) are not destructive transitions.
      if (modeRef.current !== 'remote' || !isProviderFailure(event, styleReadyRef.current)) {
        return;
      }

      // A remote style or its tile sources failed. Switch to the bundled plain
      // style once and keep the synthetic track visible with a retry action.
      modeRef.current = 'offline';
      styleReadyRef.current = false;

      try {
        map.setStyle(LOCAL_FALLBACK_STYLE);
        setStatus({ kind: 'fallback' });
      } catch {
        setStatus({ kind: 'error', reason: 'unknown' });
      }
    };

    const handleContextLost = (event: Event) => {
      event.preventDefault();

      if (!disposed) {
        setStatus({ kind: 'error', reason: 'context' });
      }
    };

    try {
      const bounds = getTrackBounds(trackRef.current);
      const center: [number, number] = bounds
        ? [
            (bounds.southwest[0] + bounds.northeast[0]) / 2,
            (bounds.southwest[1] + bounds.northeast[1]) / 2,
          ]
        : [0, 0];

      map = new MapLibreMap({
        container,
        style: MAP_STYLE_URL,
        center,
        zoom: bounds ? 12 : 1,
      });
    } catch (error) {
      setStatus({
        kind: 'error',
        reason: error instanceof GPUInitializationError ? 'gpu' : 'unknown',
      });

      return undefined;
    }

    const activeMap = map;
    const canvas = activeMap.getCanvas();

    mapRef.current = activeMap;
    canvas?.addEventListener('webglcontextlost', handleContextLost);
    activeMap.on('style.load', handleStyleLoad);
    activeMap.on('error', handleMapError);

    return () => {
      disposed = true;
      canvas?.removeEventListener('webglcontextlost', handleContextLost);
      activeMap.off('style.load', handleStyleLoad);
      activeMap.off('error', handleMapError);
      activeMap.remove();

      if (mapRef.current === activeMap) {
        mapRef.current = null;
      }

      styleReadyRef.current = false;
    };
  }, [attempt]);

  useEffect(() => {
    const map = mapRef.current;

    if (!map || !styleReadyRef.current) {
      return;
    }

    installSyntheticTrack(map, track);
    fitMapToTrack(map, track);
  }, [track]);

  const retryMap = () => {
    setStatus({ kind: 'loading' });
    setAttempt((current) => current + 1);
  };

  const retryRemoteStyle = () => {
    const map = mapRef.current;

    if (!map) {
      retryMap();

      return;
    }

    modeRef.current = 'remote';
    styleReadyRef.current = false;
    setStatus({ kind: 'loading' });

    try {
      map.setStyle(MAP_STYLE_URL);
    } catch {
      setStatus({ kind: 'fallback' });
    }
  };

  return (
    <div className="map-view">
      <div
        ref={containerRef}
        className="map-canvas"
        role="application"
        aria-label="Synthetic running route map"
      />

      {status.kind === 'loading' ? (
        <p className="map-status" role="status">
          Loading map…
        </p>
      ) : null}

      {status.kind === 'fallback' ? (
        <div className="map-status map-status-warning" role="status">
          <p>
            Map tiles are unavailable. Showing a plain local background; your synthetic route is
            still visible.
          </p>
          <button type="button" className="button map-status-button" onClick={retryRemoteStyle}>
            Retry map tiles
          </button>
        </div>
      ) : null}

      {status.kind === 'error' ? (
        <div className="map-status map-status-error" role="alert">
          <p>{ERROR_MESSAGES[status.reason]}</p>
          <button type="button" className="button map-status-button" onClick={retryMap}>
            Retry map
          </button>
        </div>
      ) : null}
    </div>
  );
}
