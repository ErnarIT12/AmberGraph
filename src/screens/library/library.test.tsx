import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '@/i18n';
import { TooltipProvider } from '@/components/ui/Tooltip';
import { useLibraryStore } from '@/store/library';
import { AddLinkField } from './AddLinkField';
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
    expect(screen.getByText(/scan\.pdf: No text found/)).toBeInTheDocument();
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
      '1 file skipped: this file type can’t be imported',
    );
    useLibraryStore.setState({ rejected: 2 });
    rerender(<ImportStatus />);
    expect(screen.getByRole('status')).toHaveTextContent('2 files skipped: this file type');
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
    expect(
      screen.getByText(
        'The file, page or text is too large (PDF and EPUB files up to 300 MB, other files up to 50 MB, web pages up to 5 MB, pasted text up to 2 MB).',
      ),
    ).toBeInTheDocument();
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

describe('AddLinkField', () => {
  afterEach(() => vi.restoreAllMocks());

  const submit = async (field: HTMLElement, value: string) => {
    fireEvent.change(field, { target: { value } });
    fireEvent.submit(field.closest('form') as HTMLFormElement);
    await act(() => Promise.resolve());
  };

  it('rejects an address that is not http(s) without calling the backend', async () => {
    const importUrl = vi.spyOn(useLibraryStore.getState(), 'importUrl').mockResolvedValue(true);
    render(<AddLinkField />);
    const field = screen.getByRole('textbox', { name: 'Web link' });
    expect(screen.getByRole('button', { name: 'Add link' })).toBeDisabled();

    await submit(field, 'ftp://example.com');
    expect(screen.getByRole('alert')).toHaveTextContent('starts with http:// or https://');
    expect(field).toHaveAttribute('aria-invalid', 'true');
    expect(importUrl).not.toHaveBeenCalled();

    await submit(field, ' https://example.com/lesson ');
    expect(importUrl).toHaveBeenCalledWith('https://example.com/lesson');
    expect(field).toHaveValue('');
    expect(field).toHaveAttribute('aria-invalid', 'false');
  });

  it('keeps the address when the import fails, and says what leaves the device', async () => {
    vi.spyOn(useLibraryStore.getState(), 'importUrl').mockResolvedValue(false);
    render(<AddLinkField />);
    expect(screen.getByText(/Nothing else is sent/)).toBeInTheDocument();
    const field = screen.getByRole('textbox', { name: 'Web link' });
    await submit(field, 'https://example.com/x');
    expect(field).toHaveValue('https://example.com/x');
  });
});
