import { BookmarkPlus, Sparkles } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/Button';
import type { Notebook, Turn } from '@/lib/api/notebooks';
import { STUDIO_KINDS } from '@/lib/api/studio';
import { formatShortDate } from '@/lib/date';
import { useNotebooksStore } from '@/store/notebooks';
import { useStudioStore } from '@/store/studio';
import { appendNote, noteEntry, topicOf } from './noteEntry';
import { KIND_ICONS } from './studio/kinds';

type Notice = { kind: 'saved' | 'error'; key: string };

/** Under a finished tutor answer: keep it in the notebook's notes, or turn it into a Studio item. */
export function MessageActions({
  notebook,
  turn,
  question,
}: {
  notebook: Notebook;
  turn: Turn;
  question: string;
}) {
  const { t, i18n } = useTranslation();
  const [notice, setNotice] = useState<Notice | null>(null);
  const [menu, setMenu] = useState(false);
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), 4000);
    return () => clearTimeout(timer);
  }, [notice]);

  const save = async () => {
    const date = formatShortDate(new Date(), i18n.language);
    const next = appendNote(notebook.notes, noteEntry(date, question, turn.text, turn.sources));
    if (next === null) return setNotice({ kind: 'error', key: 'notebooks.actions.tooLong' });
    const error = await useNotebooksStore.getState().update(notebook.id, { notes: next });
    setNotice(
      error ? { kind: 'error', key: error } : { kind: 'saved', key: 'notebooks.actions.saved' },
    );
  };

  return (
    <div
      ref={root}
      className="mt-2 flex flex-wrap items-center gap-2"
      onKeyDown={(event) => event.key === 'Escape' && setMenu(false)}
      onBlur={(event) => {
        if (!root.current?.contains(event.relatedTarget)) setMenu(false);
      }}
    >
      <Button
        variant="plain"
        size="sm"
        icon={<BookmarkPlus size={14} strokeWidth={1.6} aria-hidden="true" />}
        onClick={() => void save()}
      >
        {t('notebooks.actions.save')}
      </Button>
      <Button
        variant="plain"
        size="sm"
        aria-haspopup="menu"
        aria-expanded={menu}
        icon={<Sparkles size={14} strokeWidth={1.6} aria-hidden="true" />}
        onClick={() => setMenu((open) => !open)}
      >
        {t('notebooks.actions.studio')}
      </Button>
      {menu && (
        <ul
          role="menu"
          ref={(el) => el?.scrollIntoView({ block: 'nearest' })}
          aria-label={t('notebooks.actions.studio')}
          className="max-w-56 basis-full rounded-card border-[0.5px] border-border bg-elevated p-1 shadow-pane"
        >
          {STUDIO_KINDS.map((kind) => {
            const Icon = KIND_ICONS[kind];
            return (
              <li key={kind} role="none">
                <button
                  type="button"
                  role="menuitem"
                  autoFocus={kind === STUDIO_KINDS[0]}
                  onClick={() => {
                    setMenu(false);
                    useStudioStore.getState().setSheet(kind, topicOf(question));
                  }}
                  className="focus-ring flex min-h-8 w-full items-center gap-2 rounded-control px-2 text-left text-callout text-fg hover:bg-hover"
                >
                  <Icon
                    size={14}
                    strokeWidth={1.6}
                    aria-hidden="true"
                    className="shrink-0 text-accent-icon"
                  />
                  {t(`notebooks.studio.${kind}`)}
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {notice && (
        <p
          role={notice.kind === 'error' ? 'alert' : 'status'}
          className={
            notice.kind === 'error' ? 'text-callout text-danger' : 'text-callout text-fg-muted'
          }
        >
          {t(notice.key)}
        </p>
      )}
    </div>
  );
}
