import { create } from 'zustand';
import {
  deleteApiKey,
  getDefaultModel,
  listModels,
  listProviders,
  setApiKey,
  setBaseUrl,
  setDefaultModel,
  testProvider,
  toAiError,
  type AiErrorCode,
  type ModelInfo,
  type ProviderInfo,
  type Selection,
} from '@/lib/api/ai';

export type Check =
  | { status: 'checking' }
  | { status: 'ok'; models: number }
  | { status: 'error'; error: AiErrorCode };

interface AiState {
  /** The first load has finished (immediately outside Tauri). */
  loaded: boolean;
  providers: ProviderInfo[];
  keychain: 'ok' | 'unavailable';
  models: Record<string, ModelInfo[]>;
  checks: Record<string, Check>;
  selection: Selection | null;
  loadError: AiErrorCode | null;
  load: () => Promise<void>;
  /** Stores the key, then tests it. A failed test keeps the key. Resolves with an error code. */
  saveKey: (id: string, key: string) => Promise<AiErrorCode | null>;
  removeKey: (id: string) => Promise<AiErrorCode | null>;
  /** Local providers: saves a changed address first, then lists the models. */
  checkProvider: (id: string, baseUrl?: string) => Promise<AiErrorCode | null>;
  chooseDefault: (provider: string, model: string) => Promise<AiErrorCode | null>;
}

/** A provider Amber can use right now: a stored key, or a local server that answered once. */
export const isConnected = (p: ProviderInfo): boolean => (p.key_required ? p.has_key : p.enabled);

const without = <T>(record: Record<string, T>, id: string): Record<string, T> =>
  Object.fromEntries(Object.entries(record).filter(([key]) => key !== id));

const initial = {
  loaded: false,
  providers: [] as ProviderInfo[],
  keychain: 'ok' as 'ok' | 'unavailable',
  models: {} as Record<string, ModelInfo[]>,
  checks: {} as Record<string, Check>,
  selection: null as Selection | null,
  loadError: null as AiErrorCode | null,
};

export const useAiStore = create<AiState>()((set, get) => {
  const setCheck = (id: string, check: Check) =>
    set((s) => ({ checks: { ...s.checks, [id]: check } }));

  /** Lists a provider's models and records the result as its status. */
  const refresh = async (id: string): Promise<AiErrorCode | null> => {
    setCheck(id, { status: 'checking' });
    try {
      const models = (await listModels(id)) ?? [];
      set((s) => ({ models: { ...s.models, [id]: models } }));
      setCheck(id, { status: 'ok', models: models.length });
      return null;
    } catch (e) {
      const error = toAiError(e);
      setCheck(id, { status: 'error', error });
      return error;
    }
  };

  const reloadProviders = async () => {
    const [providers, selection] = await Promise.all([listProviders(), getDefaultModel()]);
    set({
      providers: providers?.providers ?? [],
      keychain: providers?.keychain ?? 'ok',
      selection: selection ?? null,
    });
  };

  return {
    ...initial,
    load: async () => {
      try {
        await reloadProviders();
        set({ loaded: true, loadError: null });
      } catch (e) {
        set({ loaded: true, loadError: toAiError(e) });
        return;
      }
      await Promise.all(
        get()
          .providers.filter(isConnected)
          .map((p) => refresh(p.id)),
      );
    },
    saveKey: async (id, key) => {
      try {
        await setApiKey(id, key);
      } catch (e) {
        return toAiError(e);
      }
      await reloadProviders().catch(() => undefined);
      setCheck(id, { status: 'checking' });
      try {
        await testProvider(id);
      } catch (e) {
        const error = toAiError(e);
        setCheck(id, { status: 'error', error });
        return error;
      }
      return refresh(id);
    },
    removeKey: async (id) => {
      try {
        await deleteApiKey(id);
        await reloadProviders();
      } catch (e) {
        return toAiError(e);
      }
      set((s) => ({ models: without(s.models, id), checks: without(s.checks, id) }));
      return null;
    },
    checkProvider: async (id, baseUrl) => {
      const current = get().providers.find((p) => p.id === id);
      try {
        if (baseUrl !== undefined && baseUrl.trim() !== current?.base_url) {
          await setBaseUrl(id, baseUrl);
        }
        setCheck(id, { status: 'checking' });
        await testProvider(id);
      } catch (e) {
        const error = toAiError(e);
        setCheck(id, { status: 'error', error });
        await reloadProviders().catch(() => undefined);
        return error;
      }
      await reloadProviders().catch(() => undefined);
      return refresh(id);
    },
    chooseDefault: async (provider, model) => {
      try {
        await setDefaultModel(provider, model);
      } catch (e) {
        return toAiError(e);
      }
      set({ selection: { provider, model } });
      return null;
    },
  };
});
