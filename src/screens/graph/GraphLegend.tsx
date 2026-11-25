import { useTranslation } from 'react-i18next';
import { Card } from '@/components/ui/Card';
import { MEMORY_LEVELS, type MemoryLevel } from '@/lib/memory';
import { NODE_RADIUS } from './demoGraph';

const BG: Record<MemoryLevel, string> = {
  strong: 'bg-mem-strong shadow-[0_0_8px_var(--mem-strong)]',
  good: 'bg-mem-good',
  fading: 'bg-mem-fading',
  weak: 'bg-mem-weak',
  new: 'bg-mem-new border border-border',
};

export function GraphLegend() {
  const { t } = useTranslation();
  return (
    <Card className="w-[216px] p-3">
      <h2 className="section-label mb-2">{t('graph.legend.title')}</h2>
      <ul className="flex flex-col gap-1.5">
        {MEMORY_LEVELS.map((level) => (
          <li key={level} className="flex items-center gap-2.5 text-callout">
            <span className="flex size-5 shrink-0 items-center justify-center">
              <span
                className={`rounded-full ${BG[level]}`}
                style={{ width: NODE_RADIUS[level] * 1.2, height: NODE_RADIUS[level] * 1.2 }}
              />
            </span>
            <span className="flex-1 text-fg">{t(`graph.legend.${level}`)}</span>
            <span className="tabular-nums text-fg-faint">{t(`graph.legend.${level}Range`)}</span>
          </li>
        ))}
      </ul>
    </Card>
  );
}
