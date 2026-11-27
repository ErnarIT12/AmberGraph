import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import '@/i18n';
import { MAX_PASTED_BYTES, isPastedTextTooLarge, pastedTextBytes } from '@/lib/pastedText';
import { useLibraryStore } from '@/store/library';
import { PasteTextDialog } from './PasteTextDialog';

afterEach(() => vi.restoreAllMocks());

const text = () => screen.getByRole('textbox', { name: 'Text' });
const importButton = () => screen.getByRole('button', { name: 'Import' });

describe('isPastedTextTooLarge', () => {
  it('decides by length when it can and by bytes near the limit', () => {
    expect(isPastedTextTooLarge('a'.repeat(1000))).toBe(false);
    expect(isPastedTextTooLarge('a'.repeat(MAX_PASTED_BYTES + 1))).toBe(true);
    expect(isPastedTextTooLarge('a'.repeat(MAX_PASTED_BYTES))).toBe(false);
    expect(isPastedTextTooLarge('ө'.repeat(MAX_PASTED_BYTES / 2 + 1))).toBe(true);
    expect(isPastedTextTooLarge('ө'.repeat(MAX_PASTED_BYTES / 2))).toBe(false);
  });
});

describe('pastedTextBytes', () => {
  it('counts UTF-8 bytes, not characters', () => {
    expect(pastedTextBytes('abc')).toBe(3);
    expect(pastedTextBytes('Ә')).toBe(2);
    expect(pastedTextBytes('😀')).toBe(4);
  });
});

describe('PasteTextDialog', () => {
  it('keeps Import disabled until there is text and counts characters', () => {
    render(<PasteTextDialog onClose={() => undefined} />);
    expect(importButton()).toBeDisabled();
    fireEvent.change(text(), { target: { value: '   ' } });
    expect(importButton()).toBeDisabled();
    fireEvent.change(text(), { target: { value: 'Привет 😀' } });
    expect(importButton()).toBeEnabled();
    expect(screen.getByText('8 characters')).toBeInTheDocument();
  });

  it('refuses text above 2 MB with the localized message', () => {
    render(<PasteTextDialog onClose={() => undefined} />);
    fireEvent.change(text(), { target: { value: 'ө'.repeat(MAX_PASTED_BYTES / 2 + 1) } });
    expect(screen.getByRole('alert')).toHaveTextContent('up to 2 MB');
    expect(importButton()).toBeDisabled();
  });

  it('submits with Ctrl+Enter and closes on success', async () => {
    const importText = vi.spyOn(useLibraryStore.getState(), 'importText').mockResolvedValue(true);
    const onClose = vi.fn();
    render(<PasteTextDialog onClose={onClose} />);
    fireEvent.change(screen.getByRole('textbox', { name: 'Title' }), {
      target: { value: ' Notes ' },
    });
    fireEvent.change(text(), { target: { value: 'Body' } });
    await act(async () => {
      fireEvent.keyDown(text(), { key: 'Enter', ctrlKey: true });
    });
    expect(importText).toHaveBeenCalledWith('Notes', 'Body');
    expect(onClose).toHaveBeenCalled();
  });

  it('stays open and shows the error when the import fails', async () => {
    vi.spyOn(useLibraryStore.getState(), 'importText').mockImplementation(async () => {
      useLibraryStore.setState({ importError: 'no_text' });
      return false;
    });
    const onClose = vi.fn();
    render(<PasteTextDialog onClose={onClose} />);
    fireEvent.change(text(), { target: { value: 'Body' } });
    await act(async () => {
      fireEvent.click(importButton());
    });
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent('No text found');
  });
});
