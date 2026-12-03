// Regenerates the README screenshots in docs/screenshots/ (run: pnpm screenshots).
// Needs Node 22.18+ (built-in TypeScript stripping, used to load e2e/fakeTauri.ts).
// Starts Vite on port 1430, drives Chromium through the same fake Tauri runtime the e2e tests use,
// and saves PNGs: the framed notebook (hero) in both themes and six 1280x800 screens, each in
// EN, RU and KK. Needs Playwright's Chromium, or an installed browser named in SCREENSHOT_CHANNEL
// ("chrome", "msedge"). SCREENSHOT_PORT and SCREENSHOT_OUT (directory) override the defaults.
// Vite is stopped on exit, error and Ctrl+C.
/* global console, process, setTimeout, fetch, AbortSignal, URL, localStorage */
import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { installFakeTauri } from '../e2e/fakeTauri.ts';
import { CONTENT, localize } from './screenshot-content.mjs';

const PORT = Number(process.env.SCREENSHOT_PORT ?? 1430);
const APP_URL = `http://localhost:${PORT}/`;
const ROOT = fileURLToPath(new URL('..', import.meta.url));
const OUT = process.env.SCREENSHOT_OUT ?? path.join(ROOT, 'docs', 'screenshots');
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

const LANGS = ['en', 'ru', 'kk'];
let browser;

/** The notebook of the screenshots, with a finished exchange in its chat. */
function notebook(lang) {
  const c = CONTENT[lang];
  return {
    title: c.notebook,
    goal: c.goal,
    examDays: 120,
    sources: ['calc', 'lec', 'word'],
    chats: [
      {
        title: c.question,
        turns: [
          { role: 'user', text: c.question },
          {
            role: 'tutor',
            text: c.answer,
            sources: c.quotes.map((quote, i) => ({ n: i + 1, document_id: 'calc', quote })),
          },
        ],
      },
    ],
  };
}

/** Takes one shot of the app in its own browser context. */
async function shot(name, lang, theme, options, steps, scale = 1) {
  const context = await browser.newContext({
    viewport: { width: 1280, height: 800 },
    deviceScaleFactor: scale,
    reducedMotion: 'reduce',
  });
  try {
    const page = await context.newPage();
    await page.addInitScript(
      ([l, t]) => {
        localStorage.setItem('amber.language', l);
        localStorage.setItem('amber.theme', t);
        localStorage.setItem('amber.graph.settings', JSON.stringify({ memoryColour: true }));
      },
      [lang, theme],
    );
    await installFakeTauri(page, { seeded: true, formats: true, ...options });
    await page.addInitScript(localize, CONTENT[lang]);
    await page.goto(APP_URL);
    await page.waitForTimeout(600);
    await steps(page, locale(lang));
    // No focus ring and no tooltip of the button clicked last.
    await page.evaluate(() => globalThis.document.activeElement?.blur());
    await page.mouse.move(640, 799);
    await page.waitForTimeout(600);
    const image = await page.screenshot();
    if (name) save(`${name}-${lang}`, image);
    return image;
  } finally {
    await context.close();
  }
}

function save(name, image) {
  writeFileSync(path.join(OUT, `${name}.png`), image);
  console.log(`saved ${name}.png`);
}

/** Puts a screenshot on an amber backdrop with rounded corners and a shadow. */
async function frame(name, theme, image) {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 930 },
    deviceScaleFactor: 1.25,
  });
  try {
    const page = await context.newPage();
    const [base, glow, edge, shadow] =
      theme === 'dark'
        ? ['#17130a', 'rgb(234 179 8 / 0.34)', 'rgb(255 255 255 / 0.14)', 'rgb(0 0 0 / 0.6)']
        : ['#fdf3d3', 'rgb(250 204 21 / 0.6)', 'rgb(120 53 15 / 0.14)', 'rgb(120 53 15 / 0.28)'];
    await page.setContent(`<style>
      html, body { margin: 0; background: transparent; }
      main { box-sizing: border-box; height: 930px; padding: 65px 80px; border-radius: 28px;
        background: radial-gradient(70% 90% at 12% 0%, ${glow}, transparent 70%),
          radial-gradient(60% 80% at 100% 100%, ${glow}, transparent 70%), ${base}; }
      img { display: block; width: 1280px; border-radius: 16px;
        box-shadow: 0 0 0 1px ${edge}, 0 30px 70px -10px ${shadow}; }
      </style><main><img src="data:image/png;base64,${image.toString('base64')}"></main>`);
    await page.waitForFunction(() => globalThis.document.images[0].complete);
    save(name, await page.screenshot({ omitBackground: true }));
  } finally {
    await context.close();
  }
}

