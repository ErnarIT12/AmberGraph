import { test, expect } from '@playwright/test';

test('app renders the notebooks home inside the shell', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Notebooks');
  await expect(page.getByRole('banner')).toBeVisible();
  await expect(page.getByRole('complementary')).toHaveCount(0);
});
