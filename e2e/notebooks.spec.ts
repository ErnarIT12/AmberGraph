import { expect, test, type Page } from '@playwright/test';
import { callsTo, installFakeTauri, releaseModel, type FakeOptions } from './fakeTauri';
import { back, nav, toNotebooks } from './nav';

async function start(page: Page, options?: FakeOptions) {
  await installFakeTauri(page, options);
  await page.goto('/');
  await toNotebooks(page);
  await expect(page.getByRole('heading', { level: 1, name: 'Notebooks' })).toBeVisible();
}

test('the first notebook is created from the empty state', async ({ page }) => {
  await start(page, { seeded: true, notebooks: {} });
  await expect(
    page.getByRole('heading', { name: 'Study with a tutor that knows your materials' }),
  ).toBeVisible();
  await page.getByRole('main').getByRole('button', { name: 'New notebook' }).click();

  const sheet = page.getByRole('dialog', { name: 'New notebook' });
  const create = sheet.getByRole('button', { name: 'Create' });
  await expect(create).toBeDisabled();
  await sheet.getByLabel('Title').fill('Calculus');
  await sheet.getByLabel('Goal (optional)').fill('Pass the end-term');
  await sheet.getByLabel('Exam date (optional)').fill('2030-01-15');
  await create.click();

  await expect(sheet).toBeHidden();
  expect(await callsTo(page, 'create_notebook')).toEqual([{ title: 'Calculus' }]);
  expect(await callsTo(page, 'update_notebook')).toEqual([
    { id: 'nb-1', patch: { goal: 'Pass the end-term', exam_date: '2030-01-15' } },
  ]);
});

test('notebook cards show goal, exam countdown and source count', async ({ page }) => {
  await start(page, {
    seeded: true,
    notebooks: {
      seed: [
        { title: 'Calculus', goal: 'End-term exam', examDays: 12, sources: ['calc', 'lec'] },
        { title: 'Biology', sources: ['calc'] },
      ],
    },
  });
  const cards = page.getByRole('main').getByRole('listitem');
  await expect(cards).toHaveCount(3);
  await expect(cards.first()).toContainText('Calculus');
  await expect(cards.first()).toContainText('End-term exam');
  await expect(cards.first()).toContainText('Exam in 12 days');
  await expect(cards.first()).toContainText('2 sources');
  await expect(cards.nth(1)).toContainText('1 source');
  await expect(cards.nth(1)).not.toContainText('Exam');
});