/** Opens the notebook from the notebooks grid. */
const openNotebook = (lang) => async (page) => {
  await page
    .getByRole('main')
    .getByRole('button', { name: CONTENT[lang].notebook })
    .first()
    .click();
  await page.waitForTimeout(700);
};

/** Generates one Studio kind from its tile. */
const studio = (lang, kind) => async (page, t) => {
  await openNotebook(lang)(page);
  await page
    .getByRole('region', { name: t.notebooks.studio.title })
    .getByRole('button', { name: t.notebooks.studio[kind], exact: true })
    .click();
  await page
    .getByRole('dialog')
    .getByRole('button', { name: t.notebooks.studio.sheet.generate })
    .click();
  await page.waitForTimeout(1200);
};

async function main() {
  mkdirSync(OUT, { recursive: true });
  await startVite();
  browser = await chromium.launch({ channel: process.env.SCREENSHOT_CHANNEL });

  for (const lang of LANGS) {
    // `session` gives the notebook concepts that are due.
    const options = {
      session: {},
      notebooks: { seed: [notebook(lang)], studio: {}, modelReady: true },
    };

    for (const theme of ['light', 'dark']) {
      const open = openNotebook(lang);
      const image = await shot(null, lang, theme, options, open, 2);
      await frame(`hero-${theme}-${lang}`, theme, image);
    }

    await shot('quiz', lang, 'light', options, async (page, t) => {
      await studio(lang, 'quiz')(page, t);
      await page.getByRole('radio').nth(1).click();
      await page.getByRole('button', { name: t.notebooks.item.quiz.check, exact: true }).click();
    });
    await shot('mindmap', lang, 'light', options, async (page, t) => {
      await studio(lang, 'mindmap')(page, t);
      await page.getByRole('button', { name: t.notebooks.sources.collapse }).click();
      await page.getByRole('button', { name: t.notebooks.studio.collapse }).click();
    });
    await shot('plan', lang, 'light', options, async (page, t) => {
      await studio(lang, 'plan')(page, t);
      const plan = page.getByRole('region', { name: CONTENT[lang].notebook }).getByRole('checkbox');
      for (const task of [0, 1, 2]) {
        await plan.nth(task).click();
      }
    });

    await shot('graph', lang, 'dark', { graph: true }, (page, t) =>
      page.locator('header').getByRole('button', { name: t.nav.graph, exact: true }).click(),
    );

    await shot('explain', lang, 'dark', options, async (page, t) => {
      await openNotebook(lang)(page);
      const tile = t.notebooks.studio.review.split('{{')[0];
      await page.getByRole('button', { name: tile }).click();
      await page.getByRole('button', { name: t.review.session.start }).click();
      const box = page.getByRole('textbox', { name: t.review.recall.label });
      await box.fill(CONTENT[lang].explain);
      await box.press('Control+Enter');
    });

    const ai = { connected: ['anthropic', 'ollama'] };
    await shot('models', lang, 'dark', { ai }, async (page, t) => {
      await page
        .locator('header')
        .getByRole('button', { name: t.nav.settings, exact: true })
        .click();
      await page.getByRole('button', { name: t.settings.sections.ai }).click();
      await page.getByText('LM Studio', { exact: true }).scrollIntoViewIfNeeded();
    });
  }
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
