/**
 * Solubility in water of acids, bases and salts at room temperature, as the usual school table
 * gives it; textbooks differ on a few borderline salts.
 */
export const CATIONS = [
  'H⁺',
  'NH₄⁺',
  'K⁺',
  'Na⁺',
  'Ag⁺',
  'Ba²⁺',
  'Ca²⁺',
  'Mg²⁺',
  'Zn²⁺',
  'Cu²⁺',
  'Pb²⁺',
  'Fe²⁺',
  'Fe³⁺',
  'Al³⁺',
] as const;

export type Solubility = 'soluble' | 'slightly' | 'insoluble' | 'none' | 'water';

const CODES: Record<string, Solubility> = {
  s: 'soluble',
  l: 'slightly',
  i: 'insoluble',
  /** Decomposed by water, or there is no such compound. */
  x: 'none',
  '.': 'water',
};

/** One row per anion, one letter per cation in the order of `CATIONS`. */
const ROWS: [string, string][] = [
  ['OH⁻', '.sssxsliiiiiii'],
  ['Cl⁻', 'ssssissssslsss'],
  ['Br⁻', 'ssssissssslsss'],
  ['I⁻', 'ssssissssxisxs'],
  ['S²⁻', 'ssssislliiiixx'],
  ['SO₃²⁻', 'ssssiiillxilxx'],
  ['SO₄²⁻', 'sssslilsssisss'],
  ['NO₃⁻', 'ssssssssssssss'],
  ['PO₄³⁻', 'ssssiiiiiiiiii'],
  ['CO₃²⁻', 'ssssiiilixiixx'],
  ['SiO₃²⁻', 'ixssxiiiixiixx'],
  ['CH₃COO⁻', 'sssslsssssssxl'],
];

export const SOLUBILITY = ROWS.map(([anion, codes]) => ({
  anion,
  cells: [...codes].map((code) => CODES[code]),
}));
