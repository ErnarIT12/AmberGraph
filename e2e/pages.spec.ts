import { expect, test, type Page } from '@playwright/test';
import { installFakeTauri, type FakeOptions } from './fakeTauri';
import { nav, toNotebooks } from './nav';

const OVER_THE_BREAK =
  'Light is an electromagnetic wave. In a vacuum it travels at\nabout three hundred thousand kilometres per second.';

const BOOK: FakeOptions = {
  seeded: true,
  book: true,
  notebooks: {
    seed: [
      {
        title: 'Physics',
        sources: ['physics'],
        chats: [
          {
            title: 'Light',
            turns: [
              { role: 'user', text: 'How fast is light?' },
              {
                role: 'tutor',
                text: 'About 300 000 km/s in a vacuum [1].',
                sources: [{ n: 1, document_id: 'physics', quote: OVER_THE_BREAK }],
              },
            ],
          },
        ],
      },
    ],
  },
};

async function start(page: Page) {
  await installFakeTauri(page, BOOK);
  await page.goto('/');
}

const reader = (page: Page) => page.getByRole('article');

test('a search result names its pages and the reader shows where each page starts', async ({
  page,
}) => {
  await start(page);
  await nav(page, 'Library').click();
  await page.getByRole('searchbox', { name: 'Search library' }).fill('vacuum');

  const hit = page.getByRole('main').getByRole('button', { name: /Physics 10/ });
  await expect(hit).toContainText('pp. 44–45');
  await hit.click();

  await expect(reader(page).locator('[data-page]')).toHaveText(['p. 44', 'p. 45']);
  await expect(reader(page).getByRole('separator', { name: 'p. 45' })).toBeVisible();
  await expect(reader(page)).not.toContainText('<!--');
  await expect(reader(page).locator('mark[data-citation]')).toHaveText('vacuum');
  await expect(reader(page).locator('[data-page]').first()).toHaveCSS('user-select', 'none');
});

test('a citation over a page break names both pages and highlights the exact passage', async ({
  page,
}) => {
  await start(page);
  await toNotebooks(page);
  await page.getByRole('main').getByRole('heading', { level: 2, name: 'Physics' }).click();

  const chip = page.getByRole('button', { name: 'Source 1: Physics 10, pp. 44–45' });
  await chip.hover();
  await expect(page.getByRole('tooltip')).toContainText('Physics 10, pp. 44–45');
  await chip.click();

  // The passage is marked on both sides of the page line, which is not part of it.
  const cited = reader(page).locator('mark[data-citation]');
  await expect(cited).toHaveCount(2);
  expect((await cited.allTextContents()).join('')).toBe(OVER_THE_BREAK);
  await expect(reader(page).locator('[data-page]')).toHaveText(['p. 44', 'p. 45']);
});
