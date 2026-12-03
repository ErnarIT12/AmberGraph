import { describe, expect, it } from 'vitest';
import { ELEMENTS, elementAt, GROUPS, PERIODS, placeOf } from './elements';
import { ACTIVITY_SERIES, CATIONS, SOLUBILITY } from './solubility';

const SYMBOLS =
  'H He Li Be B C N O F Ne Na Mg Al Si P S Cl Ar K Ca Sc Ti V Cr Mn Fe Co Ni Cu Zn Ga Ge As Se ' +
  'Br Kr Rb Sr Y Zr Nb Mo Tc Ru Rh Pd Ag Cd In Sn Sb Te I Xe Cs Ba La Ce Pr Nd Pm Sm Eu Gd Tb ' +
  'Dy Ho Er Tm Yb Lu Hf Ta W Re Os Ir Pt Au Hg Tl Pb Bi Po At Rn Fr Ra Ac Th Pa U Np Pu Am Cm ' +
  'Bk Cf Es Fm Md No Lr Rf Db Sg Bh Hs Mt Ds Rg Cn Nh Fl Mc Lv Ts Og';

describe('periodic table', () => {
  it('holds the 118 elements in order of atomic number, each with a mass', () => {
    expect(ELEMENTS).toHaveLength(118);
    expect(ELEMENTS.map((e) => e.symbol).join(' ')).toBe(SYMBOLS);
    expect(ELEMENTS.every((e, i) => e.number === i + 1)).toBe(true);
    for (const { mass } of ELEMENTS) expect(mass).toMatch(/^(\d+\.\d+|\[\d+\])$/);
  });

  it('has the masses of the trial exam up to molybdenum, and its mass numbers', () => {
    const exam =
      'H 1.008, He 4.00, Li 6.94, Be 9.01, B 10.81, C 12.01, N 14.01, O 16.00, F 19.00, ' +
      'Ne 20.18, Na 22.99, Mg 24.31, Al 26.98, Si 28.09, P 30.97, S 32.06, Cl 35.45, Ar 39.95, ' +
      'K 39.10, Ca 40.08, Sc 44.96, Ti 47.87, V 50.94, Cr 52.00, Mn 54.94, Fe 55.85, Co 58.93, ' +
      'Ni 58.69, Cu 63.55, Zn 65.38, Ga 69.72, Ge 72.63, As 74.92, Se 78.97, Br 79.90, ' +
      'Kr 83.80, Rb 85.47, Sr 87.62, Y 88.91, Zr 91.22, Nb 92.91, Mo 95.95';
    const shown = ELEMENTS.map((e) => `${e.symbol} ${e.mass}`);
    expect(shown.slice(0, 42)).toEqual(exam.split(', '));
    const numbers = 'Tc [98], Sg [271], Hs [277], Mt [276], Rg [280], Nh [284], Fl [289], Mc [288]';
    for (const element of numbers.split(', ')) expect(shown).toContain(element);
  });

  it('keeps masses rising, apart from the known reversals', () => {
    const value = (mass: string) => Number(mass.replace(/[[\]]/g, ''));
    const falls = ELEMENTS.filter(
      (e, i) => i > 0 && value(e.mass) < value(ELEMENTS[i - 1].mass),
    ).map((e) => e.symbol);
    expect(falls).toEqual(['K', 'Ni', 'I', 'Pa', 'Np', 'Am', 'Bh', 'Mt', 'Rg', 'Nh', 'Mc']);
  });

  it('gives every element its own cell', () => {
    const cells = ELEMENTS.map((e) => {
      const place = placeOf(e.number);
      expect(place.period).toBeLessThanOrEqual(PERIODS);
      expect(place.group).toBeGreaterThanOrEqual(1);
      expect(place.group).toBeLessThanOrEqual(GROUPS);
      return `${place.series ?? 'main'} ${place.period} ${place.group}`;
    });
    expect(new Set(cells).size).toBe(118);
  });

  it('puts the families where they belong', () => {
    const group = (n: number) =>
      Array.from({ length: PERIODS }, (_, i) => elementAt(i + 1, n)?.symbol).filter(Boolean);
    expect(group(1)).toEqual(['H', 'Li', 'Na', 'K', 'Rb', 'Cs', 'Fr']);
    expect(group(11)).toEqual(['Cu', 'Ag', 'Au', 'Rg']);
    expect(group(17)).toEqual(['F', 'Cl', 'Br', 'I', 'At', 'Ts']);
    expect(group(18)).toEqual(['He', 'Ne', 'Ar', 'Kr', 'Xe', 'Rn', 'Og']);
    expect(elementAt(6, 3)).toBeNull();
    expect(elementAt(6, 4)?.symbol).toBe('Hf');
    expect(elementAt(1, 2)).toBeNull();
  });
});

describe('solubility table', () => {
  // The trial exam's table, in its order. R soluble, M slightly, N insoluble, - decomposes or does
  // not exist, . blank (water).
  const EXAM = `
H⁺ Li⁺ NH₄⁺ K⁺ Na⁺ Ag⁺ Ba²⁺ Ca²⁺ Mg²⁺ Zn²⁺ Mn²⁺ Cu²⁺ Hg²⁺ Pb²⁺ Fe²⁺ Fe³⁺ Al³⁺ Cr³⁺ Sn²⁺ Sr²⁺
OH⁻      . R R R R - R M N N N N - N N N N N N M
NO₃⁻     R R R R R R R R R R R R R R R R R R - R
F⁻       R M R R R R M N N M M R - N M M M N R M
Cl⁻      R R R R R N R R R R R R R M R R R R R R
Br⁻      R R R R R N R R R R R R M M R R R R R R
I⁻       R R R R R N R R R R R - N N R - R - M R
S²⁻      R R R R R N R - - N N N N N N - - - N R
SO₃²⁻    R R R R R N N N M M N - N N M - - - - N
SO₄²⁻    R R R R R M N M R R R R R N R R R R R N
CO₃²⁻    R R R R R N N N N N N - N N N - - - - N
SiO₃²⁻   N R - R R N N N - N N N - N N - N - - N
PO₄³⁻    R N R R R N N N N N N N N N N M N N N N
CrO₄²⁻   R R R R R N N M R N N N - N - - - - - M
CH₃COO⁻  R R R R R R R R R R R R R R R R M R R R`;
  const LETTERS: Record<string, string> = {
    R: 'soluble',
    M: 'slightly',
    N: 'insoluble',
    '-': 'none',
    '.': 'water',
  };

  it('is the exam table, whole and in its order', () => {
    const [head, ...rows] = EXAM.trim()
      .split('\n')
      .map((line) => line.trim().split(/\s+/));
    expect([...CATIONS]).toEqual(head);
    expect(CATIONS).toHaveLength(20);
    expect(SOLUBILITY.map((row) => row.anion)).toEqual(rows.map(([anion]) => anion));
    expect(SOLUBILITY).toHaveLength(14);
    for (const [i, [anion, ...letters]] of rows.entries()) {
      expect(letters).toHaveLength(head.length);
      letters.forEach((letter, j) => {
        expect(SOLUBILITY[i].cells[j], `${anion} ${head[j]}`).toBe(LETTERS[letter]);
      });
    }
  });

  it('has the activity series of metals as the exam has it', () => {
    expect(ACTIVITY_SERIES.join(' ')).toBe(
      'Li K Ba Ca Na Mg Al Mn Zn Cr Fe Co Sn Pb H₂ Cu Hg Ag Au',
    );
  });
});
