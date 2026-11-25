import { test, expect } from '@playwright/test';

test('app renders the Today screen inside the shell', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Today');
  await expect(page.getByRole('navigation', { name: 'Main navigation' })).toBeVisible();
});
