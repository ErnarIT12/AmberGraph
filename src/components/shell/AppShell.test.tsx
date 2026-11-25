import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import '@/i18n';
import App from '@/App';
import { useAppStore } from '@/store/app';
import { useThemeStore } from '@/store/theme';

afterEach(() => {
  act(() => {
    useAppStore.setState({ route: 'home', sidebarOpen: true, rightPanelOpen: false });
    useThemeStore.getState().setMode('system');
  });
});

describe('shell', () => {
  it('lists screens in the sidebar and marks the current one', () => {
    render(<App />);
    const nav = screen.getByRole('navigation', { name: 'Main navigation' });
    expect(within(nav).getByRole('button', { name: 'Home' })).toHaveAttribute(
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

  it('keeps the privacy and provider status in the sidebar footer', () => {
    render(<App />);
    const sidebar = screen.getByRole('complementary', { name: 'Sidebar' });
    expect(within(sidebar).getByText('Local only')).toBeInTheDocument();
    expect(within(sidebar).getByText('No AI connected')).toBeInTheDocument();
  });

  it('collapses the sidebar with Ctrl+\\ and makes it inert', () => {
    render(<App />);
    const sidebar = screen.getByRole('complementary', { name: 'Sidebar' });
    expect(sidebar).toHaveAttribute('data-open', 'true');
    fireEvent.keyDown(window, { key: '\\', ctrlKey: true });
    expect(sidebar).toHaveAttribute('data-open', 'false');
    expect(sidebar).toHaveAttribute('inert');
  });

  it('keeps the inspector collapsed until toggled from the toolbar', () => {
    render(<App />);
    const panel = screen.getByRole('complementary', { name: 'Sources & context', hidden: true });
    expect(panel).toHaveAttribute('data-open', 'false');
    fireEvent.click(screen.getByRole('button', { name: 'Toggle right panel' }));
    expect(panel).toHaveAttribute('data-open', 'true');
  });
});

describe('settings appearance', () => {
  it('switches theme from the appearance thumbnails', () => {
    render(<App />);
    act(() => useAppStore.getState().navigate('settings'));
    const group = screen.getByRole('radiogroup', { name: 'Appearance' });
    fireEvent.click(within(group).getByRole('radio', { name: 'Dark' }));
    expect(useThemeStore.getState().mode).toBe('dark');
    expect(document.documentElement.dataset.theme).toBe('dark');
    fireEvent.click(within(group).getByRole('radio', { name: 'Auto' }));
    expect(useThemeStore.getState().mode).toBe('system');
    expect(within(group).getByRole('radio', { name: 'Auto' })).toBeChecked();
  });
});
