import { Plus, Trash2 } from 'lucide-react';
import { useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/Button';
import { IconButton } from '@/components/ui/IconButton';
import { Select } from '@/components/ui/Select';
import type { Notebook } from '@/lib/api/notebooks';
import { useNotebooksStore } from '@/store/notebooks';
import { ChatLog } from './ChatLog';
import { noneSelected } from './selection';
import { Composer, type ComposerHandle } from './Composer';

const SUGGESTIONS = ['exam', 'topics', 'hardest'] as const;

/** First run of a chat: three things worth asking. */
function Suggestions({ notebook, onPick }: { notebook: Notebook; onPick: (text: string) => void }) {
  const { t } = useTranslation();
  return (
    <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-4 overflow-y-auto px-6 py-6">
      <h2 className="text-title2 text-fg">{t('notebooks.chat.empty.title')}</h2>
      <ul className="flex w-full max-w-md flex-col gap-2">
        {SUGGESTIONS.map((id) => (
          <li key={id}>
            <Button
              className="h-auto min-h-9 w-full justify-start whitespace-normal py-1.5 text-left"
              disabled={noneSelected(notebook)}
              onClick={() => onPick(t(`notebooks.chat.suggest.${id}`))}
            >
              {t(`notebooks.chat.suggest.${id}`)}
            </Button>
          </li>
        ))}
      </ul>
      {notebook.sources.length === 0 && (
        <p className="text-callout text-fg-muted">{t('notebooks.chat.empty.noSources')}</p>
      )}
    </div>
  );
}

/** The tutor chat: chat switcher, messages and composer. */
export function ChatPane({ notebook }: { notebook: Notebook }) {
  const { t } = useTranslation();
  const chats = useNotebooksStore((s) => s.chats);
  const chatId = useNotebooksStore((s) => s.chatId);
  const empty = useNotebooksStore((s) => s.turns.length === 0 && !s.live && !s.chatLoading);
  const composer = useRef<ComposerHandle>(null);
  const store = useNotebooksStore.getState;

  const pick = (text: string) => {
    void store().send(text);
    composer.current?.focus();
  };

  return (
    <section aria-label={t('notebooks.chat.label')} className="flex h-full min-w-0 flex-col">
      <div className="flex h-12 shrink-0 items-center gap-2 border-b-[0.5px] border-border-subtle px-4">
        <Select
          className="min-w-0 max-w-xs flex-1"
          aria-label={t('notebooks.chat.list')}
          value={chatId ?? ''}
          onChange={(event) =>
            event.target.value ? void store().switchChat(event.target.value) : store().newChat()
          }
        >
          <option value="">{t('notebooks.chat.new')}</option>
          {chats.map((chat) => (
            <option key={chat.id} value={chat.id}>
              {chat.title}
            </option>
          ))}
        </Select>
        <Button
          size="sm"
          icon={<Plus size={14} strokeWidth={1.8} aria-hidden="true" />}
          onClick={() => {
            store().newChat();
            composer.current?.focus();
          }}
        >
          {t('notebooks.chat.new')}
        </Button>
        {chatId && (
          <IconButton
            label={t('notebooks.chat.delete')}
            icon={<Trash2 size={14} strokeWidth={1.6} aria-hidden="true" />}
            onClick={() => void store().removeChat(chatId)}
          />
        )}
      </div>
      {empty ? <Suggestions notebook={notebook} onPick={pick} /> : <ChatLog notebook={notebook} />}
      <Composer ref={composer} notebook={notebook} />
    </section>
  );
}
