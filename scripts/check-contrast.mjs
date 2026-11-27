// Asserts WCAG contrast of key text/background pairs in src/styles/tokens.css.
// Text (incl. status text in danger/success) needs 4.5:1. --fg-faint is for placeholders and
// decorative icons only, never meaningful text, so it needs 3:1; so do UI parts (focus ring).
/* global console, process, URL */
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../src/styles/tokens.css', import.meta.url), 'utf8');

function block(selector) {
  const start = css.indexOf(selector);
  if (start < 0) throw new Error(`missing ${selector}`);
  return css.slice(start, css.indexOf('\n}', start));
}

function vars(...blocks) {
  const out = {};
  for (const b of blocks) {
    for (const m of b.matchAll(/(--[\w-]+):\s*(#[0-9a-fA-F]{6})\b/g)) out[m[1]] = m[2];
  }
  return out;
}

function lum(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function ratio(a, b) {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

const themes = {
  light: vars(block(':root,'), block("[data-theme='light']")),
  dark: vars(block("[data-theme='dark']")),
};

const surfaces = ['--bg-app', '--bg-panel', '--bg-grouped', '--bg-elevated'];
const pairs = [];
for (const s of surfaces) {
  pairs.push(['--fg', s, 4.5], ['--fg-muted', s, 4.5], ['--accent-text', s, 4.5]);
  pairs.push(['--fg-faint', s, 3], ['--accent-ring', s, 3]);
}
pairs.push(['--accent-fg', '--accent', 4.5], ['--accent-fg', '--accent-hover', 4.5]);
pairs.push(['--fg', '--btn-bg', 4.5]);
pairs.push(['--fg-muted', '--btn-bg', 4.5]);
// Error and success text on every surface it can sit on.
for (const s of surfaces) pairs.push(['--danger', s, 4.5], ['--success', s, 4.5]);

let failed = 0;
if (ratio(themes.light['--accent-text'], themes.light['--accent-soft']) < 4.5) {
  console.error('light: --accent-text on --accent-soft < 4.5');
  failed++;
}
for (const [name, vs] of Object.entries(themes)) {
  for (const [fg, bg, min] of pairs) {
    if (!vs[fg] || !vs[bg]) {
      console.error(`${name}: cannot resolve ${fg} on ${bg}`);
      failed++;
      continue;
    }
    const r = ratio(vs[fg], vs[bg]);
    if (r < min) {
      console.error(`${name}: ${fg} on ${bg} = ${r.toFixed(2)} (< ${min})`);
      failed++;
    }
  }
}
if (failed) process.exit(1);
console.log(`Contrast OK: ${pairs.length * 2} pairs in light and dark.`);
