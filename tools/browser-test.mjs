import { spawn } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = join(fileURLToPath(new URL('.', import.meta.url)), '..');
const artifacts = join(root, 'artifacts');
const port = 4181;
const baseUrl = `http://127.0.0.1:${port}`;
const levelArgument = process.argv.find((value) => value.startsWith('--levels='));
const requestedLevels = levelArgument
  ? levelArgument.split('=')[1].split(',').map(Number).filter((value) => Number.isInteger(value) && value >= 0 && value < 6)
  : [0, 1, 2, 3, 4, 5];
const physicsOnly = process.argv.includes('--physics-only');
const playwrightRoot = 'C:/Users/User/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/.pnpm/playwright@1.61.1/node_modules/playwright/index.mjs';
const { chromium } = await import(pathToFileURL(playwrightRoot).href);

await mkdir(artifacts, { recursive: true });

const server = spawn(process.execPath, ['tools/serve.mjs'], {
  cwd: root,
  env: { ...process.env, PORT: String(port) },
  stdio: ['ignore', 'pipe', 'pipe']
});

async function waitForServer() {
  for (let attempt = 0; attempt < 40; attempt += 1) {
    try {
      const response = await fetch(baseUrl);
      if (response.ok) return;
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error('Lokaler Testserver ist nicht erreichbar.');
}

let browser;
try {
  await waitForServer();
  browser = await chromium.launch({
    headless: true,
    executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
    args: ['--disable-gpu', '--disable-background-networking']
  });
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  const page = await context.newPage();
  const consoleErrors = [];
  page.on('console', (message) => {
    if (message.type() === 'error') consoleErrors.push(message.text());
  });
  page.on('pageerror', (error) => consoleErrors.push(error.message));

  if (!physicsOnly) {
    await page.goto(`${baseUrl}/?qa=1`, { waitUntil: 'load' });
    await page.locator('html[data-game-mode="build"]').waitFor();
    await page.screenshot({ path: join(artifacts, 'fluxwerk-desktop.png'), fullPage: true });

    const canvas = page.locator('#gameCanvas');
    const plankButton = page.locator('.part-button[data-part="plank"]');
    await plankButton.click();
    const bounds = await canvas.boundingBox();
    if (!bounds) throw new Error('Canvas hat keine sichtbare Fläche.');
    await canvas.click({ position: { x: bounds.width * 0.46, y: bounds.height * 0.48 } });
    await page.waitForFunction(() => document.querySelector('#usedValue').textContent === '1', null, { timeout: 3000 });
    await page.locator('#runButton').click();
    await page.locator('html[data-game-mode="running"]').waitFor();
    await page.locator('#runButton').click();
    await page.locator('html[data-game-mode="paused"]').waitFor();
    await page.locator('#resetButton').click();
    await page.locator('html[data-game-mode="build"]').waitFor();
    console.log('PASS  Bauen, Start, Pause und Reset');
  }

  const results = [];
  for (const level of requestedLevels) {
    await page.goto(`${baseUrl}/?qa=1&level=${level}&solution=1&start=1`, { waitUntil: 'load' });
    let timedOut = false;
    try {
      await page.waitForFunction(() => ['complete', 'failed'].includes(document.documentElement.dataset.gameMode), null, { timeout: 7000 });
    } catch {
      timedOut = true;
    }
    const state = await page.evaluate(() => ({
      mode: document.documentElement.dataset.gameMode,
      level: document.documentElement.dataset.levelId,
      time: Number(document.documentElement.dataset.runTime),
      ball: document.documentElement.dataset.ball,
      switches: document.documentElement.dataset.switches,
      lastEvent: document.documentElement.dataset.lastEvent
    }));
    if (timedOut) state.mode = `timeout:${state.mode}`;
    if (state.mode !== 'complete') {
      await page.screenshot({ path: join(artifacts, `fluxwerk-fail-level-${level + 1}.png`), fullPage: true });
    }
    results.push(state);
    console.log(`${state.mode === 'complete' ? 'PASS' : 'FAIL'}  Level ${level + 1} ${state.level} (${state.time.toFixed(1)} s) ${state.ball} ${state.lastEvent}`);
  }

  let mobileOkay = true;
  if (!physicsOnly) {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`${baseUrl}/?qa=1`, { waitUntil: 'load' });
    await page.locator('html[data-game-mode="build"]').waitFor();
    const mobile = await page.evaluate(() => ({
      clientWidth: document.documentElement.clientWidth,
      scrollWidth: document.documentElement.scrollWidth,
      canvasWidth: document.querySelector('#gameCanvas').getBoundingClientRect().width,
      canvasHeight: document.querySelector('#gameCanvas').getBoundingClientRect().height,
      controlsVisible: Boolean(document.querySelector('#runButton').offsetParent),
      partsVisible: Boolean(document.querySelector('.part-button').offsetParent),
      touchActionsVisible: Boolean(document.querySelector('.toolbox-actions').offsetParent)
    }));
    await page.screenshot({ path: join(artifacts, 'fluxwerk-mobile.png'), fullPage: true });
    const mobileAspect = mobile.canvasWidth / mobile.canvasHeight;
    mobileOkay = mobile.scrollWidth <= mobile.clientWidth + 1 && mobile.canvasWidth > 300 && mobile.canvasHeight > 210 && Math.abs(mobileAspect - 1.6) < 0.03 && mobile.controlsVisible && mobile.partsVisible && mobile.touchActionsVisible;
    console.log(`${mobileOkay ? 'PASS' : 'FAIL'}  Mobile Layout ${JSON.stringify(mobile)}`);
  }

  const failed = results.filter((result) => result.mode !== 'complete');
  if (consoleErrors.length) console.log(`Browser-Konsole: ${consoleErrors.join(' | ')}`);
  if (failed.length || !mobileOkay || consoleErrors.length) {
    throw new Error(`${failed.length} Levellösung(en), Mobile=${mobileOkay}, Konsolenfehler=${consoleErrors.length}`);
  }
  console.log(`\nPASS  ${results.length} Musterlösungen${physicsOnly ? '' : ' und responsive Browserprüfung'}`);
} finally {
  if (browser) await browser.close();
  server.kill();
}
