import { setWorkerUrl } from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';

// MapLibre v6 needs the bundler to supply an explicit worker URL. Keeping this
// in its own module also isolates the Vite-specific import from the map view.
setWorkerUrl(workerUrl);
