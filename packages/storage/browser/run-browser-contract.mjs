import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { extname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { build } from 'vite';

const browserDirectory = fileURLToPath(new URL('.', import.meta.url));
const outputDirectory = resolve(browserDirectory, 'dist');
const contractUrlPath = '/';

const CONTENT_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

function findChrome() {
  const candidates = [
    process.env.CHROME_BIN,
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Chromium.app/Contents/MacOS/Chromium',
    '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
    '/usr/bin/google-chrome',
    '/usr/bin/google-chrome-stable',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
  ].filter(Boolean);
  return candidates.find((candidate) => existsSync(candidate));
}

function startStaticServer() {
  const server = createServer(async (request, response) => {
    try {
      const requestUrl = new URL(request.url ?? '/', 'http://127.0.0.1');
      const pathname =
        requestUrl.pathname === contractUrlPath
          ? '/index.html'
          : decodeURIComponent(requestUrl.pathname);
      const filePath = resolve(outputDirectory, `.${pathname}`);
      if (filePath !== outputDirectory && !filePath.startsWith(`${outputDirectory}${sep}`)) {
        response.statusCode = 403;
        response.end('forbidden');
        return;
      }
      const body = await readFile(filePath);
      response.setHeader(
        'content-type',
        CONTENT_TYPES[extname(filePath)] ?? 'application/octet-stream',
      );
      response.end(body);
    } catch {
      response.statusCode = 404;
      response.end('not found');
    }
  });

  return new Promise((resolveServer, rejectServer) => {
    server.once('error', rejectServer);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      if (typeof address !== 'object' || address === null) {
        rejectServer(new Error('static server did not bind to a TCP port'));
        return;
      }
      resolveServer({ server, port: address.port });
    });
  });
}

async function readResult(page, label) {
  try {
    await page.waitForSelector('#result[data-done="true"]', { timeout: 60_000 });
  } catch (error) {
    const body = await page.textContent('#result').catch(() => '<unavailable>');
    throw new Error(`${label} did not finish: ${body}\n${String(error)}`, { cause: error });
  }
  const text = await page.textContent('#result');
  if (!text) throw new Error(`${label} produced no result text`);
  return JSON.parse(text);
}

async function launchContext(executablePath, userDataDirectory) {
  return chromium.launchPersistentContext(userDataDirectory, {
    executablePath,
    headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu'],
  });
}

async function main() {
  const chrome = findChrome();
  if (!chrome) {
    throw new Error(
      'No Chrome/Chromium executable found. Set CHROME_BIN to a local Chromium-based browser.',
    );
  }
  const browserVersion = execFileSync(chrome, ['--version'], { encoding: 'utf8' }).trim();

  await build({
    root: browserDirectory,
    configFile: false,
    logLevel: 'warn',
    build: { outDir: 'dist', emptyOutDir: true },
  });

  const { server, port } = await startStaticServer();
  const origin = `http://127.0.0.1:${port}`;
  const userDataDirectory = await mkdtemp(join(tmpdir(), 'runmon-storage-browser-'));
  const pageErrors = [];
  let firstContext;
  let secondContext;

  try {
    firstContext = await launchContext(chrome, userDataDirectory);
    const firstPage = await firstContext.newPage();
    firstPage.on('pageerror', (error) => pageErrors.push(`run: ${error.message}`));
    await firstPage.goto(`${origin}/?mode=run`, { waitUntil: 'load' });
    const runResult = await readResult(firstPage, 'browser contract run');
    await firstPage.waitForTimeout(500);
    await firstContext.close();
    firstContext = undefined;

    secondContext = await launchContext(chrome, userDataDirectory);
    const secondPage = await secondContext.newPage();
    secondPage.on('pageerror', (error) => pageErrors.push(`reopen: ${error.message}`));
    await secondPage.goto(`${origin}/?mode=reopen`, { waitUntil: 'load' });
    const reopenResult = await readResult(secondPage, 'browser restart verification');
    await secondContext.close();
    secondContext = undefined;

    const summary = {
      environment: 'actual-browser',
      browser: browserVersion,
      executable: chrome,
      contractRun: runResult,
      browserRestart: reopenResult,
      pageErrors,
      ok: runResult.ok === true && reopenResult.ok === true && pageErrors.length === 0,
    };
    console.log(JSON.stringify(summary, null, 2));
    if (!summary.ok) {
      process.exitCode = 1;
    }
  } finally {
    await firstContext?.close().catch(() => undefined);
    await secondContext?.close().catch(() => undefined);
    await new Promise((resolveClose) => server.close(resolveClose));
    await rm(userDataDirectory, { recursive: true, force: true });
  }
}

await main();
