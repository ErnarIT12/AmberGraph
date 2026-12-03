/** A basic pocket calculator: operations run as they are typed. Nothing is evaluated as code. */
export type Operator = '+' | '−' | '×' | '÷';
export type CalculatorKey =
  | '0'
  | '1'
  | '2'
  | '3'
  | '4'
  | '5'
  | '6'
  | '7'
  | '8'
  | '9'
  | '.'
  | Operator
  | '='
  | '√'
  | '⌫'
  | 'C';

export interface Calculator {
  /** What the display shows, with a point for the decimal mark. */
  entry: string;
  /** The left side of the waiting operation. */
  left: number | null;
  operator: Operator | null;
  /** The next digit starts a new number. */
  fresh: boolean;
  /** The last operation has no result. */
  failed: boolean;
}

export const CLEARED: Calculator = {
  entry: '0',
  left: null,
  operator: null,
  fresh: true,
  failed: false,
};

const MAX_DIGITS = 15;

const OPERATIONS: Record<Operator, (a: number, b: number) => number> = {
  '+': (a, b) => a + b,
  '−': (a, b) => a - b,
  '×': (a, b) => a * b,
  '÷': (a, b) => a / b,
};

/** Rounds away the noise of binary fractions: 0.1 + 0.2 shows 0.3. */
function show(state: Calculator, value: number): Calculator {
  if (!Number.isFinite(value)) return { ...CLEARED, failed: true };
  return { ...state, entry: String(Number(value.toPrecision(12))), fresh: true, failed: false };
}

export function press(state: Calculator, key: CalculatorKey): Calculator {
  if (key === 'C') return CLEARED;
  if (key >= '0' && key <= '9') {
    const entry = state.fresh || state.entry === '0' ? key : state.entry + key;
    if (entry.replace(/\D/g, '').length > MAX_DIGITS) return state;
    return { ...state, entry, fresh: false, failed: false };
  }
  if (key === '.') {
    if (state.fresh) return { ...state, entry: '0.', fresh: false, failed: false };
    return state.entry.includes('.') ? state : { ...state, entry: `${state.entry}.` };
  }
  if (state.failed) return state;
  if (key === '⌫') {
    if (state.fresh) return { ...state, entry: '0' };
    const entry = state.entry.slice(0, -1);
    return { ...state, entry: entry === '' || entry === '-' ? '0' : entry };
  }
  if (key === '√') return show(state, Math.sqrt(Number(state.entry)));
  // An operator pressed twice only changes the operation.
  const waiting = state.operator !== null && !(state.fresh && key !== '=');
  const done = waiting
    ? show(state, OPERATIONS[state.operator as Operator](state.left ?? 0, Number(state.entry)))
    : state;
  if (done.failed) return done;
  if (key === '=') return { ...done, left: null, operator: null, fresh: true };
  // Only the operators are left: digits returned above.
  return { ...done, left: Number(done.entry), operator: key as Operator, fresh: true };
}

/** The calculator key for a keyboard key, if it has one. */
export function calculatorKey(key: string): CalculatorKey | null {
  if (/^[0-9]$/.test(key)) return key as CalculatorKey;
  const keys: Record<string, CalculatorKey> = {
    '.': '.',
    ',': '.',
    '+': '+',
    '-': '−',
    '*': '×',
    '/': '÷',
    '=': '=',
    Enter: '=',
    Backspace: '⌫',
    Delete: 'C',
  };
  return keys[key] ?? null;
}
