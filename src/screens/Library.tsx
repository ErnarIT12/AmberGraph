import { FolderOpen, Upload } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { Tooltip } from '@/components/ui/Tooltip';

const FORMATS = ['PDF', 'DOCX', 'MD', 'EPUB', 'TXT'] as const;

export function Library() {
  const { t } = useTranslation();
  return (
    <div className="flex min-h-full items-center justify-center px-6 py-10">
      <EmptyState
        icon={<FolderOpen size={20} strokeWidth={1.75} aria-hidden="true" />}
        title={t('library.empty.title')}
        description={t('library.empty.body')}
      >
        <div className="mt-5 flex flex-wrap items-center justify-center gap-1.5">
          <span className="section-label mr-1">{t('library.formats')}</span>
          {FORMATS.map((format) => (
            <Badge key={format} variant="outline">
              {format}
            </Badge>
          ))}
        </div>
        <Tooltip content={t('common.comingSoon')}>
          <span tabIndex={0} className="focus-ring mt-6 inline-flex rounded-control">
            <Button
              variant="prominent"
              disabled
              tabIndex={-1}
              icon={<Upload size={16} strokeWidth={1.75} aria-hidden="true" />}
            >
              {t('library.import')}
            </Button>
          </span>
        </Tooltip>
      </EmptyState>
    </div>
  );
}
