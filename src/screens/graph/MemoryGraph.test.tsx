import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { TooltipProvider } from '@/components/ui/Tooltip';
import { MemoryGraph, type GraphNodeView } from './MemoryGraph';

const VIEW = { x: 0, y: 0, width: 1000, height: 800 };
const many = (count: number, emphasised = -1): GraphNodeView[] =>
  Array.from({ length: count }, (_, i) => ({
    id: `n${i}`,
    x: (i % 10) * 90,
    y: Math.floor(i / 10) * 90,
    retention: 0.8,
    label: `Concept ${i}`,
    description: `Concept ${i}: 80% retained`,
    emphasis: i === emphasised,
  }));

function labels(props: Partial<Parameters<typeof MemoryGraph>[0]> & { nodes: GraphNodeView[] }) {
  const { container } = render(
    <TooltipProvider>
      <MemoryGraph edges={[]} viewBox={VIEW} ariaLabel="graph" unit={1} {...props} />
    </TooltipProvider>,
  );
  return [...container.querySelectorAll('text')].map((el) => el.textContent);
}

describe('MemoryGraph labels', () => {
  it('labels every node up to 40', () => {
    expect(labels({ nodes: many(40) })).toHaveLength(40);
  });

  it('above 40 labels only weak or due concepts, the selection and its neighbours', () => {
    expect(labels({ nodes: many(60) })).toEqual([]);
    expect(labels({ nodes: many(60, 7) })).toEqual(['Concept 7']);
    const found = labels({
      nodes: many(60),
      edges: [{ from: 'n1', to: 'n2' }],
      selectedId: 'n1',
    });
    expect(found).toEqual(['Concept 1', 'Concept 2']);
  });

  it('labels everything once zoomed in', () => {
    expect(labels({ nodes: many(60), labelAll: true })).toHaveLength(60);
  });

  it('keeps labels the same size on screen: font size follows the unit', () => {
    const size = (unit: number) => {
      const { container } = render(
        <TooltipProvider>
          <MemoryGraph nodes={many(3)} edges={[]} viewBox={VIEW} ariaLabel="g" unit={unit} />
        </TooltipProvider>,
      );
      return Number(container.querySelector('text')?.getAttribute('font-size'));
    };
    expect(size(2)).toBe(2 * size(1));
  });

  it('has one tab stop', () => {
    const { container } = render(
      <TooltipProvider>
        <MemoryGraph nodes={many(5)} edges={[]} viewBox={VIEW} ariaLabel="g" unit={1} />
      </TooltipProvider>,
    );
    expect(container.querySelectorAll('[data-concept-id][tabindex="0"]')).toHaveLength(1);
    expect(container.querySelectorAll('[data-concept-id][tabindex="-1"]')).toHaveLength(4);
  });
});
