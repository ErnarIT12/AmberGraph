import { expect, test, type Page } from '@playwright/test';

const nav = (page: Page, name: string) =>
  page.getByRole('navigation', { name: 'Main navigation' }).getByRole('button', { name });

async function open(page: Page, url = '/') {
  await page.goto(url);
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  // Wait for React to mount so global shortcuts are registered.
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
}

test.beforeEach(async ({ page }) => open(page));

test('sidebar rows navigate through all five screens', async ({ page }) => {
  const screens: Array<[string, RegExp]> = [
    ['Library', /^library$/i],
    ['Review', /all caught up/i],
    ['Graph', /memory graph/i],
    ['Settings', /^general$/i],
    ['Today', /^today$/i],
  ];
  for (const [name, heading] of screens) {
    await nav(page, name).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(heading);
    await expect(nav(page, name)).toHaveAttribute('aria-current', 'page');
  }
});

test('the sidebar footer holds Settings only', async ({ page }) => {
  const sidebar = page.getByRole('complementary', { name: 'Sidebar' });
  await expect(sidebar).not.toContainText('Local only');
  await expect(sidebar).not.toContainText('No AI connected');
  await expect(page.getByRole('contentinfo')).toHaveCount(0);
});

test('language switches to Russian and Kazakh from Settings', async ({ page }) => {
  await nav(page, 'Settings').click();

  await page.getByRole('radio', { name: 'Русский' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Основные');
  await expect(page.locator('html')).toHaveAttribute('lang', 'ru');

  await page.getByRole('radio', { name: 'Қазақша' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Жалпы');
  await expect(page.locator('html')).toHaveAttribute('lang', 'kk');
  await expect(page.getByRole('complementary', { name: 'Бүйір тақта' })).toContainText('Бүгін');
});

test('appearance follows the system by default and can be set from Settings', async ({ page }) => {
  const html = page.locator('html');
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.reload();
  await expect(html).toHaveAttribute('data-theme', 'dark');

  await nav(page, 'Settings').click();
  await page.getByRole('button', { name: 'Appearance' }).click();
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

test('Ctrl+\\ collapses and restores the sidebar', async ({ page }) => {
  const sidebar = page.getByRole('complementary', { name: 'Sidebar' });
  await expect(sidebar).toBeVisible();
  await page.keyboard.press('Control+\\');
  await expect(sidebar).toBeHidden();
  await page.keyboard.press('Control+\\');
  await expect(sidebar).toBeVisible();
});

test('Ctrl+, opens Settings', async ({ page }) => {
  await page.keyboard.press('Control+,');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('General');
  await expect(nav(page, 'Settings')).toHaveAttribute('aria-current', 'page');
});

test('dropping a file or pressing Import… shows the inline note outside the desktop app', async ({
  page,
}) => {
  const note = page.getByRole('status').filter({ hasText: 'Import works in the desktop app' });
  await expect(note).toHaveCount(0);
  await page.getByRole('button', { name: 'Import…' }).click();
  await expect(note).toBeVisible();

  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  const zone = page.getByRole('group', {
    name: 'Drop PDF, Word, PowerPoint, Markdown or text files here',
  });
  await zone.dispatchEvent('drop');
  await expect(note).toBeVisible();
});

test('AI models: providers sit in three sections and need the desktop app', async ({ page }) => {
  await page.getByRole('button', { name: /connect an ai model in settings/i }).click();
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

  test('Today shows the populated state with a Review badge', async ({ page }) => {
    await expect(page.getByText('12 cards due', { exact: true }).first()).toBeVisible();
    await expect(page.getByRole('button', { name: 'Start review' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Fading soon' })).toBeVisible();
    await expect(nav(page, 'Review: 12 cards due')).toBeVisible();
  });

  test('title, groups and lists share one left edge', async ({ page }) => {
    const left = async (locator: ReturnType<Page['locator']>) =>
      Math.round((await locator.first().boundingBox())!.x);
    const title = await left(page.getByRole('heading', { level: 1 }));
    expect(await left(page.getByText('Due for review').locator('xpath=ancestor::div[2]'))).toBe(
      title,
    );
    expect(await left(page.getByRole('heading', { name: 'Continue learning' }))).toBe(title);
    expect(await left(page.locator('main').getByRole('list').first())).toBe(title);

    await nav(page, 'Library').click();
    await expect(page.getByRole('table')).toBeVisible();
    expect(await left(page.getByRole('heading', { level: 1 }))).toBe(title);
    expect(await left(page.getByRole('table'))).toBe(title);
  });

  test('Library switches between list and grid', async ({ page }) => {
    await nav(page, 'Library').click();
    await expect(page.getByRole('row')).toHaveCount(7);
    await page.getByRole('radio', { name: 'As grid' }).click();
    await expect(page.getByRole('table')).toHaveCount(0);
    await expect(page.getByRole('listitem').filter({ hasText: 'Deep Learning' })).toBeVisible();
  });

  test('Review: Show answer unlocks the ratings and keys 1-4 rate', async ({ page }) => {
    await nav(page, 'Review').click();
    const again = page.getByRole('button', { name: /^Again/ });
    await expect(again).toBeDisabled();
    await page.getByRole('button', { name: /Show answer/ }).click();
    await expect(again).toBeEnabled();
    await expect(page.getByText('Card 3 of 12').first()).toBeVisible();
    await page.keyboard.press('3');
    await expect(page.getByText('Card 4 of 12').first()).toBeVisible();
    await expect(again).toBeDisabled();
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

test('the toolbar shows the page title only after the large title scrolls away', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 420 });
  await open(page, '/?demo=1');
  const title = page.getByTestId('toolbar-title');
  await expect(title).toBeHidden();
  await page.locator('[data-scroll-root]').evaluate((el) => el.scrollTo(0, el.scrollHeight));
  await expect(title).toBeVisible();
  await expect(title).toHaveText('Today');
  await page.locator('[data-scroll-root]').evaluate((el) => el.scrollTo(0, 0));
  await expect(title).toBeHidden();
});

for (const lang of ['ru', 'kk'] as const) {
  test(`buttons never wrap or overflow in ${lang}`, async ({ page }) => {
    await page.addInitScript((l) => localStorage.setItem('amber.language', l), lang);
    await page.goto('/?demo=1');
    for (let route = 0; route < 6; route++) {
      await page.locator('aside nav button').nth(route).click();
      for (let section = 0; section < (route === 5 ? 5 : 1); section++) {
        if (route === 5) await page.locator('main nav button').nth(section).click();
        const problems = await page.locator('main button, header button').evaluateAll((buttons) =>
          buttons
            .filter((b) => b.getBoundingClientRect().width > 0)
            .filter(
              (b) => b.getBoundingClientRect().height > 40 || b.scrollWidth > b.clientWidth + 1,
            )
            .map((b) => b.textContent),
        );
        expect(problems).toEqual([]);
      }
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
