import type { CapacitorConfig } from '@capacitor/cli';

/**
 * Production/packaged Capacitor configuration. The app ID is stable once users
 * install the app, and web assets are always bundled from `dist`.
 *
 * Live Reload is deliberately not configured here: it is a development-only
 * opt-in supplied through explicit CLI arguments (see docs/poc/android-map.md).
 */
const config: CapacitorConfig = {
  appId: 'dev.runmon.app',
  appName: 'RunMon',
  webDir: 'dist',
  android: {
    allowMixedContent: false,
  },
};

export default config;
