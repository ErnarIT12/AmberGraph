import { useState, type DragEvent } from 'react';
import { FileUp, Info } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/Button';
import { cn } from '@/lib/cn';

/** Import has no backend yet: every attempt only shows an inline note. */
export function useImportNote() {
  const [noted, setNoted] = useState(false);
  return { noted, trigger: () => setNoted(true) };
}

/** One quiet line under an import control, announced to screen readers when it appears. */
export function ImportNote({ show }: { show: boolean }) {
  const { t } = useTranslation();
  return (
    <p role="status" className="flex min-h-5 items-center gap-1.5 text-callout text-fg-muted">
      {show && (
        <>
          <Info size={14} strokeWidth={1.6} aria-hidden="true" />
          {t('import.soon')}
        </>
      )}
    </p>
  );
}

interface DropZoneProps {
  noted: boolean;
  onImport: () => void;
  className?: string;
}

/** Dashed drop target with an Import… button. Accepts a drop or a click; both are no-ops for now. */
export function DropZone({ noted, onImport, className }: DropZoneProps) {
  const { t } = useTranslation();
  const [dragging, setDragging] = useState(false);

  const onDrop = (event: DragEvent) => {
    event.preventDefault();
    setDragging(false);
    onImport();
  };

  return (
    <div
      role="group"
      aria-label={t('import.drop')}
      onClick={onImport}
      onDragOver={(event) => event.preventDefault()}
      onDragEnter={() => setDragging(true)}
      onDragLeave={() => setDragging(false)}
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
      <Button onClick={onImport}>{t('import.action')}</Button>
      <ImportNote show={noted} />
    </div>
  );
}
