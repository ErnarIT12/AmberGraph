import { expect, test, type Locator, type Page } from '@playwright/test';
import { installFakeTauri } from './fakeTauri';

/** Tabs to `target`, as someone without a mouse would. */
async function tabTo(page: Page, target: Locator) {
  await expect(target).toBeVisible();
  await expect(async () => {
    await page.keyboard.press('Tab');
    await expect(target).toBeFocused({ timeout: 100 });
  }).toPass({ intervals: [0], timeout: 15_000 });
}

async function press(page: Page, target: Locator) {
  await tabTo(page, target);
  await page.keyboard.press('Enter');
}

/** The results screen is #69's: the missed task goes into review through its command. */
async function addMissedTask(page: Page) {
  return page.evaluate(async () => {
    const { invoke } = (
      globalThis as unknown as {
        __TAURI_INTERNALS__: { invoke(cmd: string, args?: object): Promise<unknown> };
      }
    ).__TAURI_INTERNALS__;
    const [notebook] = (await invoke('list_notebooks')) as { id: string }[];
    const args = { notebookId: notebook.id };
    await invoke('ent_start_test', {
      ...args,
      request: { lang: 'ru', timed: false, test: { mode: 'subject_drill' } },
    });
    const { attempt } = (await invoke('ent_submit', args)) as { attempt: number };
    return invoke('ent_add_to_review', { ...args, attempt, taskIds: ['i-single'] });
  });
}

test('reviews a missed task with a formula, from recall to the reveal, by keyboard', async ({
  page,
}) => {
  await installFakeTauri(page, {
    seeded: true,
    notebooks: { seed: [{ title: 'Algebra', subject: 'mathematics', sources: ['calc'] }] },
  });
  await page.goto('/');
  expect(await addMissedTask(page)).toMatchObject({
    'i-single': 'in_review',
    'q-total': 'can_add',
  });
  await page.reload();

  await press(page, page.getByRole('button', { name: /Algebra/ }).first());
  const studio = page.getByRole('region', { name: 'Studio' });
  await press(page, studio.getByRole('button', { name: 'Review (1 new)' }));
  await press(page, page.getByRole('button', { name: 'Start session' }));

  // Recall: the task with its options, each on its own line, and nothing of the key.
  const review = page.getByRole('region', { name: 'Review' });
  await expect(review.getByRole('heading', { name: 'ENT task' })).toBeFocused();
  await expect(review.getByText('Найдите производную функции')).toBeVisible();
  await expect(review.locator('.katex')).toHaveCount(5);
  await expect(review.locator('p', { hasText: /^[A-D]\) / })).toHaveCount(4);
  await expect(review.getByText('Solve the task and write your answer.')).toBeVisible();
  await expect(review.getByRole('heading', { name: 'Answer key' })).toHaveCount(0);

  await tabTo(page, review.getByRole('textbox', { name: 'Your answer' }));
  await page.keyboard.type('A');
  await page.keyboard.press('Control+Enter');

  // Reveal: the task stays, the key with its formula and the explanation appear.
  await expect(review.getByRole('heading', { name: 'Check against your source' })).toBeFocused();
  await expect(review.getByRole('heading', { name: 'Answer key' })).toBeVisible();
  await expect(review.getByText('Сверьте выбранные варианты')).toBeVisible();
  await expect(review.locator('p', { hasText: /^A\) / })).toHaveCount(2);
  await expect(review.locator('.katex')).toHaveCount(6);
  await press(page, review.getByRole('button', { name: 'Continue' }));
  await expect(review.getByText('How well did you know it?')).toBeVisible();
});
