// Renders assets/brand/amber-icon-light.svg to a 1024x1024 PNG with a transparent background
// (run: node scripts/render-icon.mjs). Writes assets/brand/amber-icon-1024.png and public/icon.png.
// Then regenerate the app icons: pnpm tauri icon assets/brand/amber-icon-1024.png
/* global console, process, URL */
import { copyFileSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const root = (file) => fileURLToPath(new URL(`../${file}`, import.meta.url));
const SIZE = 1024;
const svg = readFileSync(root('assets/brand/amber-icon-light.svg'), 'utf8')
  .replace(/<style>[\s\S]*?<\/style>/, '<style>.sh1{opacity:.14}</style>')
  .replace('width="240" height="240"', `width="${SIZE}" height="${SIZE}"`);

const executablePath = process.env.CHROMIUM_PATH || undefined;
const browser = await chromium.launch({ executablePath });
try {
  const page = await browser.newPage({ viewport: { width: SIZE, height: SIZE } });
  await page.setContent(
    `<style>html,body{margin:0;background:transparent}svg{display:block}</style>${svg}`,
  );
  const out = root('assets/brand/amber-icon-1024.png');
  await page.screenshot({
    path: out,
    omitBackground: true,
    clip: { x: 0, y: 0, width: SIZE, height: SIZE },
  });
  copyFileSync(out, root('public/icon.png'));
  console.log('Wrote assets/brand/amber-icon-1024.png and public/icon.png');
} finally {
  await browser.close();
}
