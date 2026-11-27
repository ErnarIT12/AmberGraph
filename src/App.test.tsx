import { fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import '@/i18n';
import App from '@/App';
import { useLibraryStore } from '@/store/library';

describe('App', () => {
  beforeEach(() => useLibraryStore.setState({ unavailable: false }));

  it('opens on the notebooks home with the top bar and no sidebar', () => {
    render(<App />);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Notebooks');
    expect(screen.queryByRole('complementary', { name: 'Sidebar' })).not.toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: 'Main navigation' })).not.toBeInTheDocument();
    expect(screen.getByRole('searchbox', { name: 'Search notebooks' })).toBeVisible();
    expect(screen.queryByText(/due today/i)).not.toBeInTheDocument();
  });

  it('opens the new-notebook sheet from the top bar', () => {
    render(<App />);
    fireEvent.click(
      within(screen.getByRole('banner')).getByRole('button', { name: 'New notebook' }),
    );
    expect(screen.getByRole('dialog')).toBeVisible();
  });
});
