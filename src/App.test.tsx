import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import '@/i18n';
import App from '@/App';

describe('App', () => {
  it('opens on Today with one onboarding card and no stat filler outside Tauri', () => {
    render(<App />);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Today');
    expect(screen.getByRole('navigation', { name: 'Main navigation' })).toBeInTheDocument();
    expect(screen.getByRole('complementary', { name: 'Sidebar' })).toBeInTheDocument();
    expect(
      screen.getByRole('group', { name: /drop pdfs, notes or text files here/i }),
    ).toBeVisible();
    expect(screen.getByRole('button', { name: /connect an ai model in settings/i })).toBeVisible();
    expect(screen.queryByText(/due today/i)).not.toBeInTheDocument();
    expect(screen.queryByRole('contentinfo')).not.toBeInTheDocument();
  });

  it('shows an inline note instead of importing', () => {
    render(<App />);
    expect(screen.queryByText('Import arrives in the next update')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Import…' }));
    expect(screen.getByRole('status')).toHaveTextContent('Import arrives in the next update');
  });

  it('shows the same note when a file is dropped', () => {
    render(<App />);
    const zone = screen.getByRole('group', { name: /drop pdfs/i });
    fireEvent.drop(zone, { dataTransfer: { files: [] } });
    expect(screen.getByRole('status')).toHaveTextContent('Import arrives in the next update');
  });
});
