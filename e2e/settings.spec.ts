import { expect, test, type Locator, type Page } from '@playwright/test';
import { installFakeTauri } from './fakeTauri';
import { back, nav } from './nav';

async function openAiModels(page: Page) {
  await installFakeTauri(page, { ai: {} });
  await page.goto('/');
  await nav(page, 'Settings').click();
  await page.getByRole('button', { name: 'AI models' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('AI models');
}

const row = (page: Page, name: string) =>
  page.getByRole('listitem').filter({ has: page.getByText(name, { exact: true }) });

async function box(locator: Locator) {
  const found = await locator.boundingBox();
  if (!found) throw new Error('not visible');
  return found;
}

const overlaps = (a: { x: number; y: number; width: number; height: number }, b: typeof a) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

for (const [width, height, wraps] of [
  [1280, 800, false],
  [900, 700, true],
  [640, 700, true],
] as const) {
  test(`local provider rows keep the address field clear of the name and status at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await openAiModels(page);
    for (const name of ['Ollama', 'LM Studio']) {
      const item = row(page, name);
      await item.scrollIntoViewIfNeeded();
      const field = item.getByRole('textbox', { name: `${name} address` });
      const check = item.getByRole('button', { name: 'Check' });
      const title = item.getByText(name, { exact: true });
      const status = item.getByText('Not connected');
      const fieldBox = await box(field);
      expect(overlaps(fieldBox, await box(title))).toBe(false);
      expect(overlaps(fieldBox, await box(status))).toBe(false);
      expect(overlaps(fieldBox, await box(check))).toBe(false);
      // The field and button stay inside the row and the window.
      const rowBox = await box(item);
      const checkBox = await box(check);
      expect(fieldBox.x).toBeGreaterThanOrEqual(rowBox.x);
      expect(checkBox.x + checkBox.width).toBeLessThanOrEqual(rowBox.x + rowBox.width + 1);
      expect(checkBox.x + checkBox.width).toBeLessThanOrEqual(width);
      // Narrow rows put the field under the text (same left edge), wide ones beside it.
      const under = Math.abs(fieldBox.x - (await box(title)).x) < 2;
      expect(under).toBe(wraps);
    }
  });
}

test('there is one section list and Back returns to where Settings was opened from', async ({
  page,
}) => {
  await installFakeTauri(page, { seeded: true });
  await page.goto('/');
  await nav(page, 'Library').click();
  await page.keyboard.press('Control+,');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('General');
  await expect(page.getByRole('navigation')).toHaveCount(1);
  await expect(page.getByRole('navigation', { name: 'Settings categories' })).toBeVisible();
  await expect(page.getByRole('complementary')).toHaveCount(0);
  await back(page).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Library');
});

test('each local provider shows its own default address', async ({ page }) => {
  await openAiModels(page);
  await expect(row(page, 'Ollama').getByRole('textbox')).toHaveValue('http://localhost:11434/v1');
  await expect(row(page, 'LM Studio').getByRole('textbox')).toHaveValue('http://localhost:1234/v1');
});
