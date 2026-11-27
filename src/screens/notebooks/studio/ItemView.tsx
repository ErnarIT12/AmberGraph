import { ChevronLeft } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { useStudioStore } from '@/store/studio';
import { FlashcardsPlayer } from './FlashcardsPlayer';
import { MindMap } from './MindMap';
import { PlanView } from './PlanView';
import { QuizPlayer } from './QuizPlayer';
import { TheoryView } from './TheoryView';

/** After Back: the item's row in the Studio list, or the composer when that is not on screen. */
function focusAfterBack(itemId: string) {
  requestAnimationFrame(() => {
    const row = document.querySelector<HTMLElement>(`[data-item-id="${CSS.escape(itemId)}"]`);
    const target = row?.offsetParent ? row : document.querySelector<HTMLElement>('[data-composer]');
    target?.focus();
  });
}

/** A studio item in place of the chat; Back returns to the chat, which keeps its state. */
export function ItemView() {
  const { t } = useTranslation();
  const item = useStudioStore((s) => s.item);
  const heading = useRef<HTMLHeadingElement>(null);
  const root = useRef<HTMLElement>(null);
  const id = item?.id;

  // A player that already took focus (the card, the question) keeps it.
  useEffect(() => {
    if (id && !root.current?.contains(document.activeElement)) heading.current?.focus();
  }, [id]);

  if (!item) return null;
  return (
    <section
      ref={root}
      aria-labelledby="studio-item-title"
      className="flex h-full min-w-0 flex-col"
    >
      <div className="flex h-12 shrink-0 items-center gap-3 border-b-[0.5px] border-border-subtle px-4">
        <Button
          size="sm"
          icon={<ChevronLeft size={14} strokeWidth={1.8} aria-hidden="true" />}
          onClick={() => {
            useStudioStore.getState().close();
            focusAfterBack(item.id);
          }}
        >
          {t('notebooks.studio.back')}
        </Button>
        <h2
          id="studio-item-title"
          ref={heading}
          tabIndex={-1}
          className="min-w-0 flex-1 truncate text-headline text-fg outline-none"
        >
          {item.title}
        </h2>
        <Badge>{t(`notebooks.studio.${item.kind}`)}</Badge>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {item.kind === 'quiz' && <QuizPlayer key={item.id} item={item} />}
        {item.kind === 'flashcards' && <FlashcardsPlayer key={item.id} item={item} />}
        {item.kind === 'mindmap' && <MindMap key={item.id} item={item} />}
        {item.kind === 'plan' && <PlanView key={item.id} item={item} />}
        {item.kind === 'theory' && <TheoryView key={item.id} item={item} />}
      </div>
    </section>
  );
}
