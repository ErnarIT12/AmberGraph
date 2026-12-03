import { expect, test, type Page } from '@playwright/test';
import { callsTo, installFakeTauri, type FakeOptions } from './fakeTauri';
import { toHome, toNotebooks } from './nav';

const MATHS = { title: 'Maths', sources: ['calc', 'lec'], subject: 'mathematics' };

async function openApp(page: Page, options: FakeOptions = {}) {
  await installFakeTauri(page, { seeded: true, notebooks: { seed: [MATHS] }, ...options });
  await page.goto('/');
  await openNotebook(page);
}

async function openNotebook(page: Page, title = 'Maths') {
  await toNotebooks(page);
  await page.getByRole('main').getByRole('heading', { level: 2, name: title }).click();
  await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
}

const tile = (page: Page, name = 'ENT test') =>
  page.getByRole('region', { name: 'Studio' }).getByRole('button', { name, exact: true });
const view = (page: Page, name = 'Mathematics') => page.getByRole('region', { name, exact: true });
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const screenHeading = (page: Page, text: string) =>
  page.getByRole('heading', { level: 3, name: text, exact: true });
const strip = (page: Page) => page.getByRole('navigation', { name: 'Tasks' });
const options = (page: Page) => view(page).getByRole('radio');

/** Opens the ENT view and starts the drill of what the bank has. */
async function startDrill(page: Page, subject = 'Mathematics') {
  await tile(page).click();
  await button(page, 'Start with 5 tasks').click();
  await expect(view(page, subject)).toBeVisible();
  await expect(screenHeading(page, 'Task 1 of 5')).toBeFocused();
}

test('a notebook without an ENT subject asks for one and saves it', async ({ page }) => {
  await openApp(page, { notebooks: { seed: [{ title: 'Maths', sources: ['calc'] }] } });
  await tile(page).click();
  const setup = view(page, 'New ENT test');
  await expect(setup.getByText('Choose the ENT subject of this notebook')).toBeVisible();
  await expect(setup.getByRole('button', { name: /Start/ })).toHaveCount(0);
  await setup.getByLabel('Subject').selectOption({ label: 'Mathematics' });
  await expect(setup.getByText('5 of 40')).toBeVisible();
  await expect(setup.getByText('80 minutes')).toHaveCount(0);
  await expect(setup.getByText('10 minutes at the official pace')).toBeVisible();
  expect(await callsTo(page, 'update_notebook')).toMatchObject([
    { id: 'nb-1', patch: { ent_subject: 'mathematics' } },
  ]);
  await setup.getByRole('switch', { name: 'Timer' }).click();
  await expect(setup.getByText('No time limit')).toBeVisible();
  // The way back leads to the tile, and the chat is there again.
  await setup.getByRole('button', { name: 'Back to chat' }).click();
  await expect(tile(page)).toBeFocused();
  await expect(page.getByRole('textbox', { name: 'Ask about your sources' })).toBeVisible();
});

