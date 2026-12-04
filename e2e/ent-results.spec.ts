import { expect, test, type Locator, type Page } from '@playwright/test';
import type { FakeAttempt, FakeEntOptions } from './fakeEnt';
import { callsTo, installFakeTauri } from './fakeTauri';
import { back, toNotebooks } from './nav';

const MATHS = { title: 'Maths', sources: ['calc', 'lec'], subject: 'mathematics' };
const ITEMS = ['i-single', 'i-context', 'i-matching', 'i-multiple'];
/** Five tasks, 7 points: one wrong, one right, one skipped, one partly right, one unverified wrong. */
const MIXED: FakeAttempt = {
  items: ITEMS,
  answers: { 'i-single': 1, 'q-day': null, 'i-matching': [1, 2], 'i-multiple': [0] },
};
const copies = (count: number) =>
  Array.from({ length: count }, (_, i) => (i === 0 ? 'i-single' : `i-single~${i + 1}`));

async function openTests(page: Page, ent: FakeEntOptions = {}) {
  await installFakeTauri(page, { seeded: true, notebooks: { seed: [MATHS] }, ent });
  await page.goto('/');
  await toNotebooks(page);
  await page.getByRole('main').getByRole('heading', { level: 2, name: 'Maths' }).click();
  await tile(page).click();
}

const tile = (page: Page, name = 'ENT test') =>
  page.getByRole('region', { name: 'Studio' }).getByRole('button', { name, exact: true });
const view = (page: Page, name = 'Mathematics') => page.getByRole('region', { name, exact: true });
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const score = (page: Page, text: string) =>
  page.getByRole('heading', { level: 3, name: text, exact: true });
const past = (page: Page) => page.getByRole('region', { name: 'Past tests' }).getByRole('listitem');
const task = (page: Page, number: number) => page.locator(`[data-task="${number}"]`);
const review = (page: Page, number: number) => task(page, number).locator('[data-review]');
const tick = (page: Page, number: number) =>
  page.getByRole('checkbox', { name: `Add task ${number} to review`, exact: true });
const filter = (page: Page, name: string) => page.getByRole('radio', { name, exact: true });
const add = (page: Page, total: number) => button(page, `Add to review: ${total}`);
const practise = (page: Page) => button(page, 'Practise my mistakes');
const scrolled = (page: Page) =>
  page.locator('[data-ent-results]').evaluate((box) => box.scrollTop);

/** Opens the newest attempt of the history. */
async function openPast(page: Page, ent: FakeEntOptions) {
  await openTests(page, ent);
  await past(page).first().getByRole('button').click();
}

test('the history lists the tests newest first, and a row leads to its results and back', async ({
  page,
}) => {
  const right: FakeAttempt = { items: ITEMS, full: true };
  await openTests(page, {
    attempts: [
      {
        ...right,
        answers: { 'i-single': 1, 'q-total': 0, 'i-matching': null, 'i-multiple': null },
      },
      right,
      { items: ITEMS, limitMs: null, mode: 'topic_practice' },
      { items: ['i-single'] },
      { items: ['i-single'] },
      { items: ['i-single'] },
      MIXED,
    ],
  });
  await expect(past(page)).toHaveCount(5);
  await expect(past(page).first()).toContainText('Subject drill');
  await expect(past(page).first()).toContainText('Unverified');
  await expect(past(page).first()).toContainText('2 of 7 · 28%');
  // Pass or fail only where the core says.
  await expect(past(page).first()).not.toContainText(/passed/i);
  await expect(past(page).nth(4)).toContainText('No time limit');
  await button(page, 'Show all (7)').click();
  await expect(past(page)).toHaveCount(7);
  await expect(past(page).nth(5).getByRole('button')).toBeFocused();
  await expect(past(page).nth(5).getByText('Passed', { exact: true })).toBeVisible();
  await expect(past(page).nth(6).getByText('Not passed', { exact: true })).toBeVisible();

  await past(page).nth(6).getByRole('button').click();
  await expect(score(page, '1 of 7 points · 14%')).toBeFocused();
  await expect(page.getByText('Not passed. The subject threshold is 5 points.')).toBeVisible();
  await button(page, 'Back to the tests').click();
  await expect(view(page, 'New ENT test')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'New ENT test' })).toBeFocused();

  await button(page, 'Show all (7)').click();
  await past(page).nth(5).getByRole('button').click();
  await expect(page.getByText('Subject threshold passed. Needed: 5 points.')).toBeVisible();
});

