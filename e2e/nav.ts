import type { Locator, Page } from '@playwright/test';

/** A top-bar (or notebook-header) destination button: Library, Graph or Settings. */
export const nav = (page: Page, name: 'Library' | 'Graph' | 'Settings'): Locator =>
  page.locator('header').getByRole('button', { name, exact: true });

/** The "← Back" button of Library, Graph and Settings. */
export const back = (page: Page): Locator =>
  page.locator('header').getByRole('button', { name: 'Back', exact: true });

/** The way out of an open notebook, to the notebooks home. */
export const toHome = (page: Page): Locator =>
  page.getByRole('button', { name: 'All notebooks', exact: true });

/** Gets to the notebooks home: Back out of a notebook if one is open, else already there. */
export async function toNotebooks(page: Page): Promise<void> {
  const out = toHome(page);
  if (await out.isVisible()) await out.click();
}
