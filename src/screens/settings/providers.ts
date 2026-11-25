/** How a provider is shown. Data (key URL, base URL, status) comes from the backend. */
export interface ProviderDisplay {
  id: string;
  /** Brand names are not translated. */
  name: string;
  /** One or two letters shown in the monogram tile. */
  monogram: string;
  /** Has a `settings.ai.hint.<id>` note, shown while not connected and in the key sheet. */
  hint?: true;
}

export interface ProviderSection {
  key: 'leading' | 'more' | 'device';
  providers: readonly ProviderDisplay[];
}

export const SECTIONS: readonly ProviderSection[] = [
  {
    key: 'leading',
    providers: [
      { id: 'openai', name: 'OpenAI', monogram: 'O' },
      { id: 'anthropic', name: 'Anthropic', monogram: 'A' },
      { id: 'gemini', name: 'Google Gemini', monogram: 'G', hint: true },
    ],
  },
  {
    key: 'more',
    providers: [
      { id: 'xai', name: 'xAI Grok', monogram: 'X' },
      { id: 'deepseek', name: 'DeepSeek', monogram: 'D' },
      { id: 'openrouter', name: 'OpenRouter', monogram: 'OR' },
    ],
  },
  {
    key: 'device',
    providers: [
      { id: 'ollama', name: 'Ollama', monogram: 'Ol' },
      { id: 'lmstudio', name: 'LM Studio', monogram: 'LM' },
    ],
  },
];