test('a shorter drill at 90% is neutral, and the list opens on its mistake', async ({ page }) => {
  await openPast(page, {
    attempts: [
      {
        items: copies(10),
        answers: { 'i-single~4': 2 },
        elapsed: { 'i-single~4': 200_000 },
        tookMs: 840_000,
        pauses: { count: 1, total_ms: 240_000 },
      },
    ],
  });
  await expect(score(page, '9 of 10 points · 90%')).toBeFocused();
  await expect(
    page.getByText('A shorter drill. The threshold of 5 points is for the full test.'),
  ).toBeVisible();
  await expect(page.getByText('Time used: 14 minutes · 1 pause, 4 minutes in all')).toBeVisible();
  await expect(page.getByText(/not passed/i)).toHaveCount(0);
  await expect(score(page, '9 of 10 points · 90%')).not.toHaveClass(/danger/);
  await expect(page.getByRole('heading', { name: 'What to repeat' })).toBeVisible();

  await expect(filter(page, 'Only mistakes · 1')).toBeChecked();
  await expect(page.locator('[data-task]')).toHaveCount(1);
  await expect(task(page, 4).getByText('Slow', { exact: true })).toBeVisible();
  await expect(task(page, 4)).toContainText('0 of 1 point · 3:20');
  await filter(page, 'All · 10').click();
  await expect(page.locator('[data-task]')).toHaveCount(10);
  await expect(page.getByRole('checkbox', { name: /to review/ })).toHaveCount(1);
});

test('a review shows the whole task with a formula in every field', async ({ page }) => {
  await openPast(page, { attempts: [MIXED] });
  await expect(filter(page, 'Only mistakes · 4')).toBeChecked();
  await expect(page.locator('[data-review]')).toHaveCount(0);
  await expect(task(page, 3).getByText('Skipped', { exact: true })).toBeVisible();
  await expect(task(page, 4).getByText('Partly right', { exact: true }).last()).toBeVisible();
  await expect(task(page, 4)).toContainText('1 of 2 points');
  await expect(task(page, 5).getByText('Not verified', { exact: true })).toBeVisible();
  await expect(task(page, 5)).toContainText('Check it against the textbook before adding.');
  await expect(task(page, 1).locator('.katex')).toHaveCount(1);

  await button(page, 'Review task 1').click();
  const one = review(page, 1);
  // The stem, the four options with the answer and the key, the explanation and the quote.
  await expect(one.getByRole('radio')).toHaveCount(4);
  await expect(one.locator('label .katex')).toHaveCount(4);
  await expect(one.getByRole('radio').nth(1)).toBeChecked();
  await expect(one.locator('label').nth(1)).toContainText('Your answer');
  await expect(one.locator('label').nth(0)).toContainText('Correct answer');
  await expect(one.locator('blockquote .katex')).toHaveCount(1);
  await expect(one.locator('.katex')).toHaveCount(7);
  await expect(one.getByText('Calculus notes, p. 84')).toBeVisible();
  await expect(one.getByRole('button', { name: 'Open in the reader' })).toBeVisible();

  // Matching: the key of each row, and a skipped context question with its text once.
  await button(page, 'Review task 4').click();
  await expect(review(page, 4).getByText('Correct: B')).toBeVisible();
  await expect(review(page, 4).getByText('Correct: A')).toBeVisible();
  await button(page, 'Review task 3').click();
  await expect(review(page, 3).getByRole('table')).toBeVisible();
  await expect(review(page, 3).getByText('You did not answer this task.')).toBeVisible();
  await filter(page, 'All · 5').click();
  await button(page, 'Review task 2').click();
  await expect(page.getByRole('table')).toHaveCount(1);
  await expect(review(page, 2).getByRole('table')).toBeVisible();
  await expect(review(page, 3)).toContainText('above, with task 2');
  await button(page, 'Hide the review of task 2').click();
  await expect(review(page, 3).getByRole('table')).toBeVisible();
});

test('back from the reader, the results are as they were left', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 600 });
  await openPast(page, { attempts: [MIXED] });
  await filter(page, 'All · 5').click();
  await button(page, 'Review task 1').click();
  await button(page, 'Review task 4').click();
  await tick(page, 1).uncheck();
  await tick(page, 5).check();
  const open = review(page, 4).getByRole('button', { name: 'Open in the reader' });
  await open.scrollIntoViewIfNeeded();
  const before = await scrolled(page);
  expect(before).toBeGreaterThan(100);
  await open.click();
  await expect(page.getByText('It is the slope of the tangent line.')).toBeVisible();
  await back(page).click();

  await expect(open).toBeFocused();
  expect(Math.abs((await scrolled(page)) - before)).toBeLessThan(2);
  await expect(filter(page, 'All · 5')).toBeChecked();
  await expect(page.locator('[data-review]')).toHaveCount(2);
  await expect(tick(page, 1)).not.toBeChecked();
  await expect(tick(page, 3)).toBeChecked();
  await expect(tick(page, 5)).toBeChecked();
  await expect(add(page, 3)).toBeVisible();

  // A citation inside the explanation leads back to itself.
  const chip = review(page, 1).getByRole('button', { name: /^Source 1/ });
  await chip.click();
  await back(page).click();
  await expect(chip).toBeFocused();

  // Left through Back, the results start afresh.
  await button(page, 'Back to the tests').click();
  await past(page).first().getByRole('button').click();
  await expect(filter(page, 'Only mistakes · 4')).toBeChecked();
  await expect(page.locator('[data-review]')).toHaveCount(0);
  await expect(add(page, 3)).toBeVisible();
  await expect(tick(page, 1)).toBeChecked();
});

