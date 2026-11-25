import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import '@/i18n';
import App from '@/App';
import { useAppStore } from '@/store/app';
import { useThemeStore } from '@/store/theme';

afterEach(() => {
  act(() => {
    useAppStore.setState({ route: 'today', settingsSection: 'general', sidebarOpen: true });
    useThemeStore.getState().setMode('system');
  });
});

describe('shell', () => {
  it('lists Today, Library, Review and Graph with Settings pinned last', () => {
    render(<App />);
    const nav = screen.getByRole('navigation', { name: 'Main navigation' });
    const names = within(nav)
      .getAllByRole('button')
      .map((button) => button.textContent);
    expect(names).toEqual(['Today', 'Library', 'Review', 'Graph', 'Settings']);
    expect(within(nav).getByRole('button', { name: 'Today' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    fireEvent.click(within(nav).getByRole('button', { name: 'Graph' }));
    expect(within(nav).getByRole('button', { name: 'Graph' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(/memory graph/i);
  });

  it('keeps the sidebar footer free of status pills', () => {
    render(<App />);
    const sidebar = screen.getByRole('complementary', { name: 'Sidebar' });
    expect(within(sidebar).queryByText('Local only')).not.toBeInTheDocument();
    expect(within(sidebar).queryByText('No AI connected')).not.toBeInTheDocument();
  });

  it('collapses the sidebar with Ctrl+\\ and makes it inert', () => {
    render(<App />);
    const sidebar = screen.getByRole('complementary', { name: 'Sidebar' });
    expect(sidebar).toHaveAttribute('data-open', 'true');
    fireEvent.keyDown(window, { key: '\\', ctrlKey: true });
    expect(sidebar).toHaveAttribute('data-open', 'false');
    expect(sidebar).toHaveAttribute('inert');
    // The toolbar offers its own toggle while the sidebar is away.
    expect(screen.getAllByRole('button', { name: 'Toggle sidebar' })).toHaveLength(2);
  });

  it('opens Settings with Ctrl+, and with Cmd+,', () => {
    render(<App />);
    fireEvent.keyDown(window, { key: ',', ctrlKey: true });
    expect(useAppStore.getState().route).toBe('settings');
    act(() => useAppStore.getState().navigate('today'));
    fireEvent.keyDown(window, { key: ',', metaKey: true });
    expect(useAppStore.getState().route).toBe('settings');
  });

  it('has no inspector panel', () => {
    render(<App />);
    expect(screen.queryByRole('button', { name: 'Toggle right panel' })).not.toBeInTheDocument();
  });

  it('shows the toolbar title only for pages without a large title in view', () => {
    render(<App />);
    expect(screen.getByTestId('toolbar-title')).toHaveAttribute('aria-hidden', 'true');
    act(() => useAppStore.getState().navigate('graph'));
    expect(screen.getByTestId('toolbar-title')).toHaveAttribute('aria-hidden', 'false');
    expect(screen.getByTestId('toolbar-title')).toHaveTextContent('Graph');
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

  it('lists providers in a sheet and says Coming soon for the one you pick', () => {
    render(<App />);
    act(() => useAppStore.getState().openSettings('ai'));
    expect(screen.getByText('Keys are stored in your system keychain.')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Add model…' }));
    const sheet = screen.getByRole('dialog', { name: 'Add model…' });
    expect(within(sheet).getAllByRole('radio')).toHaveLength(7);
    expect(within(sheet).queryByText('Coming soon')).not.toBeInTheDocument();
    fireEvent.click(within(sheet).getByRole('radio', { name: /OpenRouter/ }));
    expect(within(sheet).getByRole('status')).toHaveTextContent('Coming soon');
  });

  it('remembers the screen to start on', () => {
    render(<App />);
    act(() => useAppStore.getState().openSettings('general'));
    fireEvent.change(screen.getByRole('combobox', { name: 'Start with' }), {
      target: { value: 'library' },
    });
    expect(useAppStore.getState().startRoute).toBe('library');
    expect(localStorage.getItem('amber.startRoute')).toBe('library');
    act(() => {
      useAppStore.getState().setStartRoute('today');
    });
  });

  it('shows the app version, license and copyright on About', () => {
    render(<App />);
    act(() => useAppStore.getState().openSettings('about'));
    expect(screen.getByTestId('app-version')).toHaveTextContent(/^\d+\.\d+\.\d+/);
    expect(screen.getByText('AGPL-3.0')).toBeVisible();
    expect(screen.getByText('© 2026 Ernar and the Amber contributors')).toBeVisible();
  });
});
