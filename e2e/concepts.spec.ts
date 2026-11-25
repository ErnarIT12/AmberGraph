import { expect, test, type Page } from '@playwright/test';
import { callsTo, installFakeTauri, type FakeOptions } from './fakeTauri';

const nav = (page: Page, name: string) =>
  page.getByRole('navigation', { name: 'Main navigation' }).getByRole('button', { name });

/** Opens the Library and one note in it. */
async function openNote(
  page: Page,
  concepts: NonNullable<FakeOptions['concepts']> = {},
  name = /Calculus notes/,
) {
  await installFakeTauri(page, { seeded: true, concepts });
  await page.goto('/');
  await nav(page, 'Library').click();
  await page.getByRole('main').getByRole('button', { name }).click();
  await expect(page.getByRole('article')).toBeVisible();
}

const toolbar = (page: Page) => page.getByRole('banner');
const panel = (page: Page) => page.getByRole('complementary', { name: 'Concepts' });

/** Consent sheet, then Find concepts. */
async function startRun(page: Page) {
  await toolbar(page).getByRole('button', { name: 'Find concepts' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Find concepts' }).click();
  await expect(page.getByRole('dialog')).toBeHidden();
}

test('the consent sheet names the provider, model, size and parts', async ({ page }) => {
  await openNote(page);
  await toolbar(page).getByRole('button', { name: 'Find concepts' }).click();
  const sheet = page.getByRole('dialog', { name: 'Find concepts' });
  await expect(sheet).toContainText(
    /Amber will send the text of “Calculus notes” to Anthropic \(claude-sonnet-5-5\): about \d+ words in 3 parts\. Nothing else leaves your device\./,
  );
  await expect(sheet).toContainText('You review every concept before it’s added.');
  await expect(sheet).not.toContainText('long source');
  expect(await callsTo(page, 'extract_concepts')).toHaveLength(0);

  await sheet.getByRole('button', { name: 'Cancel' }).click();
  await expect(sheet).toBeHidden();
  expect(await callsTo(page, 'extract_concepts')).toHaveLength(0);
});

test('a local model says nothing leaves the device, and long sources get a warning', async ({
  page,
}) => {
  await openNote(page, { local: true, parts: 25 });
  await toolbar(page).getByRole('button', { name: 'Find concepts' }).click();
  const sheet = page.getByRole('dialog');
  await expect(sheet).toContainText(
    'The model runs on this device (Ollama, llama3.2:3b). Nothing leaves your device.',
  );
  await expect(sheet).not.toContainText('Anthropic');
  await expect(sheet).toContainText('This is a long source. It can take several minutes.');
});

test('without a default model the sheet offers AI models instead of a run', async ({ page }) => {
  await openNote(page, { noModel: true });
  await toolbar(page).getByRole('button', { name: 'Find concepts' }).click();
  const sheet = page.getByRole('dialog');
  await expect(sheet).toContainText('Choose a model in Settings › AI models first.');
  await expect(sheet.getByRole('button', { name: 'Find concepts' })).toHaveCount(0);

  await sheet.getByRole('button', { name: 'Open AI models' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('AI models');
  expect(await callsTo(page, 'extract_concepts')).toHaveLength(0);
});

test('a run fills the panel, the user edits it, and Add puts concepts in the reader and Library', async ({
  page,
}) => {
  await openNote(page);
  await startRun(page);

  const list = panel(page).getByRole('list', { name: 'Suggested concepts' });
  await expect(list.getByRole('checkbox')).toHaveCount(3);
  await expect(panel(page).getByText('3 of 3 selected')).toBeVisible();
  await expect(panel(page)).toContainText('1 suggestion skipped');
  await expect(panel(page).getByText('In your graph')).toBeVisible();
  await expect(panel(page).getByText('Builds on: Limit')).toBeVisible();
  const article = page.getByRole('article');
  await expect(article.locator('mark')).toHaveCount(3);

  await list.getByRole('checkbox', { name: 'Add Tangent line' }).uncheck();
  await list.getByRole('button', { name: 'Limit', exact: true }).click();
  await page.getByRole('textbox', { name: 'Title' }).fill('Limits');
  await page.keyboard.press('Enter');
  await expect(list.getByRole('button', { name: 'Limits', exact: true })).toBeVisible();
  await expect(panel(page).getByText('Builds on: Limits')).toBeVisible();
  await expect(panel(page).getByText('2 of 3 selected')).toBeVisible();

  await panel(page).getByRole('button', { name: 'Add 2 concepts' }).click();
  await expect(panel(page)).toHaveCount(0);
  await expect(page.getByText('Added 2 concepts')).toBeVisible();
  expect(await callsTo(page, 'save_concepts')).toEqual([
    {
      documentId: 'calc',
      concepts: [
        expect.objectContaining({ title: 'Limits', requires: [], existing: null }),
        expect.objectContaining({ title: 'Derivative', requires: ['Limits'], existing: 'c-deriv' }),
      ],
    },
  ]);

  await expect(page.getByText('Concepts in this source:')).toBeVisible();
  const chips = page.getByRole('main').getByRole('button', { name: /^(Limits|Derivative)$/ });
  await expect(chips).toHaveCount(2);
  await expect(article.locator('mark')).toHaveCount(0);
  const passages = article.locator('[data-mark-id]');
  await expect(passages).toHaveCount(2);
  await expect(passages.first()).toHaveAttribute('title', 'Limits');
  await expect(passages.first()).toHaveCSS('text-decoration-style', 'dotted');

  await chips.nth(1).click();
  await expect(passages.nth(1)).toBeInViewport();

  await page.getByRole('button', { name: 'Back to Library' }).click();
  await expect(page.getByRole('main').getByRole('listitem').first()).toContainText('2 concepts');
  await expect(page.getByRole('main').getByRole('listitem').nth(1)).not.toContainText('concept');
});

test('Stop keeps what was found, the draft returns with the note, and Discard clears it', async ({
  page,
}) => {
  await openNote(page, { hold: true });
  await startRun(page);

  await expect(panel(page).getByText('Reading part 1 of 3…')).toBeVisible();
  await expect(panel(page).getByRole('progressbar')).toBeVisible();
  await expect(panel(page).getByRole('checkbox')).toHaveCount(1);
  await expect(panel(page).getByRole('button', { name: /^Add/ })).toBeDisabled();
  await panel(page).getByRole('button', { name: 'Stop' }).click();

  await expect(panel(page).getByRole('button', { name: 'Stop' })).toHaveCount(0);
  await expect(panel(page).getByText('1 of 1 selected')).toBeVisible();
  await expect(panel(page).getByRole('button', { name: 'Add 1 concept' })).toBeEnabled();
  expect(await callsTo(page, 'cancel_extraction')).toHaveLength(1);

  await page.getByRole('button', { name: 'Back to Library' }).click();
  await page
    .getByRole('main')
    .getByRole('button', { name: /Calculus notes/ })
    .click();
  await toolbar(page).getByRole('button', { name: 'Review concepts (1)' }).click();
  await expect(panel(page).getByRole('checkbox')).toHaveCount(1);

  await panel(page).getByRole('button', { name: 'Discard' }).click();
  await expect(panel(page)).toHaveCount(0);
  expect(await callsTo(page, 'discard_concept_draft')).toEqual([{ documentId: 'calc' }]);
  await expect(toolbar(page).getByRole('button', { name: 'Find concepts' })).toBeVisible();
  await expect(page.getByRole('article').locator('mark')).toHaveCount(0);
});

test('a failed run shows the draft with the error and offers Try again', async ({ page }) => {
  await openNote(page, { failWith: 'rate_limited' });
  await startRun(page);
  await expect(panel(page).getByRole('alert')).toContainText('Too many requests');
  await expect(panel(page).getByRole('checkbox')).toHaveCount(1);
  await expect(panel(page).getByRole('button', { name: 'Try again' })).toBeVisible();
  await expect(panel(page).getByRole('button', { name: 'Add 1 concept' })).toBeEnabled();
});

test('a source without concepts says so and closes', async ({ page }) => {
  await openNote(page, {}, /Лекция 2/);
  await startRun(page);
  await expect(panel(page).getByText('No concepts found in this source.')).toBeVisible();
  await panel(page).getByRole('button', { name: 'Close' }).click();
  await expect(panel(page)).toHaveCount(0);
});

test('rows, quotes and the keyboard move one selection', async ({ page }) => {
  await openNote(page);
  await startRun(page);
  const list = panel(page).getByRole('list', { name: 'Suggested concepts' });
  await expect(list.getByRole('checkbox')).toHaveCount(3);
  const marks = page.getByRole('article').locator('mark');
  const rows = list.getByRole('listitem');

  await rows.nth(1).getByText('How fast a function changes', { exact: false }).click();
  await expect(rows.nth(1)).toHaveAttribute('aria-current', 'true');
  await expect(marks.nth(1)).toHaveCSS('text-decoration-line', 'underline');
  await expect(marks.nth(0)).toHaveCSS('text-decoration-line', 'none');

  // Hovering a quote does not move the selection; clicking it does.
  await marks.nth(2).hover();
  await expect(rows.nth(1)).toHaveAttribute('aria-current', 'true');
  await expect(rows.nth(2)).not.toHaveAttribute('aria-current', 'true');
  await marks.nth(2).click();
  await expect(rows.nth(2)).toHaveAttribute('aria-current', 'true');

  await list.focus();
  await page.keyboard.press('ArrowUp');
  await expect(rows.nth(1)).toHaveAttribute('aria-current', 'true');
  await page.keyboard.press('Space');
  await expect(list.getByRole('checkbox').nth(1)).not.toBeChecked();
  await expect(panel(page).getByText('2 of 3 selected')).toBeVisible();

  // Esc leaves an edit unchanged; Enter in the definition commits it.
  await rows
    .nth(0)
    .getByRole('button', { name: /value a function approaches/ })
    .click();
  const field = page.getByRole('textbox', { name: 'Definition' });
  await field.fill('Changed');
  await page.keyboard.press('Escape');
  await expect(rows.nth(0)).not.toContainText('Changed');
  await rows
    .nth(0)
    .getByRole('button', { name: /value a function approaches/ })
    .click();
  await field.fill('Changed');
  await page.keyboard.press('Enter');
  await expect(rows.nth(0)).toContainText('Changed');
});

test('the panel keeps its buttons on one line in Russian', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('amber.language', 'ru'));
  await installFakeTauri(page, { seeded: true, concepts: { hold: true } });
  await page.goto('/');
  await page
    .getByRole('navigation', { name: 'Основная навигация' })
    .getByRole('button', { name: 'Библиотека' })
    .click();
  await page
    .getByRole('main')
    .getByRole('button', { name: /Фотосинтез/ })
    .click();
  await toolbar(page).getByRole('button', { name: 'Найти понятия' }).click();
  await expect(page.getByRole('dialog')).toContainText('около');
  await page.getByRole('dialog').getByRole('button', { name: 'Найти понятия' }).click();

  const aside = page.getByRole('complementary', { name: 'Понятия' });
  await expect(aside.getByText('Читаю часть 1 из 3…')).toBeVisible();
  await expect(aside.getByRole('checkbox')).toHaveCount(2);
  for (const button of await aside
    .getByRole('button', { name: /Остановить|Отбросить|Добавить/ })
    .all()) {
    const box = await button.boundingBox();
    expect(box?.height).toBeLessThanOrEqual(30);
    expect(await button.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  }
  const bounds = await aside.boundingBox();
  expect(bounds?.width).toBe(360);
});

test('Stop before the first part keeps the draft that was already saved', async ({ page }) => {
  await openNote(page, { failWith: 'rate_limited', holdBefore: true });
  await startRun(page);
  await expect(panel(page).getByRole('alert')).toContainText('Too many requests');
  await expect(panel(page).getByRole('checkbox')).toHaveCount(1);

  await panel(page).getByRole('button', { name: 'Try again' }).click();
  await expect(panel(page).getByText('Getting ready…')).toBeVisible();
  await expect(panel(page).getByRole('checkbox')).toHaveCount(0);
  await panel(page).getByRole('button', { name: 'Stop' }).click();

  await expect(panel(page).getByRole('button', { name: 'Stop' })).toHaveCount(0);
  await expect(panel(page).getByRole('checkbox')).toHaveCount(1);
  await expect(panel(page).getByText('No concepts found in this source.')).toHaveCount(0);
  await expect(panel(page).getByText('1 of 1 selected')).toBeVisible();
});

test('Stop before the first part with no draft just closes the panel', async ({ page }) => {
  await openNote(page, { holdBefore: true });
  await startRun(page);
  await expect(panel(page).getByRole('checkbox')).toHaveCount(3);
  await panel(page).getByRole('button', { name: 'Discard' }).click();
  await expect(panel(page)).toHaveCount(0);
  await startRun(page);
  await expect(panel(page).getByText('Getting ready…')).toBeVisible();
  await panel(page).getByRole('button', { name: 'Stop' }).click();
  await expect(panel(page)).toHaveCount(0);
  await expect(toolbar(page).getByRole('button', { name: 'Find concepts' })).toBeVisible();
});

test('a part that cannot be read is named in the footer', async ({ page }) => {
  await openNote(page, { failPart: 1 });
  await startRun(page);
  await expect(panel(page).getByText('Part 2 couldn’t be read.')).toBeVisible();
  await expect(panel(page).getByRole('checkbox')).toHaveCount(2);
  await expect(panel(page).getByRole('button', { name: 'Add 2 concepts' })).toBeEnabled();
});

test('focus follows the panel: heading on open, the toolbar button on close, the text after an edit', async ({
  page,
}) => {
  await openNote(page);
  await startRun(page);
  await expect(panel(page).getByRole('heading', { name: 'Concepts' })).toBeFocused();
  const list = panel(page).getByRole('list', { name: 'Suggested concepts' });
  await expect(list.getByRole('checkbox')).toHaveCount(3);

  await list.getByRole('button', { name: 'Limit', exact: true }).click();
  await page.getByRole('textbox', { name: 'Title' }).fill('Limits');
  await page.keyboard.press('Enter');
  await expect(list.getByRole('button', { name: 'Limits', exact: true })).toBeFocused();
  await list.getByRole('button', { name: 'Limits', exact: true }).click();
  await page.keyboard.press('Escape');
  await expect(list.getByRole('button', { name: 'Limits', exact: true })).toBeFocused();

  await panel(page).getByRole('button', { name: 'Discard' }).click();
  await expect(toolbar(page).getByRole('button', { name: 'Find concepts' })).toBeFocused();
});
