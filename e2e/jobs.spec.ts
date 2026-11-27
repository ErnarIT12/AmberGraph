import { expect, test, type Page } from '@playwright/test';
import { callsTo, installFakeTauri, type FakeOptions } from './fakeTauri';
import { back, nav, toHome, toNotebooks } from './nav';

const CALC = { title: 'Calculus', sources: ['calc', 'lec'], goal: 'End-term' };
const PHYS = { title: 'Physics', sources: ['calc'] };

const studio = (page: Page) => page.getByRole('region', { name: 'Studio' });
const pill = (page: Page) => page.getByRole('button', { name: 'Background tasks' });
const composer = (page: Page) => page.getByRole('textbox', { name: 'Ask about your sources' });

async function start(page: Page, options: FakeOptions['notebooks'] = {}) {
  await installFakeTauri(page, {
    seeded: true,
    notebooks: { seed: [CALC, PHYS], studio: { delay: 3000 }, ...options },
  });
  await page.goto('/');
  await toNotebooks(page);
}

async function open(page: Page, title: string) {
  await toNotebooks(page);
  await page.getByRole('main').getByRole('heading', { level: 2, name: title }).click();
  await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
}

async function make(page: Page, tile: string, sheetTitle: string) {
  await studio(page)
    .getByRole('button', { name: new RegExp(`^${tile}`) })
    .click();
  await page
    .getByRole('dialog', { name: sheetTitle })
    .getByRole('button', { name: 'Generate' })
    .click();
}

test('a quiz keeps generating while you look at the Graph, and is in the list when you return', async ({
  page,
}) => {
  await start(page);
  await open(page, 'Calculus');
  await make(page, 'Quiz', 'New quiz');
  await expect(studio(page).getByText('Creating quiz…')).toBeVisible();
  await expect(pill(page)).toHaveText('1 running');

  await nav(page, 'Graph').click();
  await expect(pill(page)).toHaveText('1 running');
  await back(page).click();
  // The run was never stopped; it finishes while nobody looks, or right here.
  await expect(studio(page).locator('[data-item-id]')).toHaveCount(1, { timeout: 5000 });
  await expect(studio(page).getByText('Creating quiz…')).toBeHidden();
  await expect(pill(page)).toBeHidden();
  expect(await callsTo(page, 'cancel_chat')).toEqual([]);
  // It sits in the list; the view did not jump to it.
  await expect(page.getByRole('button', { name: 'Back to chat' })).toHaveCount(0);
});

test('jobs of two notebooks run side by side, are counted and listed, and both land', async ({
  page,
}) => {
  await start(page);
  await open(page, 'Calculus');
  await make(page, 'Quiz', 'New quiz');
  await toHome(page).click();
  await open(page, 'Physics');
  await make(page, 'Flashcards', 'New flashcards');

  await expect(pill(page)).toHaveText('2 running');
  await pill(page).click();
  const list = page.getByRole('list').filter({ hasText: 'Creating flashcards…' });
  await expect(list.getByText('Calculus')).toBeVisible();
  await expect(list.getByText('Physics')).toBeVisible();

  await expect(pill(page)).toBeHidden({ timeout: 6000 });
  await expect(studio(page).locator('[data-item-id]')).toHaveCount(1);
  await open(page, 'Calculus');
  await expect(studio(page).locator('[data-item-id]')).toHaveCount(1);
});

test('the pill popover opens the notebook of a job, and Stop cancels it', async ({ page }) => {
  await start(page, { seed: [CALC, PHYS], studio: { hold: true } });
  await open(page, 'Calculus');
  await make(page, 'Quiz', 'New quiz');
  await toHome(page).click();
  await pill(page).click();
  await page.getByRole('button', { name: /Creating quiz…, Calculus/ }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Calculus' })).toBeVisible();
  await studio(page).getByRole('button', { name: 'Stop' }).click();
  await expect(pill(page)).toBeHidden();
  await expect(studio(page).getByText('Creating quiz…')).toBeHidden();
  await expect(studio(page).getByRole('alert')).toHaveCount(0);
  expect(await callsTo(page, 'cancel_chat')).toHaveLength(1);
});

test('a reply in a brand-new chat keeps streaming when you leave, and is whole, once, when you return', async ({
  page,
}) => {
  await start(page, { seed: [CALC, PHYS], chunkDelay: 700 });
  await open(page, 'Calculus');
  await composer(page).fill('What is a derivative?');
  await composer(page).press('Enter');
  await expect(page.getByText('What is a derivative?')).toBeVisible();
  await toHome(page).click();
  await open(page, 'Calculus');
  // Still on its way: the draft chat shows it, with Stop, and cannot be sent into twice.
  await expect(page.getByRole('button', { name: 'Stop', exact: true })).toBeVisible();
  const log = page.getByRole('log', { name: 'Chat' });
  await expect(log).toContainText('Can you say it in your own words?', { timeout: 8000 });
  await expect(page.getByRole('button', { name: 'Stop', exact: true })).toBeHidden();
  await expect(page.getByText('Can you say it in your own words?')).toHaveCount(1);
  await expect(log.getByText('What is a derivative?')).toHaveCount(1);
  // The chat is in the switcher now.
  await expect(page.getByRole('combobox', { name: 'Chats' }).locator('option')).toHaveText([
    'New chat',
    'What is a derivative?',
  ]);
  expect(await callsTo(page, 'tutor_send')).toHaveLength(1);
  expect(await callsTo(page, 'cancel_chat')).toEqual([]);
});
