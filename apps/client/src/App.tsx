import type { JSX } from 'react';

export function App(): JSX.Element {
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
    </main>
  );
}
