#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const EXPECTED_APP_ID = 'dev.runmon.app';
export const EXPECTED_WEB_DIR = 'dist';

const appRoot = dirname(dirname(fileURLToPath(import.meta.url)));
const defaultConfigPath = join(
  appRoot,
  'android',
  'app',
  'src',
  'main',
  'assets',
  'capacitor.config.json',
);
const defaultManifestPath = join(appRoot, 'android', 'app', 'src', 'main', 'AndroidManifest.xml');

function describe(value) {
  return JSON.stringify(value);
}

/**
 * Validate an evaluated or packaged Capacitor config for production safety.
 * Returns a list of human-readable issues; an empty list means the config only
 * uses bundled web resources.
 */
export function validateCapacitorConfig(config, { label = 'capacitor.config.json' } = {}) {
  if (!config || typeof config !== 'object' || Array.isArray(config)) {
    return [`${label}: expected a JSON object.`];
  }

  const issues = [];

  if (config.appId !== EXPECTED_APP_ID) {
    issues.push(
      `${label}: appId must stay "${EXPECTED_APP_ID}" (found ${describe(config.appId)}).`,
    );
  }

  if (config.webDir !== EXPECTED_WEB_DIR) {
    issues.push(
      `${label}: webDir must be "${EXPECTED_WEB_DIR}" so packaged builds bundle local assets (found ${describe(config.webDir)}).`,
    );
  }

  const server = config.server;

  if (server !== undefined) {
    if (!server || typeof server !== 'object' || Array.isArray(server)) {
      issues.push(`${label}: server must be an object when present.`);
    } else {
      if (typeof server.url === 'string' && server.url.trim().length > 0) {
        issues.push(
          `${label}: production builds must not set server.url (found ${describe(server.url)}). Live Reload is development-only and must be reverted before packaging.`,
        );
      }

      if (server.cleartext === true) {
        issues.push(
          `${label}: production builds must not enable server.cleartext. Use bundled assets or HTTPS.`,
        );
      }

      if (
        typeof server.androidScheme === 'string' &&
        server.androidScheme.trim().toLowerCase() !== 'https'
      ) {
        issues.push(
          `${label}: production builds must keep server.androidScheme as "https" (found ${describe(server.androidScheme)}).`,
        );
      }
    }
  }

  if (config.android && typeof config.android === 'object' && config.android.allowMixedContent) {
    issues.push(
      `${label}: mixed content must stay disabled in production builds (android.allowMixedContent).`,
    );
  }

  return issues;
}

/** Reject cleartext HTTP on the generated Android manifest. */
export function validateAndroidManifest(manifest, { label = 'AndroidManifest.xml' } = {}) {
  if (typeof manifest !== 'string') {
    return [`${label}: expected an XML string.`];
  }

  const issues = [];
  const cleartext = /android:usesCleartextTraffic\s*=\s*(?:"\s*true\s*"|'\s*true\s*')/i;

  if (cleartext.test(manifest)) {
    issues.push(
      `${label}: android:usesCleartextTraffic="true" is a development-only setting and must not be packaged.`,
    );
  }

  return issues;
}

/**
 * Validate the generated assets, not the source TypeScript config. These are
 * the files Capacitor actually packages into the Android app.
 */
export function checkPackagedConfig({
  configPath = defaultConfigPath,
  manifestPath = defaultManifestPath,
} = {}) {
  const issues = [];

  if (!existsSync(configPath)) {
    issues.push(
      `Packaged Capacitor config was not found at ${configPath}; run \`pnpm android:sync\` before validating.`,
    );
  } else {
    try {
      const config = JSON.parse(readFileSync(configPath, 'utf8'));

      issues.push(...validateCapacitorConfig(config, { label: configPath }));
    } catch (error) {
      issues.push(`${configPath}: could not parse generated JSON (${error.message}).`);
    }
  }

  if (!existsSync(manifestPath)) {
    issues.push(
      `AndroidManifest.xml was not found at ${manifestPath}; run \`pnpm android:sync\` before validating.`,
    );
  } else {
    issues.push(
      ...validateAndroidManifest(readFileSync(manifestPath, 'utf8'), { label: manifestPath }),
    );
  }

  return { ok: issues.length === 0, issues };
}

/**
 * Evaluate the source TypeScript config through the Capacitor CLI so the
 * pre-sync check reads the same values the CLI will package.
 */
export function evaluateSourceConfig({ cwd = appRoot } = {}) {
  const require = createRequire(import.meta.url);
  let cliPackagePath;

  try {
    cliPackagePath = require.resolve('@capacitor/cli/package.json');
  } catch {
    return { issues: ['Could not resolve @capacitor/cli; run `pnpm install` first.'] };
  }

  const cliBin = join(dirname(cliPackagePath), 'bin', 'capacitor');
  const result = spawnSync(process.execPath, [cliBin, 'config', '--json'], {
    cwd,
    encoding: 'utf8',
  });

  if (result.error || result.status !== 0) {
    const detail = `${result.stdout ?? ''}${result.stderr ?? ''}`.trim();

    return {
      issues: [`Could not evaluate the Capacitor config via the CLI. ${detail}`],
    };
  }

  try {
    const evaluated = JSON.parse(result.stdout);

    return {
      issues: validateCapacitorConfig(evaluated.app?.extConfig, {
        label: 'Evaluated capacitor.config.ts',
      }),
    };
  } catch (error) {
    return {
      issues: [`Could not parse \`cap config --json\` output (${error.message}).`],
    };
  }
}

function parseArgs(argv) {
  const options = { source: false };

  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];

    if (argument === '--source') {
      options.source = true;
    } else if (argument === '--config' || argument === '--manifest') {
      const value = argv[index + 1];

      if (!value) {
        throw new Error(`Missing value for ${argument}.`);
      }

      options[argument === '--config' ? 'configPath' : 'manifestPath'] = resolve(value);
      index += 1;
    } else if (argument === '--help' || argument === '-h') {
      options.help = true;
    } else {
      throw new Error(`Unknown argument: ${argument}`);
    }
  }

  return options;
}

function usage() {
  return [
    'Usage: node scripts/check-native-config.mjs [options]',
    '',
    'Validates the generated Capacitor config and Android manifest.',
    '',
    'Options:',
    '  --source             Evaluate capacitor.config.ts through the Capacitor CLI',
    '  --config <path>      Generated capacitor.config.json to check',
    '  --manifest <path>    AndroidManifest.xml to check',
  ].join('\n');
}

export async function main(argv) {
  const options = parseArgs(argv);

  if (options.help) {
    console.log(usage());

    return 0;
  }

  const issues = options.source
    ? evaluateSourceConfig().issues
    : checkPackagedConfig(options).issues;

  if (issues.length > 0) {
    console.error('[native-config] Packaged configuration rejected:');

    for (const issue of issues) {
      console.error(` - ${issue}`);
    }

    return 1;
  }

  console.log(
    options.source
      ? '[native-config] Evaluated source Capacitor config passed production safety checks.'
      : '[native-config] Generated packaged config and AndroidManifest passed production safety checks.',
  );

  return 0;
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain) {
  process.exitCode = await main(process.argv.slice(2));
}
