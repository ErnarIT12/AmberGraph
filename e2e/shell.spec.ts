import { expect, test, type Page } from '@playwright/test';
import { back, nav } from './nav';

async function open(page: Page, url = '/') {
  await page.goto(url);
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  // Wait for React to mount so global shortcuts are registered.
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
}

test.beforeEach(async ({ page }) => open(page));

test('the home top bar has search, New notebook, Library, Graph, Settings and Commands', async ({
  page,
}) => {
  const bar = page.getByRole('banner');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Notebooks');
  await expect(bar.getByRole('searchbox', { name: 'Search notebooks' })).toBeVisible();
  for (const name of ['New notebook', 'Library', 'Graph', 'Settings', 'Open command palette']) {
    await expect(bar.getByRole('button', { name, exact: true })).toBeVisible();
  }
  await expect(page.getByRole('complementary')).toHaveCount(0);
  await expect(page.getByRole('navigation', { name: 'Main navigation' })).toHaveCount(0);
});

test('Library, Graph and Settings open from the bar and Back returns home', async ({ page }) => {
  const screens: Array<[Parameters<typeof nav>[1], RegExp]> = [
    ['Library', /^library$/i],
    ['Graph', /memory graph/i],
    ['Settings', /^general$/i],
  ];
  for (const [name, heading] of screens) {
    await nav(page, name).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(heading);
    await back(page).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Notebooks');
  }
});

test('Settings goes back to the screen it was opened from', async ({ page }) => {
  await nav(page, 'Library').click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/^library$/i);
  await page.keyboard.press('Control+,');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('General');
  await back(page).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/^library$/i);
});

