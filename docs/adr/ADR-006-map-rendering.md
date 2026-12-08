# ADR-006: Map rendering with MapLibre GL JS

- Status: **Proposed / physical-device PoC pending**
- Date: 2026-12-08
- Decision owners: controller (review/acceptance), DeepSeek Harness worker (implementation evidence)
- Related: [V1 replay design](../superpowers/specs/2026-12-07-v1-replay-design.md),
  [technical decision](../TECH_DECISION.md), [Android/map PoC record](../poc/android-map.md)

## Context

RunMon is Android-first and must eventually render an imported GPX route on a map
inside the Capacitor WebView. Map rendering is a key V1 risk: Android WebView GPU
support, first-launch offline behavior, mainland-China and overseas network
conditions, coordinate alignment, map-provider terms, and attribution all affect
whether the Web-based architecture is viable.

Task 2 was authorized as an APK-first engineering stage. No physical Android
device is available yet, so this ADR records an engineering implementation and
keeps the full decision open until device and target-region evidence exists.
MapLibre remains **Proposed**, not accepted.

## Decision (candidate)

Use **MapLibre GL JS `6.21.0`** for the map surface, bundled through Vite and
packaged with Capacitor `9.1.1` in the Android app.

- Default vector style: **OpenFreeMap Liberty**
  (`https://tiles.openfreemap.org/styles/liberty`), a no-key public instance using
  OpenStreetMap data, with visible OpenStreetMap/OpenFreeMap/MapLibre attribution.
- The style URL is configurable at build time via `VITE_MAP_STYLE_URL` (ignored
  local `.env.local`), so a different compatible vector provider can be evaluated
  without code changes. No server secret is embedded.
- A bundled, dependency-free plain-color MapLibre style is the fallback when the
  remote style cannot load. The synthetic route and start marker stay visible and
  a non-blocking retry is offered.
- WebGL2 constructor failure and WebGL context loss surface a visible error and
  retry while the rest of the shell remains usable.
- Synthetic WGS84 `[longitude, latitude]` fixtures cover a mainland-China and an
  overseas location. No GPX import or real location data is involved.

The decision is not final. Promotion to **Accepted** requires the device checks in
the PoC record, including both target regions, to pass.

## Consequences

Positive:

- One TypeScript/React rendering stack across Web and Android; no separate
  Android map SDK integration yet.
- MapLibre GL JS is open source (BSD-3-Clause at the library level) and supports
  MapLibre style spec v8 vector styles without a proprietary browser token.
- OpenFreeMap removes API-key procurement for the initial PoC and provides
  OpenStreetMap-based vector tiles with explicit attribution.
- The local fallback preserves a usable route view when tile/style network is
  unavailable, which is also a V1 requirement.
- Bundling MapLibre through Vite keeps versions pinned and reproducible in CI.

Negative and risks:

- WebGL2 is mandatory in MapLibre v6. Older devices/WebViews without WebGL2 can
  only show the error state.
- The production JS bundle grows to roughly 1.3 MB minified (about 366 KB gzip)
  plus a roughly 524 KB MapLibre worker; this needs device performance review.
- Vector rendering cost on Android WebView (pan/zoom, growing replay trail) is
  unverified; it is a primary reason the ADR stays proposed.
- Remote style, glyphs, sprites, and tiles all depend on
  `tiles.openfreemap.org`. The public instance is donation-funded and offers no
  SLA; production use may require self-hosting or a different provider.
- Mainland-China reachability and performance are unverified. OpenFreeMap tile
  data is WGS84/OSM; mixing with GCJ-02 Chinese map products would need an explicit
  coordinate adapter. Map requests can reveal the viewed area to the provider.
- Attribution is mandatory and differs by provider; the static attribution line
  must be updated if the configured style changes.

## Evidence

- Automated: map integration tests for remote-style fallback, route reattachment,
  GPU/context errors with retry, track switching, and unmount/StrictMode disposal;
  native-config guard tests; full `pnpm check`.
- Browser: local headless Chrome `158.0.8127.108` loaded OpenFreeMap Liberty,
  rendered both fixtures, fell back under a blocked tile/style domain, recovered
  via retry, and surfaced context-loss and WebGL-disabled errors. Renderer was
  ANGLE/Metal on an Apple M4 Pro; this is desktop evidence only.
- Build: the GitHub Actions Android job compiles a debug APK with Temurin JDK 21
  and Android SDK 37. Exact run/artifact/hash values are in the
  [Task 2 report](../execution/task-2-report.md).
- No physical Android device, mainland network, or overseas device/network
  evidence exists yet.

## Alternatives considered

| Alternative               | Why not selected now                                                                                                                      |
| ------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| Mapbox GL JS              | Proprietary token/account requirements and usage terms; the PoC wants a no-key candidate first.                                           |
| Leaflet with raster tiles | Mature and simple, but raster-only, less suitable for future vector overlays, rotation, and styling; provider licensing still required.   |
| Google Maps Android SDK   | Native plugin and separate Android implementation; terms, mainland availability, and cross-platform reuse need a separate decision.       |
| MapLibre Native (Android) | Potentially better device performance, but duplicates UI/rendering work and needs a native bridge; revisit if WebView performance fails.  |
| MapLibre GL JS v5         | Still supports WebGL1, but v6 is current stable and v5 is maintenance-only; staying on the current supported line reduces migration risk. |

## Promotion criteria

MapLibre may move to **Accepted** only after:

1. The CI debug APK launches on a physical Android device without a development
   server.
2. Both synthetic fixtures render and align with pan/zoom in the intended regions,
   with target-network reachability recorded separately for mainland China and
   overseas.
3. First-launch airplane mode shows the local background fallback and retry while
   the shell remains usable.
4. WebGL2 capability, context-loss recovery, and app lifecycle behavior are
   observed on the device.
5. Same-app-ID/same-signature upgrade behavior is observed (normal install over a
   previous debug build).
6. Visible attribution is confirmed.

Until then, the ADR stays Proposed and full Task 2/device validation is pending.