test('mistakes are added once, and an old attempt says that they are in review', async ({
  page,
}) => {
  await openPast(page, { attempts: [MIXED] });
  // Verified mistakes start ticked, the unverified one does not.
  await expect(tick(page, 1)).toBeChecked();
  await expect(tick(page, 5)).not.toBeChecked();
  await tick(page, 1).uncheck();
  await tick(page, 3).uncheck();
  await tick(page, 4).uncheck();
  await expect(add(page, 0)).toBeDisabled();
  await add(page, 0).click({ force: true });
  expect(await callsTo(page, 'ent_add_to_review')).toHaveLength(0);

  await tick(page, 1).check();
  await tick(page, 4).check();
  await add(page, 2).click();
  await expect(
    page.getByRole('status').filter({ hasText: '2 tasks added to review.' }),
  ).toBeVisible();
  await expect(add(page, 0)).toBeFocused();
  await expect(task(page, 1)).toContainText('In review');
  await expect(tick(page, 1)).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Review (2 new)' })).toBeVisible();

  await tick(page, 3).check();
  await add(page, 1).click();
  await expect(page.getByText('1 task added to review.')).toBeVisible();
  expect(await callsTo(page, 'ent_add_to_review')).toMatchObject([
    { attempt: 1, taskIds: ['i-single', 'i-matching'] },
    { attempt: 1, taskIds: ['q-day'] },
  ]);

  await button(page, 'Back to the tests').click();
  await past(page).first().getByRole('button').click();
  for (const number of [1, 3, 4]) await expect(task(page, number)).toContainText('In review');
  await expect(page.getByRole('checkbox', { name: /to review/ })).toHaveCount(1);
  await expect(add(page, 0)).toBeDisabled();
});

test('a failed addition keeps the ticks and can be tried again', async ({ page }) => {
  await openPast(page, { attempts: [MIXED], failAdds: 1 });
  await add(page, 3).click();
  const alert = view(page).getByRole('alert');
  await expect(alert).toContainText('Could not add to review.');
  await expect(add(page, 3)).toBeFocused();
  await expect(tick(page, 1)).toBeChecked();
  await button(page, 'Retry').click();
  await expect(page.getByText('3 tasks added to review.')).toBeVisible();
  await expect(alert).toHaveCount(0);
});

test('a source deleted later keeps its title and quote, without the way to the reader', async ({
  page,
}) => {
  await openPast(page, { attempts: [{ ...MIXED, gone: ['i-single'] }] });
  await expect(task(page, 1)).toContainText('Cannot be added to review');
  await expect(tick(page, 1)).toHaveCount(0);
  await button(page, 'Review task 1').click();
  const one = review(page, 1);
  await expect(one.getByText('Calculus notes, p. 84')).toBeVisible();
  await expect(one.locator('blockquote')).toContainText('угловой коэффициент касательной');
  await expect(one.getByText('This source is no longer in the library.')).toBeVisible();
  await expect(one.getByRole('button')).toHaveCount(0);
});

test('without mistakes there is nothing to repeat and nothing to press', async ({ page }) => {
  await openPast(page, { attempts: [{ items: ITEMS }] });
  await expect(score(page, '7 of 7 points · 100%')).toBeFocused();
  await expect(page.getByText('No mistakes. There is nothing to repeat.')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'What to repeat' })).toHaveCount(0);
  await expect(page.getByRole('radio', { name: /Only mistakes/ })).toHaveCount(0);
  await expect(page.getByRole('checkbox', { name: /to review/ })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /Add to review/ })).toHaveCount(0);
  await expect(practise(page)).toHaveCount(0);
  await expect(page.locator('[data-task]')).toHaveCount(5);
});

