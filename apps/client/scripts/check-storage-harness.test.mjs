import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import {
  HARNESS_MARKERS,
  PLUGIN_MARKERS,
  evaluateStorageBundle,
} from './check-storage-harness.mjs';

const directories = [];

function bundleWith(contents) {
  const directory = mkdtempSync(join(tmpdir(), 'runmon-storage-guard-'));
  directories.push(directory);
  const assets = join(directory, 'assets');
  mkdirSync(assets);
  for (const [name, content] of Object.entries(contents)) {
    writeFileSync(join(assets, name), content);
  }
  return directory;
}

afterEach(() => {
  while (directories.length > 0) {
    const directory = directories.pop();
    if (directory) rmSync(directory, { recursive: true, force: true });
  }
});

describe('storage harness production guard', () => {
  it('accepts a clean Web bundle with neither harness nor plugin markers', () => {
    const bundle = bundleWith({ 'index.js': 'console.log("RunMon")' });
    const result = evaluateStorageBundle({ bundlePath: bundle, mode: 'web' });
    expect(result).toMatchObject({ ok: true, issues: [] });
  });

  it('rejects every harness/failure-injection marker in a production bundle', () => {
    for (const marker of HARNESS_MARKERS) {
      const bundle = bundleWith({ 'index.js': `console.log(${JSON.stringify(marker)})` });
      const result = evaluateStorageBundle({ bundlePath: bundle, mode: 'web' });
      expect(result.ok).toBe(false);
      expect(result.issues.join('\n')).toContain(marker);
      expect(result.issues.join('\n')).toMatch(/Forbidden test\/failure-injection marker/);
    }
  });

  it('rejects the native SQLite plugin in a Web bundle', () => {
    for (const marker of PLUGIN_MARKERS) {
      const bundle = bundleWith({ 'index.js': `registerPlugin(${JSON.stringify(marker)})` });
      const result = evaluateStorageBundle({ bundlePath: bundle, mode: 'web' });
      expect(result.ok).toBe(false);
      expect(result.issues.join('\n')).toContain(marker);
    }
  });

  it('allows the plugin in a native build but still rejects the harness there', () => {
    const nativeBundle = bundleWith({ 'index.js': PLUGIN_MARKERS[0] });
    expect(evaluateStorageBundle({ bundlePath: nativeBundle, mode: 'native' }).ok).toBe(true);

    const harnessBundle = bundleWith({
      'index.js': `${PLUGIN_MARKERS[0]} ${HARNESS_MARKERS[0]}`,
    });
    expect(evaluateStorageBundle({ bundlePath: harnessBundle, mode: 'native' }).ok).toBe(false);
  });

  it('requires the isolated contract bundle to contain the harness and plugin', () => {
    const contractBundle = bundleWith({
      'contract.js': `${HARNESS_MARKERS[0]} ${PLUGIN_MARKERS[0]}`,
    });
    expect(evaluateStorageBundle({ bundlePath: contractBundle, mode: 'contract' }).ok).toBe(true);

    const treeShaken = bundleWith({ 'contract.js': 'console.log("empty")' });
    const result = evaluateStorageBundle({ bundlePath: treeShaken, mode: 'contract' });
    expect(result.ok).toBe(false);
    expect(result.issues).toHaveLength(2);
  });

  it('rejects a missing bundle or an unknown mode', () => {
    expect(
      evaluateStorageBundle({ bundlePath: join(tmpdir(), 'runmon-does-not-exist'), mode: 'web' })
        .ok,
    ).toBe(false);
    expect(evaluateStorageBundle({ bundlePath: tmpdir(), mode: 'other' }).ok).toBe(false);
  });
});
