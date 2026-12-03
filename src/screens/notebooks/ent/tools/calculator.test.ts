import { describe, expect, it } from 'vitest';
import {
  calculatorKey,
  CLEARED,
  press,
  shown,
  type Calculator,
  type CalculatorKey,
} from './calculator';

/** One key per character, except the two whose names are longer. */
const run = (keys: string): Calculator =>
  (keys.match(/x²|1\/x|./gu) ?? []).reduce(
    (state, key) => press(state, key as CalculatorKey),
    CLEARED,
  );

describe('calculator', () => {
  it('runs operations as they are typed', () => {
    expect(run('2+3×4=').entry).toBe('20');
    expect(run('9−12=').entry).toBe('-3');
    expect(run('7÷2=').entry).toBe('3.5');
  });

  it('hides binary noise', () => {
    expect(run('0.1+0.2=').entry).toBe('0.3');
  });

  it('keeps one decimal point and no leading zeros', () => {
    expect(run('007').entry).toBe('7');
    expect(run('1..5.').entry).toBe('1.5');
    expect(run('.5').entry).toBe('0.5');
  });

  it('only changes the operation when an operator is pressed twice', () => {
    expect(run('8+×2=').entry).toBe('16');
  });

  it('uses the number shown for both sides when equals follows the operator', () => {
    expect(run('5+=').entry).toBe('10');
  });

  it('takes roots, also inside an operation', () => {
    expect(run('9√').entry).toBe('3');
    expect(run('1+16√=').entry).toBe('5');
    expect(run('2+9√×3=').entry).toBe('15');
    expect(run('1+16√+1=').entry).toBe('6');
    // The root of the number shown stands in for a right side not typed.
    expect(run('9+√=').entry).toBe('12');
  });

  it('squares and inverts the number shown', () => {
    expect(run('3x²').entry).toBe('9');
    expect(run('41/x').entry).toBe('0.25');
    expect(run('2+3x²=').entry).toBe('11');
    expect(run('3+x²=').entry).toBe('12');
    expect(run('5x²2').entry).toBe('2');
    for (const keys of ['01/x', '4±√', '5÷01/x']) expect(run(keys).failed, keys).toBe(true);
    expect(run('01/x7')).toMatchObject({ failed: false, entry: '7' });
  });

  it('takes a percent of the left side after plus or minus, else a hundredth', () => {
    expect(run('200+10%').entry).toBe('20');
    expect(run('200+10%=').entry).toBe('220');
    expect(run('200−10%=').entry).toBe('180');
    expect(run('200×10%=').entry).toBe('20');
    expect(run('200÷10%=').entry).toBe('2000');
    expect(run('50%').entry).toBe('0.5');
    expect(run('2+3=%').entry).toBe('0.05');
    expect(run('200+10%+10%=').entry).toBe('242');
  });

  it('changes the sign of the number shown, or of the one about to be typed', () => {
    expect(run('7±').entry).toBe('-7');
    expect(run('7±±').entry).toBe('7');
    expect(run('12±3').entry).toBe('-123');
    expect(run('±5').entry).toBe('-5');
    expect(run('0±5').entry).toBe('-5');
    expect(run('±.5').entry).toBe('-0.5');
    expect(run('2+3=±').entry).toBe('-5');
    expect(run('2+3=±×2=').entry).toBe('-10');
    // A result is not typed on: the next digit starts anew.
    expect(run('2+3=±4').entry).toBe('4');
    expect(run('5×±3=').entry).toBe('-15');
    expect(run('9−±4=').entry).toBe('13');
    expect(run('5±⌫').entry).toBe('0');
  });

  it('forgets a sign that no number follows', () => {
    for (const keys of ['±', '5×±', '−±']) expect(shown(run(keys)), keys).toBe('-0');
    expect(shown(run('5×±±'))).toBe('5');
    expect(shown(run('5×±⌫'))).toBe('5');
    expect(run('5×±±3=').entry).toBe('15');
    expect(run('5÷±=').entry).toBe('1');
    expect(run('5×±+2=').entry).toBe('7');
    expect(run('9+±√=').entry).toBe('12');
    for (const keys of ['±=', '±0=', '±=±±', '±0=±±', '±0+']) {
      expect(shown(run(keys)), keys).toBe('0');
    }
  });

  it('goes on from a result as a pocket calculator does', () => {
    expect(run('2+3=×4=').entry).toBe('20');
    expect(run('2+3=7+1=').entry).toBe('8');
    expect(run('2+7=√').entry).toBe('3');
    expect(run('2+7=√+1=').entry).toBe('4');
    expect(run('2+7=√5').entry).toBe('5');
    expect(run('2+3==').entry).toBe('5');
  });

  it('erases the last digit of the number being typed', () => {
    expect(run('123⌫').entry).toBe('12');
    expect(run('1⌫').entry).toBe('0');
    expect(run('2+3=⌫').entry).toBe('0');
    expect(run('5+⌫+2=').entry).toBe('7');
    expect(run('5+⌫2=').entry).toBe('7');
    expect(run('5+12⌫=').entry).toBe('6');
  });

  it('says so when there is no result, until a new number or C', () => {
    for (const keys of ['1÷0=', '0−4=√']) expect(run(keys).failed).toBe(true);
    expect(run('1÷0=+').failed).toBe(true);
    expect(run('1÷0=7')).toMatchObject({ failed: false, entry: '7' });
    expect(run('1÷0=C')).toEqual(CLEARED);
  });

  it('stops at 15 digits', () => {
    expect(run('1234567890123456789').entry).toBe('123456789012345');
  });

  const typed = (key: string, code = '', shiftKey = false) =>
    calculatorKey({ key, code, shiftKey });

  it('maps the keyboard, with a comma as the decimal mark', () => {
    const keys = ['7', ',', '*', '/', '-', 'Enter', 'Backspace', 'Delete'];
    expect(keys.map((key) => typed(key))).toEqual(['7', '.', '×', '÷', '−', '=', '⌫', 'C']);
    expect(typed('%', 'Digit5', true)).toBe('%');
    expect(typed('a', 'KeyA')).toBeNull();
    expect(typed('Escape', 'Escape')).toBeNull();
  });

  it('reads the top row by its place, whatever the layout puts there', () => {
    expect(typed('ә', 'Digit2')).toBe('2');
    expect(typed('.', 'Digit7')).toBe('7');
    expect(typed('7', 'Numpad7')).toBe('7');
    // Shifted, the key says what it is.
    expect(typed('*', 'Digit8', true)).toBe('×');
    expect(typed('1', 'Digit1', true)).toBe('1');
  });

  it('agrees with plain left to right arithmetic on random chains', () => {
    // A fixed sequence, so that a failure can be repeated.
    let seed = 1;
    const random = (below: number) => {
      seed = (seed * 48271) % 2147483647;
      return seed % below;
    };
    const operators = ['+', '−', '×', '÷'] as const;
    type Operator = (typeof operators)[number];
    // Every number made is shown, and goes on, with 12 significant digits.
    const shown = (n: number) => Number(n.toPrecision(12));
    const made = (key: string, n: number, left: number, operator: Operator | null) => {
      if (key === '√') return shown(Math.sqrt(n));
      if (key === 'x²') return shown(n * n);
      if (key === '1/x') return shown(1 / n);
      return shown(operator === '+' || operator === '−' ? (left * n) / 100 : n / 100);
    };
    const unary = ['√', 'x²', '1/x', '%'];
    const used = new Set<string>();
    let finished = 0;
    for (let chain = 0; chain < 3000; chain++) {
      let keys = '';
      let total = 0;
      let operator: Operator | null = null;
      const length = 1 + random(5);
      for (let i = 0; i < length; i++) {
        let value: number;
        if (operator !== null && random(6) === 0) {
          // Nothing typed: a key that makes a number takes the one still shown, the left side.
          const key = unary[random(unary.length)];
          keys += key;
          value = made(key, total, total, operator);
        } else {
          // A number: perhaps negative from the start or after, perhaps with a digit too many.
          value = random(100);
          const before = random(6) === 0;
          if (before) keys += '±';
          keys += value;
          if (random(5) === 0) keys += `${random(10)}⌫`;
          const after = random(6) === 0;
          if (after) keys += '±';
          if (before !== after) value = -value;
          // And perhaps something made of it, once or twice.
          for (let times = random(8) - 5; times > 0 && Number.isFinite(value); times--) {
            const key = unary[random(unary.length)];
            keys += key;
            value = made(key, value, total, operator);
          }
        }
        if (operator === null) total = value;
        else if (operator === '+') total = shown(total + value);
        else if (operator === '−') total = shown(total - value);
        else if (operator === '×') total = shown(total * value);
        else total = shown(total / value);
        // A number that is none ends the chain where it came up.
        if (!Number.isFinite(value) || !Number.isFinite(total) || i === length - 1) break;
        // An operator, perhaps changed or followed by an erase that has nothing to take.
        if (random(5) === 0) keys += operators[random(4)];
        operator = operators[random(4)];
        keys += operator;
        if (random(5) === 0) keys += '⌫';
      }
      for (const key of keys.match(/x²|1\/x|[√%±]/g) ?? []) used.add(key);
      const state = run(`${keys}=`);
      if (!Number.isFinite(total)) expect(state.failed, keys).toBe(true);
      else {
        finished++;
        const slack = 1e-9 * Math.max(1, Math.abs(total));
        expect(Math.abs(Number(state.entry) - total), keys).toBeLessThanOrEqual(slack);
      }
    }
    expect(used.size).toBe(5);
    expect(finished).toBeGreaterThan(2000);
  });
});
