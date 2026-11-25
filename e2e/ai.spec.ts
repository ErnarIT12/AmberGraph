import { expect, test, type Page } from '@playwright/test';
import { callsTo, installFakeTauri, type FakeOptions } from './fakeTauri';

const KEY = 'sk-test-0123456789abcdef';

const nav = (page: Page, name: string) =>
  page.getByRole('navigation', { name: 'Main navigation' }).getByRole('button', { name });

async function openAiModels(page: Page, ai: FakeOptions['ai'] = {}) {
  await installFakeTauri(page, { ai });
  await page.goto('/');
  await nav(page, 'Settings').click();
  await page.getByRole('button', { name: 'AI models' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('AI models');
}

const row = (page: Page, name: string) =>
  page.getByRole('listitem').filter({ has: page.getByText(name, { exact: true }) });

test('connect an OpenAI key, pick a default model, try it, remove the key', async ({ page }) => {
  await openAiModels(page);
  await expect(row(page, 'OpenAI')).toContainText('Not connected');

  await row(page, 'OpenAI')
    .getByRole('button', { name: /Add key/ })
    .click();
  const sheet = page.getByRole('dialog', { name: 'OpenAI API key' });
  const input = sheet.getByLabel('API key');
  await expect(input).toHaveAttribute('type', 'password');
  await expect(sheet.getByText('https://keys.example/openai')).toBeVisible();
  await input.fill(KEY);
  await sheet.getByRole('button', { name: 'Test & Save' }).click();
  await expect(sheet).toBeHidden();
  await expect(row(page, 'OpenAI')).toContainText('Connected · 2 models');

  // The key went to the backend once and nowhere else.
  expect(JSON.stringify(await callsTo(page, 'set_api_key'))).toContain(KEY);
  expect(await page.content()).not.toContain(KEY);
  const stored = await page.evaluate(() => JSON.stringify({ ...localStorage, ...sessionStorage }));
  expect(stored).not.toContain(KEY);

  await page.getByRole('combobox', { name: 'Default model' }).selectOption({ label: 'gpt-4o' });
  expect(await callsTo(page, 'set_default_model')).toEqual([
    { provider: 'openai', model: 'gpt-4o' },
  ]);

  await expect(page.getByText('This prompt is sent to OpenAI.')).toBeVisible();
  await page.getByRole('button', { name: 'Send' }).click();
  await expect(page.getByText('Hello from Amber.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Send' })).toBeEnabled();

  await nav(page, 'Settings').click();
  await page.getByRole('button', { name: 'Privacy' }).click();
  await expect(page.getByText('Sends excerpts to OpenAI')).toBeVisible();
  await page.getByRole('button', { name: 'AI models' }).click();

  await row(page, 'OpenAI')
    .getByRole('button', { name: /Change key/ })
    .click();
  await page.getByRole('dialog').getByRole('button', { name: 'Remove key' }).click();
  await expect(page.getByRole('dialog')).toBeHidden();
  await expect(row(page, 'OpenAI')).toContainText('Not connected');
  await expect(page.getByRole('combobox', { name: 'Default model' })).toBeDisabled();
});

test('the key sheet opens the provider page and Gemini mentions its free tier', async ({
  page,
}) => {
  await openAiModels(page);
  const hint = 'Free tier available — create a key in Google AI Studio';
  await expect(row(page, 'Google Gemini')).toContainText(hint);
  await row(page, 'Google Gemini')
    .getByRole('button', { name: /Add key/ })
    .click();
  const sheet = page.getByRole('dialog');
  await expect(sheet).toContainText(hint);
  await expect(sheet.getByText('https://keys.example/gemini')).toBeVisible();
  await sheet.getByRole('button', { name: 'Get an API key' }).click();
  expect(await callsTo(page, 'plugin:opener|open_url')).toEqual([
    { url: 'https://keys.example/gemini' },
  ]);
});

test('an unavailable keychain shows an inline warning', async ({ page }) => {
  await openAiModels(page, { keychainUnavailable: true });
  await expect(page.getByRole('alert')).toContainText('system keychain isn’t available');
});

test('a rejected key keeps the sheet open with a readable error', async ({ page }) => {
  await openAiModels(page, { failing: { anthropic: 'invalid_key' } });
  await row(page, 'Anthropic')
    .getByRole('button', { name: /Add key/ })
    .click();
  const sheet = page.getByRole('dialog');
  await sheet.getByLabel('API key').fill(KEY);
  await sheet.getByRole('button', { name: 'Test & Save' }).click();
  await expect(sheet.getByRole('alert')).toContainText('The provider rejected this key');
  await expect(sheet).toBeVisible();
  expect(await callsTo(page, 'delete_api_key')).toHaveLength(0);
});

test('Cancel stops a streaming answer', async ({ page }) => {
  await openAiModels(page, { connected: ['anthropic'], holdStream: true });
  await page
    .getByRole('combobox', { name: 'Default model' })
    .selectOption({ label: 'Claude Opus 5.5' });
  await page.getByRole('button', { name: 'Send' }).click();
  await expect(page.getByText('Hello')).toBeVisible();
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(page.getByText('Stopped.')).toBeVisible();
  expect(await callsTo(page, 'cancel_chat')).toHaveLength(1);
  await expect(page.getByRole('button', { name: 'Send' })).toBeEnabled();
});

test('a local server is checked with its address', async ({ page }) => {
  await openAiModels(page);
  const ollama = row(page, 'Ollama');
  await ollama.getByLabel('Ollama address').fill('http://localhost:9999/v1');
  await ollama.getByRole('button', { name: 'Check' }).click();
  await expect(ollama).toContainText('Connected · 1 model');
  expect(await callsTo(page, 'set_base_url')).toEqual([
    { provider: 'ollama', baseUrl: 'http://localhost:9999/v1' },
  ]);
});
