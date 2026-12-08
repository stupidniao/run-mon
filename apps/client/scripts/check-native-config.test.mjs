import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import {
  checkPackagedConfig,
  validateAndroidManifest,
  validateCapacitorConfig,
} from './check-native-config.mjs';

const scriptPath = join(dirname(fileURLToPath(import.meta.url)), 'check-native-config.mjs');

const safeConfig = {
  appId: 'dev.runmon.app',
  appName: 'RunMon',
  webDir: 'dist',
  android: { allowMixedContent: false },
};

const safeManifest = `<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android">
  <application android:label="RunMon" android:theme="@style/AppTheme" />
</manifest>`;

const temporaryDirectories = [];

afterEach(() => {
  for (const directory of temporaryDirectories.splice(0)) {
    rmSync(directory, { recursive: true, force: true });
  }
});

function writeFixtureFiles(config, manifest) {
  const directory = mkdtempSync(join(tmpdir(), 'runmon-native-config-'));

  temporaryDirectories.push(directory);

  const configPath = join(directory, 'capacitor.config.json');
  const manifestPath = join(directory, 'AndroidManifest.xml');

  writeFileSync(configPath, JSON.stringify(config));
  writeFileSync(manifestPath, manifest);

  return { configPath, manifestPath };
}

function runCli(args) {
  try {
    return {
      status: 0,
      output: execFileSync(process.execPath, [scriptPath, ...args], { encoding: 'utf8' }),
    };
  } catch (error) {
    const failure = error;

    return {
      status: failure.status ?? 1,
      output: `${failure.stdout ?? ''}${failure.stderr ?? ''}`,
    };
  }
}

describe('native config guard', () => {
  it('accepts the production packaged bundled-resource configuration', () => {
    expect(validateCapacitorConfig(safeConfig)).toEqual([]);
    expect(validateAndroidManifest(safeManifest)).toEqual([]);

    const { configPath, manifestPath } = writeFixtureFiles(safeConfig, safeManifest);
    const result = checkPackagedConfig({ configPath, manifestPath });

    expect(result.issues).toEqual([]);
    expect(result.ok).toBe(true);
  });

  it('rejects a packaged development server URL', () => {
    const issues = validateCapacitorConfig({
      ...safeConfig,
      server: { url: 'http://192.168.1.20:5174', cleartext: true },
    });

    expect(issues.join('\n')).toMatch(/server\.url/);
    expect(issues.join('\n')).toMatch(/server\.cleartext/);
  });

  it('rejects enabled cleartext and mixed-content development settings', () => {
    expect(
      validateCapacitorConfig({ ...safeConfig, server: { cleartext: true } }).join('\n'),
    ).toMatch(/cleartext/i);
    expect(
      validateCapacitorConfig({ ...safeConfig, android: { allowMixedContent: true } }).join('\n'),
    ).toMatch(/mixed content/i);
    expect(
      validateAndroidManifest(
        '<manifest><application android:usesCleartextTraffic="true" /></manifest>',
      ).join('\n'),
    ).toMatch(/usesCleartextTraffic/);
  });

  it('rejects single-quoted or spaced cleartext enablement through the packaged check and CLI', () => {
    const unsafeManifests = [
      `<manifest><application android:usesCleartextTraffic='true' /></manifest>`,
      `<manifest><application android:usesCleartextTraffic = 'true' /></manifest>`,
      `<manifest><application android:usesCleartextTraffic= 'TRUE' /></manifest>`,
    ];

    for (const manifest of unsafeManifests) {
      expect(validateAndroidManifest(manifest).join('\n')).toMatch(/usesCleartextTraffic/);
    }

    const unsafe = writeFixtureFiles(safeConfig, unsafeManifests[0]);
    const packaged = checkPackagedConfig({
      configPath: unsafe.configPath,
      manifestPath: unsafe.manifestPath,
    });

    expect(packaged.ok).toBe(false);
    expect(packaged.issues.join('\n')).toContain(unsafe.manifestPath);
    expect(packaged.issues.join('\n')).toMatch(/usesCleartextTraffic/);

    const cliRun = runCli(['--config', unsafe.configPath, '--manifest', unsafe.manifestPath]);

    expect(cliRun.status).toBe(1);
    expect(cliRun.output).toMatch(/usesCleartextTraffic/);
  });

  it('rejects a copied packaged config that still contains live reload settings', () => {
    const unsafeConfig = {
      ...safeConfig,
      server: { url: 'http://127.0.0.1:5174', cleartext: true },
    };
    const { configPath, manifestPath } = writeFixtureFiles(unsafeConfig, safeManifest);
    const result = checkPackagedConfig({ configPath, manifestPath });

    expect(result.ok).toBe(false);
    expect(result.issues.join('\n')).toContain(configPath);
    expect(result.issues.join('\n')).toMatch(/server\.url/);
  });

  it('fails with an actionable message when generated files are missing', () => {
    const result = checkPackagedConfig({
      configPath: '/tmp/runmon-does-not-exist/capacitor.config.json',
      manifestPath: '/tmp/runmon-does-not-exist/AndroidManifest.xml',
    });

    expect(result.ok).toBe(false);
    expect(result.issues.join('\n')).toMatch(/android:sync/);
  });

  it('exits non-zero for an unsafe packaged fixture and zero for a safe one', () => {
    const safe = writeFixtureFiles(safeConfig, safeManifest);
    const safeRun = runCli(['--config', safe.configPath, '--manifest', safe.manifestPath]);

    expect(safeRun.status).toBe(0);
    expect(safeRun.output).toMatch(/passed/i);

    const unsafe = writeFixtureFiles(
      { ...safeConfig, server: { url: 'http://127.0.0.1:5174' } },
      safeManifest,
    );
    const unsafeRun = runCli(['--config', unsafe.configPath, '--manifest', unsafe.manifestPath]);

    expect(unsafeRun.status).toBe(1);
    expect(unsafeRun.output).toMatch(/server\.url/);
    expect(unsafeRun.output).toMatch(/rejected/i);
  });
});
