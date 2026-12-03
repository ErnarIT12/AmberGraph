import { Calculator, FlaskConical, Grid3x3, type LucideIcon } from 'lucide-react';
import type { EntSubject } from '@/lib/api/ent';

export type Tool = 'calculator' | 'periodic' | 'solubility';

export const TOOL_ICONS: Record<Tool, LucideIcon> = {
  calculator: Calculator,
  periodic: Grid3x3,
  solubility: FlaskConical,
};

const WITH_CALCULATOR: readonly EntSubject[] = [
  'mathematics',
  'mathematical_literacy',
  'physics',
  'chemistry',
  'biology',
  'informatics',
  'geography',
];

/** The reference tools a drill of the subject offers. */
export function toolsFor(subject: EntSubject): Tool[] {
  return [
    ...(WITH_CALCULATOR.includes(subject) ? (['calculator'] as const) : []),
    ...(subject === 'chemistry' ? (['periodic', 'solubility'] as const) : []),
  ];
}
