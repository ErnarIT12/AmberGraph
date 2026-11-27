// Regenerates the README screenshots in docs/screenshots/ (run: pnpm screenshots).
// Starts Vite on port 1430, drives Chromium through the same fake Tauri runtime the e2e tests use
// (e2e/fakeTauri.ts, loaded with Node's built-in type stripping, Node 22.18+), and saves
// 1280x800 PNGs at 2x. Playwright's Chromium must already be installed. Vite is stopped on exit.
/* global console, process, setTimeout, fetch, AbortSignal, URL, localStorage */
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { chromium } from '@playwright/test';
import { installFakeTauri } from '../e2e/fakeTauri.ts';

const PORT = 1430;
const APP_URL = `http://localhost:${PORT}/`;
const OUT = new URL('../docs/screenshots/', import.meta.url).pathname;
const SCALE = 2;
const locale = (lang) =>
  JSON.parse(readFileSync(new URL(`../src/locales/${lang}/common.json`, import.meta.url), 'utf8'));
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const vite = spawn('pnpm', ['exec', 'vite', '--port', String(PORT), '--strictPort'], {
  detached: true,
  stdio: 'ignore',
});
const stopVite = () => {
  try {
    process.kill(-vite.pid);
  } catch {
    // already gone
  }
};
process.on('exit', stopVite);
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => process.exit(1));

async function waitForVite() {
  for (let i = 0; i < 120; i++) {
    try {
      if ((await fetch(APP_URL, { signal: AbortSignal.timeout(1000) })).ok) return;
    } catch {
      await sleep(500);
    }
  }
  throw new Error('Vite did not start');
}

const NOTEBOOKS = {
  seed: [
    {
      title: 'Calculus',
      goal: 'End-term',
      examDays: 12,
      sources: ['calc', 'lec'],
      preferences: ['short answers'],
    },
  ],
  studio: {},
};

let browser;

/** Opens the app with the fake runtime, in the given language and theme. */
async function open(lang, theme, options) {
  const context = await browser.newContext({
    viewport: { width: 1280, height: 800 },
    deviceScaleFactor: SCALE,
  });
  const page = await context.newPage();
  await page.addInitScript(
    ([l, t]) => {
      localStorage.setItem('amber.language', l);
      localStorage.setItem('amber.theme', t);
    },
    [lang, theme],
  );
  await installFakeTauri(page, { seeded: true, ...options });
  await page.goto(APP_URL);
  await page.waitForTimeout(600);
  const t = locale(lang);
  const nav = (key) =>
    page
      .getByRole('navigation', { name: t.sidebar.nav })
      .getByRole('button', { name: t.nav[key] })
      .first();
  return { context, page, t, nav };
}

async function snap(page, name) {
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${OUT}${name}.png` });
  console.log(`saved ${name}.png`);
}

/** Runs one shot in its own browser context. */
async function shot(name, lang, theme, options, steps) {
  const app = await open(lang, theme, options);
  try {
    await steps(app);
    await snap(app.page, name);
  } finally {
    await app.context.close();
  }
}

const STUDIO_OPEN = { notebooks: NOTEBOOKS };

/** Opens the Calculus notebook from the notebooks grid. */
async function openNotebook({ page, nav }) {
  await nav('notebooks').click();
  await page
    .getByRole('main')
    .getByRole('button', { name: /Calculus/ })
    .click();
  await page.waitForTimeout(500);
}

/** Generates one Studio kind from its tile (index in the Studio column). */
async function generate({ page, t }, tile) {
  await page
    .getByRole('region', { name: t.notebooks.studio.title })
    .locator('button')
    .nth(tile)
    .click();
  await page
    .getByRole('dialog')
    .getByRole('button', { name: t.notebooks.studio.sheet.generate })
    .click();
  await page.waitForTimeout(900);
}

async function main() {
  await waitForVite();
  browser = await chromium.launch();

  await shot('graph-dark-en', 'en', 'dark', { graph: true }, ({ nav }) => nav('graph').click());

  await shot(
    'concepts-review-light-ru',
    'ru',
    'light',
    { concepts: { saved: true } },
    async ({ page, nav, t }) => {
      await nav('library').click();
      await page
        .getByRole('main')
        .getByRole('button', { name: /Фотосинтез/ })
        .click();
      await page.getByRole('banner').getByRole('button', { name: t.concepts.find }).click();
      await page.getByRole('dialog').getByRole('button', { name: t.concepts.find }).click();
      await page.getByRole('complementary', { name: t.concepts.panel.title }).waitFor();
      await page.waitForTimeout(800);
    },
  );

  await shot('session-retain-dark-en', 'en', 'dark', { session: {} }, async ({ page, t }) => {
    await page.getByRole('button', { name: t.today.session.start }).click();
    const box = page.getByRole('textbox', { name: t.review.recall.label });
    await box.fill('The derivative is the slope of the tangent line.');
    await box.press('Control+Enter');
    await page.getByRole('button', { name: t.review.reveal.continue }).click();
    await page.locator('main ul li button').first().click();
    await page.getByRole('button', { name: t.review.reveal.continue }).click();
  });

  await shot('today-demo-dark-en', 'en', 'dark', { graph: true, session: {} }, async () => {});

  await shot(
    'settings-ai-light-en',
    'en',
    'light',
    { ai: { connected: ['anthropic', 'ollama'] }, session: {} },
    async ({ page, nav, t }) => {
      await nav('settings').click();
      await page.getByRole('button', { name: t.settings.sections.ai }).click();
    },
  );

  await shot('notebook-chat-light-en', 'en', 'light', STUDIO_OPEN, async (app) => {
    await openNotebook(app);
    const composer = app.page.getByRole('textbox', { name: app.t.notebooks.chat.placeholder });
    await composer.fill('What is a derivative? Keep it short.');
    await composer.press('Enter');
    await app.page.waitForTimeout(1500);
  });

  await shot('studio-quiz-dark-ru', 'ru', 'dark', STUDIO_OPEN, async (app) => {
    await openNotebook(app);
    await generate(app, 0);
  });

  await shot('studio-mindmap-light-kk', 'kk', 'light', STUDIO_OPEN, async (app) => {
    await openNotebook(app);
    await generate(app, 2);
  });
}

try {
  await main();
} catch (error) {
  console.error(error);
  process.exitCode = 1;
} finally {
  await browser?.close();
  stopVite();
}