test('language switches to Russian and Kazakh from Settings', async ({ page }) => {
  await nav(page, 'Settings').click();

  await page.getByRole('radio', { name: 'Русский' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Основные');
  await expect(page.locator('html')).toHaveAttribute('lang', 'ru');

  await page.getByRole('radio', { name: 'Қазақша' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Жалпы');
  await expect(page.locator('html')).toHaveAttribute('lang', 'kk');
  await expect(page.getByRole('button', { name: 'Жаңа дәптер' })).toHaveCount(0);
  await page.locator('header').getByRole('button', { name: 'Артқа', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Дәптерлер');
  await expect(page.getByRole('button', { name: 'Жаңа дәптер' }).first()).toBeVisible();
});

test('appearance starts light and can be set from Settings, Auto follows the system', async ({
  page,
}) => {
  const html = page.locator('html');
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.reload();
  await expect(html).toHaveAttribute('data-theme', 'light');

  await nav(page, 'Settings').click();
  await page.getByRole('button', { name: 'Appearance' }).click();
  await page.getByRole('radio', { name: 'Auto' }).click();
  await expect(html).toHaveAttribute('data-theme', 'dark');
  await page.getByRole('radio', { name: 'Light' }).click();
  await expect(html).toHaveAttribute('data-theme', 'light');
  await page.reload();
  await expect(html).toHaveAttribute('data-theme', 'light');

  await nav(page, 'Settings').click();
  await page.getByRole('button', { name: 'Appearance' }).click();
  await page.getByRole('radio', { name: 'Dark' }).click();
  await expect(html).toHaveAttribute('data-theme', 'dark');

  await page.emulateMedia({ colorScheme: 'light' });
  await page.getByRole('radio', { name: 'Auto' }).click();
  await expect(html).toHaveAttribute('data-theme', 'light');
});

test('Ctrl+K opens the command palette and runs a command', async ({ page }) => {
  await page.keyboard.press('Control+k');
  const palette = page.getByRole('dialog', { name: 'Command palette' });
  await expect(palette).toBeVisible();
  await page.keyboard.type('graph');
  await page.keyboard.press('Enter');
  await expect(palette).toBeHidden();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/memory graph/i);
});

test('Ctrl+, opens Settings', async ({ page }) => {
  await page.keyboard.press('Control+,');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('General');
  await expect(back(page)).toBeVisible();
});

test('dropping a file is not accepted on the notebooks home', async ({ page }) => {
  await expect(page.getByRole('group', { name: /Drop documents/ })).toHaveCount(0);
});

test('AI models: providers sit in three sections and need the desktop app', async ({ page }) => {
  await nav(page, 'Settings').click();
  await page.getByRole('button', { name: 'AI models' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('AI models');
  await expect(page.getByText(/Keys are stored in your system keychain/)).toBeVisible();
  for (const name of ['Leading providers', 'More providers', 'On this device']) {
    await expect(page.getByRole('heading', { name })).toBeVisible();
  }
  await expect(page.getByText('Connecting models works in the desktop app.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Add key… OpenAI' })).toBeDisabled();
});

test.describe('demo data (?demo=1)', () => {
  test.beforeEach(async ({ page }) => open(page, '/?demo=1'));

  test('title and list share one left edge', async ({ page }) => {
    const left = async (locator: ReturnType<Page['locator']>) =>
      Math.round((await locator.first().boundingBox())!.x);
    await nav(page, 'Library').click();
    await expect(page.getByRole('table')).toBeVisible();
    expect(await left(page.getByRole('table'))).toBe(
      await left(page.getByRole('heading', { level: 1 })),
    );
  });

  test('Library switches between list and grid', async ({ page }) => {
    await nav(page, 'Library').click();
    await expect(page.getByRole('row')).toHaveCount(7);
    await page.getByRole('radio', { name: 'As grid' }).click();
    await expect(page.getByRole('table')).toHaveCount(0);
    await expect(page.getByRole('listitem').filter({ hasText: 'Deep Learning' })).toBeVisible();
  });

  test('Graph zoom controls scale the canvas', async ({ page }) => {
    await nav(page, 'Graph').click();
    await expect(page.getByText('Demo data')).toBeVisible();
    await page.getByRole('button', { name: 'Zoom in' }).click();
    await expect(page.getByRole('group', { name: 'Zoom' })).toContainText('120%');
    await page.getByRole('button', { name: 'Fit to view' }).click();
    await expect(page.getByRole('group', { name: 'Zoom' })).toContainText('100%');
  });
});

const WORDS = {
  ru: { Library: 'Библиотека', Graph: 'Граф', Settings: 'Настройки', Back: 'Назад' },
  kk: { Library: 'Кітапхана', Graph: 'Граф', Settings: 'Баптаулар', Back: 'Артқа' },
} as const;

for (const lang of ['ru', 'kk'] as const) {
  test(`buttons never wrap or overflow in ${lang}`, async ({ page }) => {
    await page.addInitScript((l) => localStorage.setItem('amber.language', l), lang);
    await page.goto('/?demo=1');
    const words = WORDS[lang];
    const check = async () => {
      const problems = await page.locator('main button, header button').evaluateAll((buttons) =>
        buttons
          .filter((b) => b.getBoundingClientRect().width > 0)
          .filter((b) => b.getBoundingClientRect().height > 40 || b.scrollWidth > b.clientWidth + 1)
          .map((b) => b.textContent),
      );
      expect(problems).toEqual([]);
    };
    const bar = page.locator('header');
    await check();
    for (const name of ['Library', 'Graph', 'Settings'] as const) {
      await bar.getByRole('button', { name: words[name], exact: true }).click();
      await check();
      if (name === 'Settings') {
        for (let section = 0; section < 5; section++) {
          await page.locator('main nav button').nth(section).click();
          await check();
        }
      }
      await bar.getByRole('button', { name: words.Back, exact: true }).click();
    }
  });
}

test('a skip link is the first Tab stop and moves focus to the content', async ({ page }) => {
  await page.keyboard.press('Tab');
  const skip = page.getByRole('link', { name: 'Skip to content' });
  await expect(skip).toBeFocused();
  await expect(skip).toBeInViewport();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('main')).toBeFocused();
});
