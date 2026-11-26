import { useTranslation } from 'react-i18next';
import type { Source } from '@/lib/api/notebooks';
import { CitationChip } from '../CitationChip';

/** "Sources" and one chip for each cited passage that is still known. */
export function Cites({ cites, sources }: { cites: number[]; sources: Source[] }) {
  const { t } = useTranslation();
  const found = cites.flatMap((n) => sources.find((s) => s.n === n) ?? []);
  if (found.length === 0) return null;
  return (
    <p className="text-footnote text-fg-muted">
      {t('notebooks.item.sources')}{' '}
      {found.map((source) => (
        <CitationChip key={source.n} source={source} />
      ))}
    </p>
  );
}
