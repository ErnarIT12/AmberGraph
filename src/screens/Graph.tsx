import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ToolbarActions } from '@/components/shell/ToolbarSlot';
import { Badge } from '@/components/ui/Badge';
import { GraphLegend } from './graph/GraphLegend';
import { MemoryGraph } from './graph/MemoryGraph';
import { ZoomControls } from './graph/ZoomControls';
import { ZOOM_FIT } from './graph/zoom';

/** Full-bleed canvas: no page padding, floating glass legend and zoom controls. */
export function Graph() {
  const { t } = useTranslation();
  const [zoom, setZoom] = useState(ZOOM_FIT);
  return (
    <div className="relative h-full bg-panel bg-[radial-gradient(var(--border)_1px,transparent_1px)] bg-size-[24px_24px]">
      <ToolbarActions>
        <Badge variant="accent">{t('graph.demo')}</Badge>
      </ToolbarActions>
      <h1 className="sr-only">{t('graph.title')}</h1>
      <div className="absolute inset-0 pt-(--toolbar-h)">
        <div
          className="size-full transition-transform duration-280 ease-spring"
          style={{ transform: `scale(${zoom})` }}
        >
          <MemoryGraph />
        </div>
      </div>
      <GraphLegend className="absolute bottom-4 left-4" />
      <ZoomControls zoom={zoom} onChange={setZoom} className="absolute bottom-4 right-4" />
    </div>
  );
}
