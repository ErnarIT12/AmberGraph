import { ChevronDown, ChevronUp } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { MemoryDot } from '@/components/ui/MemoryDot';
import { MEMORY_LEVELS, type MemoryLevel } from '@/lib/memory';
import { NODE_RADIUS } from './demoGraph';

const ICON = { size: 14, strokeWidth: 1.6, 'aria-hidden': true } as const;

/** Same marks as the nodes: "not studied" is a hollow ring, so it is not told by colour alone. */
function LegendMark({ level }: { level: MemoryLevel }) {
  const size = Math.round(NODE_RADIUS[level] * 0.8);
  return level === 'new' ? (
    <span
      aria-hidden="true"
      className="inline-block shrink-0 rounded-full border-2 border-fg-faint bg-panel"
      style={{ width: size, height: size }}
    />
  ) : (
    <MemoryDot level={level} size={size} />
  );
}

/** Floating glass legend for the memory scale; a single chip when space is tight. */
export function GraphLegend({
  expanded,
  onToggle,
  className,
}: {
  expanded: boolean;
  onToggle: () => void;
  className?: string;
}) {
  const { t } = useTranslation();
  return (
    <section aria-labelledby="graph-legend" className={className}>
      {expanded ? (
        <div className="glass w-52 rounded-card p-4">
          <h2 id="graph-legend" className="mb-2 text-headline text-fg">
            <button
              type="button"
              aria-expanded
              onClick={onToggle}
              className="focus-ring -m-1 flex w-[calc(100%+0.5rem)] items-center justify-between rounded-control p-1"
            >
              {t('graph.legend.title')}
              <ChevronDown {...ICON} className="text-fg-faint" />
            </button>
          </h2>
          <ul className="flex flex-col gap-1.5">
            {MEMORY_LEVELS.map((level) => (
              <li key={level} className="flex items-center gap-2.5 text-callout">
                <span className="flex size-4 shrink-0 items-center justify-center">
                  <LegendMark level={level} />
                </span>
                <span className="flex-1 text-fg">{t(`graph.legend.${level}`)}</span>
                <span className="tabular-nums text-fg-muted">
                  {t(`graph.legend.${level}Range`)}
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <h2 id="graph-legend" className="text-headline text-fg">
          <button
            type="button"
            aria-expanded={false}
            onClick={onToggle}
            className="glass-chip focus-ring flex h-8 items-center gap-1.5 rounded-full px-3.5 hover:bg-hover"
          >
            {t('graph.legend.title')}
            <ChevronUp {...ICON} className="text-fg-faint" />
          </button>
        </h2>
      )}
    </section>
  );
}
