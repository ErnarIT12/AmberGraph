import { expect, test } from '@playwright/test';
import { installFakeTauri } from './fakeTauri';

const SEED = [
  {
    title: 'Calculus',
    goal: 'End-term',
    sources: ['calc'],
    chats: [
      {
        title: 'What is a limit?',
        turns: [
          { role: 'user' as const, text: 'What is a limit?' },
          { role: 'tutor' as const, text: 'A limit is the value a function approaches.' },
        ],
      },
      {
        title: 'Chain rule',
        turns: [
          { role: 'user' as const, text: 'Explain the chain rule' },
          { role: 'tutor' as const, text: 'Differentiate the outer, then the inner function.' },
        ],
      },
    ],
  },
  { title: 'Biology', sources: [] },
];

test.beforeEach(async ({ page }) => {
  await installFakeTauri(page, { seeded: true, notebooks: { seed: SEED } });
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1, name: 'Notebooks' })).toBeVisible();
});

test('the grid shows each notebook with its source count and a New notebook card', async ({
  page,
}) => {
  const grid = page.getByRole('main').getByRole('list').first();
  await expect(grid.getByRole('button', { name: /Calculus/ })).toContainText('1 source');
  await expect(grid.getByRole('button', { name: /Calculus/ })).toContainText(/Updated Nov 1\d/);
  await expect(grid.getByRole('button', { name: /Biology/ })).toContainText('0 sources');
  await expect(grid.getByRole('button', { name: 'New notebook' })).toBeVisible();
});

test('the search field filters notebooks and says when nothing matches', async ({ page }) => {
  const search = page.getByRole('searchbox', { name: 'Search notebooks' });
  const main = page.getByRole('main');
  const card = (title: string) => main.getByRole('heading', { level: 2, name: title });
  await search.fill('bio');
  await expect(card('Biology')).toBeVisible();
  await expect(card('Calculus')).toHaveCount(0);
  await expect(main.getByRole('button', { name: 'New notebook' })).toHaveCount(0);

  await search.fill('zzz');
  await expect(page.getByRole('status')).toHaveText('No notebooks match “zzz”');
  await search.press('Escape');
  await expect(search).toHaveValue('');
  await expect(card('Calculus')).toBeVisible();
});

test('Recent chats opens the notebook with that chat showing', async ({ page }) => {
  const recent = page.getByRole('region', { name: 'Recent chats' });
  await expect(recent.getByRole('button')).toHaveCount(2);
  // Newest first.
  await expect(recent.getByRole('button').first()).toContainText('Chain rule');
  await expect(recent.getByRole('button').first()).toContainText('Calculus');
  await recent.getByRole('button', { name: /What is a limit/ }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Calculus' })).toBeVisible();
  await expect(page.getByRole('log', { name: 'Chat' })).toContainText(
    'A limit is the value a function approaches.',
  );
});
