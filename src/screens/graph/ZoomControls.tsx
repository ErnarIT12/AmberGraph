import type { CSSProperties } from 'react';
import { Maximize, Minus, Plus } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { IconButton } from '@/components/ui/IconButton';
import { stepZoom, ZOOM_FIT, ZOOM_MAX, ZOOM_MIN } from './zoom';

const ICON = { size: 16, strokeWidth: 1.6, 'aria-hidden': true } as const;

/** Floating glass zoom capsule: out, level, in, fit. */
export function ZoomControls({
  zoom,
  panned = false,
  onChange,
  className,
  style,
}: {
  zoom: number;
  /** The canvas was dragged: Fit is still useful at 100%. */
  panned?: boolean;
  onChange: (zoom: number) => void;
  className?: string;
  style?: CSSProperties;
}) {
  const { t } = useTranslation();
  const button = 'rounded-full';
  return (
    <div role="group" aria-label={t('graph.zoom.label')} className={className} style={style}>
      <div className="glass flex items-center gap-0.5 rounded-full p-1">
        <IconButton
          side="top"
          className={button}
          label={t('graph.zoom.out')}
          icon={<Minus {...ICON} />}
          disabled={zoom <= ZOOM_MIN}
          onClick={() => onChange(stepZoom(zoom, -1))}
        />
        <span
          className="w-11 text-center text-callout tabular-nums text-fg-muted"
          aria-live="polite"
        >
          {Math.round(zoom * 100)}%
        </span>
        <IconButton
          side="top"
          className={button}
          label={t('graph.zoom.in')}
          icon={<Plus {...ICON} />}
          disabled={zoom >= ZOOM_MAX}
          onClick={() => onChange(stepZoom(zoom, 1))}
        />
        <IconButton
          side="top"
          className={button}
          label={t('graph.zoom.fit')}
          icon={<Maximize {...ICON} />}
          disabled={zoom === ZOOM_FIT && !panned}
          onClick={() => onChange(ZOOM_FIT)}
        />
      </div>
    </div>
  );
}
