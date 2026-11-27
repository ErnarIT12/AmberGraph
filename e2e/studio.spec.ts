import { expect, test, type Page } from '@playwright/test';
import { callsTo, installFakeTauri, type FakeOptions } from './fakeTauri';
import { toNotebooks } from './nav';

const CALC = { title: 'Calculus', sources: ['calc', 'lec'], goal: 'End-term' };

/** Opens the first notebook from the home grid. */
async function openNotebook(page: Page, options: FakeOptions = {}) {
  await installFakeTauri(page, { seeded: true, notebooks: { seed: [CALC] }, ...options });
  await page.goto('/');
  await goToNotebook(page);
}

async function goToNotebook(page: Page) {
  await toNotebooks(page);
  await page.getByRole('main').getByRole('heading', { level: 2, name: 'Calculus' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Calculus' })).toBeVisible();
}

const studio = (page: Page) => page.getByRole('region', { name: 'Studio' });
const sheet = (page: Page, name: string) => page.getByRole('dialog', { name });

/** Opens a tile's sheet and generates. */
async function generate(page: Page, tile: string, title: string, topic?: string) {
  await studio(page)
    .getByRole('button', { name: new RegExp(`^${tile}`) })
    .click();
  const dialog = sheet(page, title);
  if (topic) await dialog.getByLabel('Topic').fill(topic);
  await dialog.getByRole('button', { name: 'Generate' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole('button', { name: 'Back to chat' })).toBeVisible();
}

const back = (page: Page) => page.getByRole('button', { name: 'Back to chat' }).click();

test('each kind is generated from its tile, opens in place of the chat, and Back keeps the chat', async ({
  page,
}) => {
  await openNotebook(page);
  const composer = page.getByRole('textbox', { name: 'Ask about your sources' });
  await composer.fill('a half-written question');

  await studio(page).getByRole('button', { name: /^Quiz/ }).click();
  const quizSheet = sheet(page, 'New quiz');
  await expect(quizSheet.getByText('Passages from your sources go to Anthropic')).toBeVisible();
  await quizSheet.getByLabel('Questions').selectOption('5');
  await quizSheet.getByRole('button', { name: 'Generate' }).click();
  await expect(page.getByText('What does the derivative of a function measure?')).toBeVisible();
  expect(await callsTo(page, 'studio_generate')).toMatchObject([
    { notebookId: 'nb-1', kind: 'quiz', topic: null, count: 5 },
  ]);
  // The chat is out of the way, not gone.
  await expect(composer).toBeHidden();
  await back(page);
  await expect(composer).toHaveValue('a half-written question');

  await generate(page, 'Flashcards', 'New flashcards');
  await expect(page.getByText('1 of 4')).toBeVisible();
  await back(page);

  await generate(page, 'Mind map', 'New mind map');
  await expect(page.getByRole('tree', { name: 'Mind map: Calculus' })).toBeVisible();
  await back(page);

  await generate(page, 'Study plan', 'New study plan');
  await expect(page.getByRole('list', { name: 'Study plan by day' })).toBeVisible();
  await back(page);

  // Theory notes need a topic.
  await studio(page)
    .getByRole('button', { name: /^Theory notes/ })
    .click();
  const theorySheet = sheet(page, 'New theory notes');
  const create = theorySheet.getByRole('button', { name: 'Generate' });
  await expect(create).toBeDisabled();
  await theorySheet.getByLabel('Topic').fill('The chain rule');
  await create.click();
  await expect(page.getByRole('heading', { name: 'What it is' })).toBeVisible();
  expect(await callsTo(page, 'studio_generate')).toHaveLength(5);
  await back(page);

  // Everything made is listed, newest first, and can be deleted.
  const made = studio(page)
    .getByRole('listitem')
    .filter({ has: page.getByRole('button', { name: /^Delete/ }) });
  await expect(made).toHaveCount(5);
  await expect(made.first()).toContainText('The chain rule');
  await expect(made.first()).toContainText(/Theory notes · /);
  await studio(page).getByRole('button', { name: 'Delete The chain rule' }).click();
  await expect(made).toHaveCount(4);
  expect(await callsTo(page, 'delete_studio_item')).toHaveLength(1);
});

test('a quiz is played to the end, scored, and the wrong answers are retried', async ({ page }) => {
  await openNotebook(page);
  await generate(page, 'Quiz', 'New quiz');
  await expect(page.getByText('1 of 3', { exact: true })).toBeVisible();

  const check = page.getByRole('button', { name: 'Check' });
  await expect(check).toBeDisabled();
  await page.getByRole('radio', { name: 'The area under the curve' }).check();
  await check.click();
  await expect(page.getByText('Not quite')).toBeVisible();
  await expect(page.getByText('Correct answer')).toBeVisible();
  await expect(page.getByText('measures how fast a function changes at a point.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Source 1: Calculus notes' })).toBeVisible();
  await page.getByRole('button', { name: 'Next question' }).click();

  await expect(page.getByText('2 of 3', { exact: true })).toBeVisible();
  await page.getByRole('radio', { name: 'The slope of the tangent line' }).check();
  await check.click();
  await expect(page.getByText('Correct', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Next question' }).click();

  // A short answer is checked by the model.
  await page.getByRole('textbox', { name: 'Your answer' }).fill('The slope of the tangent');
  await check.click();
  await expect(page.getByText('Yes: the tangent line is the key idea.')).toBeVisible();
  expect(await callsTo(page, 'check_quiz_answer')).toMatchObject([
    { notebookId: 'nb-1', index: 2, answer: 'The slope of the tangent' },
  ]);
  await page.getByRole('button', { name: 'See results' }).click();

  await expect(page.getByRole('heading', { name: '2 of 3 correct' })).toBeVisible();
  expect(await callsTo(page, 'update_studio_progress')).toMatchObject([
    { progress: { score: 2, total: 3 } },
  ]);

  await page.getByRole('button', { name: 'Retry wrong ones' }).click();
  await expect(page.getByText('1 of 1', { exact: true })).toBeVisible();
  await page.getByRole('radio', { name: 'How fast the function changes' }).check();
  await check.click();
  await page.getByRole('button', { name: 'See results' }).click();
  await expect(page.getByRole('heading', { name: '3 of 3 correct' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Retry wrong ones' })).toHaveCount(0);
  expect(await callsTo(page, 'update_studio_progress')).toHaveLength(2);
});

test('cards flip, move and are marked; two are kept and become concepts', async ({ page }) => {
  await openNotebook(page);
  await generate(page, 'Flashcards', 'New flashcards');
  // The hidden face is out of the accessibility tree, so the card's name is the face shown.
  const deck = page.getByRole('button', { name: /^Front Derivative/ });
  await expect(deck).toBeFocused();

  await page.keyboard.press('Space');
  await expect(
    page.getByRole('button', { name: /^Back How fast a function changes at a point\./ }),
  ).toBeFocused();
  await expect(page.getByRole('button', { name: 'Source 1: Calculus notes' })).toBeVisible();
  await page.getByRole('button', { name: 'Keep in reviews' }).click();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByText('2 of 4')).toBeVisible();
  await expect(page.getByRole('button', { name: /^Front Tangent line/ })).toBeVisible();

  await page.getByRole('button', { name: 'Keep in reviews' }).click();
  await page.getByRole('button', { name: 'Know', exact: true }).click();
  await expect(page.getByText('3 of 4')).toBeVisible();
  await expect(page.getByText('1 known, 0 to repeat')).toBeVisible();
  await page.getByRole('button', { name: 'Previous card' }).click();
  await expect(page.getByRole('button', { name: 'Know', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );

  // A card without a source cannot be kept.
  await page.getByRole('button', { name: 'Next card' }).click();
  await page.getByRole('button', { name: 'Next card' }).click();
  await expect(page.getByRole('button', { name: 'Keep in reviews' })).toBeDisabled();
  await expect(page.getByText('This card has no source')).toBeVisible();

  await page.getByRole('button', { name: 'Add 2 cards to reviews' }).click();
  await expect(page.getByText('2 cards added to your reviews')).toBeVisible();
  expect(await callsTo(page, 'keep_flashcards')).toMatchObject([
    { notebookId: 'nb-1', indexes: [0, 1] },
  ]);
  await page.getByRole('button', { name: 'Previous card' }).click();
  await page.getByRole('button', { name: 'Previous card' }).click();
  await page.getByRole('button', { name: 'Previous card' }).click();
  await expect(page.getByText('Kept in reviews')).toBeVisible();

  // The two cards are concepts now: the Review tile opens a session with them waiting as new.
  await studio(page)
    .getByRole('button', { name: /^Review/ })
    .click();
  await expect(page.getByRole('heading', { name: '2 new' })).toBeVisible();
});

test('mind map branches fold by keyboard and the outline shows everything', async ({ page }) => {
  await openNotebook(page);
  await generate(page, 'Mind map', 'New mind map');
  const tree = page.getByRole('tree', { name: 'Mind map: Calculus' });
  const nodes = tree.getByRole('treeitem');
  await expect(nodes).toHaveCount(14);
  await expect(tree.getByRole('treeitem', { name: 'Power rule' })).toBeVisible();

  const derivatives = tree.getByRole('treeitem', { name: 'Derivatives' });
  await expect(derivatives).toHaveAttribute('aria-expanded', 'true');
  await derivatives.focus();
  await page.keyboard.press('ArrowLeft');
  await expect(derivatives).toHaveAttribute('aria-expanded', 'false');
  await expect(nodes).toHaveCount(9);
  await page.keyboard.press('ArrowDown');
  await expect(tree.getByRole('treeitem', { name: 'Integrals' })).toBeFocused();
  await derivatives.focus();
  await page.keyboard.press('Enter');
  await expect(nodes).toHaveCount(14);

  // Zoom with the capsule.
  await page.getByRole('button', { name: 'Zoom in' }).click();
  await expect(page.getByText('120%')).toBeVisible();

  await page.getByRole('radio', { name: 'Outline' }).click();
  await expect(tree).toBeHidden();
  await expect(page.getByRole('listitem').filter({ hasText: 'Power rule' }).first()).toBeVisible();
  await page.getByRole('radio', { name: 'Map' }).click();
  await expect(nodes).toHaveCount(14);
});

test('a plan tick is saved and is still there after a reload', async ({ page }) => {
  await openNotebook(page);
  await generate(page, 'Study plan', 'New study plan');
  const days = page.getByRole('list', { name: 'Study plan by day' }).locator('> li');
  await expect(days).toHaveCount(4);
  await expect(days.first()).toContainText('Overdue');
  await expect(days.nth(1)).toHaveAttribute('aria-current', 'date');
  await expect(days.nth(1)).toContainText('Today');

  const task = page.getByRole('checkbox', { name: 'Read the definition' });
  await task.check();
  await expect(days.nth(1)).toContainText('1 of 3');
  expect(await callsTo(page, 'update_studio_progress')).toMatchObject([
    { notebookId: 'nb-1', progress: { done: ['1.0'] } },
  ]);

  await page.reload();
  await goToNotebook(page);
  await studio(page)
    .getByRole('button', { name: /Calculus/ })
    .first()
    .click();
  await expect(page.getByRole('checkbox', { name: 'Read the definition' })).toBeChecked();
  await expect(
    page.getByRole('checkbox', { name: 'Work the tangent line example' }),
  ).not.toBeChecked();

  // The tutor gets a message about today and the chat takes over again.
  await page.getByRole('button', { name: 'Ask the tutor about today' }).click();
  await expect(page.getByRole('log', { name: 'Chat' })).toContainText('Help me with today');
  expect(await callsTo(page, 'tutor_send')).toMatchObject([
    { message: expect.stringContaining('Derivatives') },
  ]);
});

test('theory notes read as a long article with citation chips', async ({ page }) => {
  await openNotebook(page);
  await generate(page, 'Theory notes', 'New theory notes', 'The chain rule');
  await expect(page.getByRole('heading', { name: 'The chain rule', level: 3 })).toBeVisible();
  await expect(page.getByRole('article').locator('strong')).toHaveText('limit');
  const chip = page.getByRole('article').getByRole('button', { name: 'Source 1: Calculus notes' });
  await expect(chip).toBeVisible();
  await expect(
    page.getByRole('article').getByRole('button', { name: 'Source 2: Лекция 2' }),
  ).toBeVisible();
  await chip.click();
  await expect(page.getByRole('heading', { level: 1, name: 'Calculus notes' })).toBeVisible();
  await expect(page.locator('mark[data-citation]')).toHaveText(
    'The derivative measures how fast a function changes.',
  );
});

test('theory notes typeset formulas and tables', async ({ page }) => {
  await openNotebook(page);
  await generate(page, 'Theory notes', 'New theory notes', 'The chain rule');
  const article = page.getByRole('article');
  await expect(article.locator('.katex').first()).toBeVisible();
  await expect(article.locator('.katex-display')).toHaveCount(1);
  await expect(article).not.toContainText('$$');
  await expect(article.getByRole('columnheader')).toHaveText(['Function', 'Derivative']);
});

test('Stop ends generation without an error or an item', async ({ page }) => {
  await openNotebook(page, { notebooks: { seed: [CALC], studio: { hold: true } } });
  await studio(page).getByRole('button', { name: /^Quiz/ }).click();
  await sheet(page, 'New quiz').getByRole('button', { name: 'Generate' }).click();

  await expect(studio(page).getByText('Creating quiz…')).toBeVisible();
  await studio(page).getByRole('button', { name: 'Stop' }).click();

  await expect(studio(page).getByText('Creating quiz…')).toBeHidden();
  await expect(studio(page).getByRole('alert')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Back to chat' })).toHaveCount(0);
  const [cancel] = (await callsTo(page, 'cancel_chat')) as Array<{ requestId: string }>;
  expect(cancel?.requestId).toMatch(/^studio-/);
  await expect(studio(page).getByText('Made in this notebook')).toHaveCount(0);
});

test('a notebook without sources cannot generate', async ({ page }) => {
  await openNotebook(page, { notebooks: { seed: [{ title: 'Calculus' }] } });
  await studio(page).getByRole('button', { name: /^Quiz/ }).click();
  const quiz = sheet(page, 'New quiz');
  await expect(quiz.getByText('Add sources first')).toBeVisible();
  await expect(quiz.getByRole('button', { name: 'Generate' })).toBeDisabled();
});

test('closing a sheet or the palette returns focus to what opened it', async ({ page }) => {
  await openNotebook(page);
  const tile = studio(page).getByRole('button', { name: /^Quiz/ });
  await tile.click();
  await expect(sheet(page, 'New quiz')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(sheet(page, 'New quiz')).toBeHidden();
  await expect(tile).toBeFocused();

  const composer = page.getByRole('textbox', { name: 'Ask about your sources' });
  await composer.focus();
  await page.keyboard.press('Control+k');
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toBeHidden();
  await expect(composer).toBeFocused();
});

test('in a narrow window Studio is reached through the Chat | Studio switch', async ({ page }) => {
  await page.setViewportSize({ width: 900, height: 700 });
  await openNotebook(page);
  await expect(studio(page)).toBeHidden();
  const panes = page.getByRole('radiogroup', { name: 'Chat or Studio' });
  await panes.getByRole('radio', { name: 'Studio' }).click();
  await expect(studio(page).getByRole('button', { name: /^Quiz/ })).toBeVisible();
  await generate(page, 'Quiz', 'New quiz');
  // The new item opens in place of the chat, and focus stays inside it.
  await expect(studio(page)).toBeHidden();
  await expect(
    page.locator('section[aria-labelledby="studio-item-title"]').locator(':focus'),
  ).toHaveCount(1);
  // The item's row is hidden behind the chat, so Back lands on the composer.
  await back(page);
  await expect(page.getByRole('textbox', { name: 'Ask about your sources' })).toBeFocused();
  // The switch toggles back and forth.
  await panes.getByRole('radio', { name: 'Studio' }).click();
  await expect(studio(page)).toBeVisible();
  await panes.getByRole('radio', { name: 'Chat' }).click();
  await expect(studio(page)).toBeHidden();
});

test('Back to chat puts focus on the item that was open', async ({ page }) => {
  await openNotebook(page);
  await generate(page, 'Quiz', 'New quiz');
  await back(page);
  await expect(studio(page).locator('[data-item-id]').first()).toBeFocused();
});

test('a palette opened with nothing focused closes cleanly', async ({ page }) => {
  await openNotebook(page);
  await page.evaluate('document.activeElement?.blur()');
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.keyboard.press('Control+k');
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toBeHidden();
  expect(errors).toEqual([]);
});
