import { useEffect, useReducer, useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/Button';
import { Group, GroupFooter, GroupRow } from '@/components/ui/Group';
import { TextField } from '@/components/ui/TextField';
import { cancelChat, chatStream, toAiError } from '@/lib/api/ai';
import { useAiStore } from '@/store/ai';
import { TRY_IT_IDLE, tryItReducer } from './tryItReducer';

/** One prompt to the default model, streamed back, to verify a connection end to end. */
export function TryIt() {
  const { t } = useTranslation();
  const providers = useAiStore((s) => s.providers);
  const selection = useAiStore((s) => s.selection);
  const [prompt, setPrompt] = useState(() => t('settings.ai.tryIt.sample'));
  const [state, dispatch] = useReducer(tryItReducer, TRY_IT_IDLE);
  const requestId = useRef<string | null>(null);
  const stopRequested = useRef(false);
  const streaming = state.phase === 'streaming';
  const provider = providers.find((p) => p.id === selection?.provider);

  const stop = () => {
    stopRequested.current = true;
    if (requestId.current) void cancelChat(requestId.current).catch(() => undefined);
  };
  // Leaving the page ends the stream.
  useEffect(() => () => stop(), []);

  const send = (event: FormEvent) => {
    event.preventDefault();
    if (!prompt.trim() || streaming) return;
    requestId.current = null;
    stopRequested.current = false;
    dispatch({ type: 'start' });
    chatStream({ messages: [{ role: 'user', content: prompt }] }, (e) =>
      dispatch({ type: 'event', event: e }),
    ).then(
      (id) => {
        requestId.current = id;
        if (id && stopRequested.current) void cancelChat(id).catch(() => undefined);
      },
      (e: unknown) => dispatch({ type: 'fail', error: toAiError(e) }),
    );
  };

  const note =
    state.phase === 'error' && state.error
      ? { text: t(`settings.ai.error.${state.error}`), danger: true }
      : state.stopReason === 'refused'
        ? { text: t('settings.ai.tryIt.refused'), danger: false }
        : state.stopReason === 'cancelled'
          ? { text: t('settings.ai.tryIt.stopped'), danger: false }
          : state.stopReason === 'max_tokens'
            ? { text: t('settings.ai.tryIt.truncated'), danger: false }
            : null;

  return (
    <div>
      <form onSubmit={send}>
        <Group>
          <GroupRow>
            <TextField
              aria-label={t('settings.ai.tryIt.prompt')}
              value={prompt}
              disabled={streaming}
              autoComplete="off"
              onChange={(e) => setPrompt(e.target.value)}
            />
            {streaming ? (
              <Button onClick={stop}>{t('common.cancel')}</Button>
            ) : (
              <Button type="submit" variant="prominent" disabled={!selection || !prompt.trim()}>
                {t('settings.ai.tryIt.send')}
              </Button>
            )}
          </GroupRow>
          {(state.phase !== 'idle' || state.text) && (
            <GroupRow>
              <div className="min-w-0 flex-1 py-1">
                <p aria-live="polite" className="whitespace-pre-wrap text-body text-fg">
                  {state.text}
                </p>
                {note && (
                  <p
                    role={note.danger ? 'alert' : 'status'}
                    className={`text-callout ${note.danger ? 'text-danger' : 'text-fg-muted'}`}
                  >
                    {note.text}
                  </p>
                )}
              </div>
            </GroupRow>
          )}
        </Group>
      </form>
      <GroupFooter>
        {!selection
          ? t('settings.ai.tryIt.choose')
          : provider?.kind === 'local'
            ? t('settings.ai.tryIt.local')
            : t('settings.ai.tryIt.sendsTo', { name: provider?.name ?? selection.provider })}
      </GroupFooter>
    </div>
  );
}
