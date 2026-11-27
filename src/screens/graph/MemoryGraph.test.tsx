import { fireEvent, render } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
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

describe('MemoryGraph highlight, drag and colour', () => {
  const edges = [{ from: 'n0', to: 'n1' }];
  const draw = (props: Partial<Parameters<typeof MemoryGraph>[0]> = {}) =>
    render(
      <TooltipProvider>
        <MemoryGraph
          nodes={many(4)}
          edges={edges}
          viewBox={VIEW}
          ariaLabel="g"
          unit={1}
          {...props}
        />
      </TooltipProvider>,
    );
  const node = (container: HTMLElement, id: string) =>
    container.querySelector<SVGGElement>(`[data-concept-id="${id}"]`)!;

  it('lights the hovered node and its neighbours and dims the rest; Esc clears', () => {
    const { container } = draw();
    fireEvent.pointerEnter(node(container, 'n0'));
    expect(node(container, 'n0')).not.toHaveAttribute('data-dimmed');
    expect(node(container, 'n1')).not.toHaveAttribute('data-dimmed');
    expect(node(container, 'n2')).toHaveAttribute('data-dimmed');
    expect(node(container, 'n3')).toHaveAttribute('data-dimmed');
    fireEvent.keyDown(node(container, 'n0'), { key: 'Escape' });
    expect(container.querySelectorAll('[data-dimmed]')).toHaveLength(0);
  });

  it('highlights on keyboard focus too', () => {
    const { container } = draw();
    fireEvent.focus(node(container, 'n2'));
    expect(node(container, 'n0')).toHaveAttribute('data-dimmed');
    expect(node(container, 'n2')).not.toHaveAttribute('data-dimmed');
  });

  it('draws neutral nodes without memory colour, and no labels except the hovered one', () => {
    const { container } = draw({ memoryColour: false, showLabels: false });
    expect(container.querySelector('.fill-mem-good')).toBeNull();
    expect(container.querySelector('.fill-fg-faint')).not.toBeNull();
    expect(container.querySelectorAll('text')).toHaveLength(0);
    fireEvent.pointerEnter(node(container, 'n2'));
    expect(container.querySelectorAll('text')).toHaveLength(1);
  });

  it('drags a node past the slop and does not select it; a plain click selects', () => {
    SVGElement.prototype.setPointerCapture = vi.fn();
    SVGElement.prototype.hasPointerCapture = () => false;
    SVGElement.prototype.releasePointerCapture = vi.fn();
    const drag = { dragStart: vi.fn(), dragMove: vi.fn(), dragEnd: vi.fn() };
    const onSelect = vi.fn();
    const { container } = draw({ drag, onSelect });
    const n = node(container, 'n1');
    fireEvent.pointerDown(n, { button: 0, clientX: 10, clientY: 10, pointerId: 1 });
    fireEvent.pointerMove(n, { clientX: 12, clientY: 11, pointerId: 1 });
    expect(drag.dragStart).not.toHaveBeenCalled();
    fireEvent.pointerMove(n, { clientX: 40, clientY: 30, pointerId: 1 });
    expect(drag.dragStart).toHaveBeenCalledWith('n1', { x: 90, y: 0 });
    expect(drag.dragMove).toHaveBeenCalledWith('n1', { x: 90 + 30, y: 20 });
    fireEvent.pointerUp(n, { pointerId: 1 });
    fireEvent.click(n);
    expect(drag.dragEnd).toHaveBeenCalledWith('n1');
    expect(onSelect).not.toHaveBeenCalled();

    fireEvent.pointerDown(n, { button: 0, clientX: 10, clientY: 10, pointerId: 1 });
    fireEvent.pointerUp(n, { pointerId: 1 });
    fireEvent.click(n);
    expect(onSelect).toHaveBeenCalledWith('n1');
  });
});

describe('MemoryGraph per-frame cost', () => {
  it('renders 300 nodes with moving positions quickly and positions each node with one transform', () => {
    const nodes = many(300);
    const edges = nodes.slice(1).map((n, i) => ({ from: `n${i}`, to: n.id }));
    const at = (frame: number) =>
      new Map(nodes.map((n) => [n.id, { x: n.x + frame, y: n.y + frame / 2 }]));
    const ui = (frame: number) => (
      <TooltipProvider>
        <MemoryGraph
          nodes={nodes}
          edges={edges}
          positions={at(frame)}
          viewBox={VIEW}
          ariaLabel="g"
          unit={1}
        />
      </TooltipProvider>
    );
    const { container, rerender } = render(ui(0));
    expect(container.querySelectorAll('g[data-concept-id][transform]')).toHaveLength(300);
    // idle: no hover or focus rings are drawn
    expect(container.querySelectorAll('[data-concept-id] circle')).toHaveLength(300);
    const start = performance.now();
    for (let frame = 1; frame <= 10; frame++) rerender(ui(frame));
    const perFrame = (performance.now() - start) / 10;
    console.info(`MemoryGraph: ${perFrame.toFixed(1)} ms per frame at 300 nodes (jsdom)`);
    expect(perFrame).toBeLessThan(250);
  });
});
