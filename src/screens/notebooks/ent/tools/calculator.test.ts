import { describe, expect, it } from 'vitest';
import { calculatorKey, CLEARED, press, type Calculator, type CalculatorKey } from './calculator';

const run = (keys: string): Calculator =>
  [...keys].reduce((state, key) => press(state, key as CalculatorKey), CLEARED);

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
  });

  it('erases the last digit of the number being typed', () => {
    expect(run('123⌫').entry).toBe('12');
    expect(run('1⌫').entry).toBe('0');
    expect(run('2+3=⌫').entry).toBe('0');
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

  it('maps the keyboard, with a comma as the decimal mark', () => {
    expect(['7', ',', '*', '/', '-', 'Enter', 'Backspace', 'Delete'].map(calculatorKey)).toEqual([
      '7',
      '.',
      '×',
      '÷',
      '−',
      '=',
      '⌫',
      'C',
    ]);
    expect(calculatorKey('a')).toBeNull();
    expect(calculatorKey('Escape')).toBeNull();
  });
});
