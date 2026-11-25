import { expect, test, type Page } from '@playwright/test';

const nav = (page: Page, name: string) =>
  page.getByRole('navigation', { name: 'Main navigation' }).getByRole('button', { name });

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  // Wait for React to mount so global shortcuts are registered.
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
});

test('sidebar rows navigate through all five screens', async ({ page }) => {
  const screens: Array<[string, RegExp]> = [
    ['Library', /your library is empty/i],
    ['Review', /nothing due/i],
    ['Graph', /memory graph/i],
    ['Settings', /^settings$/i],
    ['Home', /what do you want to learn/i],
  ];
  for (const [name, heading] of screens) {
    await nav(page, name).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(heading);
    await expect(nav(page, name)).toHaveAttribute('aria-current', 'page');
  }
});

test('language switches to Russian and Kazakh from Settings', async ({ page }) => {
  await nav(page, 'Settings').click();

  await page.getByRole('radio', { name: 'Русский' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Настройки');
  await expect(page.locator('html')).toHaveAttribute('lang', 'ru');

  await page.getByRole('radio', { name: 'Қазақша' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Баптаулар');
  await expect(page.locator('html')).toHaveAttribute('lang', 'kk');
  await expect(page.getByRole('complementary', { name: 'Бүйір тақта' })).toContainText(
    'Тек жергілікті',
  );
});

test('the status bar is gone; privacy and provider live in the sidebar', async ({ page }) => {
  await expect(page.getByRole('contentinfo')).toHaveCount(0);
  const sidebar = page.getByRole('complementary', { name: 'Sidebar' });
  await expect(sidebar).toContainText('Local only');
  await expect(sidebar).toContainText('No AI connected');
});

test('appearance follows the system by default and can be set from Settings', async ({ page }) => {
  const html = page.locator('html');
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.reload();
  await expect(html).toHaveAttribute('data-theme', 'dark');

  await nav(page, 'Settings').click();
  await page.getByRole('radio', { name: 'Light' }).click();
  await expect(html).toHaveAttribute('data-theme', 'light');
  await page.reload();
  await expect(html).toHaveAttribute('data-theme', 'light');

  await nav(page, 'Settings').click();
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

test('right panel is collapsed by default and toggles from the toolbar', async ({ page }) => {
  const panel = page.getByRole('complementary', { name: 'Sources & context' });
  await expect(panel).toBeHidden();
  await page.getByRole('button', { name: 'Toggle right panel' }).click();
  await expect(panel).toBeVisible();
});
