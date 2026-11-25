import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import '@/i18n';
import App from '@/App';
import { useAppStore } from '@/store/app';

afterEach(() => {
  act(() => {
    useAppStore.getState().setLanguage('en');
    useAppStore.getState().navigate('home');
  });
});

describe('language switching', () => {
  it('updates visible text and <html lang> from Settings', () => {
    render(<App />);
    act(() => useAppStore.getState().navigate('settings'));
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Settings');
    expect(document.documentElement.lang).toBe('en');

    const group = screen.getByRole('radiogroup', { name: 'Language' });
    fireEvent.click(within(group).getByRole('radio', { name: 'Русский' }));
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Настройки');
    expect(document.documentElement.lang).toBe('ru');

    fireEvent.click(
      within(screen.getByRole('radiogroup', { name: 'Язык' })).getByRole('radio', {
        name: 'Қазақша',
      }),
    );
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Баптаулар');
    expect(document.documentElement.lang).toBe('kk');
  });

  it('shows the Review due badge only when cards are due', () => {
    render(<App />);
    const nav = screen.getByRole('navigation', { name: 'Main navigation' });
    expect(within(nav).getByRole('button', { name: 'Review' })).toBeInTheDocument();
    act(() => useAppStore.setState({ dueCount: 12 }));
    expect(
      within(nav).getByRole('button', { name: 'Review: 12 cards due today' }),
    ).toBeInTheDocument();
    expect(within(nav).getByText('12')).toBeInTheDocument();
    act(() => useAppStore.setState({ dueCount: 0 }));
  });
});
