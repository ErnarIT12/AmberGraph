import { useTranslation } from 'react-i18next';
import { MemoryDot } from '@/components/ui/MemoryDot';
import { MEMORY_LEVELS } from '@/lib/memory';
import { NODE_RADIUS } from './demoGraph';

/** Floating glass legend for the memory scale. */
export function GraphLegend({ className }: { className?: string }) {
  const { t } = useTranslation();
  return (
    <section aria-labelledby="graph-legend" className={className}>
      <div className="glass w-52 rounded-card p-4">
        <h2 id="graph-legend" className="mb-2 text-headline text-fg">
          {t('graph.legend.title')}
        </h2>
        <ul className="flex flex-col gap-1.5">
          {MEMORY_LEVELS.map((level) => (
            <li key={level} className="flex items-center gap-2.5 text-callout">
              <span className="flex size-4 shrink-0 items-center justify-center">
                <MemoryDot level={level} size={Math.round(NODE_RADIUS[level] * 0.8)} />
              </span>
              <span className="flex-1 text-fg">{t(`graph.legend.${level}`)}</span>
              <span className="tabular-nums text-fg-muted">{t(`graph.legend.${level}Range`)}</span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
