import { useTranslation } from 'react-i18next';
import { Badge } from '@/components/ui/Badge';
import { DEMO_NODES, GRAPH_VIEWBOX } from './graph/demoGraph';
import { GraphLegend } from './graph/GraphLegend';
import { MemoryGraph } from './graph/MemoryGraph';

export function Graph() {
  const { t } = useTranslation();
  return (
    <div className="flex min-h-full flex-col px-6 pb-6 pt-5">
      <div className="flex items-center gap-3">
        <h1 className="text-xl font-semibold tracking-tight text-fg">{t('graph.title')}</h1>
        <Badge variant="accent">{t('graph.demo')}</Badge>
        <span className="ml-auto text-xs text-fg-muted">
          {t('graph.summary', { count: DEMO_NODES.length })}
        </span>
      </div>
      <p className="mt-1 text-sm text-fg-muted">{t('graph.description')}</p>
      <div className="mt-4 flex flex-wrap items-start gap-6">
        <div
          className="min-w-[480px] flex-1"
          style={{ aspectRatio: `${GRAPH_VIEWBOX.width} / ${GRAPH_VIEWBOX.height}` }}
        >
          <MemoryGraph />
        </div>
        <GraphLegend />
      </div>
    </div>
  );
}
