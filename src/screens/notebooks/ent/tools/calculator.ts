/** A basic pocket calculator: operations run as they are typed. Nothing is evaluated as code. */
export type Operator = '+' | '−' | '×' | '÷';
/** Keys that put a number made from the one shown in its place. */
type Unary = '√' | 'x²' | '1/x' | '%';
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
  | Unary
  | '±'
  | '='
  | '⌫'
  | 'C';

export interface Calculator {
  /** What the display shows, with a point for the decimal mark. */
  entry: string;
  /** The left side of the waiting operation. */
  left: number | null;
  operator: Operator | null;
  /** The next digit starts a new number: the entry is not one being typed. */
  fresh: boolean;
  /** An operator was just pressed: the right side of its operation is not there yet. */
  awaiting: boolean;
  /** ± was pressed before a number: the next digit starts a negative one. */
  minus: boolean;
  /** The last operation has no result. */
  failed: boolean;
}

export const CLEARED: Calculator = {
  entry: '0',
  left: null,
  operator: null,
  fresh: true,
  awaiting: false,
  minus: false,
  failed: false,
};

/** What the display shows: the entry, or the minus of a number not typed yet. */
export const shown = (state: Calculator) => (state.minus ? '-0' : state.entry);

const MAX_DIGITS = 15;

const OPERATIONS: Record<Operator, (a: number, b: number) => number> = {
  '+': (a, b) => a + b,
  '−': (a, b) => a - b,
  '×': (a, b) => a * b,
  '÷': (a, b) => a / b,
};

const UNARY: Record<Unary, (shown: number, state: Calculator) => number> = {
  '√': (n) => Math.sqrt(n),
  'x²': (n) => n * n,
  '1/x': (n) => 1 / n,
  // After + or − a percent is that share of the left side; else it is the number over 100.
  '%': (n, { left, operator }) =>
    operator === '+' || operator === '−' ? ((left ?? 0) * n) / 100 : n / 100,
};

const isUnary = (key: CalculatorKey): key is Unary => key in UNARY;

/**
 * The sign of the number shown changes. Right after an operator, or on a zero not being typed, the
 * sign belongs to the number that comes next; without one it changes nothing.
 */
function negate(state: Calculator): Calculator {
  if (state.awaiting || (state.fresh && Number(state.entry) === 0)) {
    return { ...state, minus: !state.minus };
  }
  const { entry } = state;
  return { ...state, entry: entry.startsWith('-') ? entry.slice(1) : `-${entry}` };
}

/** Rounds away the noise of binary fractions: 0.1 + 0.2 shows 0.3. */
function show(state: Calculator, value: number): Calculator {
  if (!Number.isFinite(value)) return { ...CLEARED, failed: true };
  const entry = String(Number(value.toPrecision(12)));
  return { ...state, entry, fresh: true, awaiting: false, minus: false, failed: false };
}

/** The state with a number being typed. */
const typing = (state: Calculator, entry: string): Calculator => ({
  ...state,
  entry,
  fresh: false,
  awaiting: false,
  minus: false,
  failed: false,
});

export function press(state: Calculator, key: CalculatorKey): Calculator {
  if (key === 'C') return CLEARED;
  const sign = state.minus ? '-' : '';
  // One character: `1/x` also sorts between the digits.
  if (key.length === 1 && key >= '0' && key <= '9') {
    const typed = state.fresh ? sign : state.entry;
    const entry = typed === '0' || typed === '-0' ? typed.replace('0', key) : typed + key;
    return entry.replace(/\D/g, '').length > MAX_DIGITS ? state : typing(state, entry);
  }
  if (key === '.') {
    if (state.fresh) return typing(state, `${sign}0.`);
    return state.entry.includes('.') ? state : typing(state, `${state.entry}.`);
  }
  if (state.failed) return state;
  if (key === '⌫') {
    if (state.minus) return { ...state, minus: false };
    // Right after an operator there is nothing to erase; a result is cleared as a whole.
    if (state.awaiting) return state;
    if (state.fresh) return { ...state, entry: '0' };
    const entry = state.entry.slice(0, -1);
    return { ...state, entry: entry === '' || entry === '-' ? '0' : entry };
  }
  if (key === '±') return negate(state);
  // After an operator, what is made of the number shown is the right side of the operation.
  if (isUnary(key)) return show(state, UNARY[key](Number(state.entry), state));
  // An operator pressed twice only changes the operation. Equals runs it on the number shown.
  const due = state.operator !== null && (key === '=' || !state.awaiting);
  const done = due
    ? show(state, OPERATIONS[state.operator as Operator](state.left ?? 0, Number(state.entry)))
    : state;
  if (done.failed) return done;
  // A typed −0 is a plain zero from here on.
  const entry = Number(done.entry) === 0 ? '0' : done.entry;
  const next = { ...done, entry, fresh: true, minus: false };
  if (key === '=') return { ...next, left: null, operator: null, awaiting: false };
  // Only the operators are left: digits returned above.
  return { ...next, left: Number(entry), operator: key as Operator, awaiting: true };
}

/**
 * The calculator key for a keyboard key, if it has one. The unshifted top row counts as digits by
 * its place, since the Kazakh layout has letters and punctuation there.
 */
export function calculatorKey({
  key,
  code,
  shiftKey,
}: {
  key: string;
  code: string;
  shiftKey: boolean;
}): CalculatorKey | null {
  const row = shiftKey ? null : /^Digit([0-9])$/.exec(code);
  if (row) return row[1] as CalculatorKey;
  if (/^[0-9]$/.test(key)) return key as CalculatorKey;
  const keys: Record<string, CalculatorKey> = {
    '.': '.',
    ',': '.',
    '+': '+',
    '-': '−',
    '*': '×',
    '/': '÷',
    '%': '%',
    '=': '=',
    Enter: '=',
    Backspace: '⌫',
    Delete: 'C',
  };
  return keys[key] ?? null;
}
