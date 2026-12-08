#!/usr/bin/env node
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const HARNESS_MARKERS = [
  'RUNMON_NATIVE_STORAGE_HARNESS_V1',
  'Injected storage write failure',
  'createCapacitorSqliteHarness',
  'createCapacitorSqliteRepositoryInternal',
  'seedLegacyDatabase',
  'failNextWrite',
];

export const PLUGIN_MARKERS = ['CapacitorSQLite', 'jeep-sqlite'];

const TEXT_EXTENSIONS = new Set(['.js', '.mjs', '.cjs', '.html', '.css', '.json', '.map']);

function collectTextFiles(directory, files) {
  for (const entry of readdirSync(directory)) {
    const path = join(directory, entry);
    const stat = statSync(path);
    if (stat.isDirectory()) {
      collectTextFiles(path, files);
    } else if ([...TEXT_EXTENSIONS].some((extension) => path.endsWith(extension))) {
      files.push(path);
    }
  }
}

/**
 * Scans a built bundle for markers that must only exist in the isolated debug
 * contract artifact. The function is pure enough to test against fixtures.
 */
export function evaluateStorageBundle({ bundlePath, mode }) {
  if (!['web', 'native', 'contract'].includes(mode)) {
    return { ok: false, issues: [`Unknown guard mode "${mode}".`], hits: {} };
  }
  if (!bundlePath || !existsSync(bundlePath)) {
    return {
      ok: false,
      issues: [
        `Bundle directory ${bundlePath ?? '<missing>'} was not found; build it before running the storage guard.`,
      ],
      hits: {},
    };
  }

  const files = [];
  collectTextFiles(bundlePath, files);
  if (files.length === 0) {
    return { ok: false, issues: [`Bundle directory ${bundlePath} has no text assets.`], hits: {} };
  }

  const hits = {};
  for (const file of files) {
    const text = readFileSync(file, 'utf8');
    for (const marker of [...HARNESS_MARKERS, ...PLUGIN_MARKERS]) {
      if (text.includes(marker)) {
        const list = hits[marker] ?? [];
        list.push(file);
        hits[marker] = list;
      }
    }
  }

  const issues = [];
  const harnessHits = HARNESS_MARKERS.filter((marker) => hits[marker]);
  const pluginHits = PLUGIN_MARKERS.filter((marker) => hits[marker]);

  if (mode === 'contract') {
    if (harnessHits.length === 0) {
      issues.push(
        'The isolated contract bundle is missing the native harness marker; the runner was tree-shaken or built from the wrong entry.',
      );
    }
    if (pluginHits.length === 0) {
      issues.push(
        'The isolated contract bundle is missing the Capacitor SQLite plugin; it cannot produce native Android evidence.',
      );
    }
  } else {
    for (const marker of harnessHits) {
      issues.push(
        `Forbidden test/failure-injection marker "${marker}" appears in the ${mode} production bundle (${hits[marker].join(', ')}).`,
      );
    }
  }

  if (mode === 'web') {
    for (const marker of pluginHits) {
      issues.push(
        `Native SQLite plugin marker "${marker}" appears in the Web production bundle (${hits[marker].join(', ')}). The Web factory must not bundle the native adapter.`,
      );
    }
  }

  return { ok: issues.length === 0, issues, hits };
}

function parseArgs(argv) {
  const options = { bundlePath: 'dist', mode: 'web' };
  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];
    if (argument === '--bundle' || argument === '--mode') {
      const value = argv[index + 1];
      if (!value) throw new Error(`Missing value for ${argument}.`);
      if (argument === '--bundle') options.bundlePath = value;
      else options.mode = value;
      index += 1;
    } else {
      throw new Error(`Unknown argument "${argument}".`);
    }
  }
  return options;
}

function main() {
  const options = parseArgs(process.argv.slice(2));
  const result = evaluateStorageBundle({
    bundlePath: resolve(options.bundlePath),
    mode: options.mode,
  });

  if (!result.ok) {
    console.error(`[storage-guard] ${options.mode} bundle failed validation:`);
    for (const issue of result.issues) {
      console.error(` - ${issue}`);
    }
    process.exitCode = 1;
    return;
  }

  console.log(
    `[storage-guard] ${options.mode} bundle is clean (${Object.keys(result.hits).length} marker kinds present).`,
  );
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    main();
  } catch (error) {
    console.error(`[storage-guard] ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
  }
}
