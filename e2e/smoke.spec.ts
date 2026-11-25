import { test, expect } from '@playwright/test';

test('app renders with the Amber title', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Amber' })).toBeVisible();
});
