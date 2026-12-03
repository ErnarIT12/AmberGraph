import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/cn';
import { ACTIVITY_SERIES, CATIONS, SOLUBILITY, type Solubility } from './solubility';

const LEGEND: Exclude<Solubility, 'water'>[] = ['soluble', 'slightly', 'insoluble', 'none'];

const CELL = 'border-b-[0.5px] border-r-[0.5px] border-border';
// The headings stay while the table scrolls under them. The offsets take back the padding of the
// drawer, so that nothing shows past them.
const HEAD = `${CELL} sticky bg-elevated font-semibold`;

/**
 * The solubility table: a letter in every cell, explained below and said in full to readers; the
 * activity series of metals under it.
 */
export function SolubilityTable() {
  const { t } = useTranslation();
  const code = (value: Solubility) =>
    value === 'water' ? '' : t(`ent.tools.solubilityCode.${value}`);
  return (
    <div className="flex w-max min-w-full flex-col items-center gap-2">
      <table className="border-separate border-spacing-0 text-center text-callout text-fg">
        <caption className="sr-only">{t('ent.tools.solubility')}</caption>
        <thead>
          <tr>
            <td className={cn(HEAD, '-left-3 -top-3 z-20')} />
            {CATIONS.map((cation) => (
              <th key={cation} scope="col" className={cn(HEAD, '-top-3 z-10 min-w-9 px-1 py-1')}>
                {cation}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {SOLUBILITY.map(({ anion, cells }) => (
            <tr key={anion}>
              <th
                scope="row"
                className={cn(HEAD, '-left-3 z-10 whitespace-nowrap px-2 text-right')}
              >
                {anion}
              </th>
              {cells.map((value, i) => (
                <td
                  key={CATIONS[i]}
                  className={cn(
                    CELL,
                    'relative h-7',
                    value === 'insoluble' && 'bg-control font-semibold',
                  )}
                >
                  <span aria-hidden="true">{code(value)}</span>
                  <span className="sr-only">{t(`ent.tools.solubilityName.${value}`)}</span>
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
      <ActivitySeries />
    </div>
  );
}

function ActivitySeries() {
  const { t } = useTranslation();
  const heading = useId();
  return (
    <div className="mt-2 flex flex-col items-center gap-1">
      <h4 id={heading} className="text-callout font-semibold text-fg">
        {t('ent.tools.activity')}
      </h4>
      <ol
        aria-labelledby={heading}
        className="flex items-center gap-2 whitespace-nowrap text-callout text-fg"
      >
        {ACTIVITY_SERIES.map((metal) => (
          <li
            key={metal}
            // Hydrogen is the mark to read the metals against: framed and bold, not only coloured.
            className={cn(
              metal === 'H₂' && 'rounded-thumb border border-border-strong px-1.5 font-bold',
            )}
          >
            {metal}
          </li>
        ))}
      </ol>
    </div>
  );
}
