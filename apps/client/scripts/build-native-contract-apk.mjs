#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, renameSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const appRoot = dirname(dirname(fileURLToPath(import.meta.url)));
const contractDir = join(appRoot, 'dist-contract');
const publicDir = join(appRoot, 'android', 'app', 'src', 'main', 'assets', 'public');
const androidDir = join(appRoot, 'android');
const backupDir = join(tmpdir(), `runmon-contract-assets-${process.pid}`);
const normalApk = join(androidDir, 'app', 'build', 'outputs', 'apk', 'debug', 'app-debug.apk');
const contractApk = join(
  androidDir,
  'app',
  'build',
  'outputs',
  'apk',
  'debug',
  'app-debug-contract.apk',
);

function run(command, args, options = {}) {
  const result = spawnSync(command, args, {
    cwd: options.cwd ?? appRoot,
    stdio: 'inherit',
    env: process.env,
  });
  if (result.error || result.status !== 0) {
    throw new Error(
      `Command failed: ${command} ${args.join(' ')}${result.error ? ` (${result.error.message})` : ''}`,
    );
  }
}

if (!existsSync(join(contractDir, 'contract.html'))) {
  console.error(
    `[native-contract-apk] ${contractDir}/contract.html is missing; run \`pnpm build:contract\` first.`,
  );
  process.exitCode = 1;
} else {
  let backedUp = false;
  try {
    if (existsSync(publicDir)) {
      cpSync(publicDir, backupDir, { recursive: true });
      backedUp = true;
    }

    // Package only the isolated contract entry. The generated assets directory
    // is gitignored and is restored before this script exits.
    rmSync(publicDir, { recursive: true, force: true });
    mkdirSync(publicDir, { recursive: true });
    cpSync(contractDir, publicDir, { recursive: true });
    renameSync(join(publicDir, 'contract.html'), join(publicDir, 'index.html'));

    run(process.execPath, [join(appRoot, 'scripts', 'preflight-android.mjs')]);
    run(join(androidDir, 'gradlew'), ['assembleDebug'], { cwd: androidDir });

    if (!existsSync(normalApk)) {
      throw new Error(`Expected debug APK at ${normalApk}`);
    }
    cpSync(normalApk, contractApk);
    console.log(`[native-contract-apk] wrote ${contractApk}`);
    console.log(
      '[native-contract-apk] This debug-only artifact contains the storage harness and is not a normal product APK.',
    );
  } finally {
    rmSync(publicDir, { recursive: true, force: true });
    if (backedUp) {
      cpSync(backupDir, publicDir, { recursive: true });
      rmSync(backupDir, { recursive: true, force: true });
    }
  }
}
