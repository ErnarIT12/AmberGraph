import { useTranslation } from 'react-i18next';
import { SettingRow, Switch } from './SettingRow';

/** The second, blind check; off lets unverified tasks into the bank and the test. */
export function VerifyRow({
  verify,
  onChange,
}: {
  verify: boolean;
  onChange: (verify: boolean) => void;
}) {
  const { t } = useTranslation();
  return (
    <SettingRow
      label={t('ent.start.verify')}
      hint={t(verify ? 'ent.start.verifyOn' : 'ent.start.verifyOff')}
    >
      {(ids) => <Switch {...ids} checked={verify} onChange={onChange} />}
    </SettingRow>
  );
}
