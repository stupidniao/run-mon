# Toolchain and Android prerequisites

Date: 2026-12-08. Scope: Task 1 Web workspace. This record covers the versions
selected for the initial Web shell; it is not a verification of the later
Android, map, storage, or replay PoCs.

## Host inspection

| Item           | Observed                                                                                                                            |
| -------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| OS / CPU       | macOS, Apple Silicon (`arm64`)                                                                                                      |
| Host Node      | `v25.8.0` (Homebrew `node`), a non-LTS line                                                                                         |
| Host pnpm      | `11.9.0`                                                                                                                            |
| Java runtime   | Not available; `java -version` reports no Java Runtime and `/usr/libexec/java_home` fails. `/usr/bin/javac` is only the macOS shim. |
| Android SDK    | Not installed; `ANDROID_HOME` and `ANDROID_SDK_ROOT` are unset, and `sdkmanager`/`adb`/`emulator` are not on `PATH`.                |
| Android Studio | Not installed at `/Applications/Android Studio.app`.                                                                                |

The host Node line is not usable for this workspace: Vitest 5.1.2 declares
`^22.12.0 || ^24.0.0 || >=26.0.0`, which excludes Node 25, and jsdom 31
requires `^24.15.0` (among other ranges). The host default was therefore not
changed. Checks in this task run with a task-local Node `24.23.0` and pnpm
`11.9.0` installed under `/tmp` (see below).

## Selected versions

| Tool / package                      | Version                 | Why this version                                                                                                                                                                                                              |
| ----------------------------------- | ----------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Node.js                             | `24.23.0` (Krypton LTS) | Active LTS patch. Capacitor 9 requires Node 24 or higher; Vitest 5 accepts `^24.0.0`; jsdom 31 needs `^24.15.0`. Node 24 is the lowest LTS line that satisfies every current and future-capability requirement recorded here. |
| pnpm                                | `11.9.0`                | Stable pnpm release already available on the host; pinned in `packageManager` and CI so local and CI installs match without changing global defaults. Lockfile version 9.0.                                                   |
| TypeScript                          | `6.0.3`                 | Stable TypeScript compatible with `typescript-eslint` 8.75, whose peer range is `>=4.8.4 <6.1.0`. TypeScript 7 is present upstream but outside that range, so it is not selected.                                             |
| React / React DOM                   | `19.3.1`                | Current stable React for the Web shell.                                                                                                                                                                                       |
| Vite                                | `8.4.1`                 | Current stable Vite; peer-compatible with `@vitejs/plugin-react` 6.                                                                                                                                                           |
| `@vitejs/plugin-react`              | `6.3.1`                 | Matches Vite 8 peer range.                                                                                                                                                                                                    |
| Vitest                              | `5.1.2`                 | Current stable unit-test runner; supports Vite 8 and Node 24.                                                                                                                                                                 |
| jsdom                               | `31.0.1`                | DOM environment for the UI test; supports Node 24.15+.                                                                                                                                                                        |
| React Testing Library               | `16.3.3`                | React 19-compatible UI testing API.                                                                                                                                                                                           |
| `@testing-library/dom`              | `10.4.2`                | Direct peer dependency of React Testing Library, declared because it is consumed.                                                                                                                                             |
| `@types/react` / `@types/react-dom` | `19.3.3` / `19.3.0`     | Type definitions for React 19.                                                                                                                                                                                                |
| ESLint / `@eslint/js`               | `10.16.0` / `10.0.1`    | Flat-config linting; Node 24 satisfies ESLint 10.                                                                                                                                                                             |
| `typescript-eslint`                 | `8.75.0`                | TypeScript-aware lint rules for the selected TypeScript range.                                                                                                                                                                |
| Prettier                            | `3.10.2`                | Repository formatter.                                                                                                                                                                                                         |
| `globals`                           | `17.15.0`               | Browser/Node global definitions for the ESLint flat config.                                                                                                                                                                   |

Vite 8 requires Node `^20.19.0 || >=22.12.0`, which Node 24.23.0 also satisfies.

The future Capacitor candidate is Capacitor 9.1.1: it requires Node 24+ and is
therefore satisfied by the selected Node patch. Capacitor, MapLibre, SQLite,
Dexie, and Playwright are **not** installed in Task 1; they arrive with the
tasks that consume them.

## Upstream references

- Node.js release schedule: <https://nodejs.org/en/about/previous-releases>
- Node.js 24.23.0 distribution: <https://nodejs.org/dist/v24.23.0/>
- Capacitor environment setup (Node 24+, Android Studio 2026.1.4+, SDK API 26+): <https://capacitorjs.com/docs/getting-started/environment-setup>
- Capacitor 9 upgrade notes (Node 24+): <https://capacitorjs.com/docs/updating/9-0>
- Vite guide and Node requirements: <https://vite.dev/guide/>
- Vitest guide: <https://vitest.dev/guide/>
- pnpm installation: <https://pnpm.io/installation>
- TypeScript: <https://www.typescriptlang.org/docs/>
- ESLint flat config: <https://eslint.org/docs/latest/use/configure/configuration-files>
- Prettier: <https://prettier.io/docs/>
- React Testing Library: <https://testing-library.com/docs/react-testing-library/intro/>

## Android prerequisites (not installed by Task 1)

The future packaged-Android work will need all of the following on the build
machine and the target device:

- Android Studio `2026.1.4` or newer. Capacitor's setup docs state that Android
  Studio installs the required JDK, so a separate system JDK is not required.
- An Android SDK with the SDK Tools and at least one platform API 26 or newer;
  the current stable platform noted by Capacitor's docs is API 37.
- A physical Android device or emulator for the platform gate. A successful
  desktop Web build is not device evidence.
- For the later map/lifecycle PoC: a device/WebView/GPU record and offline
  first-launch checks, as described in the V1 plan.

None of these were installed or assumed present here. Java and the Android SDK
remain missing prerequisites for Task 2.

## Local verification toolchain

Checks in this report were run with:

```sh
export PATH="/tmp/runmon-toolchain/node-v24.23.0-darwin-arm64/bin:/tmp/runmon-toolchain/pnpm/node_modules/.bin:$PATH"
node --version   # v24.23.0
pnpm --version   # 11.9.0
```

The Node tarball was checked against the published `SHASUMS256.txt`, and pnpm
11.9.0 was installed into `/tmp` with the task-local Node's npm. Nothing under
`/tmp` is committed. `.node-version` pins the Node patch, `packageManager` pins
pnpm, and CI resolves the same Node patch from `.node-version`.

## Formatting exclusions

`prettier --check .` covers source, configuration, and project documentation.
The only source/control files excluded in `.prettierignore` are:

- `docs/tasks/task-01-web-foundation.md`, because the task brief is immutable
  for this worker; and
- `docs/execution/task-1-pilot.md`, because the controller owns that pilot
  ledger and the worker must not rewrite it.

Generated folders (`node_modules`, `dist`, `coverage`, `.vite`) and the local
`.toolchain` directory are ignored by Git and excluded from formatting, so they
are not committed. `pnpm-lock.yaml` is committed; it is excluded from Prettier
formatting only, not from version control.