test('practising the mistakes starts a practice of those items', async ({ page }) => {
  await openPast(page, { attempts: [MIXED] });
  await practise(page).click();
  await expect(view(page).getByText('Topic practice', { exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { level: 3, name: 'Task 1 of 5' })).toBeFocused();
  expect(await callsTo(page, 'ent_start_test')).toMatchObject([
    { request: { lang: 'ru', unverified: true, test: { mode: 'items', ids: ITEMS } } },
  ]);
  // Beside an open test there are no old keys.
  await button(page, 'Back to chat').click();
  await tile(page, 'Continue the test').click();
  await expect(page.locator('[data-ent-results]')).toHaveCount(0);
  await expect(past(page)).toHaveCount(0);
});

test('practice says how many tasks are left in the bank, or why there are none', async ({
  page,
}) => {
  await openPast(page, { attempts: [MIXED], bank: ['i-context'] });
  await expect(page.getByText('the practice will have 2 tasks.')).toBeVisible();
  await expect(practise(page)).toBeEnabled();
});

test('practice is off when the bank has none of the missed items', async ({ page }) => {
  await openPast(page, { attempts: [MIXED], emptyBank: true });
  await expect(
    page.getByText('The question bank of this notebook no longer has any of these tasks.'),
  ).toBeVisible();
  await expect(practise(page)).toBeDisabled();
  await practise(page).click({ force: true });
  expect(await callsTo(page, 'ent_start_test')).toHaveLength(0);
});

test('a long test with formulas opens at once, with no review rendered', async ({ page }) => {
  const items = copies(40);
  await openTests(page, {
    attempts: [{ items, answers: Object.fromEntries(items.map((id) => [id, 1])) }],
  });
  const started = Date.now();
  await past(page).first().getByRole('button').click();
  await expect(page.locator('[data-task]')).toHaveCount(40);
  await expect(task(page, 40).locator('.katex')).toHaveCount(1);
  expect(Date.now() - started).toBeLessThan(3000);
  await expect(page.locator('[data-review]')).toHaveCount(0);
  await button(page, 'Review task 40').click();
  await expect(page.locator('[data-review]')).toHaveCount(1);
  // Only the results scroll: nothing hidden in the rows makes the window longer.
  expect(
    await page.evaluate(
      'document.documentElement.scrollHeight - document.documentElement.clientHeight',
    ),
  ).toBe(0);
});

test('answers that could not be saved are still reported', async ({ page }) => {
  await openTests(page, { failAnswers: 9 });
  await button(page, 'Start with 4 tasks').click();
  await view(page).getByRole('radio').first().check();
  await expect(view(page).getByRole('alert')).toBeVisible();
  await button(page, 'Finish').click();
  const dialog = page.getByRole('dialog', { name: 'Finish the test?' });
  await dialog.getByRole('button', { name: 'Finish', exact: true }).click();
  await dialog.getByRole('button', { name: 'Finish without saving' }).click();
  await expect(page.getByText('1 answer could not be saved and is not counted.')).toBeVisible();
  await button(page, 'Back to the notebook').click();
  await expect(tile(page)).toBeFocused();
});

/** Tabs to `target`, as someone without a mouse would. */
async function tabTo(page: Page, target: Locator) {
  await expect(target).toBeVisible();
  await expect(async () => {
    await page.keyboard.press('Tab');
    await expect(target).toBeFocused({ timeout: 100 });
  }).toPass({ intervals: [0], timeout: 20_000 });
}

async function press(page: Page, target: Locator, key = 'Enter') {
  await tabTo(page, target);
  await page.keyboard.press(key);
}

test('by keyboard alone, from finishing a drill to adding a card', async ({ page }) => {
  await openTests(page);
  await tile(page).focus();
  await page.keyboard.press('Enter');
  await press(page, button(page, 'Start with 4 tasks'));
  await expect(page.getByRole('heading', { level: 3, name: 'Task 1 of 4' })).toBeFocused();
  await press(page, button(page, 'Finish'));
  const dialog = page.getByRole('dialog', { name: 'Finish the test?' });
  await press(page, dialog.getByRole('button', { name: 'Finish', exact: true }));

  await expect(score(page, '0 of 5 points · 0%')).toBeFocused();
  await press(page, button(page, 'Review task 1'));
  await expect(button(page, 'Hide the review of task 1')).toBeFocused();
  await expect(review(page, 1)).toBeVisible();
  await tabTo(page, tick(page, 2));
  await page.keyboard.press('Space');
  await expect(tick(page, 2)).not.toBeChecked();
  await press(page, add(page, 3));
  await expect(page.getByText('3 tasks added to review.')).toBeVisible();
  await expect(add(page, 0)).toBeFocused();
  await expect(page.getByRole('button', { name: 'Review (3 new)' })).toBeVisible();
});
