import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import '@/i18n';
import { TooltipProvider } from '@/components/ui/Tooltip';
import { useLibraryStore } from '@/store/library';
import { ImportStatus } from './ImportStatus';
import { NoteReader } from './NoteReader';
import { Snippet } from './Snippet';
import { SkippedBanner } from './SkippedBanner';

beforeEach(() => useLibraryStore.setState({ lastImport: null, importError: null, rejected: 0 }));

describe('Snippet', () => {
  it('renders matches as <mark> and never turns snippet text into markup', () => {
    const { container } = render(
      <p>
        <Snippet
          text={'before <script>window.pwned = 1</script> ⟦<img src=x onerror=alert(1)>⟧ after'}
        />
      </p>,
    );
    expect(container.querySelector('script')).toBeNull();
    expect(container.querySelector('img')).toBeNull();
    const marks = container.querySelectorAll('mark');
    expect(marks).toHaveLength(1);
    expect(marks[0].textContent).toBe('<img src=x onerror=alert(1)>');
    expect(container.textContent).toContain('<script>window.pwned = 1</script>');
    expect(container.textContent).not.toMatch(/[⟦⟧]/);
  });
});

describe('ImportStatus', () => {
  it('shows the counts and lists each failure with a localized reason', () => {
    useLibraryStore.setState({
      lastImport: {
        imported: 2,
        existing: 1,
        failed: [{ path: '/books/scan.pdf', error: 'no_text' }],
      },
    });
    render(<ImportStatus />, { wrapper: TooltipProvider });
    expect(screen.getByRole('status')).toHaveTextContent(
      '2 imported · 1 already in library · 1 failed',
    );
    expect(screen.getByText(/scan\.pdf: This PDF has no text layer/)).toBeInTheDocument();
  });

  it('offers Open Library only after something landed in the library', () => {
    useLibraryStore.setState({
      lastImport: { imported: 0, existing: 0, failed: [{ path: '/a.md', error: 'io' }] },
    });
    const { rerender } = render(<ImportStatus onOpenLibrary={() => undefined} />, {
      wrapper: TooltipProvider,
    });
    expect(screen.queryByRole('button', { name: 'Open Library' })).not.toBeInTheDocument();
    useLibraryStore.setState({ lastImport: { imported: 1, existing: 0, failed: [] } });
    rerender(<ImportStatus onOpenLibrary={() => undefined} />);
    expect(screen.getByRole('button', { name: 'Open Library' })).toBeInTheDocument();
  });
});

describe('ImportStatus rejected items', () => {
  it('explains skipped drops with the right plural', () => {
    useLibraryStore.setState({ rejected: 1 });
    const { rerender } = render(<ImportStatus />, { wrapper: TooltipProvider });
    expect(screen.getByRole('status')).toHaveTextContent(
      '1 file skipped: only PDF, Markdown and text files can be imported',
    );
    useLibraryStore.setState({ rejected: 2 });
    rerender(<ImportStatus />);
    expect(screen.getByRole('status')).toHaveTextContent('2 files skipped: only PDF');
  });
});

describe('SkippedBanner', () => {
  it('names the count and lists path and reason', () => {
    render(
      <SkippedBanner
        skipped={[
          { path: 'notes/a.md', error: 'invalid_text' },
          { path: 'notes/b.md', error: 'too_large' },
        ]}
      />,
    );
    expect(screen.getByText('2 files were skipped')).toBeInTheDocument();
    expect(screen.getByText('notes/a.md')).toBeInTheDocument();
    expect(screen.getByText('The file is larger than 50 MB.')).toBeInTheDocument();
  });
});

describe('NoteReader', () => {
  it('hides frontmatter and marks the cited range', () => {
    const text = '---\nid: x\n---\nПервая строка 😀 и вторая';
    const start = text.indexOf('😀');
    render(
      <NoteReader
        note={{ id: 'x', title: 'Заметка', text, citation: { start, end: start + 2 }, error: null }}
      />,
    );
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Заметка');
    const article = screen.getByRole('article');
    expect(article).not.toHaveTextContent('id: x');
    expect(article).toHaveTextContent('Первая строка 😀 и вторая');
    expect(article.querySelector('mark')?.textContent).toBe('😀');
  });
});
