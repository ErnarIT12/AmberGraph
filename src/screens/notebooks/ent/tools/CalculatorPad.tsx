import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/Button';
import { cn } from '@/lib/cn';
import { calculatorKey, CLEARED, press, shown, type CalculatorKey } from './calculator';
import { decimalMark } from './tools';

// prettier-ignore
const KEYS: CalculatorKey[] = [
  '√', 'x²', '1/x', '%',
  'C', '⌫', '÷',
  '7', '8', '9', '×',
  '4', '5', '6', '−',
  '1', '2', '3', '+',
  '±', '0', '.', '=',
];

/** Keys whose sign does not read well aloud. */
const NAMES: Partial<Record<CalculatorKey, string>> = {
  C: 'clear',
  '√': 'root',
  'x²': 'square',
  '1/x': 'reciprocal',
  '%': 'percent',
  '±': 'sign',
  '⌫': 'erase',
  '÷': 'divide',
  '×': 'multiply',
  '−': 'subtract',
  '+': 'add',
  '.': 'decimal',
  '=': 'equals',
};

/** The calculator's face; the keyboard types into it while focus is inside. */
export function CalculatorPad() {
  const { t, i18n } = useTranslation();
  const [state, setState] = useState(CLEARED);
  const mark = decimalMark(i18n.language);
  const tap = (key: CalculatorKey) => setState((s) => press(s, key));
  return (
    <div
      className="mx-auto flex w-56 flex-col gap-2"
      onKeyDown={(event) => {
        if (event.ctrlKey || event.metaKey || event.altKey) return;
        // Enter on a button presses that button.
        if (event.key === 'Enter' && event.target instanceof HTMLButtonElement) return;
        const key = calculatorKey(event);
        if (!key) return;
        event.preventDefault();
        tap(key);
      }}
    >
      <output
        data-tool-focus
        tabIndex={0}
        aria-label={t('ent.tools.calc.display')}
        className="focus-ring block min-h-10 overflow-x-auto whitespace-nowrap rounded-control bg-control px-3 py-1.5 text-right text-title2 tabular-nums text-fg"
      >
        {state.failed
          ? t('ent.tools.calc.error')
          : shown(state).replace('.', mark).replace('-', '−')}
      </output>
      <div className="grid grid-cols-4 gap-1.5">
        {KEYS.map((key) => {
          const name = NAMES[key];
          return (
            <Button
              key={key}
              size="lg"
              variant={key === '=' ? 'prominent' : 'bordered'}
              aria-label={name ? t(`ent.tools.calc.${name}`) : undefined}
              className={cn('px-0 tabular-nums', key === 'C' && 'col-span-2')}
              onClick={() => tap(key)}
            >
              {key === '.' ? mark : key}
            </Button>
          );
        })}
      </div>
    </div>
  );
}
