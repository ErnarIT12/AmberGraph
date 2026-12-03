import { useTranslation } from 'react-i18next';
import { ELEMENTS, elementAt, GROUPS, PERIODS, SERIES, type Element } from './elements';

function Cell({ element }: { element: Element }) {
  return (
    <td className="h-11 min-w-10 rounded-thumb border-[0.5px] border-border px-0.5 text-center align-middle">
      <span className="block text-caption tabular-nums text-fg-muted">{element.number}</span>
      <span className="block text-callout font-semibold text-fg">{element.symbol}</span>
      <span className="block text-caption tabular-nums text-fg-muted">{element.mass}</span>
    </td>
  );
}

const span = (series: (typeof SERIES)[number]) => `${series.first}–${series.last}`;
const range = (from: number, length: number) => Array.from({ length }, (_, i) => from + i);

/** Amber's own periodic table: atomic number, symbol and atomic mass in the long form. */
export function PeriodicTable() {
  const { t } = useTranslation();
  return (
    <table className="mx-auto border-separate border-spacing-0.5">
      <caption className="sr-only">{t('ent.tools.periodic')}</caption>
      <thead>
        <tr>
          <th scope="col">
            <span className="sr-only">{t('ent.tools.table.period')}</span>
          </th>
          {range(1, GROUPS).map((group) => (
            <th key={group} scope="col" className="text-caption font-medium text-fg-muted">
              <span className="sr-only">{t('ent.tools.table.group')} </span>
              {group}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {range(1, PERIODS).map((period) => (
          <tr key={period}>
            <th scope="row" className="pr-1 text-caption font-medium text-fg-muted">
              {period}
            </th>
            {range(1, GROUPS).map((group) => {
              const element = elementAt(period, group);
              if (element) return <Cell key={group} element={element} />;
              const series = SERIES.find((s) => s.period === period && group === 3);
              return (
                <td key={group} className="text-center text-caption text-fg-muted">
                  {series && span(series)}
                </td>
              );
            })}
          </tr>
        ))}
        {SERIES.map((series, i) => (
          <tr key={series.first}>
            <th
              scope="row"
              colSpan={3}
              className={`pr-1 text-right text-caption font-medium text-fg-muted ${i === 0 ? 'pt-2' : ''}`}
            >
              {span(series)}
            </th>
            {ELEMENTS.slice(series.first - 1, series.last).map((element) => (
              <Cell key={element.number} element={element} />
            ))}
            <td />
          </tr>
        ))}
      </tbody>
    </table>
  );
}
