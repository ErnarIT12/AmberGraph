// Regenerates the README screenshots in docs/screenshots/ (run: pnpm screenshots).
// Needs Node 22.18+ (built-in TypeScript stripping, used to load e2e/fakeTauri.ts).
// Starts Vite on port 1430, drives Chromium through the same fake Tauri runtime the e2e tests use,
// and saves 1280x800 PNGs at 2x. Playwright's Chromium must already be installed.
// Environment: SCREENSHOT_PORT, SCREENSHOT_OUT (directory) and SCREENSHOT_SCALE override the defaults;
// SCREENSHOT_EXTRA=1 also saves the PR-only shots (notebook in three languages, narrow Settings).
// Vite is stopped on exit, error and Ctrl+C.
/* global console, process, setTimeout, fetch, AbortSignal, URL, localStorage */
import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { installFakeTauri } from '../e2e/fakeTauri.ts';

const PORT = Number(process.env.SCREENSHOT_PORT ?? 1430);
const APP_URL = `http://localhost:${PORT}/`;
const ROOT = fileURLToPath(new URL('..', import.meta.url));
const OUT = process.env.SCREENSHOT_OUT ?? path.join(ROOT, 'docs', 'screenshots');
const SCALE = Number(process.env.SCREENSHOT_SCALE ?? 2);
const WINDOWS = process.platform === 'win32';
const locale = (lang) =>
  JSON.parse(readFileSync(path.join(ROOT, 'src', 'locales', lang, 'common.json'), 'utf8'));
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

let vite;
const stopVite = () => {
  if (!vite || vite.exitCode !== null) return;
  if (WINDOWS) spawnSync('taskkill', ['/pid', String(vite.pid), '/T', '/F'], { stdio: 'ignore' });
  else vite.kill();
};
process.on('exit', stopVite);
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => process.exit(1));

async function portInUse() {
  try {
    await fetch(APP_URL, { signal: AbortSignal.timeout(1000) });
    return true;
  } catch {
    return false;
  }
}

