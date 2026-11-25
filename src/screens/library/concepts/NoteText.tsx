import type { Ref } from 'react';
import { cn } from '@/lib/cn';
import type { Segment } from '@/lib/noteText';

interface NoteTextProps {
  segments: Segment[];
  /** Review candidates are highlighted; confirmed concepts are underlined. */
  kind: 'candidate' | 'concept';
  /** The candidate whose row is selected: its passage gets the strong highlight. */
  selectedId: string | null;
  /** A concept passage that was just jumped to. */
  flashId: string | null;
  /** Concept titles by id, shown as tooltips. */
  titles: Record<string, string>;
  onSelect: (id: string) => void;
  ref: Ref<HTMLElement>;
}

/** The note body with its search citation, suggested concepts or concept passages marked. */
export function NoteText({
  segments,
  kind,
  selectedId,
  flashId,
  titles,
  onSelect,
  ref,
}: NoteTextProps) {
  return (
    <article ref={ref} className="max-w-[68ch] whitespace-pre-wrap font-serif text-reading text-fg">
      {segments.map((segment, index) => {
        const { markId, text } = segment;
        if (segment.citation) {
          return (
            <mark key={index} data-citation="" className="rounded-thumb bg-accent-soft text-fg">
              {text}
            </mark>
          );
        }
        if (markId === null) return text;
        if (kind === 'concept') {
          return (
            <span
              key={index}
              data-mark-id={markId}
              title={titles[markId]}
              className={cn(
                'rounded-thumb underline decoration-dotted decoration-accent-text underline-offset-[3px] transition-colors duration-300 ease-out',
                flashId === markId && 'bg-accent-soft',
              )}
            >
              {text}
            </span>
          );
        }
        return (
          <mark
            key={index}
            data-mark-id={markId}
            onMouseEnter={() => onSelect(markId)}
            onClick={() => onSelect(markId)}
            className={cn(
              'rounded-thumb bg-accent-soft text-fg',
              markId === selectedId &&
                'underline decoration-accent decoration-2 underline-offset-2',
            )}
          >
            {text}
          </mark>
        );
      })}
    </article>
  );
}
