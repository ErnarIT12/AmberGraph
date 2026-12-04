import { expect, test, type Page } from '@playwright/test';
import { callsTo, installFakeTauri, type FakeOptions } from './fakeTauri';
import { back } from './nav';

const heading = (page: Page, name: string | RegExp) => page.getByRole('heading', { name });
const answerBox = (page: Page) => page.getByRole('textbox', { name: 'Your explanation' });

const CALC = { title: 'Calculus', sources: ['calc'], goal: 'End-term' };
const review = (page: Page) => page.getByRole('region', { name: 'Review' });
const studio = (page: Page) => page.getByRole('region', { name: 'Studio' });

/** Opens the Calculus notebook; its Studio has the Review tile. */
async function openNotebook(page: Page, session: NonNullable<FakeOptions['session']> = {}) {
  // The notebook commands pick the default model too; keep the session's choice.
  const model = session.local ? 'local' : session.noModel ? 'none' : undefined;
  await installFakeTauri(page, { seeded: true, session, notebooks: { seed: [CALC], model } });
  await page.goto('/');
  await page.getByRole('main').getByRole('heading', { level: 2, name: 'Calculus' }).click();
  await expect(studio(page).getByRole('button', { name: 'Review (2)' })).toBeEnabled();
}

async function openReview(page: Page, session?: NonNullable<FakeOptions['session']>) {
  await openNotebook(page, session);
  await studio(page).getByRole('button', { name: 'Review (2)' }).click();
  await expect(page.getByRole('button', { name: 'Start session' })).toBeVisible();
}

async function startSession(page: Page, session?: NonNullable<FakeOptions['session']>) {
  await openReview(page, session);
  await page.getByRole('button', { name: 'Start session' }).click();
  await expect(page.getByText('Concept 1 of 3')).toBeVisible();
}

/** Types an answer and checks it with the keyboard shortcut. */
async function check(page: Page, answer: string) {
  await answerBox(page).fill(answer);
  await answerBox(page).press('Control+Enter');
}

/** Goes from the reveal to Retain, answering the connect question if the concept has one. */
async function toRetain(page: Page, connect: boolean) {
  await page.getByRole('button', { name: 'Continue' }).click();
  if (connect) {
    await expect(heading(page, /^Which of these/)).toBeFocused();
    await review(page).locator('ul li button').first().click();
    await page.getByRole('button', { name: 'Continue' }).click();
  }
  await expect(heading(page, 'How well did you know it?')).toBeVisible();
}

test("the Review tile counts the notebook's due concepts; the start screen says who checks", async ({
  page,
}) => {
  await openReview(page);
  await expect(page.getByText('2 to review · 1 new')).toBeVisible();
  await expect(
    page.getByText('Cards and your answers go to Anthropic · claude-sonnet-5-5 for checking'),
  ).toBeVisible();
  // Nothing of the old top-level destinations is left.
  await expect(page.getByRole('navigation', { name: 'Main navigation' })).toHaveCount(0);
});

test('the Review tile ignores concepts of sources switched off, and a notebook without any', async ({
  page,
}) => {
  await installFakeTauri(page, {
    seeded: true,
    session: {},
    notebooks: { seed: [{ ...CALC, excluded: ['calc'] }, { title: 'Empty' }] },
  });
  await page.goto('/');
  await page.getByRole('main').getByRole('heading', { level: 2, name: 'Calculus' }).click();
  await expect(studio(page).getByRole('button', { name: 'Review (0)' })).toBeDisabled();
  await page.getByRole('button', { name: 'All notebooks' }).click();
  await page.getByRole('main').getByRole('heading', { level: 2, name: 'Empty' }).click();
  await expect(studio(page).getByRole('button', { name: 'Review (0)' })).toBeDisabled();
});

