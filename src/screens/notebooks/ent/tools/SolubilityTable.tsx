import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/cn';
import { CATIONS, SOLUBILITY, type Solubility } from './solubility';

const LEGEND: Exclude<Solubility, 'water'>[] = ['soluble', 'slightly', 'insoluble', 'none'];

/** Amber's own solubility table: a letter in every cell, explained below. */
export function SolubilityTable() {
  const { t } = useTranslation();
  const code = (value: Solubility) =>
    value === 'water' ? '' : t(`ent.tools.solubilityCode.${value}`);
  return (
    <div className="flex w-max min-w-full flex-col items-center gap-2">
      <table className="border-collapse text-center text-callout text-fg">
        <caption className="sr-only">{t('ent.tools.solubility')}</caption>
        <thead>
          <tr>
            <td />
            {CATIONS.map((cation) => (
              <th key={cation} scope="col" className="min-w-9 px-1 py-1 font-semibold">
                {cation}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {SOLUBILITY.map(({ anion, cells }) => (
            <tr key={anion}>
              <th scope="row" className="whitespace-nowrap pr-2 text-right font-semibold">
                {anion}
              </th>
              {cells.map((value, i) => (
                <td
                  key={CATIONS[i]}
                  className={cn(
                    'h-7 border-[0.5px] border-border',
                    value === 'insoluble' && 'bg-control font-semibold',
                  )}
                >
                  {code(value)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <ul className="flex flex-wrap justify-center gap-x-4 text-footnote text-fg-muted">
        {LEGEND.map((value) => (
          <li key={value}>
            <span className="font-semibold text-fg">{code(value)}</span>{' '}
            {t(`ent.tools.solubilityName.${value}`)}
          </li>
        ))}
      </ul>
      <p className="text-footnote text-fg-muted">{t('ent.tools.solubilityNote')}</p>
    </div>
  );
}
