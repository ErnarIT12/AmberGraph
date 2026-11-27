import { expect, test, type Page } from '@playwright/test';
import { callsTo, emitNative, installFakeTauri, type FakeOptions } from './fakeTauri';

const nav = (page: Page, name: string) =>
  page.getByRole('navigation', { name: 'Main navigation' }).getByRole('button', { name });

async function start(page: Page, options?: FakeOptions, url = '/') {
  await installFakeTauri(page, options);
  await page.goto(url);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
}

test('Import… lists the picked documents with kind and path', async ({ page }) => {
  await start(page);
  await nav(page, 'Library').click();
  await expect(
    page.getByRole('group', { name: /Drop documents, books, tables or code here/ }),
  ).toBeVisible();

  await page.getByRole('banner').getByRole('button', { name: 'Import…' }).click();
  const rows = page.getByRole('main').getByRole('listitem');
  await expect(rows).toHaveCount(2);
  await expect(rows.first()).toContainText('Calculus notes');
  await expect(rows.first()).toContainText('Sources/calc.md');
  await expect(rows.first()).toContainText('Markdown');
  await expect(rows.nth(1)).toContainText('Лекция 2');
  await expect(page.getByRole('status')).toContainText('2 imported');
  await expect(page.getByText('2 items', { exact: true })).toBeVisible();

  await page.getByRole('banner').getByRole('button', { name: 'Import…' }).click();
  await expect(page.getByRole('status')).toContainText('2 already in library');
});

test('dropping files imports the supported ones and reports failures', async ({ page }) => {
  await start(page);
  await nav(page, 'Library').click();
  const zone = page.getByRole('group', {
    name: /Drop documents, books, tables or code here/,
  });
  await expect(page.getByRole('main')).toBeVisible();

  await emitNative(page, 'tauri://drag-enter', {
    paths: ['/Users/demo/Course/calculus.md'],
    position: { x: 1, y: 1 },
  });
  await expect(zone).toHaveClass(/border-accent/);

  await emitNative(page, 'tauri://drag-drop', {
    paths: ['/Users/demo/Course/calculus.md', '/Users/demo/Course/scan.pdf', '/x/skip.zip'],
    position: { x: 1, y: 1 },
  });
  await expect(page.getByRole('status')).toContainText('1 imported · 1 failed');
  await expect(page.getByRole('status')).toContainText(
    '1 file skipped: this file type can’t be imported',
  );
  await page.getByText('Details').click();
  await expect(page.getByText('scan.pdf: No text found')).toBeVisible();
  const imports = await callsTo(page, 'import_files');
  expect(imports).toEqual([
    { paths: ['/Users/demo/Course/calculus.md', '/Users/demo/Course/scan.pdf'] },
  ]);
});

test('search shows highlighted snippets and a hit opens the reader at the citation', async ({
  page,
}) => {
  await start(page, { seeded: true });
  await nav(page, 'Library').click();
  const search = page.getByRole('searchbox', { name: 'Search library' });
  await page.keyboard.press('Control+f');
  await expect(search).toBeFocused();

  await search.fill('derivative');
  await expect(page.getByText('1 result', { exact: true })).toBeVisible();
  const hit = page.getByRole('main').getByRole('button', { name: /Calculus notes/ });
  await expect(hit.locator('mark')).toHaveText('derivative');
  await expect(page.getByRole('main').getByRole('listitem')).toHaveCount(1);

  await hit.click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Calculus notes');
  const article = page.getByRole('article');
  await expect(article).not.toContainText('kind: md');
  await expect(article.locator('mark')).toHaveText('derivative');
  await expect(article.locator('mark')).toBeInViewport();
  await expect(article).toHaveCSS('white-space', 'pre-wrap');

  await nav(page, 'Library').click();
  await expect(page.getByRole('article')).toHaveCount(0);
  await expect(page.getByRole('searchbox', { name: 'Search library' })).toHaveValue('derivative');
  await hit.click();
  await expect(page.getByRole('article')).toBeVisible();

  await page.keyboard.press('Control+k');
  await page.keyboard.type('library');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('article')).toHaveCount(0);
  await hit.click();

  await page.getByRole('button', { name: 'Back to Library' }).click();
  await expect(page.getByRole('searchbox', { name: 'Search library' })).toHaveValue('derivative');
  await expect(page.getByText('1 result', { exact: true })).toBeVisible();

  await page.getByRole('searchbox', { name: 'Search library' }).fill('нет такого');
  await expect(page.getByText('No results for “нет такого”')).toBeVisible();
});

