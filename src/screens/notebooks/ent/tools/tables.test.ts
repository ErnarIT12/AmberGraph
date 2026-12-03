import { describe, expect, it } from 'vitest';
import { ELEMENTS, elementAt, GROUPS, PERIODS, placeOf } from './elements';
import { CATIONS, SOLUBILITY } from './solubility';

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

  it('keeps masses rising, apart from the known reversals', () => {
    const value = (mass: string) => Number(mass.replace(/[[\]]/g, ''));
    const falls = ELEMENTS.filter(
      (e, i) => i > 0 && value(e.mass) < value(ELEMENTS[i - 1].mass),
    ).map((e) => e.symbol);
    expect(falls).toEqual(['K', 'Ni', 'I', 'Pa', 'Np', 'Am', 'Hs']);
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
  const cell = (anion: string, cation: (typeof CATIONS)[number]) =>
    SOLUBILITY.find((row) => row.anion === anion)?.cells[CATIONS.indexOf(cation)];

  it('has a value for every pair', () => {
    for (const row of SOLUBILITY) {
      expect(row.cells).toHaveLength(CATIONS.length);
      expect(row.cells.every(Boolean)).toBe(true);
    }
    expect(new Set(SOLUBILITY.map((row) => row.anion)).size).toBe(SOLUBILITY.length);
  });

  it('agrees with the cases every student learns', () => {
    expect(cell('OH⁻', 'H⁺')).toBe('water');
    expect(cell('OH⁻', 'Na⁺')).toBe('soluble');
    expect(cell('OH⁻', 'Cu²⁺')).toBe('insoluble');
    expect(cell('Cl⁻', 'Ag⁺')).toBe('insoluble');
    expect(cell('Cl⁻', 'Pb²⁺')).toBe('slightly');
    expect(cell('SO₄²⁻', 'Ba²⁺')).toBe('insoluble');
    expect(cell('SO₄²⁻', 'Ca²⁺')).toBe('slightly');
    expect(cell('CO₃²⁻', 'Ca²⁺')).toBe('insoluble');
    expect(cell('CO₃²⁻', 'Al³⁺')).toBe('none');
    for (const cation of CATIONS) expect(cell('NO₃⁻', cation)).toBe('soluble');
  });
});
