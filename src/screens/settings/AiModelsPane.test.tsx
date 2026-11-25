import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import '@/i18n';
import i18n from '@/i18n';
import { fakeAiBackend } from '@/test/aiBackend';
import { resetTauri } from '@/test/tauri';
import { useAiStore } from '@/store/ai';
import { AiModelsPane } from './AiModelsPane';
import { PrivacyPane } from './PrivacyPane';

const initial = useAiStore.getState();
const KEY = 'sk-test-0123456789abcdef';

beforeEach(async () => {
  useAiStore.setState(initial, true);
  await i18n.changeLanguage('en');
});
afterEach(() => {
  resetTauri();
  localStorage.clear();
  sessionStorage.clear();
});

const findRow = async (name: string) =>
  (await screen.findByText(name, { selector: 'p' })).closest('li') as HTMLElement;
const row = (name: string) =>
  screen.getByText(name, { selector: 'p' }).closest('li') as HTMLElement;

describe('AI models pane', () => {
  it('connects a provider through the key sheet without leaving the key behind', async () => {
    const backend = fakeAiBackend();
    render(<AiModelsPane />);
    await waitFor(() => expect(within(row('OpenAI')).getByText('Not connected')).toBeVisible());

    fireEvent.click(screen.getByRole('button', { name: 'Add key… OpenAI' }));
    const sheet = await screen.findByRole('dialog', { name: 'OpenAI API key' });
    const input = within(sheet).getByLabelText('API key');
    expect(input).toHaveAttribute('type', 'password');
    expect(input).toHaveAttribute('autocomplete', 'off');
    expect(input).toHaveAttribute('spellcheck', 'false');
    expect(within(sheet).getByText('https://keys.example/openai')).toBeVisible();
    expect(within(sheet).getByRole('button', { name: 'Test & Save' })).toBeDisabled();

    fireEvent.change(input, { target: { value: KEY } });
    fireEvent.click(within(sheet).getByRole('button', { name: 'Test & Save' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await waitFor(() =>
      expect(within(row('OpenAI')).getByText('Connected · 2 models')).toBeVisible(),
    );
    expect(within(row('OpenAI')).getByRole('button', { name: 'Change key… OpenAI' })).toBeVisible();
    expect(document.body.innerHTML).not.toContain(KEY);
    expect(JSON.stringify({ ...localStorage, ...sessionStorage })).not.toContain(KEY);
    expect(
      backend.calls.filter((c) => JSON.stringify(c.args ?? {}).includes(KEY)).map((c) => c.cmd),
    ).toEqual(['set_api_key']);
  });

  it('opens the key page from the sheet and still shows the URL', async () => {
    const backend = fakeAiBackend();
    render(<AiModelsPane />);
    fireEvent.click(await screen.findByRole('button', { name: 'Add key… Anthropic' }));
    const sheet = await screen.findByRole('dialog');
    expect(within(sheet).getByText('https://keys.example/anthropic')).toBeVisible();
    expect(within(sheet).queryByRole('button', { name: 'Copy' })).not.toBeInTheDocument();
    fireEvent.click(within(sheet).getByRole('button', { name: 'Get an API key' }));
    await waitFor(() =>
      expect(backend.callsTo('plugin:opener|open_url')[0]?.args).toMatchObject({
        url: 'https://keys.example/anthropic',
      }),
    );
  });

  it('mentions the Gemini free tier while it is not connected, in the row and the sheet', async () => {
    fakeAiBackend();
    render(<AiModelsPane />);
    const hint = 'Free tier available — create a key in Google AI Studio';
    expect(await within(await findRow('Google Gemini')).findByText(hint)).toBeVisible();
    expect(within(row('OpenAI')).queryByText(hint)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Add key… Google Gemini' }));
    expect(await within(await screen.findByRole('dialog')).findByText(hint)).toBeVisible();
  });

  it('warns when the system keychain is unavailable', async () => {
    fakeAiBackend({ keychainUnavailable: true });
    render(<AiModelsPane />);
    expect(await screen.findByRole('alert')).toHaveTextContent(
      /system keychain isn’t available.*GNOME Keyring or KWallet/,
    );
  });

  it('keeps the sheet open with a localized error when the key is rejected', async () => {
    const backend = fakeAiBackend({ failing: { anthropic: 'invalid_key' } });
    render(<AiModelsPane />);
    fireEvent.click(await screen.findByRole('button', { name: 'Add key… Anthropic' }));
    const sheet = await screen.findByRole('dialog');
    fireEvent.change(within(sheet).getByLabelText('API key'), { target: { value: KEY } });
    fireEvent.click(within(sheet).getByRole('button', { name: 'Test & Save' }));
    expect(await within(sheet).findByRole('alert')).toHaveTextContent(
      'The provider rejected this key. Check it and try again.',
    );
    expect(screen.getByRole('dialog')).toBeVisible();
    expect(backend.callsTo('delete_api_key')).toHaveLength(0);
  });

  it('removes a stored key from the sheet', async () => {
    const backend = fakeAiBackend({ connected: ['openai'] });
    render(<AiModelsPane />);
    fireEvent.click(await screen.findByRole('button', { name: 'Change key… OpenAI' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Remove key' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(backend.callsTo('delete_api_key')).toHaveLength(1);
    await waitFor(() => expect(within(row('OpenAI')).getByText('Not connected')).toBeVisible());
  });

  it('picks the default model from connected providers, recommended first', async () => {
    const backend = fakeAiBackend({ connected: ['anthropic', 'openai'] });
    render(<AiModelsPane />);
    const select = await screen.findByRole('combobox', { name: 'Default model' });
    await waitFor(() => expect(within(select).getAllByRole('option').length).toBeGreaterThan(1));
    const options = within(select)
      .getAllByRole('option')
      .map((o) => o.textContent);
    expect(options.indexOf('Claude Opus 5.5')).toBeLessThan(options.indexOf('Claude Sonnet 5.5'));
    fireEvent.change(select, { target: { value: 'anthropic:claude-opus-5-5' } });
    await waitFor(() =>
      expect(backend.callsTo('set_default_model')[0]?.args).toEqual({
        provider: 'anthropic',
        model: 'claude-opus-5-5',
      }),
    );
  });

  it('checks a local server with its edited address', async () => {
    const backend = fakeAiBackend();
    render(<AiModelsPane />);
    const field = await screen.findByLabelText('Ollama address');
    fireEvent.change(field, { target: { value: 'http://localhost:9999/v1' } });
    fireEvent.click(within(row('Ollama')).getByRole('button', { name: 'Check' }));
    await waitFor(() =>
      expect(within(row('Ollama')).getByText('Connected · 1 model')).toBeVisible(),
    );
    expect(backend.callsTo('set_base_url')[0]?.args).toMatchObject({
      baseUrl: 'http://localhost:9999/v1',
    });
  });

  it('Try it streams the answer and shows a refusal note', async () => {
    fakeAiBackend({
      connected: ['anthropic'],
      selection: { provider: 'anthropic', model: 'claude-opus-5-5' },
      chat: [
        { type: 'delta', text: 'Сәлем' },
        { type: 'delta', text: ', мир!' },
        { type: 'done', usage: null, stop_reason: 'refused' },
      ],
    });
    render(<AiModelsPane />);
    const send = await screen.findByRole('button', { name: 'Send' });
    await waitFor(() => expect(send).toBeEnabled());
    await act(async () => fireEvent.click(send));
    expect(await screen.findByText('Сәлем, мир!')).toBeVisible();
    expect(screen.getByText('The provider declined to answer this prompt.')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Send' })).toBeEnabled();
  });

  it('tells where the prompt goes', async () => {
    fakeAiBackend({ connected: ['openai'], selection: { provider: 'openai', model: 'gpt-4o' } });
    render(<AiModelsPane />);
    useAiStore.setState({ selection: { provider: 'openai', model: 'gpt-4o' } });
    expect(await screen.findByText(/This prompt is sent to openai/)).toBeVisible();
  });
});

describe('Privacy pane', () => {
  it('names the cloud provider when it is the default', async () => {
    fakeAiBackend({
      connected: ['openai'],
      selection: { provider: 'openai', model: 'gpt-4o' },
    });
    render(<PrivacyPane />);
    expect(await screen.findByText('Sends excerpts to openai')).toBeVisible();
  });

  it('stays local-only for a local default or none', async () => {
    fakeAiBackend({
      connected: ['ollama'],
      selection: { provider: 'ollama', model: 'llama3.2:3b' },
    });
    render(<PrivacyPane />);
    expect(await screen.findByText(/runs on this device/)).toBeVisible();
    expect(screen.getByText('Local only')).toBeVisible();
  });
});