test('digits typed in the command palette on Retain do not rate', async ({ page }) => {
  await startSession(page);
  await check(page, 'rate of change');
  await toRetain(page, true);
  await page.keyboard.press('Control+k');
  const palette = page.getByRole('dialog', { name: 'Command palette' });
  await expect(palette).toBeVisible();
  await palette.getByRole('combobox').fill('3');
  await page.keyboard.press('3');
  await expect(palette.getByRole('combobox')).toHaveValue('33');
  expect(await callsTo(page, 'record_review')).toHaveLength(0);
  await page.keyboard.press('Escape');
  await expect(heading(page, 'How well did you know it?')).toBeVisible();
  await expect(page.getByText('Concept 1 of 3')).toBeVisible();
});

test('the start screen says nothing leaves the device for a local model', async ({ page }) => {
  await openReview(page, { local: true });
  await expect(page.getByText('The model runs on this device')).toBeVisible();
});

test('a correct first answer goes to the source, then Retain suggests Good', async ({ page }) => {
  await startSession(page);
  await expect(heading(page, 'Derivative')).toBeFocused();
  await expect(page.getByText('Explain it in your own words.')).toBeVisible();
  await check(page, 'It is the rate of change');
  await expect(heading(page, 'Check against your source')).toBeFocused();
  await expect(page.getByText('Correct', { exact: true })).toBeVisible();
  await expect(page.getByText('This matches your notes.').first()).toBeVisible();
  await expect(
    page.getByText('The derivative measures how fast a function changes.'),
  ).toBeVisible();
  await expect(page.getByText('Calculus notes').first()).toBeVisible();

  await toRetain(page, true);
  await expect(page.getByText('Suggested: Good')).toBeVisible();
  await expect(page.getByText('You got it on the first try')).toBeVisible();
  await expect(page.getByRole('button', { name: /^Good/ })).toBeFocused();
  await expect(page.getByRole('button', { name: /^Again.*in 10 min$/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Good.*in 3 days$/ })).toBeVisible();

  await page.keyboard.press('3');
  await expect(page.getByText('Concept 2 of 3')).toBeVisible();
  await expect(heading(page, 'Tangent line')).toBeFocused();
  const [review] = await callsTo(page, 'record_review');
  expect(review).toMatchObject({ cardId: 's-deriv', rating: 'good' });
  expect((review as { reviewId: string }).reviewId).toMatch(/^[0-9a-f-]{36}$/);
  await expect(studio(page).getByRole('button', { name: 'Review (1)' })).toBeVisible();
});

test('a partial answer shows a hint above the text area; a retry suggests Hard', async ({
  page,
}) => {
  await startSession(page);
  await check(page, 'half of it');
  await expect(heading(page, 'Derivative')).toBeFocused();
  await expect(page.getByText('Partly there', { exact: true })).toBeVisible();
  await expect(page.getByText('the tangent line')).toBeVisible();
  await expect(
    page.getByText('What does the slope at one point look like on the graph?'),
  ).toBeVisible();

  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByText('Attempt 2 of 3')).toBeVisible();
  const hint = page.getByText('What does the slope at one point look like on the graph?');
  await expect(hint).toBeVisible();
  const hintBox = (await hint.boundingBox())!;
  const fieldBox = (await answerBox(page).boundingBox())!;
  expect(hintBox.y).toBeLessThan(fieldBox.y);

  await check(page, 'the slope of the tangent line at a point');
  await expect(heading(page, 'Check against your source')).toBeVisible();
  expect(await callsTo(page, 'check_explanation')).toMatchObject([
    { conceptId: 's-deriv', hints: [] },
    { conceptId: 's-deriv', hints: ['What does the slope at one point look like on the graph?'] },
  ]);
  await toRetain(page, true);
  await expect(page.getByText('Suggested: Hard')).toBeVisible();
  await expect(page.getByText('You needed a hint')).toBeVisible();
  await expect(page.getByRole('button', { name: /^Hard/ })).toBeFocused();
});

