import type { Ref } from 'react';
import { Play } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { openKeyPage } from '@/lib/api/ai';
import { cn } from '@/lib/cn';
import type { Segment } from '@/lib/noteText';
import { splitTimestamps, youtubeTimeUrl } from '@/lib/youtube';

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
  /** A YouTube transcript: its `## [MM:SS]` headings become links into this video. */
  videoId?: string | null;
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
  videoId,
  ref,
}: NoteTextProps) {
  const { t } = useTranslation();
  return (
    <article ref={ref} className="max-w-[68ch] whitespace-pre-wrap font-serif text-reading text-fg">
      {segments.map((segment, index) => {
        if ('page' in segment) {
          const label = t('pages.single', { page: segment.page });
          return (
            <div
              key={index}
              role="separator"
              aria-label={label}
              data-page={segment.page}
              className="flex select-none items-center gap-3 py-1 font-sans text-footnote text-fg-muted"
            >
              <span aria-hidden="true" className="flex-1 border-t-[0.5px] border-border-subtle" />
              {label}
            </div>
          );
        }
        const { markId, text } = segment;
        if (segment.citation) {
          return (
            <mark key={index} data-citation="" className="rounded-thumb bg-accent-soft text-fg">
              {text}
            </mark>
          );
        }
        if (markId === null) {
          if (!videoId) return text;
          return splitTimestamps(text).map((part, i) => {
            if ('text' in part) return part.text;
            const url = youtubeTimeUrl(videoId, part.seconds);
            return (
              <a
                key={`${index}-${i}`}
                href={url}
                target="_blank"
                rel="noreferrer"
                onClick={(event) => {
                  event.preventDefault();
                  void openKeyPage(url).then((opened) => {
                    if (!opened) window.open(url, '_blank', 'noopener,noreferrer');
                  });
                }}
                className="focus-ring inline-flex items-center gap-1 rounded-thumb font-sans text-callout text-accent-text underline-offset-2 hover:underline"
              >
                <Play size={12} strokeWidth={1.8} aria-hidden="true" />
                {t('library.note.openAtTime', { time: part.label })}
              </a>
            );
          });
        }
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
            onClick={() => onSelect(markId)}
            className={cn(
              'cursor-pointer rounded-thumb bg-accent-soft text-fg',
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
