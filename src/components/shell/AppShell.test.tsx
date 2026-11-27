import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import '@/i18n';
import App from '@/App';
import { useAppStore } from '@/store/app';
import { useThemeStore } from '@/store/theme';

afterEach(() => {
  act(() => {
    useAppStore.setState({ route: 'notebooks', from: 'notebooks', settingsSection: 'general' });
    useThemeStore.getState().setMode('system');
  });
});

describe('shell', () => {
  it('has a top bar with search, New notebook, Library, Graph, Settings and Commands', () => {
    render(<App />);
    const bar = screen.getByRole('banner');
    expect(within(bar).getByRole('searchbox', { name: 'Search notebooks' })).toBeVisible();
    for (const name of ['New notebook', 'Library', 'Graph', 'Settings', 'Open command palette']) {
      expect(within(bar).getByRole('button', { name })).toBeVisible();
    }
    expect(screen.queryByRole('complementary')).not.toBeInTheDocument();
  });

  it('opens Library and Graph from the bar and returns with Back', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Library' }));
    expect(useAppStore.getState().route).toBe('library');
    expect(screen.queryByRole('button', { name: 'New notebook' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(useAppStore.getState().route).toBe('notebooks');
    fireEvent.click(screen.getByRole('button', { name: 'Graph' }));
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(/memory graph/i);
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(useAppStore.getState().route).toBe('notebooks');
  });

  it('keeps the skip link as the first tab stop', () => {
    render(<App />);
    const skip = screen.getByRole('link', { name: 'Skip to content' });
    expect(skip.compareDocumentPosition(screen.getByRole('banner'))).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
    fireEvent.click(skip);
    expect(screen.getByRole('main')).toHaveFocus();
  });

  it('opens Settings with Ctrl+, and with Cmd+,', () => {
    render(<App />);
    fireEvent.keyDown(window, { key: ',', ctrlKey: true });
    expect(useAppStore.getState().route).toBe('settings');
    act(() => useAppStore.getState().navigate('library'));
    fireEvent.keyDown(window, { key: ',', metaKey: true });
    expect(useAppStore.getState().route).toBe('settings');
  });

  it('no longer has Today or Review destinations', () => {
    render(<App />);
    expect(screen.queryByRole('button', { name: 'Today' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Review' })).not.toBeInTheDocument();
  });
});

describe('settings', () => {
  it('shows a category list and switches the detail pane', () => {
    render(<App />);
    act(() => useAppStore.getState().navigate('settings'));
    const list = screen.getByRole('navigation', { name: 'Settings categories' });
    expect(
      within(list)
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).toEqual(['General', 'Appearance', 'AI models', 'Privacy', 'About']);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('General');
    fireEvent.click(within(list).getByRole('button', { name: 'Privacy' }));
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Privacy');
    expect(within(list).getByRole('button', { name: 'Privacy' })).toHaveAttribute(
      'aria-current',
      'page',
    );
  });

  it('switches theme from the appearance thumbnails', () => {
    render(<App />);
    act(() => useAppStore.getState().openSettings('appearance'));
    const group = screen.getByRole('radiogroup', { name: 'Appearance' });
    fireEvent.click(within(group).getByRole('radio', { name: 'Dark' }));
    expect(useThemeStore.getState().mode).toBe('dark');
    expect(document.documentElement.dataset.theme).toBe('dark');
    fireEvent.click(within(group).getByRole('radio', { name: 'Auto' }));
    expect(useThemeStore.getState().mode).toBe('system');
    expect(within(group).getByRole('radio', { name: 'Auto' })).toBeChecked();
  });

  it('lists the providers in three sections, disabled outside the desktop app', () => {
    render(<App />);
    act(() => useAppStore.getState().openSettings('ai'));
    expect(screen.getByText(/Keys are stored in your system keychain/)).toBeVisible();
    for (const section of ['Leading providers', 'More providers', 'On this device']) {
      expect(screen.getByRole('heading', { name: section })).toBeVisible();
    }
    expect(screen.getAllByText('Not connected')).toHaveLength(8);
    expect(screen.getByRole('button', { name: 'Add key… OpenAI' })).toBeDisabled();
    expect(screen.getByText('Connecting models works in the desktop app.')).toBeVisible();
  });

  it('shows the app version, license and copyright on About', () => {
    render(<App />);
    act(() => useAppStore.getState().openSettings('about'));
    expect(screen.getByTestId('app-version')).toHaveTextContent(/^\d+\.\d+\.\d+/);
    expect(screen.getByText('AGPL-3.0')).toBeVisible();
    expect(screen.getByText('© 2026 Ernar and the Amber contributors')).toBeVisible();
  });
});
