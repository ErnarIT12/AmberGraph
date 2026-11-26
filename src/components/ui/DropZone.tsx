import type { DragEvent, ReactNode } from 'react';
import { FileUp } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/Button';
import { cn } from '@/lib/cn';
import { isTauri } from '@/lib/tauri';

interface DropZoneProps {
  /** A supported file is being dragged over the window (see `useFileDrop`). */
  dragging?: boolean;
  /** Opens the file picker. */
  onImport: () => void;
  /** Quiet status under the button, e.g. `ImportStatus`. */
  children?: ReactNode;
  className?: string;
}

/**
 * Dashed drop target with an Import… button. Files arrive through the native drop (the window
 * listens, not this element), so `dragging` only lights it up. A browser drop has no paths
 * and falls back to the same action as a click.
 */
export function DropZone({ dragging = false, onImport, children, className }: DropZoneProps) {
  const { t } = useTranslation();

  const onDrop = (event: DragEvent) => {
    event.preventDefault();
    if (!isTauri()) onImport();
  };

  return (
    <div
      role="group"
      aria-label={t('import.drop')}
      onClick={onImport}
      onDragOver={(event) => event.preventDefault()}
      onDrop={onDrop}
      className={cn(
        'flex flex-col items-center justify-center gap-3 rounded-card border border-dashed px-6 py-8 text-center transition-colors duration-120 ease-out',
        dragging ? 'border-accent bg-accent-soft' : 'border-border-strong hover:bg-hover',
        className,
      )}
    >
      <FileUp
        size={24}
        strokeWidth={1.5}
        aria-hidden="true"
        className={dragging ? 'text-accent-icon' : 'text-fg-muted'}
      />
      <p className="max-w-[48ch] text-headline text-fg">{t('import.drop')}</p>
      <Button
        onClick={(event) => {
          event.stopPropagation();
          onImport();
        }}
      >
        {t('import.action')}
      </Button>
      <div
        className="flex w-full flex-col items-center gap-3"
        onClick={(event) => event.stopPropagation()}
      >
        {children}
      </div>
    </div>
  );
}
