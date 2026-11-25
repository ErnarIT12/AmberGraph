import { test, expect } from '@playwright/test';

test('app renders the Home screen inside the shell', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('What do you want to learn?');
  await expect(page.getByRole('img', { name: 'Amber' }).first()).toBeVisible();
});
