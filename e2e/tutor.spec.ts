import { expect, test, type Page } from '@playwright/test';
import { callsTo, installFakeTauri, type FakeOptions } from './fakeTauri';
import { toNotebooks } from './nav';

const CALC = { title: 'Calculus', sources: ['calc', 'lec'], goal: 'End-term' };

async function openNotebook(page: Page, options: FakeOptions = {}) {
  await installFakeTauri(page, { seeded: true, notebooks: { seed: [CALC] }, ...options });
  await page.goto('/');
  await reopen(page);
}

async function reopen(page: Page) {
  await toNotebooks(page);
  await page.getByRole('main').getByRole('heading', { level: 2, name: 'Calculus' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Calculus' })).toBeVisible();
}

const composer = (page: Page) => page.getByRole('textbox', { name: 'Ask about your sources' });
const log = (page: Page) => page.getByRole('log', { name: 'Chat' });
const sources = (page: Page) => page.getByRole('region', { name: 'Sources' });
const studio = (page: Page) => page.getByRole('region', { name: 'Studio' });

async function ask(page: Page, text: string) {
  await composer(page).fill(text);
  await composer(page).press('Enter');
  await expect(log(page)).toContainText('Can you say it in your own words?');
}

test('source checkboxes gate the tutor and persist', async ({ page }) => {
  await openNotebook(page);
  const calc = sources(page).getByRole('checkbox', { name: 'Calculus notes' });
  await expect(calc).toBeChecked();
  await expect(sources(page).getByText('2 of 2 selected')).toBeVisible();

  await calc.uncheck();
  await expect(sources(page).getByText('1 of 2 selected')).toBeVisible();
  expect(await callsTo(page, 'update_notebook')).toEqual([
    { id: 'nb-1', patch: { excluded_sources: ['calc'] } },
  ]);

  // Back to the grid and in again: the choice is kept.
  await reopen(page);
  await expect(calc).not.toBeChecked();

  await ask(page, 'What is a derivative?');
  expect(await callsTo(page, 'tutor_send')).toMatchObject([{ sourceIds: null, mode: 'tutor' }]);
});

test('with no source selected, sending and generating are blocked', async ({ page }) => {
  await openNotebook(page, { notebooks: { seed: [{ ...CALC, excluded: ['calc', 'lec'] }] } });
  await expect(sources(page).getByText('0 of 2 selected')).toBeVisible();
  await composer(page).fill('Hello');
  await expect(page.getByRole('button', { name: 'Send' })).toBeDisabled();
  await expect(page.getByText('Select at least one source').first()).toBeVisible();
  await expect(studio(page).getByRole('button', { name: /^Quiz/ })).toBeDisabled();

  await sources(page).getByRole('button', { name: 'Select all' }).click();
  await expect(sources(page).getByText('2 of 2 selected')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Send' })).toBeEnabled();
  await expect(sources(page).getByRole('button', { name: 'Clear all' })).toBeVisible();
});

test('the mode switch is sent with the message and kept per chat', async ({ page }) => {
  await openNotebook(page);
  const mode = page.getByRole('radiogroup', { name: 'Answer style' });
  await expect(mode.getByRole('radio', { name: 'Tutor' })).toBeChecked();
  await mode.getByRole('radio', { name: 'Reference' }).click();
  await ask(page, 'What is a derivative?');
  expect(await callsTo(page, 'tutor_send')).toMatchObject([{ mode: 'reference' }]);

  // A new chat starts in the last mode used; switching it leaves the first chat alone.
  await page.getByRole('button', { name: 'New chat' }).click();
  await expect(mode.getByRole('radio', { name: 'Reference' })).toBeChecked();
  await mode.getByRole('radio', { name: 'Tutor' }).click();
  await ask(page, 'And an integral?');

  await page.getByRole('combobox', { name: 'Chats' }).selectOption({ index: 2 });
  await expect(mode.getByRole('radio', { name: 'Reference' })).toBeChecked();
});

test('Save to notes appends the answer, and the notes view edits it', async ({ page }) => {
  await openNotebook(page);
  await ask(page, 'What is a derivative?');
  await log(page).getByRole('button', { name: 'Save to notes' }).click();
  await expect(page.getByText('Saved to notes')).toBeVisible();
  const patch = (await callsTo(page, 'update_notebook')) as Array<{ patch: { notes: string } }>;
  expect(patch[0]?.patch.notes).toMatch(
    /^\n\n## .+ — What is a derivative\?\n\nA \*\*derivative\*\*[\s\S]*Sources: \[1\] Calculus notes; \[2\] Лекция 2$/,
  );

  await studio(page)
    .getByRole('button', { name: /^Notes/ })
    .click();
  const notes = page.getByRole('region', { name: 'Notes' });
  await expect(notes.getByRole('heading', { name: /What is a derivative\?/ })).toBeVisible();

  await notes.getByRole('button', { name: 'Edit' }).click();
  await notes.getByRole('textbox').fill('My own notes');
  await notes.getByRole('button', { name: 'Save' }).click();
  await expect(notes.getByText('My own notes')).toBeVisible();
  expect(await callsTo(page, 'update_notebook')).toMatchObject([
    {},
    { patch: { notes: 'My own notes' } },
  ]);
  await notes.getByRole('button', { name: 'Back to chat' }).click();
  await expect(composer(page)).toBeVisible();
});

test('Make in Studio opens the generator with the question as topic', async ({ page }) => {
  await openNotebook(page);
  await ask(page, 'What is a derivative?');
  await log(page).getByRole('button', { name: 'Make in Studio' }).click();
  await page.getByRole('menuitem', { name: 'Theory notes' }).click();
  const dialog = page.getByRole('dialog', { name: 'New theory notes' });
  await expect(dialog.getByLabel('Topic')).toHaveValue('What is a derivative?');
  await dialog.getByRole('button', { name: 'Generate' }).click();
  expect(await callsTo(page, 'studio_generate')).toMatchObject([
    { kind: 'theory', topic: 'What is a derivative?', sourceIds: null },
  ]);
});

test('Make in Studio switches to the Studio pane in a narrow window', async ({ page }) => {
  await page.setViewportSize({ width: 900, height: 700 });
  await openNotebook(page);
  await ask(page, 'What is a derivative?');
  await expect(studio(page)).toBeHidden();
  await log(page).getByRole('button', { name: 'Make in Studio' }).click();
  await page.getByRole('menuitem', { name: 'Quiz' }).click();
  await expect(page.getByRole('dialog', { name: 'New quiz' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(studio(page)).toBeVisible();
});

test('formulas, tables and code render, and the code copies', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await openNotebook(page);
  await ask(page, 'Show me the formula');

  await expect(log(page).locator('.katex').first()).toBeVisible();
  await expect(log(page).locator('.katex-display')).toHaveCount(1);
  await expect(log(page)).not.toContainText('$$');

  await expect(log(page).getByRole('columnheader')).toHaveText(['Function', 'Derivative']);
  await expect(log(page).getByRole('row')).toHaveCount(3);

  await log(page).getByRole('button', { name: 'Copy code' }).click();
  await expect(log(page).getByRole('status').filter({ hasText: 'Copied' })).toHaveCount(1);
  expect(await page.evaluate<string>('navigator.clipboard.readText()')).toContain(
    'def slope(f, a, h=1e-6):',
  );
});
