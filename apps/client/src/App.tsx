import { useState } from 'react';
import type { JSX } from 'react';
import { MapView } from './map/MapView';
import {
  DEFAULT_MAP_FIXTURE_ID,
  MAP_FIXTURES,
  getMapFixture,
  type MapFixtureId,
} from './map/fixtures';
import { OPENFREEMAP_URL, OPENSTREETMAP_COPYRIGHT_URL } from './map/map-config';

export function App(): JSX.Element {
  const [fixtureId, setFixtureId] = useState<MapFixtureId>(DEFAULT_MAP_FIXTURE_ID);
  const fixture = getMapFixture(fixtureId);

  return (
    <main className="app-shell">
      <header className="app-header">
        <h1 className="app-title">RunMon</h1>
        <p className="app-subtitle">Local-first running replays, starting with GPX tracks.</p>
      </header>

      <section className="library" aria-labelledby="library-heading">
        <div className="library-heading-row">
          <h2 id="library-heading" className="library-title">
            Library
          </h2>
          <button type="button" className="button" disabled aria-describedby="import-note">
            Import GPX
          </button>
        </div>

        <p className="empty-state">No activities yet.</p>
        <p id="import-note" className="note">
          GPX import arrives in a later task.
        </p>
      </section>

      <section className="map-poc" aria-labelledby="map-heading">
        <div className="map-heading-row">
          <div>
            <h2 id="map-heading" className="map-title">
              Map PoC
            </h2>
            <p className="note">
              Android/MapLibre engineering preview with synthetic WGS84 routes. GPX import stays
              disabled.
            </p>
          </div>
          <div className="map-region-control">
            <label className="map-region-label" htmlFor="map-region">
              Map region
            </label>
            <select
              id="map-region"
              className="map-region-select"
              value={fixtureId}
              onChange={(event) => {
                setFixtureId(event.target.value as MapFixtureId);
              }}
            >
              {MAP_FIXTURES.map((candidate) => (
                <option key={candidate.id} value={candidate.id}>
                  {candidate.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <p className="map-fixture-description">{fixture.description}</p>
        <MapView track={fixture.track} />

        <p className="map-attribution">
          ©{' '}
          <a href={OPENSTREETMAP_COPYRIGHT_URL} target="_blank" rel="noreferrer">
            OpenStreetMap contributors
          </a>{' '}
          ·{' '}
          <a href={OPENFREEMAP_URL} target="_blank" rel="noreferrer">
            OpenFreeMap
          </a>{' '}
          · MapLibre GL JS
        </p>
      </section>
    </main>
  );
}