test('a drill takes every task type and ends with the score', async ({ page }) => {
  await openApp(page);
  await startDrill(page);
  await expect(view(page).getByRole('timer', { name: 'Time left' })).toHaveText(/^(10:00|9:\d\d)$/);

  await options(page).nth(0).check();
  await expect(strip(page).getByRole('button', { name: 'Task 1, answered' })).toBeVisible();
  await button(page, 'Next').click();

  // A context block: the material and both questions on one screen.
  await expect(screenHeading(page, 'Tasks 2–3 of 5')).toBeFocused();
  await expect(view(page).getByRole('table')).toBeVisible();
  await options(page).nth(2).check();
  await options(page).nth(5).check();
  await button(page, 'Next').click();

  await expect(screenHeading(page, 'Task 4 of 5')).toBeFocused();
  const rows = view(page).locator('[data-row]');
  await rows.nth(0).getByText('B', { exact: true }).click();
  await expect(strip(page).getByRole('button', { name: 'Task 4, not answered' })).toBeVisible();
  await rows.nth(1).getByText('A', { exact: true }).click();
  await expect(strip(page).getByRole('button', { name: 'Task 4, answered' })).toBeVisible();
  await button(page, 'Next').click();

  await expect(view(page).getByText('Not verified', { exact: true })).toBeVisible();
  await expect(view(page).getByText('no more than three')).toBeVisible();
  const boxes = view(page).getByRole('checkbox');
  // Nothing stops a fourth tick: a wrong extra choice is scored, not blocked.
  for (const i of [0, 1, 2, 3]) await boxes.nth(i).check();
  for (const i of [0, 2]) await boxes.nth(i).uncheck();
  await expect(button(page, 'Next')).toBeDisabled();

  await button(page, 'Finish').click();
  const dialog = page.getByRole('dialog', { name: 'Finish the test?' });
  await expect(dialog.getByText('0 tasks have no answer.')).toBeVisible();
  await dialog.getByRole('button', { name: 'Finish' }).click();
  await expect(page.getByRole('heading', { name: 'Test finished' })).toBeVisible();
  await expect(page.getByText('7 of 7 points')).toBeVisible();
  await expect(page.getByText('100%')).toBeVisible();
  await button(page, 'Back to the notebook').click();
  await expect(tile(page)).toBeFocused();
  expect(await callsTo(page, 'ent_submit')).toHaveLength(1);
  // Keys never reach the screen of a drill.
  expect(await callsTo(page, 'ent_list_bank')).toHaveLength(0);
});

