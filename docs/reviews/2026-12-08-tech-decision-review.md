# RunMon technical decision review

Date: 2026-12-08. Reviewed against `docs/TECH_DECISION.md`, `docs/PRD.md`, and the V1 replay design. At the time of this document review, no application, dependency installation, Android build, or device PoC had run. Task 1 has subsequently been authorized as an Orca/DeepSeek pilot; its observed progress belongs in the execution record, not this historical review.

## Recommendation

Retain React + TypeScript + Capacitor, the modular monolith, and local-first storage as the proposed starting architecture. Validate the Android map and persistence path before committing to detailed feature implementation. Initialize only the packages that the GPX replay path actually uses.

V1 is the GPX replay release. Exploration grids, fog, cities, FIT, integrations, and games follow it. The user explicitly chose to deliver replay first and add backup/restore afterward; backup/restore is therefore a later milestone, not a V1 acceptance requirement.

## Findings and disposition

| Priority | Finding | Consequence | V1 disposition |
|---|---|---|---|
| High | PRD V1 World Explorer and the narrower V1 replay draft describe different releases. | An executor could implement H3/fog/cities instead of finishing replay. | Align PRD and TECH_DECISION to GPX replay; retain exploration as a later, unnumbered milestone. The detailed design remains draft until approved. |
| High | MapLibre in Android WebView is still an unverified choice. | A successful desktop demo does not establish Android compatibility or replay performance. | Require a packaged Android test with the selected MapLibre version, WebGL capability, lifecycle recovery, and measured replay/interaction performance. |
| High | “OSM base map recoloring” does not specify a tile source or style schema. | A raster map cannot provide feature-level vector styling; renderer licensing does not establish tile usage rights or availability. | Use a configurable, compatible vector style for the proposed cartoon palette. Validate service reachability, attribution, origin restrictions, and coordinates on the intended network/device. |
| High | SQLite and IndexedDB are named without a shared transactional contract. | Partial imports, concurrent duplicates, or divergent migrations could lose data or create duplicate records. | One repository contract, atomic writes, a unique source-file hash, and equivalent adapter tests. SQLite remains a plugin PoC decision. |
| Medium | Replay behavior for missing timestamps and segmented GPX is undefined. | Incorrect duration, division by zero, or lines crossing GPS gaps. | Specify a 30-second default replay, deterministic distance fallback, segment boundaries, and lifecycle behavior in the V1 draft. |
| Medium | File hash deduplication and activity identity are conflated. | Re-exporting the same run changes its bytes and bypasses file deduplication. | V1 guarantees exact-file deduplication only. Semantic duplicate detection remains later work; document the distinction. |
| Medium | The proposed tree and dependency list span several future releases. | Empty abstractions and early dependency upgrades increase initialization cost. | Add client/core/activity-engine/storage as needed; geo-engine only when it owns concrete replay geometry. Defer H3, Turf, game, integration, and content packages. |
| Medium | The 1,000-activity / 3-million-point / tens-of-thousands-of-cells goal lacks a device and workload. | It is not a reproducible release gate, and grid load is outside replay scope. | Give V1 its own baseline and stress scenarios; retain the larger exploration target for the later exploration milestone. |
| Medium | Long-term data protection is broader than the replay draft. | Backup/restore could quietly become hidden V1 scope. | Preserve local persistence, raw source retention, and migration tests in V1. Schedule backup/restore after replay per the user's decision. |

## Technical checks informing the design

- **MapLibre:** the v6 migration guide requires WebGL2. Pin the tested version and check its actual GPU requirements on Android; do not infer compatibility from Capacitor's WebView minimum. [MapLibre migration guide](https://maplibre.org/maplibre-gl-js/docs/guides/v5-to-v6-migration-guide/)
- **Map rendering:** avoid repeatedly replacing the full historical dataset during animation. Keep source data intact and bound what is rendered. [MapLibre large-data guide](https://maplibre.org/maplibre-gl-js/docs/guides/large-data/)
- **Toolchain:** Capacitor 8 documentation requires Node 22+ and Android Studio 2025.2.1+, while Vite lists Node 20.19+ or 22.12+. These are compatibility examples, not a claim that those are the latest releases. Select a mutually compatible stable toolchain at initialization, then record exact versions and lockfiles. [Capacitor environment setup](https://capacitorjs.com/docs/v8/getting-started/environment-setup), [Vite guide](https://vite.dev/guide/)
- **SQLite candidate:** `@capacitor-community/sqlite` has documented platform-specific setup and behavior. Evaluate the selected release's peer dependencies, native configuration, license, migrations, and transactional behavior. Its Web implementation is unnecessary if Web deliberately uses Dexie. [Plugin repository](https://github.com/capacitor-community/sqlite)
- **Map services:** OSM's public raster and vector endpoints have separate service policies, require attribution, and prohibit bulk tile downloading. Do not treat open geographic data as an unrestricted offline tile service. [Raster tile policy](https://operations.osmfoundation.org/policies/tiles/), [Vector tile policy](https://operations.osmfoundation.org/policies/vector/)
- **Web storage:** IndexedDB is subject to browser quota and eviction rules. Expose failed writes honestly and request persistent storage where available; browser storage cannot promise the same retention as an Android application database. [MDN storage quotas](https://developer.mozilla.org/en-US/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria)

## Decisions still requiring evidence or approval

The revised design and its execution plan remain drafts for review; implementation starts from an approved design baseline. Map provider, SQLite plugin, dependency versions, native file selection, and performance acceptance need PoC evidence. Device availability affects verification, not the product scope. No technical decision is promoted to “PoC passed” by this review.

## Builder check

A fresh reviewer found no unresolved product decision blocking a plan. One inconsistency was corrected: validation now runs after splitting long GPS gaps and requires a positive-distance continuous section, so a two-point track with a 301-second gap is rejected consistently. The detailed design retains draft status.