test('the toolbar has one Commands button next to the library search', async ({ page }) => {
  await start(page, { seeded: true });
  await nav(page, 'Library').click();
  const header = page.getByRole('banner');
  await expect(header.getByRole('button', { name: 'Open command palette' })).toContainText(
    'Commands',
  );
  await expect(header.getByRole('searchbox')).toHaveCount(1);
});

test('opening a document without a search shows the plain note', async ({ page }) => {
  await start(page, { seeded: true });
  await nav(page, 'Library').click();
  await page.getByRole('button', { name: /Лекция 2/ }).click();
  await expect(page.getByRole('article')).toContainText('Лекция о производной');
  await expect(page.getByRole('article').locator('mark')).toHaveCount(0);
});

test('skipped notes show a banner with a disclosure of paths and reasons', async ({ page }) => {
  await start(page, {
    seeded: true,
    skipped: [
      { path: 'Inbox/broken.md', error: 'invalid_text' },
      { path: 'Inbox/huge.md', error: 'too_large' },
    ],
  });
  await nav(page, 'Library').click();
  const banner = page.getByText('2 files were skipped');
  await expect(banner).toBeVisible();
  await expect(page.getByText('Inbox/broken.md')).toBeHidden();
  await banner.click();
  await expect(page.getByText('Inbox/broken.md')).toBeVisible();
  await expect(page.getByText('The file isn’t valid UTF-8 text.')).toBeVisible();
  await expect(
    page.getByText(
      'The file, page or text is too large (files up to 50 MB, web pages up to 5 MB, pasted text up to 2 MB).',
    ),
  ).toBeVisible();
});

