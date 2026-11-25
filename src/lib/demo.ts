/** Number of cards the demo data pretends are due. */
export const DEMO_DUE = 12;

/** True when the URL has `?demo=1`: screens render their populated state with sample data. */
export function isDemo(): boolean {
  if (typeof window === 'undefined') return false;
  return new URLSearchParams(window.location.search).get('demo') === '1';
}
