/**
 * The chemical elements in order of atomic number: symbol and atomic mass, as the periodic table
 * of the trial exam of the National Testing Centre of Kazakhstan gives them
 * (prob-ent.testcenter.kz, read on 2026-12-03). A mass in brackets is a mass number.
 */
const TABLE = `
H 1.008, He 4.00,
Li 6.94, Be 9.01, B 10.81, C 12.01, N 14.01, O 16.00, F 19.00, Ne 20.18,
Na 22.99, Mg 24.31, Al 26.98, Si 28.09, P 30.97, S 32.06, Cl 35.45, Ar 39.95,
K 39.10, Ca 40.08, Sc 44.96, Ti 47.87, V 50.94, Cr 52.00, Mn 54.94, Fe 55.85,
Co 58.93, Ni 58.69, Cu 63.55, Zn 65.38, Ga 69.72, Ge 72.63, As 74.92, Se 78.97,
Br 79.90, Kr 83.80,
Rb 85.47, Sr 87.62, Y 88.91, Zr 91.22, Nb 92.91, Mo 95.95, Tc [98], Ru 101.07,
Rh 102.91, Pd 106.42, Ag 107.87, Cd 112.41, In 114.82, Sn 118.71, Sb 121.76, Te 127.60,
I 126.90, Xe 131.29,
Cs 132.91, Ba 137.33, La 138.91, Ce 140.12, Pr 140.91, Nd 144.24, Pm [145], Sm 150.36,
Eu 151.96, Gd 157.25, Tb 158.93, Dy 162.50, Ho 164.93, Er 167.26, Tm 168.93, Yb 173.05,
Lu 174.97, Hf 178.49, Ta 180.95, W 183.84, Re 186.21, Os 190.23, Ir 192.22, Pt 195.08,
Au 196.97, Hg 200.59, Tl 204.38, Pb 207.2, Bi 208.98, Po [209], At [210], Rn [222],
Fr [223], Ra [226], Ac [227], Th 232.04, Pa 231.04, U 238.03, Np [237], Pu [244],
Am [243], Cm [247], Bk [247], Cf [251], Es [252], Fm [257], Md [258], No [259],
Lr [262], Rf [267], Db [268], Sg [271], Bh [270], Hs [277], Mt [276], Ds [281],
Rg [280], Cn [285], Nh [284], Fl [289], Mc [288], Lv [293], Ts [294], Og [294]
`;

export interface Element {
  number: number;
  symbol: string;
  mass: string;
}

export const ELEMENTS: readonly Element[] = TABLE.trim()
  .split(/,\s*/)
  .map((entry, i) => {
    const [symbol, mass] = entry.split(' ');
    return { number: i + 1, symbol, mass };
  });

export const GROUPS = 18;
export const PERIODS = 7;
/** The rows under the table: lanthanides and actinides. */
export const SERIES = [
  { period: 6, first: 57, last: 71 },
  { period: 7, first: 89, last: 103 },
] as const;

/** The element in a cell of the main table; group 3 of periods 6 and 7 stands for a series. */
export function elementAt(period: number, group: number): Element | null {
  return (
    ELEMENTS.find((element) => {
      const place = placeOf(element.number);
      return place.series === null && place.period === period && place.group === group;
    }) ?? null
  );
}

/** Where an element sits: `series` is its row under the table, or null in the main table. */
export function placeOf(number: number): { period: number; group: number; series: 0 | 1 | null } {
  const series = SERIES.findIndex((s) => number >= s.first && number <= s.last);
  if (series >= 0) {
    const { period, first } = SERIES[series];
    return { period, group: number - first + 3, series: series as 0 | 1 };
  }
  const place = (period: number, group: number) => ({ period, group, series: null });
  if (number <= 2) return place(1, number === 1 ? 1 : GROUPS);
  if (number <= 4) return place(2, number - 2);
  if (number <= 10) return place(2, number + 8);
  if (number <= 12) return place(3, number - 10);
  if (number <= 18) return place(3, number);
  if (number <= 36) return place(4, number - 18);
  if (number <= 54) return place(5, number - 36);
  if (number <= 56) return place(6, number - 54);
  if (number <= 86) return place(6, number - 68);
  if (number <= 88) return place(7, number - 86);
  return place(7, number - 100);
}