test('"I don\'t know" shows the source, asks for one more attempt and suggests Again', async ({
  page,
}) => {
  await startSession(page);
  await page.getByRole('button', { name: 'I don’t know' }).click();
  await expect(heading(page, 'Check against your source')).toBeFocused();
  await expect(page.getByText('Now say it in your own words')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Continue' })).toHaveCount(0);
  await answerBox(page).fill('how fast something changes');
  await page.getByRole('button', { name: /^Check/ }).click();
  await expect(page.getByText('Correct', { exact: true })).toBeVisible();
  await toRetain(page, true);
  await expect(page.getByText('Suggested: Again')).toBeVisible();
  await page.keyboard.press('1');
  await expect(page.getByText('Concept 2 of 3')).toBeVisible();
  expect((await callsTo(page, 'record_review'))[0]).toMatchObject({ rating: 'again' });
});

test('"I don\'t know" can skip the say-it attempt and still suggests Again', async ({ page }) => {
  await startSession(page);
  await expect(page.getByText('Not sure? You’ll see your source.')).toBeVisible();
  await page.getByRole('button', { name: 'I don’t know' }).click();
  await page.getByRole('button', { name: 'Skip' }).click();
  await expect(heading(page, /^Which of these/)).toBeFocused();
  await review(page).locator('ul li button').first().click();
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByText('Suggested: Again')).toBeVisible();
  expect(await callsTo(page, 'check_explanation')).toHaveLength(0);
});

