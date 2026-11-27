import { MessageSquare } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { formatShortDate } from '@/lib/date';
import { useNotebooksStore } from '@/store/notebooks';

/** The newest chats across notebooks; one click opens the notebook with that chat showing. */
export function RecentChats() {
  const { t, i18n } = useTranslation();
  const recent = useNotebooksStore((s) => s.recent);
  if (recent.length === 0) return null;
  return (
    <section aria-labelledby="recent-chats" className="mt-12">
      <h2 id="recent-chats" className="mb-3 text-title3 text-fg">
        {t('notebooks.recent.title')}
      </h2>
      <ul className="grid max-w-3xl grid-cols-[repeat(auto-fill,minmax(300px,1fr))] gap-x-5 gap-y-1">
        {recent.map(({ notebook_id, notebook_title, chat }) => (
          <li key={`${notebook_id}/${chat.id}`}>
            <button
              type="button"
              onClick={() => void useNotebooksStore.getState().openChat(notebook_id, chat.id)}
              className="focus-ring flex min-h-14 w-full items-center gap-3 rounded-control px-3 py-2 text-left transition-colors duration-120 ease-out hover:bg-hover active:bg-active"
            >
              <MessageSquare
                size={16}
                strokeWidth={1.6}
                aria-hidden="true"
                className="shrink-0 text-fg-muted"
              />
              <span className="min-w-0">
                <span className="flex items-baseline gap-2">
                  <span className="truncate text-body text-fg">
                    {chat.title || t('notebooks.chat.new')}
                  </span>
                  <span className="shrink-0 text-footnote tabular-nums text-fg-muted">
                    {formatShortDate(new Date(chat.created), i18n.language)}
                  </span>
                </span>
                <span className="block truncate text-footnote text-fg-muted">{notebook_title}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
