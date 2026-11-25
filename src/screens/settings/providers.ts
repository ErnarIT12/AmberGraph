export interface Provider {
  id: 'local' | 'openai' | 'anthropic' | 'gemini' | 'openrouter' | 'yandex' | 'gigachat';
  /** Brand names are not translated. Local gets its name from the locale files. */
  name?: string;
  /** One or two letters shown in the monogram tile. */
  monogram: string;
}

export const PROVIDERS: readonly Provider[] = [
  { id: 'local', monogram: 'L' },
  { id: 'openai', name: 'OpenAI', monogram: 'O' },
  { id: 'anthropic', name: 'Anthropic', monogram: 'A' },
  { id: 'gemini', name: 'Google Gemini', monogram: 'G' },
  { id: 'openrouter', name: 'OpenRouter', monogram: 'OR' },
  { id: 'yandex', name: 'YandexGPT', monogram: 'Y' },
  { id: 'gigachat', name: 'GigaChat', monogram: 'GC' },
];