test('the third attempt leaves only the source', async ({ page }) => {
  await startSession(page);
  for (let attempt = 1; attempt <= 3; attempt++) {
    await check(page, `wrong ${attempt}`);
    await expect(page.getByText('Not quite', { exact: true })).toBeVisible();
    if (attempt < 3) await page.getByRole('button', { name: 'Try again' }).click();
  }
  await expect(page.getByRole('button', { name: 'Try again' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Show the source' }).click();
  await toRetain(page, true);
  await expect(page.getByText('Suggested: Again')).toBeVisible();
});

test('without a model the session is a self-check with no suggestion', async ({ page }) => {
  await startSession(page, { noModel: true });
  await expect(page.getByRole('button', { name: /^Check/ })).toHaveCount(0);
  const compare = page.getByRole('button', { name: 'Compare with the source' });
  await expect(compare).toBeDisabled();
  await answerBox(page).fill('my own words');
  await compare.click();
  await expect(heading(page, 'Check against your source')).toBeVisible();
  await expect(page.getByText('my own words')).toBeVisible();
  await toRetain(page, true);
  await expect(page.getByText(/^Suggested/)).toHaveCount(0);
  await expect(page.getByText('Rate yourself')).toBeVisible();
  await expect(page.getByRole('button', { name: /^Good/ })).toBeFocused();
  expect(await callsTo(page, 'check_explanation')).toHaveLength(0);
});

test('the start screen names self-check when no model is set', async ({ page }) => {
  await openReview(page, { noModel: true });
  await expect(page.getByText('Self-check: no AI model set')).toBeVisible();
});

test('an AI error falls back to self-check with a one-line notice', async ({ page }) => {
  await startSession(page);
  await check(page, 'boom');
  await expect(
    page.getByText('Couldn’t check your answer. Compare it with the source instead.'),
  ).toBeVisible();
  await expect(answerBox(page)).toHaveValue('boom');
  await expect(answerBox(page)).toBeFocused();
  await page.getByRole('button', { name: 'Compare with the source' }).click();
  await expect(heading(page, 'Check against your source')).toBeVisible();
});

test('the connect question marks the answer with text and an icon', async ({ page }) => {
  await startSession(page);
  await check(page, 'rate of change');
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(heading(page, 'Which of these does Derivative build on?')).toBeFocused();
  const options = review(page).locator('ul li');
  await expect(options).toHaveCount(4);
  const wrong = options.filter({ hasNotText: /^Limit$/ }).first();
  await wrong.getByRole('button').click();
  await expect(page.getByText('Not this one')).toBeVisible();
  await expect(page.getByText('Correct answer')).toBeVisible();
  await expect(page.getByText('Not quite. The answer is Limit.')).toBeVisible();
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(heading(page, 'How well did you know it?')).toBeVisible();
});

test('Open in Library leads to the cited passage', async ({ page }) => {
  await startSession(page);
  await check(page, 'rate of change');
  await page.getByRole('button', { name: 'Open in Library: Calculus notes' }).click();
  await expect(heading(page, 'Calculus notes')).toBeVisible();
  await expect(page.locator('mark')).toContainText('The derivative measures how fast');
  await back(page).click();
  await expect(heading(page, 'Check against your source')).toBeVisible();
});

test('a failed rating can be retried and counts once', async ({ page }) => {
  await startSession(page, { failRecordOnce: true });
  await check(page, 'rate of change');
  await toRetain(page, true);
  await page.keyboard.press('3');
  await expect(page.getByRole('alert')).toHaveText(
    'Couldn’t save “Good”. Try that rating again, or end the session.',
  );
  await expect(page.getByRole('button', { name: /^Easy/ })).toBeDisabled();
  await expect(page.getByRole('button', { name: /^Good/ })).toBeEnabled();
  await page.keyboard.press('4');
  expect(await callsTo(page, 'record_review')).toHaveLength(1);
  await page.keyboard.press('3');
  await expect(page.getByText('Concept 2 of 3')).toBeVisible();
  const reviews = (await callsTo(page, 'record_review')) as Array<{ reviewId: string }>;
  expect(reviews).toHaveLength(2);
  expect(reviews[0].reviewId).toBe(reviews[1].reviewId);
});

test('the summary names what was unlocked; Continue runs the next session', async ({ page }) => {
  await startSession(page);
  // Derivative: Good (unlocks Integral and Chain rule). Tangent line: Again. Vectors: Good.
  await check(page, 'rate of change');
  await toRetain(page, true);
  await page.keyboard.press('3');
  await check(page, 'wrong');
  await page.getByRole('button', { name: 'Show the source' }).click();
  await toRetain(page, true);
  await page.keyboard.press('1');
  await check(page, 'a vector');
  await toRetain(page, false);
  await page.keyboard.press('3');

  await expect(heading(page, 'Session finished')).toBeFocused();
  await expect(page.getByText('3 concepts reviewed')).toBeVisible();
  await expect(page.getByText('1 new concept learned')).toBeVisible();
  await expect(page.getByText('Unlocked: Chain rule and Integral')).toBeVisible();
  const weakest = page.getByRole('region', { name: 'Weakest this session' });
  await expect(weakest.getByRole('listitem')).toHaveCount(1);
  await expect(weakest).toContainText('Tangent line');
  await expect(weakest).toContainText('Again');

  await page.getByRole('button', { name: 'Start another session' }).click();
  await expect(page.getByText('Concept 1 of 2')).toBeVisible();
  for (let i = 0; i < 2; i++) {
    await check(page, 'correct');
    await toRetain(page, true);
    await page.keyboard.press('4');
  }
  await expect(heading(page, 'Session finished')).toBeVisible();
  await expect(page.getByText(/^All caught up\. Next review/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Start another session' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(review(page)).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'Chat' })).toBeVisible();
});

test('End session returns to the start screen; Back to notebook returns to the chat', async ({
  page,
}) => {
  await openReview(page);
  await expect(page.getByText('2 to review · 1 new')).toBeVisible();
  await page.getByRole('button', { name: 'Start session' }).click();
  await expect(page.getByText('Concept 1 of 3')).toBeVisible();
  await page.getByRole('button', { name: 'End session' }).click();
  await expect(page.getByRole('button', { name: 'Start session' })).toBeVisible();
  await page.getByRole('button', { name: 'Back to notebook' }).click();
  await expect(review(page)).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'Chat' })).toBeVisible();
  await expect(studio(page).getByRole('button', { name: 'Review (2)' })).toBeEnabled();
});

test('leaving the notebook ends the session', async ({ page }) => {
  await startSession(page);
  await page.getByRole('button', { name: 'All notebooks' }).click();
  await page.getByRole('main').getByRole('heading', { level: 2, name: 'Calculus' }).click();
  await expect(review(page)).toHaveCount(0);
});
