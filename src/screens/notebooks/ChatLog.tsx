import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import type { Notebook, Turn } from '@/lib/api/notebooks';
import { useNotebooksStore } from '@/store/notebooks';
import { Markdown } from './Markdown';
import { MessageActions } from './MessageActions';
import { stripPreferences } from './parseMarkdown';

function TurnView({
  turn,
  question,
  notebook,
  actions,
}: {
  turn: Turn;
  question: string;
  notebook: Notebook;
  actions: boolean;
}) {
  const { t } = useTranslation();
  if (turn.role === 'user') {
    return (
      <div className="ml-auto max-w-[80%] whitespace-pre-wrap break-words rounded-card bg-control px-3.5 py-2 text-chat text-fg">
        <span className="sr-only">{t('notebooks.chat.you')}: </span>
        {turn.text}
      </div>
    );
  }
  return (
    <div>
      <span className="sr-only">{t('notebooks.chat.tutor')}: </span>
      <Markdown text={stripPreferences(turn.text)} sources={turn.sources} />
      {actions && <MessageActions notebook={notebook} turn={turn} question={question} />}
    </div>
  );
}

/**
 * Finished turns sit in the live log, so a completed answer is announced once. The answer that
 * is still streaming lives outside it and is hidden from assistive tech until it is complete.
 */
export function ChatLog({ notebook }: { notebook: Notebook }) {
  const { t } = useTranslation();
  const turns = useNotebooksStore((s) => s.turns);
  const live = useNotebooksStore((s) => s.live);
  const sending = useNotebooksStore((s) => s.sending);
  const scroller = useRef<HTMLDivElement>(null);
  const stick = useRef(true);

  useEffect(() => {
    const el = scroller.current;
    if (el && stick.current) el.scrollTop = el.scrollHeight;
  }, [turns, live?.text]);

  return (
    <div
      ref={scroller}
      onScroll={(event) => {
        const el = event.currentTarget;
        stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
      }}
      className="min-h-0 flex-1 overflow-y-auto px-4 py-4"
    >
      <div
        role="log"
        aria-live="polite"
        aria-label={t('notebooks.chat.label')}
        className="flex flex-col gap-5"
      >
        {turns.map((turn, index) => (
          <TurnView
            key={index}
            turn={turn}
            question={turns[index - 1]?.role === 'user' ? turns[index - 1].text : ''}
            notebook={notebook}
            actions={!sending}
          />
        ))}
      </div>
      {live && (
        <div aria-hidden="true" className="mt-5">
          {live.text ? (
            <Markdown text={stripPreferences(live.text)} sources={live.sources} />
          ) : (
            <p className="text-callout text-fg-muted">{t('notebooks.chat.working')}…</p>
          )}
        </div>
      )}
      <p role="status" className="sr-only">
        {live ? t('notebooks.chat.working') : ''}
      </p>
    </div>
  );
}
