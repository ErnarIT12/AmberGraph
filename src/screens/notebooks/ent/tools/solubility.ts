/**
 * Solubility in water of acids, bases and salts, and the activity series of metals, as the trial
 * exam of the National Testing Centre of Kazakhstan gives them (prob-ent.testcenter.kz, read on
 * 2026-12-03). Only the values are the exam's.
 */
export const CATIONS = [
  'H⁺',
  'Li⁺',
  'NH₄⁺',
  'K⁺',
  'Na⁺',
  'Ag⁺',
  'Ba²⁺',
  'Ca²⁺',
  'Mg²⁺',
  'Zn²⁺',
  'Mn²⁺',
  'Cu²⁺',
  'Hg²⁺',
  'Pb²⁺',
  'Fe²⁺',
  'Fe³⁺',
  'Al³⁺',
  'Cr³⁺',
  'Sn²⁺',
  'Sr²⁺',
] as const;

export type Solubility = 'soluble' | 'slightly' | 'insoluble' | 'none' | 'water';

const CODES: Record<string, Solubility> = {
  R: 'soluble',
  M: 'slightly',
  N: 'insoluble',
  /** Decomposes in water, or there is no such compound. */
  '-': 'none',
  /** Left blank: hydrogen and hydroxide make water. */
  '.': 'water',
};

/** One row per anion, one letter per cation in the order of `CATIONS`. */
const ROWS: [string, string][] = [
  ['OH⁻', '.RRRR-RMNNNN-NNNNNNM'],
  ['NO₃⁻', 'RRRRRRRRRRRRRRRRRR-R'],
  ['F⁻', 'RMRRRRMNNMMR-NMMMNRM'],
  ['Cl⁻', 'RRRRRNRRRRRRRMRRRRRR'],
  ['Br⁻', 'RRRRRNRRRRRRMMRRRRRR'],
  ['I⁻', 'RRRRRNRRRRR-NNR-R-MR'],
  ['S²⁻', 'RRRRRNR--NNNNNN---NR'],
  ['SO₃²⁻', 'RRRRRNNNMMN-NNM----N'],
  ['SO₄²⁻', 'RRRRRMNMRRRRRNRRRRRN'],
  ['CO₃²⁻', 'RRRRRNNNNNN-NNN----N'],
  ['SiO₃²⁻', 'NR-RRNNN-NNN-NN-N--N'],
  ['PO₄³⁻', 'RNRRRNNNNNNNNNNMNNNN'],
  ['CrO₄²⁻', 'RRRRRNNMRNNN-N-----M'],
  ['CH₃COO⁻', 'RRRRRRRRRRRRRRRRMRRR'],
];

export const SOLUBILITY = ROWS.map(([anion, codes]) => ({
  anion,
  cells: [...codes].map((code) => CODES[code]),
}));

/** Metals from the most active to the least, with hydrogen where it falls among them. */
export const ACTIVITY_SERIES = 'Li K Ba Ca Na Mg Al Mn Zn Cr Fe Co Sn Pb H₂ Cu Hg Ag Au'.split(' ');