/** Starts Vite and resolves once it answers; rejects if it exits first. */
async function startVite() {
  if (await portInUse()) throw new Error(`Port ${PORT} is already in use; stop what runs there.`);
  // On Windows pnpm is a .cmd shim, which needs a shell.
  vite = spawn('pnpm', ['exec', 'vite', '--port', String(PORT), '--strictPort'], {
    cwd: ROOT,
    shell: WINDOWS,
    stdio: ['ignore', 'ignore', 'inherit'],
  });
  const exited = new Promise((_, reject) =>
    vite.once('exit', (code) => reject(new Error(`Vite exited early (code ${code})`))),
  );
  const ready = (async () => {
    for (let i = 0; i < 120; i++) {
      try {
        if ((await fetch(APP_URL, { signal: AbortSignal.timeout(1000) })).ok) return;
      } catch {
        // not up yet
      }
      await sleep(500);
    }
    throw new Error('Vite did not start in time');
  })();
  await Promise.race([ready, exited]);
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
async function open(lang, theme, options, viewport = { width: 1280, height: 800 }) {
  const context = await browser.newContext({
    viewport,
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
  // Library, Graph and Settings are icon buttons in the top bar (or the notebook header).
  const nav = (key) =>
    page.locator('header').getByRole('button', { name: t.nav[key], exact: true });
  return { context, page, t, nav };
}

async function snap(page, name) {
  await page.waitForTimeout(500);
  await page.screenshot({ path: path.join(OUT, `${name}.png`) });
  console.log(`saved ${name}.png`);
}

/** Runs one shot in its own browser context. */
async function shot(name, lang, theme, options, steps, viewport) {
  const app = await open(lang, theme, options, viewport);
  try {
    await steps(app);
    await snap(app.page, name);
  } finally {
    await app.context.close();
  }
}

const STUDIO_OPEN = { notebooks: NOTEBOOKS };

const HOME = {
  seed: [
    ...NOTEBOOKS.seed.map((n) => ({
      ...n,
      chats: [
        {
          title: 'What is a derivative?',
          turns: [
            { role: 'user', text: 'What is a derivative?' },
            { role: 'tutor', text: 'It measures how fast a function changes.' },
          ],
        },
        {
          title: 'The chain rule',
          turns: [
            { role: 'user', text: 'Explain the chain rule' },
            { role: 'tutor', text: 'Differentiate the outer function, then the inner one.' },
          ],
        },
      ],
    })),
    { title: 'Organic chemistry', goal: 'Pass the lab exam', sources: ['calc'] },
    { title: 'Cell biology', examDays: 30, sources: ['calc', 'lec'] },
    { title: 'World history', sources: [] },
  ],
};

/** Opens the Calculus notebook from the notebooks grid. */
async function openNotebook({ page }) {
  await page
    .getByRole('main')
    .getByRole('button', { name: /Calculus/ })
    .click();
  await page.waitForTimeout(500);
}

/** Generates one Studio kind from its tile (index among the five generators, which come first). */
async function generate({ page, t }, tile) {
  await page
    .getByRole('region', { name: t.notebooks.studio.title })
    .getByRole('list')
    .first()
    .getByRole('button')
    .nth(tile)
    .click();
  await page
    .getByRole('dialog')
    .getByRole('button', { name: t.notebooks.studio.sheet.generate })
    .click();
  await page.waitForTimeout(900);
}

/** A notebook whose concepts are due: Studio's Review tile has something to start. */
const REVIEW_OPEN = {
  session: {},
  notebooks: { seed: [{ title: 'Calculus', goal: 'End-term', examDays: 12, sources: ['calc'] }] },
};

async function main() {
  mkdirSync(OUT, { recursive: true });
  await startVite();
  browser = await chromium.launch();

  await shot('home-light-en', 'en', 'light', { notebooks: HOME }, async () => {});

  if (process.env.SCREENSHOT_EXTRA) {
    await shot('notebook-light-en', 'en', 'light', STUDIO_OPEN, openNotebook);
    await shot('notebook-dark-ru', 'ru', 'dark', STUDIO_OPEN, openNotebook);
    await shot('notebook-light-kk', 'kk', 'light', STUDIO_OPEN, openNotebook);
  }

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

  await shot('session-retain-dark-en', 'en', 'dark', REVIEW_OPEN, async ({ page, t }) => {
    await page
      .getByRole('main')
      .getByRole('button', { name: /Calculus/ })
      .click();
    await page.getByRole('button', { name: /^(Review|Повторение) \(/ }).click();
    await page.getByRole('button', { name: t.review.session.start }).click();
    const box = page.getByRole('textbox', { name: t.review.recall.label });
    await box.fill('The derivative is the slope of the tangent line.');
    await box.press('Control+Enter');
    await page.getByRole('button', { name: t.review.reveal.continue }).click();
    await page
      .getByRole('region', { name: t.review.title })
      .locator('ul li button')
      .first()
      .click();
    await page.getByRole('button', { name: t.review.reveal.continue }).click();
  });

  await shot(
    'settings-ai-light-en',
    'en',
    'light',
    { ai: { connected: ['anthropic', 'ollama'] } },
    async ({ page, nav, t }) => {
      await nav('settings').click();
      await page.getByRole('button', { name: t.settings.sections.ai }).click();
    },
  );

  if (process.env.SCREENSHOT_EXTRA) {
    await shot(
      'settings-ai-narrow-light-en',
      'en',
      'light',
      { ai: { connected: ['anthropic'] } },
      async ({ page, nav, t }) => {
        await nav('settings').click();
        await page.getByRole('button', { name: t.settings.sections.ai }).click();
        await page.getByText('Ollama', { exact: true }).scrollIntoViewIfNeeded();
      },
      { width: 900, height: 700 },
    );
  }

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
