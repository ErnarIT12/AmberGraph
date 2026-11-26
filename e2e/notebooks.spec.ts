import { expect, test, type Page } from '@playwright/test';
import { callsTo, installFakeTauri, type FakeOptions } from './fakeTauri';

const nav = (page: Page, name: string) =>
  page.getByRole('navigation', { name: 'Main navigation' }).getByRole('button', { name });

async function start(page: Page, options?: FakeOptions) {
  await installFakeTauri(page, options);
  await page.goto('/');
  await nav(page, 'Notebooks').click();
  await expect(page.getByRole('heading', { level: 1, name: 'Notebooks' })).toBeVisible();
}

test('the first notebook is created from the empty state', async ({ page }) => {
  await start(page, { seeded: true, notebooks: {} });
  await expect(
    page.getByRole('heading', { name: 'Study with a tutor that knows your materials' }),
  ).toBeVisible();
  await page.getByRole('main').getByRole('button', { name: 'New notebook' }).click();

  const sheet = page.getByRole('dialog', { name: 'New notebook' });
  const create = sheet.getByRole('button', { name: 'Create' });
  await expect(create).toBeDisabled();
  await sheet.getByLabel('Title').fill('Calculus');
  await sheet.getByLabel('Goal (optional)').fill('Pass the end-term');
  await sheet.getByLabel('Exam date (optional)').fill('2030-01-15');
  await create.click();

  await expect(sheet).toBeHidden();
  expect(await callsTo(page, 'create_notebook')).toEqual([{ title: 'Calculus' }]);
  expect(await callsTo(page, 'update_notebook')).toEqual([
    { id: 'nb-1', patch: { goal: 'Pass the end-term', exam_date: '2030-01-15' } },
  ]);
});

test('notebook cards show goal, exam countdown and source count', async ({ page }) => {
  await start(page, {
    seeded: true,
    notebooks: {
      seed: [
        { title: 'Calculus', goal: 'End-term exam', examDays: 12, sources: ['calc', 'lec'] },
        { title: 'Biology', sources: ['calc'] },
      ],
    },
  });
  const cards = page.getByRole('main').getByRole('listitem');
  await expect(cards).toHaveCount(3);
  await expect(cards.first()).toContainText('Calculus');
  await expect(cards.first()).toContainText('End-term exam');
  await expect(cards.first()).toContainText('Exam in 12 days');
  await expect(cards.first()).toContainText('2 sources');
  await expect(cards.nth(1)).toContainText('1 source');
  await expect(cards.nth(1)).not.toContainText('Exam');
});

test('the command palette creates a notebook from any screen', async ({ page }) => {
  await start(page, { notebooks: {} });
  await nav(page, 'Library').click();
  await page.keyboard.press('Control+k');
  await page.getByRole('option', { name: 'New notebook' }).click();
  const sheet = page.getByRole('dialog', { name: 'New notebook' });
  await expect(sheet).toBeVisible();
  await sheet.getByRole('button', { name: 'Cancel' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Notebooks' })).toBeVisible();
});
