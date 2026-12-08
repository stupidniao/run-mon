#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { accessSync, constants, existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const appRoot = dirname(dirname(fileURLToPath(import.meta.url)));
const androidRoot = join(appRoot, 'android');

function findJava() {
  const javaHome = process.env.JAVA_HOME;
  const javaBinary = javaHome ? join(javaHome, 'bin', 'java') : 'java';
  const result = spawnSync(javaBinary, ['-version'], { encoding: 'utf8' });

  if (result.error || result.status !== 0) {
    return null;
  }

  const output = `${result.stdout ?? ''}\n${result.stderr ?? ''}`;
  const match = output.match(/version "(\d+)(?:\.(\d+))?/);

  if (!match) {
    return null;
  }

  const major = Number(match[1]);

  return { binary: javaBinary, major: major === 1 ? Number(match[2]) : major };
}

function findAndroidSdk() {
  for (const candidate of [process.env.ANDROID_HOME, process.env.ANDROID_SDK_ROOT]) {
    if (candidate && existsSync(candidate)) {
      return candidate;
    }
  }

  const localProperties = join(androidRoot, 'local.properties');

  if (existsSync(localProperties)) {
    const match = readFileSync(localProperties, 'utf8').match(/^sdk\.dir=(.+)$/m);

    if (match) {
      const sdkDir = match[1].trim().replace(/\\:/g, ':');

      if (existsSync(sdkDir)) {
        return sdkDir;
      }
    }
  }

  return null;
}

function compileSdkVersion() {
  const variables = join(androidRoot, 'variables.gradle');

  if (!existsSync(variables)) {
    return null;
  }

  const match = readFileSync(variables, 'utf8').match(/compileSdkVersion\s*=\s*(\d+)/);

  return match ? match[1] : null;
}

const issues = [];

const nodeMajor = Number(process.versions.node.split('.')[0]);

if (Number.isNaN(nodeMajor) || nodeMajor < 24) {
  issues.push(
    `Node.js 24 or newer is required by Capacitor 9 (running ${process.versions.node}). Use the pinned \`.node-version\`.`,
  );
}

const java = findJava();

if (!java) {
  issues.push(
    'No Java runtime found. Install JDK 21 (for example Eclipse Temurin 21) and set JAVA_HOME, or use the JDK bundled with Android Studio.',
  );
} else if (java.major < 21) {
  issues.push(
    `Java 21 or newer is required (found ${java.major}). Set JAVA_HOME to a JDK 21 installation.`,
  );
}

const sdkRoot = findAndroidSdk();

if (!sdkRoot) {
  issues.push(
    'No Android SDK found. Set ANDROID_HOME or ANDROID_SDK_ROOT, or add sdk.dir to apps/client/android/local.properties.',
  );
} else {
  const compileSdk = compileSdkVersion();
  const platformsDir = join(sdkRoot, 'platforms');
  const installedPlatforms = existsSync(platformsDir) ? readdirSync(platformsDir) : [];

  if (!compileSdk) {
    issues.push('Could not read compileSdkVersion from apps/client/android/variables.gradle.');
  } else if (
    !installedPlatforms.some(
      (name) => name === `android-${compileSdk}` || name.startsWith(`android-${compileSdk}.`),
    )
  ) {
    issues.push(
      `Android SDK platform for API ${compileSdk} is missing. Install it with: sdkmanager "platforms;android-${compileSdk}.0" (or "platforms;android-${compileSdk}" for older SDK layouts).`,
    );
  }

  const buildToolsDir = join(sdkRoot, 'build-tools');
  const installedBuildTools = existsSync(buildToolsDir) ? readdirSync(buildToolsDir) : [];

  if (installedBuildTools.length === 0) {
    issues.push(
      `Android SDK build-tools are missing. Install them with: sdkmanager "build-tools;${compileSdk}.0.0"`,
    );
  }
}

const gradlew = join(androidRoot, 'gradlew');

if (!existsSync(gradlew)) {
  issues.push('The Gradle wrapper is missing at apps/client/android/gradlew.');
} else {
  try {
    accessSync(gradlew, constants.X_OK);
  } catch {
    issues.push('apps/client/android/gradlew is not executable; run `chmod +x` on it.');
  }
}

if (!existsSync(join(androidRoot, 'gradle', 'wrapper', 'gradle-wrapper.jar'))) {
  issues.push(
    'The Gradle wrapper JAR is missing at apps/client/android/gradle/wrapper/gradle-wrapper.jar.',
  );
}

if (issues.length > 0) {
  console.error('[android-preflight] Android build prerequisites are not satisfied:');

  for (const issue of issues) {
    console.error(` - ${issue}`);
  }

  console.error(
    '[android-preflight] CI uses Temurin JDK 21 and Android SDK 37; see docs/poc/android-map.md for the full procedure.',
  );

  process.exitCode = 1;
} else {
  console.log(
    `[android-preflight] Ready: Node ${process.versions.node}, Java ${java.major}, Android SDK ${sdkRoot}.`,
  );
}
