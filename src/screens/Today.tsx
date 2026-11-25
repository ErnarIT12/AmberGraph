import { useTranslation } from 'react-i18next';
import { Page } from '@/components/shell/Page';
import { PageHeader } from '@/components/shell/PageHeader';
import { formatToday } from '@/lib/date';
import { isDemo } from '@/lib/demo';
import { TodayDemo } from './today/TodayDemo';
import { TodayEmpty } from './today/TodayEmpty';

export function Today() {
  const { t, i18n } = useTranslation();
  return (
    <Page>
      <PageHeader title={t('nav.today')} subtitle={formatToday(new Date(), i18n.language)} />
      {isDemo() ? <TodayDemo /> : <TodayEmpty />}
    </Page>
  );
}