test('flags, pause and resume, and finishing with unanswered tasks', async ({ page }) => {
  await openApp(page);
  await startDrill(page);
  const flag = view(page).getByRole('button', { name: 'Flag', exact: true });
  await flag.click();
  await expect(flag).toHaveAttribute('aria-pressed', 'true');
  await expect(
    strip(page).getByRole('button', { name: 'Task 1, not answered, flagged' }),
  ).toBeVisible();

  await button(page, 'Pause').click();
  await expect(page.getByRole('heading', { name: 'The test is paused' })).toBeVisible();
  await expect(button(page, 'Continue')).toBeFocused();
  await expect(strip(page)).toHaveCount(0);
  await expect(view(page).getByRole('radio')).toHaveCount(0);
  await expect(button(page, 'Finish')).toHaveCount(0);
  const clock = view(page).getByRole('timer');
  const stopped = await clock.textContent();
  await page.waitForTimeout(1200);
  await expect(clock).toHaveText(stopped ?? '');
  await button(page, 'Continue').click();
  await expect(screenHeading(page, 'Task 1 of 5')).toBeFocused();
  await expect(flag).toHaveAttribute('aria-pressed', 'true');

  await button(page, 'Finish').click();
  const dialog = page.getByRole('dialog', { name: 'Finish the test?' });
  await expect(dialog.getByText('5 tasks have no answer.')).toBeVisible();
  await expect(dialog.getByText('1 task is flagged.')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(strip(page)).toBeVisible();
});

test('the test ends by itself when the time runs out', async ({ page }) => {
  await openApp(page, { ent: { limitMs: 2500 } });
  await startDrill(page);
  await options(page).nth(0).check();
  await expect(page.getByRole('heading', { name: 'Time is up' })).toBeVisible({ timeout: 10_000 });
  await expect(page.getByText('1 of 7 points')).toBeVisible();
  expect(await callsTo(page, 'ent_submit')).toHaveLength(0);
});

test('a test is still there after a reload, with its answers', async ({ page }) => {
  await openApp(page);
  await startDrill(page);
  await options(page).nth(1).check();
  // The strip marks the choice at once: reload only when the core has it.
  await page.waitForFunction(`sessionStorage.getItem('fake-ent:nb-1')?.includes('"selected":1')`);
  await page.reload();
  await openNotebook(page);
  await tile(page, 'Continue the test').click();
  await expect(options(page).nth(1)).toBeChecked();
});

test('each notebook keeps its own test', async ({ page }) => {
  await openApp(page, {
    notebooks: {
      seed: [MATHS, { title: 'Chemistry', sources: ['calc'], subject: 'chemistry' }],
    },
  });
  await startDrill(page);
  await options(page).nth(2).check();
  await toHome(page).click();
  await openNotebook(page, 'Chemistry');
  await startDrill(page, 'Chemistry');
  await expect(view(page, 'Chemistry').getByRole('radio').nth(2)).not.toBeChecked();
  await toHome(page).click();
  await openNotebook(page);
  // The view was left open here: the test is on screen again.
  await expect(options(page).nth(2)).toBeChecked();
});

test('topic practice reveals the key only after Check', async ({ page }) => {
  await openApp(page);
  await tile(page).click();
  const setup = view(page, 'New ENT test');
  await setup.getByRole('radio', { name: 'Topic practice' }).click();
  await setup.getByRole('checkbox', { name: 'Context' }).uncheck();
  await setup.getByRole('button', { name: /^Start/ }).click();
  await expect(view(page).getByText('Topic practice', { exact: true })).toBeVisible();
  await expect(view(page).getByRole('timer')).toHaveCount(0);

  const check = button(page, 'Check');
  await expect(check).toBeDisabled();
  await options(page).nth(1).check();
  await options(page).nth(0).check();
  expect(await callsTo(page, 'ent_answer')).toHaveLength(0);
  await expect(strip(page).getByRole('button', { name: 'Task 1, not answered' })).toBeVisible();
  await check.click();
  await expect(view(page).getByText('1 of 1 point')).toBeVisible();
  await expect(view(page).getByText('Correct answer', { exact: true })).toBeVisible();
  await expect(view(page).getByText('Explanation')).toBeVisible();
  await expect(options(page).nth(1)).toBeDisabled();
  expect(await callsTo(page, 'ent_answer')).toHaveLength(1);
});

test('composing shows the cost first, can be cancelled, and keeps what is ready', async ({
  page,
}) => {
  await openApp(page, { ent: { emptyBank: true, hold: true } });
  await tile(page).click();
  const setup = view(page, 'New ENT test');
  await expect(setup.getByText('0 of 40')).toBeVisible();
  await expect(setup.getByRole('button', { name: /^Start/ })).toHaveCount(0);
  await setup.getByRole('button', { name: 'Compose the test' }).click();
  await expect(setup.getByText('Model calls: 44 to 132')).toBeVisible();
  await expect(setup.getByText('are sent to Anthropic')).toBeVisible();
  expect(await callsTo(page, 'ent_generate')).toHaveLength(0);
  await setup.getByRole('button', { name: 'Generate' }).click();
  await expect(setup.getByText('Batch 1 of 3')).toBeVisible();

  // The job goes on while the student is elsewhere.
  await setup.getByRole('button', { name: 'Back to chat' }).click();
  await toHome(page).click();
  await openNotebook(page);
  await tile(page).click();
  await expect(setup.getByText('Batch 1 of 3')).toBeVisible();
  await setup.getByRole('button', { name: 'Cancel' }).click();
  await expect(setup.getByText('Cancelled. 2 new tasks are kept.')).toBeVisible();
  await expect(setup.getByRole('button', { name: 'Start with 3 tasks' })).toBeEnabled();
  expect(await callsTo(page, 'ent_generate')).toMatchObject([
    { notebookId: 'nb-1', provider: 'anthropic', model: 'claude-sonnet-5-5', verify: true },
  ]);
});

test('a finished composing names the topics the sources do not cover', async ({ page }) => {
  await openApp(page, { ent: { emptyBank: true } });
  await tile(page).click();
  const setup = view(page, 'New ENT test');
  await setup.getByRole('button', { name: 'Compose the test' }).click();
  await setup.getByRole('button', { name: 'Generate' }).click();
  await expect(setup.getByText('Done: 4 new tasks')).toBeVisible();
  await expect(setup.getByRole('list', { name: 'Topics your sources do not cover' })).toContainText(
    'Стереометрия',
  );
  await expect(setup.getByText('Add a textbook that covers them')).toBeVisible();
  await expect(setup.getByRole('button', { name: 'Start with 5 tasks' })).toBeEnabled();
});

test('without a model, or without a selected source, composing says what is missing', async ({
  page,
}) => {
  await openApp(page, {
    ent: { emptyBank: true },
    notebooks: {
      model: 'none',
      seed: [MATHS, { ...MATHS, title: 'Muted', excluded: ['calc', 'lec'] }],
    },
  });
  await tile(page).click();
  const setup = view(page, 'New ENT test');
  await setup.getByRole('button', { name: 'Compose the test' }).click();
  await expect(setup.getByRole('button', { name: 'Open AI settings' })).toBeVisible();
  await expect(setup.getByRole('button', { name: 'Generate' })).toBeDisabled();
  await toHome(page).click();
  await openNotebook(page, 'Muted');
  await tile(page).click();
  await expect(setup.getByRole('button', { name: 'Compose the test' })).toBeDisabled();
  await expect(setup.getByText('Select at least one source')).toBeVisible();
});

test('an answer that does not save stays on screen and can be sent again', async ({ page }) => {
  await openApp(page, { ent: { failAnswers: 2 } });
  await startDrill(page);
  await options(page).nth(0).check();
  const alert = view(page).getByRole('alert');
  await expect(alert).toContainText('The answer is not saved');
  await expect(options(page).nth(0)).toBeChecked();
  await expect(
    strip(page).getByRole('button', { name: 'Task 1, answered, not saved' }),
  ).toBeVisible();

  // Finishing tries once more, and drops nothing without saying so.
  await button(page, 'Finish').click();
  const dialog = page.getByRole('dialog', { name: 'Finish the test?' });
  await expect(dialog.getByText('1 answer is not saved yet.')).toBeVisible();
  await dialog.getByRole('button', { name: 'Finish' }).click();
  await expect(dialog.getByText('1 answer still cannot be saved.')).toBeVisible();
  await dialog.getByRole('button', { name: 'Return to the test' }).click();
  await alert.getByRole('button', { name: 'Retry' }).click();
  await expect(alert).toHaveCount(0);
  await expect(strip(page).getByRole('button', { name: 'Task 1, answered' })).toBeVisible();
});

test('a damaged test can only be discarded, after asking', async ({ page }) => {
  await openApp(page, { ent: { damaged: true } });
  await tile(page).click();
  await expect(page.getByRole('heading', { name: 'This test cannot be opened' })).toBeVisible();
  await button(page, 'Discard the test').click();
  const dialog = page.getByRole('dialog', { name: 'Discard the test?' });
  await dialog.getByRole('button', { name: 'Discard the test' }).click();
  await expect(view(page, 'New ENT test')).toBeVisible();
});

test('a drill works by keyboard alone, on a Russian layout too', async ({ page }) => {
  await openApp(page);
  await tile(page).focus();
  await page.keyboard.press('Enter');
  await button(page, 'Start with 5 tasks').focus();
  await page.keyboard.press('Enter');
  await expect(screenHeading(page, 'Task 1 of 5')).toBeFocused();

  await page.keyboard.press('Digit2');
  await expect(options(page).nth(1)).toBeChecked();
  await options(page).nth(1).focus();
  // Arrows stay inside the group.
  await page.keyboard.press('ArrowDown');
  await expect(options(page).nth(2)).toBeChecked();
  await expect(screenHeading(page, 'Task 1 of 5')).toBeVisible();
  // The physical F and J keys, whatever letters the layout puts there.
  const physical = (code: string, key: string) =>
    page.locator(':focus').dispatchEvent('keydown', { code, key, bubbles: true, cancelable: true });
  await physical('KeyF', 'а');
  await expect(
    strip(page).getByRole('button', { name: 'Task 1, answered, flagged' }),
  ).toBeVisible();
  await physical('KeyJ', 'о');
  await expect(screenHeading(page, 'Tasks 2–3 of 5')).toBeFocused();
  await page.keyboard.press('Alt+ArrowRight');
  await expect(screenHeading(page, 'Task 4 of 5')).toBeFocused();
  await page.keyboard.press('Digit2');
  await page.keyboard.press('Digit1');
  await expect(strip(page).getByRole('button', { name: 'Task 4, answered' })).toBeVisible();
  await page.keyboard.press('KeyJ');
  await page.keyboard.press('Digit6');
  await expect(view(page).getByRole('checkbox').nth(5)).toBeChecked();
  await page.keyboard.press('KeyK');
  await expect(screenHeading(page, 'Task 4 of 5')).toBeFocused();

  // A dialog keeps the keys to itself.
  await button(page, 'Finish').focus();
  await page.keyboard.press('Enter');
  await page.keyboard.press('KeyJ');
  await page.keyboard.press('Escape');
  await expect(screenHeading(page, 'Task 4 of 5')).toBeVisible();
});

test('the calculator types, keeps the exam keys out and closes on Escape', async ({ page }) => {
  await openApp(page);
  await startDrill(page);
  const toggle = button(page, 'Calculator');
  await toggle.click();
  const calculator = page.getByRole('complementary', { name: 'Calculator' });
  const display = calculator.getByRole('status', { name: 'Result' });
  await expect(display).toBeFocused();
  await page.keyboard.type('12*3');
  await page.keyboard.press('Enter');
  await expect(display).toHaveText('36');
  await expect(options(page).nth(0)).not.toBeChecked();
  await calculator.getByRole('button', { name: 'Square root' }).click();
  await expect(display).toHaveText('6');
  await calculator.getByRole('button', { name: 'Divide' }).click();
  await calculator.getByRole('button', { name: '0', exact: true }).click();
  await calculator.getByRole('button', { name: 'Equals' }).click();
  await expect(display).toHaveText('Error');
  // It sits beside the task, not over it.
  await options(page).nth(3).check();
  await calculator.getByRole('button', { name: 'Clear' }).focus();
  await page.keyboard.press('Escape');
  await expect(calculator).toHaveCount(0);
  await expect(toggle).toBeFocused();
});

test('Chemistry has the periodic and solubility tables; History has no tools', async ({ page }) => {
  await openApp(page, {
    notebooks: {
      seed: [
        { title: 'Maths', sources: ['calc'], subject: 'chemistry' },
        { title: 'History', sources: ['calc'], subject: 'history_of_kazakhstan' },
      ],
    },
  });
  await startDrill(page, 'Chemistry');
  await button(page, 'Periodic table').click();
  const periodic = page.getByRole('complementary', { name: 'Periodic table' });
  await expect(periodic.getByRole('cell', { name: '26 Fe 55.845' })).toBeVisible();
  await button(page, 'Solubility table').click();
  await expect(periodic).toHaveCount(0);
  await expect(
    page.getByRole('complementary', { name: 'Solubility table' }).getByRole('rowheader', {
      name: 'SO₄²⁻',
    }),
  ).toBeVisible();
  await toHome(page).click();
  await openNotebook(page, 'History');
  await startDrill(page, 'History of Kazakhstan');
  await expect(button(page, 'Calculator')).toHaveCount(0);
  await expect(button(page, 'Periodic table')).toHaveCount(0);
});

test('at 900 px the exam fits and Studio gives way to it', async ({ page }) => {
  await page.setViewportSize({ width: 900, height: 700 });
  await openApp(page);
  await page.getByRole('radio', { name: 'Studio' }).click();
  await startDrill(page);
  await button(page, 'Calculator').click();
  const overflow = await page
    .locator('html')
    .evaluate((root) => root.scrollWidth - root.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  await expect(button(page, 'Next')).toBeInViewport();
});