test('the command palette creates a notebook from any screen', async ({ page }) => {
  await start(page, { notebooks: {} });
  await nav(page, 'Library').click();
  await page.keyboard.press('Control+k');
  await page.getByRole('option', { name: 'New notebook' }).click();
  const sheet = page.getByRole('dialog', { name: 'New notebook' });
  await expect(sheet).toBeVisible();
  await sheet.getByRole('button', { name: 'Cancel' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Notebooks' })).toBeVisible();
});

const CALC = { title: 'Calculus', sources: ['calc'] };

/** Opens the first notebook from the home grid. */
async function openNotebook(page: Page, options: FakeOptions) {
  await start(page, { seeded: true, ...options });
  await page.getByRole('main').getByRole('heading', { level: 2, name: 'Calculus' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Calculus' })).toBeVisible();
}

const composer = (page: Page) => page.getByRole('textbox', { name: 'Ask about your sources' });
const log = (page: Page) => page.getByRole('log', { name: 'Chat' });

test('sources are added from the library and from an import', async ({ page }) => {
  await openNotebook(page, { notebooks: { seed: [{ title: 'Calculus' }] } });
  await expect(page.getByText('No sources yet')).toBeVisible();

  await page.getByRole('button', { name: 'Add sources' }).click();
  const sheet = page.getByRole('dialog', { name: 'Add sources' });
  await sheet.getByRole('checkbox', { name: /Calculus notes/ }).check();
  await sheet.getByRole('checkbox', { name: /Лекция 2/ }).check();
  await sheet.getByRole('button', { name: 'Done' }).click();

  const pane = page.getByRole('region', { name: 'Sources' });
  await expect(pane.getByRole('button', { name: /^Calculus notes/ })).toBeVisible();
  await expect(pane.getByRole('button', { name: /^Лекция 2/ })).toBeVisible();
  expect(await callsTo(page, 'update_notebook')).toEqual([
    { id: 'nb-1', patch: { sources: ['calc', 'lec'] } },
  ]);

  await pane.getByRole('button', { name: 'Remove Лекция 2 from this notebook' }).click();
  await expect(pane.getByRole('button', { name: /^Лекция 2/ })).toHaveCount(0);
});

test('importing files in the sheet adds them to the library, checked', async ({ page }) => {
  await installFakeTauri(page, { notebooks: { seed: [{ title: 'Calculus' }] } });
  await page.goto('/');
  await toNotebooks(page);
  await page.getByRole('main').getByRole('heading', { level: 2, name: 'Calculus' }).click();
  await page.getByRole('button', { name: 'Add sources' }).click();
  const sheet = page.getByRole('dialog', { name: 'Add sources' });
  await expect(sheet.getByText('Your library is empty')).toBeVisible();

  await sheet.getByRole('button', { name: 'Import files…' }).click();
  await expect(sheet.getByRole('checkbox', { name: /Calculus notes/ })).toBeChecked();
  await expect(sheet.getByRole('checkbox', { name: /Лекция 2/ })).toBeChecked();
  await sheet.getByRole('button', { name: 'Done' }).click();
  expect(await callsTo(page, 'update_notebook')).toEqual([
    { id: 'nb-1', patch: { sources: ['calc', 'lec'] } },
  ]);
});

test('a link added in the sheet joins the library and the notebook, checked', async ({ page }) => {
  await installFakeTauri(page, { notebooks: { seed: [{ title: 'Calculus' }] } });
  await page.goto('/');
  await toNotebooks(page);
  await page.getByRole('main').getByRole('heading', { level: 2, name: 'Calculus' }).click();
  await page.getByRole('button', { name: 'Add sources' }).click();
  const sheet = page.getByRole('dialog', { name: 'Add sources' });

  await sheet.getByRole('textbox', { name: 'Web link' }).fill('https://example.com/article');
  await sheet.getByRole('button', { name: 'Add link', exact: true }).click();
  const row = sheet.getByRole('checkbox', { name: /Example article/ });
  await expect(row).toBeChecked();
  await expect(sheet.getByText('WEB', { exact: true })).toBeVisible();
  await sheet.getByRole('button', { name: 'Done' }).click();
  expect(await callsTo(page, 'update_notebook')).toEqual([
    { id: 'nb-1', patch: { sources: ['web-https-example-com-article'] } },
  ]);
});

test('pasted text added in the sheet joins the library and the notebook, checked', async ({
  page,
}) => {
  await installFakeTauri(page, { notebooks: { seed: [{ title: 'Calculus' }] } });
  await page.goto('/');
  await toNotebooks(page);
  await page.getByRole('main').getByRole('heading', { level: 2, name: 'Calculus' }).click();
  await page.getByRole('button', { name: 'Add sources' }).click();
  const sheet = page.getByRole('dialog', { name: 'Add sources' });

  await sheet.getByRole('button', { name: 'Paste text…' }).click();
  const paste = page.getByRole('dialog', { name: 'Paste text' });
  await paste.getByRole('textbox', { name: 'Title' }).fill('My notes');
  await paste.getByRole('textbox', { name: 'Text' }).fill('Limits first.');
  await paste.getByRole('button', { name: 'Import', exact: true }).click();
  await expect(paste).toBeHidden();
  const row = sheet.getByRole('checkbox', { name: /My notes/ });
  await expect(row).toBeChecked();
  await expect(sheet.getByText('TEXT', { exact: true })).toBeVisible();
  await sheet.getByRole('button', { name: 'Done' }).click();
  const updates = await callsTo(page, 'update_notebook');
  expect(updates).toHaveLength(1);
  expect(updates[0]).toMatchObject({
    id: 'nb-1',
    patch: { sources: [expect.stringMatching(/^text-/)] },
  });
});

test('a question streams an answer with citation chips that open the passage', async ({ page }) => {
  await openNotebook(page, { notebooks: { seed: [CALC] } });
  await expect(page.getByRole('heading', { name: 'What would you like to learn?' })).toBeVisible();
  await expect(
    page.getByText('Passages from your sources go to Anthropic · claude-sonnet-5-5'),
  ).toBeVisible();

  await composer(page).fill('What is a derivative?');
  await composer(page).press('Enter');
  await expect(composer(page)).toBeFocused();
  await expect(composer(page)).toHaveValue('');
  await expect(log(page)).toContainText('What is a derivative?');

  const answer = log(page).getByText('measures how fast a function changes');
  await expect(answer).toBeVisible();
  await expect(log(page)).toContainText('Can you say it in your own words?');
  await expect(log(page).locator('li')).toHaveCount(2);
  await expect(log(page).locator('strong')).toHaveText('derivative');
  const chip = log(page).getByRole('button', { name: 'Source 1: Calculus notes' });
  await expect(log(page).getByRole('button', { name: 'Source 2: Calculus notes' })).toBeVisible();

  await chip.hover();
  await expect(page.getByRole('tooltip')).toContainText(
    'The derivative measures how fast a function changes.',
  );

  await chip.click();
  await expect(page.getByRole('heading', { level: 1, name: 'Calculus notes' })).toBeVisible();
  await expect(page.locator('mark[data-citation]')).toHaveText(
    'The derivative measures how fast a function changes.',
  );
  const sent = await callsTo(page, 'tutor_send');
  expect(sent).toMatchObject([
    { notebookId: 'nb-1', chatId: null, message: 'What is a derivative?' },
  ]);

  // Coming back from the Library, the conversation is still there.
  await back(page).click();
  await expect(log(page)).toContainText('What is a derivative?');
});

test('Shift+Enter writes a new line instead of sending', async ({ page }) => {
  await openNotebook(page, { notebooks: { seed: [CALC] } });
  await composer(page).fill('one');
  await composer(page).press('Shift+Enter');
  await composer(page).type('two');
  await expect(composer(page)).toHaveValue('one\ntwo');
  expect(await callsTo(page, 'tutor_send')).toEqual([]);
});

test('a suggestion starts the conversation', async ({ page }) => {
  await openNotebook(page, { notebooks: { seed: [CALC] } });
  await page.getByRole('button', { name: 'Make a list of topics I need to know' }).click();
  await expect(log(page)).toContainText('Make a list of topics I need to know');
  await expect(log(page).getByRole('button', { name: 'Source 1: Calculus notes' })).toBeVisible();
});

test('chats can be switched, started anew and deleted', async ({ page }) => {
  const turns = (q: string, a: string) => [
    { role: 'user' as const, text: q },
    { role: 'tutor' as const, text: a },
  ];
  await openNotebook(page, {
    notebooks: {
      seed: [
        {
          ...CALC,
          chats: [
            { title: 'Limits', turns: turns('Old question', 'Old answer') },
            { title: 'Integrals', turns: turns('Newer question', 'Newer answer') },
          ],
        },
      ],
    },
  });
  // The newest chat opens first.
  await expect(log(page)).toContainText('Newer answer');
  const list = page.getByRole('combobox', { name: 'Chats' });
  await expect(list).toHaveValue('c0de0102');

  await list.selectOption({ label: 'Limits' });
  await expect(log(page)).toContainText('Old answer');
  await expect(log(page)).not.toContainText('Newer answer');

  await page.getByRole('button', { name: 'New chat' }).click();
  await expect(page.getByRole('heading', { name: 'What would you like to learn?' })).toBeVisible();
  await expect(composer(page)).toBeFocused();

  await list.selectOption({ label: 'Integrals' });
  await page.getByRole('button', { name: 'Delete chat' }).click();
  await expect(list.locator('option')).toHaveText(['New chat', 'Limits']);
  expect(await callsTo(page, 'delete_chat')).toEqual([{ notebookId: 'nb-1', chatId: 'c0de0102' }]);
});

test('Stop ends the reply and keeps what was said', async ({ page }) => {
  await openNotebook(page, { notebooks: { seed: [CALC], hold: true } });
  await composer(page).fill('Explain');
  await composer(page).press('Enter');

  const stop = page.getByRole('button', { name: 'Stop' });
  await expect(stop).toBeVisible();
  await expect(page.getByText('measures how fast a function changes')).toBeVisible();
  await stop.click();

  await expect(page.getByRole('button', { name: 'Send' })).toBeVisible();
  await expect(log(page)).toContainText('measures how fast a function changes');
  await expect(log(page)).not.toContainText('Can you say it');
  expect(await callsTo(page, 'cancel_chat')).toHaveLength(1);
});

test('stopping before the first word is quiet and sends nothing to the chat', async ({ page }) => {
  await openNotebook(page, { notebooks: { seed: [CALC], holdBefore: true } });
  await composer(page).fill('Explain');
  await composer(page).press('Enter');
  await page.getByRole('button', { name: 'Stop' }).click();
  await expect(page.getByRole('button', { name: 'Send' })).toBeVisible();
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(log(page)).toHaveCount(0);
  await expect(composer(page)).toHaveValue('Explain');
});

test('a refused question shows the reason and the model note leads to Settings', async ({
  page,
}) => {
  await openNotebook(page, { notebooks: { seed: [CALC], model: 'none', failWith: 'no_model' } });
  await composer(page).fill('Hello');
  await composer(page).press('Enter');
  await expect(page.getByRole('alert')).toHaveText('Choose a default model first.');
  await expect(log(page)).toHaveCount(0);
  await expect(composer(page)).toHaveValue('Hello');

  await page.getByRole('button', { name: 'Choose a model in Settings › AI models' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'AI models' })).toBeVisible();
});

test('a model on this device is announced as local', async ({ page }) => {
  await openNotebook(page, { notebooks: { seed: [CALC], model: 'local' } });
  await expect(page.getByText('Runs on this device')).toBeVisible();
});

test('the search model downloads, then indexes, then is on', async ({ page }) => {
  await openNotebook(page, { notebooks: { seed: [CALC], pauseModel: true } });
  const pane = page.getByRole('region', { name: 'Sources' });
  await expect(pane.getByRole('status')).toHaveText('Smart search: off');

  await pane.getByRole('button', { name: 'Download model (488 MB)' }).click();
  await expect(pane.getByText('Downloading model 25%')).toBeVisible();
  await expect(pane.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '25');
  await releaseModel(page);

  await expect(pane.getByText('Indexing 480/1,200')).toBeVisible();
  await releaseModel(page);
  await expect(pane.getByRole('status')).toHaveText('Smart search: on');
  expect(await callsTo(page, 'download_embedding_model')).toHaveLength(1);
  expect(await callsTo(page, 'index_embeddings')).toHaveLength(1);
});

test('a ready search model shows as on without any download', async ({ page }) => {
  await openNotebook(page, { notebooks: { seed: [CALC], modelReady: true } });
  await expect(page.getByRole('status').filter({ hasText: 'Smart search' })).toHaveText(
    'Smart search: on',
  );
  expect(await callsTo(page, 'download_embedding_model')).toEqual([]);
});

test('what the tutor learned is listed, hidden from the answer, and can be forgotten', async ({
  page,
}) => {
  await openNotebook(page, {
    notebooks: { seed: [{ ...CALC, preferences: ['likes examples first'] }] },
  });
  const toggle = page.getByRole('button', { name: /What the tutor knows about you/ });
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await toggle.click();
  await expect(page.getByText('likes examples first')).toBeVisible();

  await composer(page).fill('I prefer short sessions');
  await composer(page).press('Enter');
  await expect(log(page)).toContainText('Can you say it in your own words?');
  await expect(log(page)).not.toContainText('<preference>');
  await expect(log(page)).not.toContainText('prefers short sessions');
  await expect(page.getByText('prefers short sessions')).toBeVisible();

  await page.getByRole('button', { name: 'Forget: likes examples first' }).click();
  await expect(page.getByText('likes examples first')).toHaveCount(0);
  expect(await callsTo(page, 'update_notebook')).toEqual([
    { id: 'nb-1', patch: { preferences: ['prefers short sessions'] } },
  ]);
});

test('goal and exam date are edited in place', async ({ page }) => {
  await openNotebook(page, { notebooks: { seed: [{ ...CALC, goal: 'Pass', examDays: 3 }] } });
  await expect(page.getByText('Exam in 3 days')).toBeVisible();

  await page.getByRole('button', { name: 'Edit goal' }).click();
  const field = page.getByRole('textbox', { name: 'Edit goal' });
  await field.fill('Pass with distinction');
  await field.press('Enter');
  await expect(page.getByRole('button', { name: 'Edit goal' })).toContainText(
    'Pass with distinction',
  );

  await page.getByRole('button', { name: 'Edit goal' }).click();
  await page.getByRole('textbox', { name: 'Edit goal' }).fill('Dropped');
  await page.getByRole('textbox', { name: 'Edit goal' }).press('Escape');
  await expect(page.getByRole('button', { name: 'Edit goal' })).toContainText(
    'Pass with distinction',
  );

  await page.getByRole('button', { name: 'Remove exam date' }).click();
  await expect(page.getByRole('button', { name: 'Add exam date' })).toBeVisible();
  expect(await callsTo(page, 'update_notebook')).toEqual([
    { id: 'nb-1', patch: { goal: 'Pass with distinction' } },
    { id: 'nb-1', patch: { exam_date: null } },
  ]);
});

test('the Studio column offers five generators and Back returns to the notebooks', async ({
  page,
}) => {
  await openNotebook(page, { notebooks: { seed: [CALC] } });
  const studio = page.getByRole('region', { name: 'Studio' });
  for (const name of ['Quiz', 'Flashcards', 'Mind map', 'Study plan', 'Theory notes']) {
    await expect(studio.getByRole('button', { name: new RegExp(`^${name}`) })).toBeEnabled();
  }
  await page.getByRole('button', { name: 'All notebooks' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Notebooks' })).toBeVisible();
});

test('Go to Notebooks in the palette inside a notebook returns to the list', async ({ page }) => {
  await openNotebook(page, { notebooks: { seed: [CALC] } });
  await page.keyboard.press('Control+k');
  await page.getByRole('option', { name: 'Go to Notebooks' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Notebooks' })).toBeVisible();
});

test('Sources and Studio fold into slim rails and come back', async ({ page }) => {
  await openNotebook(page, { notebooks: { seed: [CALC] } });
  const sources = page.getByRole('region', { name: 'Sources' });
  const studio = page.getByRole('region', { name: 'Studio' });
  const chat = page.getByRole('region', { name: 'Chat' });
  await expect(sources).toBeVisible();
  const before = (await chat.boundingBox())!;

  await page.getByRole('button', { name: 'Collapse sources' }).click();
  await expect(sources).toHaveCount(0);
  await page.getByRole('button', { name: 'Collapse Studio' }).click();
  await expect(studio).toHaveCount(0);
  const wide = (await chat.boundingBox())!;
  expect(wide.width).toBeGreaterThan(before.width + 200);

  await page.getByRole('button', { name: 'Show sources' }).click();
  await page.getByRole('button', { name: 'Show Studio' }).click();
  await expect(sources.getByRole('checkbox', { name: /Calculus notes/ })).toBeVisible();
  await expect(studio.getByRole('button', { name: 'Quiz' })).toBeVisible();
});

test('Studio is a two-column tile grid: the ENT test across it, six generators and Review', async ({
  page,
}) => {
  await openNotebook(page, { notebooks: { seed: [CALC] } });
  const tiles = page.getByRole('region', { name: 'Studio' }).getByRole('list').first();
  await expect(tiles.getByRole('button')).toHaveCount(8);
  const names = await tiles.getByRole('button').allTextContents();
  expect(names).toEqual([
    'ENT test',
    'Quiz',
    'Flashcards',
    'Mind map',
    'Study plan',
    'Theory notes',
    'Notes',
    expect.stringMatching(/^Review \(\d+\)$/),
  ]);
  const wide = (await tiles.getByRole('button').nth(0).boundingBox())!;
  const first = (await tiles.getByRole('button').nth(1).boundingBox())!;
  const second = (await tiles.getByRole('button').nth(2).boundingBox())!;
  expect(second.y).toBeCloseTo(first.y, 0);
  expect(second.x).toBeGreaterThan(first.x + first.width - 1);
  expect(wide.width).toBeGreaterThan(first.width + second.width);
});

test('the top-bar search is gone inside a notebook; Graph and Settings are in its header', async ({
  page,
}) => {
  await openNotebook(page, { notebooks: { seed: [CALC] } });
  await expect(page.getByRole('searchbox', { name: 'Search notebooks' })).toHaveCount(0);
  await expect(page.getByRole('complementary')).toHaveCount(0);
  await nav(page, 'Graph').click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/memory graph|Graph/i);
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Calculus' })).toBeVisible();
});

test('Paste text… in the Sources panel opens the dialog and the text joins the notebook', async ({
  page,
}) => {
  await openNotebook(page, { notebooks: { seed: [{ title: 'Calculus' }] } });
  const sources = page.getByRole('region', { name: 'Sources' });
  await sources.getByRole('button', { name: 'Paste text…' }).click();
  const paste = page.getByRole('dialog', { name: 'Paste text' });
  await expect(paste).toBeVisible();
  await paste.getByRole('textbox', { name: 'Title' }).fill('My notes');
  await paste.getByRole('textbox', { name: 'Text' }).fill('Limits first.');
  await paste.getByRole('button', { name: 'Import', exact: true }).click();
  await expect(paste).toBeHidden();
  await expect(sources.getByRole('checkbox', { name: /My notes/ })).toBeChecked();
  const updates = await callsTo(page, 'update_notebook');
  expect(updates).toHaveLength(1);
  expect(updates[0]).toMatchObject({
    id: 'nb-1',
    patch: { sources: [expect.stringMatching(/^text-/)] },
  });
});
