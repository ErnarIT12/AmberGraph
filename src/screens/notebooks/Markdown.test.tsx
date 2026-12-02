import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TooltipProvider } from '@/components/ui/Tooltip';
import '@/i18n';
import type { Source } from '@/lib/api/notebooks';
import { mockIPC } from '@tauri-apps/api/mocks';
import { resetTauri } from '@/test/tauri';
import { useAppStore } from '@/store/app';
import { useLibraryStore } from '@/store/library';
import { Markdown } from './Markdown';

const SOURCES: Source[] = [
  {
    n: 2,
    document_id: 'calc',
    title: 'Calculus notes',
    quote: 'It is the slope of the tangent line.',
    start_utf16: 90,
    end_utf16: 127,
  },
];

const show = (text: string) =>
  render(
    <TooltipProvider>
      <Markdown text={text} sources={SOURCES} />
    </TooltipProvider>,
  );

beforeEach(() => {
  mockIPC(() => 'text');
});
afterEach(() => {
  resetTauri();
  useLibraryStore.setState({ note: null });
  useAppStore.setState({ route: 'notebooks' });
});

describe('Markdown', () => {
  it('never turns text into HTML elements', () => {
    const { container } = show('<img src=x onerror=alert(1)> <script>x</script> **ok**');
    expect(container.querySelector('img, script')).toBeNull();
    expect(container).toHaveTextContent('<img src=x onerror=alert(1)> <script>x</script> ok');
  });

  it('renders lists, bold and code as elements', () => {
    const { container } = show('## Topics\n\n- **Limits**\n- `f(x)`\n\n```\nlet a = 1;\n```');
    expect(screen.getByRole('heading', { name: 'Topics' })).toBeInTheDocument();
    expect(container.querySelectorAll('li')).toHaveLength(2);
    expect(container.querySelector('strong')).toHaveTextContent('Limits');
    expect(container.querySelector('pre')).toHaveTextContent('let a = 1;');
  });

  it('renders a known citation as a button with an accessible name and opens the passage', () => {
    show('The slope of the tangent [2].');
    const chip = screen.getByRole('button', { name: 'Source 2: Calculus notes' });
    expect(chip).toHaveTextContent('2');
    fireEvent.click(chip);
    expect(useAppStore.getState().route).toBe('library');
    expect(useLibraryStore.getState().note).toMatchObject({
      id: 'calc',
      citation: { start: 90, end: 127 },
    });
  });

  it('leaves a citation of an unknown passage as plain text', () => {
    show('Not given [7].');
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.getByText('Not given [7].')).toBeInTheDocument();
  });

  it('renders repeated sources without key collisions and leaves a missing number as text', () => {
    const errors = vi.spyOn(console, 'error');
    try {
      const { container } = show('Cited [2, 2, 7].');
      expect(screen.getAllByRole('button', { name: 'Source 2: Calculus notes' })).toHaveLength(2);
      expect(container).toHaveTextContent('[7]');
      expect(errors).not.toHaveBeenCalled();
    } finally {
      errors.mockRestore();
    }
  });

  it('shows a bracket group with no known passage exactly as written', () => {
    show('Between [0,1] and [03, 04] and a lone [7].');
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.getByText('Between [0,1] and [03, 04] and a lone [7].')).toBeInTheDocument();
  });

  it('keeps the spacing of the part of a group that has no passage', () => {
    const { container } = show('See [2, 07] and [2,7].');
    expect(screen.getAllByRole('button', { name: 'Source 2: Calculus notes' })).toHaveLength(2);
    // A chip hugs its word; what has no passage stays as spaced as it was written.
    expect(container.textContent).toBe('See2 [07] and2[7].');
  });

  it('keeps the space before a group whose first number has no passage', () => {
    const { container } = show('See [7, 2].');
    expect(container).toHaveTextContent('See [7]');
    expect(screen.getByRole('button', { name: 'Source 2: Calculus notes' })).toBeInTheDocument();
  });

  it('sets a long read in the reading face, with chips', () => {
    const { container } = render(
      <TooltipProvider>
        <Markdown reading text={'## Slope\n\nThe tangent [2].'} sources={SOURCES} />
      </TooltipProvider>,
    );
    expect(container.firstElementChild).toHaveClass('font-serif', 'text-chat');
    expect(screen.getByRole('button', { name: 'Source 2: Calculus notes' })).toBeInTheDocument();
  });

  it('hides the tutor memory note', () => {
    show('Good.\n<preference>likes examples</preference>');
    expect(screen.queryByText(/likes examples/)).toBeNull();
  });

  it('typesets formulas with KaTeX and keeps the source out of view', async () => {
    const { container } = show('Let $x^2$ be.\n\n$$\\frac{a}{b}$$');
    await waitFor(() => expect(container.querySelectorAll('.katex')).toHaveLength(2));
    expect(container.querySelector('.katex-display')).not.toBeNull();
    expect(container).not.toHaveTextContent('$$');
  });

  it('shows the source of a formula KaTeX rejects', async () => {
    await import('@/lib/katexRender');
    const { container } = show('Bad $\\notacommand{x}$ here');
    await waitFor(() => expect(container.querySelector('code')).not.toBeNull());
    expect(container.querySelector('.katex')).toBeNull();
  });

  it('does not run HTML inside a formula', async () => {
    const { container } = show('$\\text{<img src=x onerror=alert(1)>}$');
    await waitFor(() => expect(container.querySelector('.katex')).not.toBeNull());
    expect(container.querySelector('img')).toBeNull();
  });

  it('renders a table with real header cells, alignment and a scroll wrapper', () => {
    const { container } = show('| Term | Value |\n|:--|--:|\n| a | **1** |\n| b | `2` [2] |');
    expect(screen.getAllByRole('columnheader').map((th) => th.getAttribute('scope'))).toEqual([
      'col',
      'col',
    ]);
    expect(screen.getAllByRole('columnheader')[1]).toHaveStyle({ textAlign: 'right' });
    expect(container.querySelectorAll('tbody tr')).toHaveLength(2);
    expect(container.querySelector('td strong')).toHaveTextContent('1');
    expect(container.querySelector('table')?.parentElement).toHaveClass('overflow-x-auto');
    expect(screen.getByRole('button', { name: 'Source 2: Calculus notes' })).toBeInTheDocument();
  });

  it('labels a code block with its language and copies it', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    const { container } = show('```python\nprint(1)\n```');
    expect(container).toHaveTextContent('python');
    fireEvent.click(screen.getByRole('button', { name: 'Copy code' }));
    expect(writeText).toHaveBeenCalledWith('print(1)');
    expect(await screen.findByRole('status')).toHaveTextContent('Copied');
  });
});
