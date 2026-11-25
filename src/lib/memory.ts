/** FSRS retrievability buckets, see "Memory scale" in docs/design-system.md. */
export type MemoryLevel = 'strong' | 'good' | 'fading' | 'weak' | 'new';

export const MEMORY_LEVELS: readonly MemoryLevel[] = ['strong', 'good', 'fading', 'weak', 'new'];

/** Maps retrievability R (0..1), or null for a concept never studied, to a level. */
export function memoryLevel(retention: number | null): MemoryLevel {
  if (retention === null) return 'new';
  if (retention >= 0.9) return 'strong';
  if (retention >= 0.7) return 'good';
  if (retention >= 0.5) return 'fading';
  return 'weak';
}
