import { Check, ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/Button';
import { IconButton } from '@/components/ui/IconButton';
import type { StudioItem } from '@/lib/api/studio';
import { cn } from '@/lib/cn';
import { useStudioStore } from '@/store/studio';
import { InlineMarkdown } from '../Markdown';
import { Cites } from './Cites';
import { flip, mark, move, newDeck, tally, togglePick, type Mark } from './flashcards';

type CardsItem = Extract<StudioItem, { kind: 'flashcards' }>;

/** A deck to flip through: Space flips, the arrows move, Know and Again mark, Keep makes concepts. */
export function FlashcardsPlayer({ item }: { item: CardsItem }) {
  const { t } = useTranslation();
  const cards = item.data.cards;
  const total = cards.length;
  const [deck, setDeck] = useState(newDeck);
  const [added, setAdded] = useState(0);
  const card = useRef<HTMLButtonElement>(null);
  const kept = item.progress?.kept ?? [];
  const current = cards[deck.index];
  const isKept = kept.includes(deck.index);
  const picked = deck.picked.filter((i) => !kept.includes(i));
  // A card with no passage behind it cannot become a concept.
  const keepable = (current?.cites.length ?? 0) > 0;
  const { know, again } = tally(deck);

  useEffect(() => {
    card.current?.focus();
  }, []);

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    if (!step) return;
    event.preventDefault();
    setDeck((d) => move(d, step, total));
  };

  const choose = (value: Mark) => {
    const marked = mark(deck, value);
    setDeck(marked.marks[deck.index] ? move(marked, 1, total) : marked);
  };

  const keep = async () => {
    const indexes = picked;
    const count = await useStudioStore.getState().keep(indexes);
    if (count === 0) return;
    setAdded(count);
    setDeck((d) => ({ ...d, picked: [] }));
    void useStudioStore
      .getState()
      .saveProgress({ kept: [...kept, ...indexes].sort((a, b) => a - b) });
  };

  if (!current) return null;
  const face = 'col-start-1 row-start-1 flex flex-col justify-center gap-3 p-8 backface-hidden';
  return (
    <div onKeyDown={onKeyDown} className="mx-auto flex max-w-[68ch] flex-col gap-5 px-6 py-6">
      <p className="text-callout tabular-nums text-fg-muted" aria-live="polite">
        {t('notebooks.item.cards.position', { current: deck.index + 1, total })}
        {(know > 0 || again > 0) && ` · ${t('notebooks.item.cards.tally', { know, again })}`}
      </p>
      <div className="perspective-distant">
        <button
          ref={card}
          type="button"
          aria-live="polite"
          onClick={() => setDeck(flip)}
          className="focus-ring grid min-h-64 w-full transform-3d rounded-card border-[0.5px] border-border bg-elevated text-left shadow-card transition-transform duration-280 ease-spring"
          style={{ transform: deck.flipped ? 'rotateY(180deg)' : undefined }}
        >
          <span className={face} aria-hidden={deck.flipped}>
            <span className="text-footnote text-fg-muted">{t('notebooks.item.cards.front')}</span>
            <span className="font-serif text-title3 font-normal text-fg">
              <InlineMarkdown text={current.front} />
            </span>
          </span>
          <span className={cn(face, 'rotate-y-180')} aria-hidden={!deck.flipped}>
            <span className="text-footnote text-fg-muted">{t('notebooks.item.cards.back')}</span>
            <span className="font-serif text-reading text-fg">
              <InlineMarkdown text={current.back} />
            </span>
          </span>
        </button>
      </div>
      {deck.flipped && <Cites cites={current.cites} sources={item.sources} />}
      <div className="flex flex-wrap items-center gap-2">
        <IconButton
          label={t('notebooks.item.cards.prev')}
          icon={<ChevronLeft size={16} strokeWidth={1.6} aria-hidden="true" />}
          disabled={deck.index === 0}
          onClick={() => setDeck((d) => move(d, -1, total))}
        />
        <IconButton
          label={t('notebooks.item.cards.next')}
          icon={<ChevronRight size={16} strokeWidth={1.6} aria-hidden="true" />}
          disabled={deck.index === total - 1}
          onClick={() => setDeck((d) => move(d, 1, total))}
        />
        <span className="flex-1" />
        <Button aria-pressed={deck.marks[deck.index] === 'again'} onClick={() => choose('again')}>
          {t('notebooks.item.cards.again')}
        </Button>
        <Button
          variant={deck.marks[deck.index] === 'know' ? 'prominent' : 'bordered'}
          aria-pressed={deck.marks[deck.index] === 'know'}
          onClick={() => choose('know')}
        >
          {t('notebooks.item.cards.know')}
        </Button>
      </div>
      <div className="flex flex-wrap items-center gap-2 border-t-[0.5px] border-border-subtle pt-4">
        {isKept ? (
          <span className="inline-flex items-center gap-1.5 text-callout text-success">
            <Check size={14} strokeWidth={2} aria-hidden="true" />
            {t('notebooks.item.cards.kept')}
          </span>
        ) : (
          <Button
            size="sm"
            aria-pressed={deck.picked.includes(deck.index)}
            disabled={!keepable}
            title={keepable ? undefined : t('notebooks.item.cards.noCite')}
            icon={
              deck.picked.includes(deck.index) ? (
                <Check size={14} strokeWidth={2} aria-hidden="true" />
              ) : (
                <Plus size={14} strokeWidth={1.8} aria-hidden="true" />
              )
            }
            onClick={() => setDeck(togglePick)}
          >
            {t('notebooks.item.cards.keep')}
          </Button>
        )}
        <Button
          size="sm"
          variant="prominent"
          disabled={picked.length === 0}
          onClick={() => void keep()}
        >
          {t('notebooks.item.cards.add', { count: picked.length })}
        </Button>
        {!keepable && !isKept && (
          <span className="text-footnote text-fg-muted">{t('notebooks.item.cards.noCite')}</span>
        )}
        <span role="status" className="text-callout text-fg-muted">
          {added > 0 && t('notebooks.item.cards.added', { count: added })}
        </span>
      </div>
      <p className="text-footnote text-fg-muted">{t('notebooks.item.cards.hint')}</p>
    </div>
  );
}
