import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/Button';
import type { ConceptMark } from '@/lib/api/concepts';

/** One chip per concept of the source, in reading order. */
export function ConceptChips({
  marks,
  onJump,
}: {
  marks: ConceptMark[];
  onJump: (conceptId: string) => void;
}) {
  const { t } = useTranslation();
  const seen = new Set<string>();
  const chips = [...marks]
    .sort((a, b) => a.start - b.start)
    .filter((mark) => {
      if (seen.has(mark.concept_id)) return false;
      seen.add(mark.concept_id);
      return true;
    });
  if (chips.length === 0) return null;
  return (
    <div className="mt-3 flex flex-wrap items-center gap-2">
      <span className="text-callout text-fg-muted">{t('concepts.inSource')}</span>
      {chips.map((mark) => (
        <Button key={mark.concept_id} size="sm" onClick={() => onJump(mark.concept_id)}>
          {mark.title}
        </Button>
      ))}
    </div>
  );
}