test('Today imports for real and links to the Library', async ({ page }) => {
  await start(page);
  await page.getByRole('main').getByRole('button', { name: 'Import…' }).click();
  await expect(page.getByRole('status')).toContainText('2 imported');
  await page.getByRole('button', { name: 'Open Library' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Library');
  await expect(page.getByRole('main').getByRole('listitem')).toHaveCount(2);
});

test('Settings shows the library folder and changes it', async ({ page }) => {
  await start(page);
  await page.keyboard.press('Control+,');
  await expect(page.getByText('Library folder')).toBeVisible();
  await expect(page.getByText('/Users/demo/Documents/Amber')).toBeVisible();

  await page.getByRole('button', { name: 'Change…' }).click();
  await expect(page.getByText('/Users/demo/Notes')).toBeVisible();
});

test('the library strings follow the language', async ({ page }) => {
  await start(page, { seeded: true, skipped: [{ path: 'a.md', error: 'io' }] });
  await nav(page, 'Settings').click();
  await page.getByRole('radio', { name: 'Русский' }).click();
  await expect(page.getByText('Папка библиотеки')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Изменить…' })).toBeVisible();

  await page.getByRole('radio', { name: 'Қазақша' }).click();
  await expect(page.getByText('Кітапхана қалтасы')).toBeVisible();

  await page
    .getByRole('navigation', { name: 'Негізгі навигация' })
    .getByRole('button', { name: 'Кітапхана' })
    .click();
  await expect(page.getByText('1 файл өткізілді')).toBeVisible();
  await expect(page.getByRole('searchbox', { name: 'Кітапханадан іздеу' })).toBeVisible();
});

test('in a plain browser Import… says it needs the desktop app', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await nav(page, 'Library').click();
  await page.getByRole('banner').getByRole('button', { name: 'Import…' }).click();
  await expect(page.getByRole('status')).toContainText('Import works in the desktop app');
  await page.keyboard.press('Control+,');
  await expect(page.getByRole('button', { name: 'Change…' })).toBeDisabled();
});

test('the Library still shows demo data with ?demo=1', async ({ page }) => {
  await page.goto('/?demo=1');
  await nav(page, 'Library').click();
  await expect(page.getByRole('table')).toBeVisible();
  await expect(page.getByRole('row')).toHaveCount(7);
});

test('a web link is validated, imported once and shown with the Web page kind', async ({
  page,
}) => {
  await start(page);
  await nav(page, 'Library').click();
  const zone = page.getByRole('group', { name: /Drop documents, books/ });
  const field = zone.getByRole('textbox', { name: 'Web link' });
  await expect(zone.getByText('Nothing else is sent')).toBeVisible();

  await field.fill('example.com/article');
  await zone.getByRole('button', { name: 'Add link' }).click();
  await expect(zone.getByRole('alert')).toContainText('starts with http:// or https://');
  expect(await callsTo(page, 'import_url')).toEqual([]);

  await field.fill('https://example.com/article');
  await field.press('Enter');
  await expect(page.getByRole('status')).toContainText('1 imported');
  const rows = page.getByRole('main').getByRole('listitem');
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText('Example article');
  await expect(rows.first()).toContainText('Web page');

  // With documents, the toolbar opens the same field.
  await page.getByRole('banner').getByRole('button', { name: 'Add link…' }).click();
  const second = page.getByRole('textbox', { name: 'Web link' });
  await expect(second).toBeFocused();
  await second.fill('https://example.com/article');
  await page.getByRole('button', { name: 'Add link', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('1 already in library');

  await second.fill('http://localhost:3000/private');
  await second.press('Enter');
  await expect(page.getByRole('status')).toContainText('1 failed');
  await page.getByText('Details').click();
  await expect(
    page.getByText('http://localhost:3000/private: This address can’t be used'),
  ).toBeVisible();
  expect(await callsTo(page, 'import_url')).toEqual([
    { url: 'https://example.com/article', lang: 'en' },
    { url: 'https://example.com/article', lang: 'en' },
    { url: 'http://localhost:3000/private', lang: 'en' },
  ]);
});

test('a YouTube link is imported, read with timestamp links, and a video without subtitles fails clearly', async ({
  page,
}) => {
  await start(page);
  await nav(page, 'Library').click();
  const field = page.getByRole('textbox', { name: 'Web link' });
  await field.fill('https://youtu.be/dQw4w9WgXcQ');
  await field.press('Enter');
  await expect(page.getByRole('status')).toContainText('1 imported');
  const row = page.getByRole('main').getByRole('button', { name: /Light and shadow/ });
  await expect(row).toContainText('YouTube video');
  expect(await callsTo(page, 'import_url')).toEqual([
    { url: 'https://youtu.be/dQw4w9WgXcQ', lang: 'en' },
  ]);

  await page.getByRole('banner').getByRole('button', { name: 'Add link…' }).click();
  const second = page.getByRole('textbox', { name: 'Web link' });
  await second.fill('https://www.youtube.com/watch?v=nosubtitle0');
  await second.press('Enter');
  await expect(page.getByRole('status')).toContainText('1 failed');
  await page.getByText('Details').click();
  await expect(page.getByText('no subtitles Amber can use')).toBeVisible();

  await row.click();
  const article = page.getByRole('article');
  await expect(article).toContainText('Sunlight reaches the leaves.');
  const link = article.getByRole('link', { name: 'Open on YouTube at 01:15' });
  await expect(link).toHaveAttribute('href', 'https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=75s');
  await link.click();
  await article.getByRole('link', { name: 'Open on YouTube at 1:02:03' }).click();
  expect(await callsTo(page, 'plugin:opener|open_url')).toEqual([
    { url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=75s' },
    { url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=3723s' },
  ]);
});

test('dropping Word and PowerPoint files imports them with their own kinds', async ({ page }) => {
  await start(page, { formats: true });
  await nav(page, 'Library').click();
  await expect(page.getByRole('main')).toBeVisible();

  await emitNative(page, 'tauri://drag-drop', {
    paths: ['/Users/demo/Course/lecture.docx', '/Users/demo/Course/deck.pptx'],
    position: { x: 1, y: 1 },
  });
  await expect(page.getByRole('status')).toContainText('2 imported');
  const rows = page.getByRole('main').getByRole('listitem');
  await expect(rows).toHaveCount(2);
  await expect(rows.filter({ hasText: 'Lecture 3' })).toContainText('Word document');
  await expect(rows.filter({ hasText: 'Cell biology' })).toContainText('PowerPoint presentation');
  expect(await callsTo(page, 'import_files')).toEqual([
    { paths: ['/Users/demo/Course/lecture.docx', '/Users/demo/Course/deck.pptx'] },
  ]);
});

test('Paste text saves a pasted source, and the same text is not added twice', async ({ page }) => {
  await start(page);
  await nav(page, 'Library').click();
  const zone = page.getByRole('group', { name: /Drop documents, books/ });
  await zone.getByRole('button', { name: 'Paste text…' }).click();
  const dialog = page.getByRole('dialog', { name: 'Paste text' });
  const importButton = dialog.getByRole('button', { name: 'Import', exact: true });
  await expect(importButton).toBeDisabled();

  await dialog.getByRole('textbox', { name: 'Title' }).fill('Lecture notes');
  await dialog.getByRole('textbox', { name: 'Text' }).fill('The derivative is a slope.');
  await expect(dialog.getByText('26 characters')).toBeVisible();
  await dialog.getByRole('textbox', { name: 'Text' }).press('Control+Enter');
  await expect(dialog).toBeHidden();
  await expect(page.getByRole('status')).toContainText('1 imported');
  const rows = page.getByRole('main').getByRole('listitem');
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText('Lecture notes');
  await expect(rows.first()).toContainText('Pasted text');

  await page.getByRole('banner').getByRole('button', { name: 'Paste text…' }).click();
  await page.getByRole('textbox', { name: 'Text' }).fill('The derivative is a slope.');
  await page.getByRole('button', { name: 'Import', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('1 already in library');
  expect(await callsTo(page, 'import_text')).toEqual([
    { title: 'Lecture notes', text: 'The derivative is a slope.' },
    { title: '', text: 'The derivative is a slope.' },
  ]);
});

test('the Paste text sheet closes with Esc and returns focus', async ({ page }) => {
  // The 2 MB limit is covered by the PasteTextDialog unit test; rendering megabytes in a
  // browser textarea is too slow for CI.
  await start(page);
  await nav(page, 'Library').click();
  const opener = page.getByRole('group', { name: /Drop documents, books/ }).getByRole('button', {
    name: 'Paste text…',
  });
  await opener.click();
  const dialog = page.getByRole('dialog', { name: 'Paste text' });
  await dialog.getByRole('textbox', { name: 'Text' }).fill('Draft that is not saved.');
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(opener).toBeFocused();
  expect(await callsTo(page, 'import_text')).toEqual([]);
});

test('dropping accepts the new formats and skips unsupported files', async ({ page }) => {
  await start(page);
  await nav(page, 'Library').click();
  await expect(page.getByRole('main')).toBeVisible();
  await emitNative(page, 'tauri://drag-drop', {
    paths: ['/x/book.epub', '/x/data.csv', '/x/script.py', '/x/setup.exe'],
    position: { x: 1, y: 1 },
  });
  await expect(page.getByRole('status')).toContainText('1 file skipped');
  expect(await callsTo(page, 'import_files')).toEqual([
    { paths: ['/x/book.epub', '/x/data.csv', '/x/script.py'] },
  ]);
});
