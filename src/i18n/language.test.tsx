import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import '@/i18n';
import App from '@/App';
import { useAppStore } from '@/store/app';

afterEach(() => {
  act(() => {
    useAppStore.getState().setLanguage('en');
    useAppStore.getState().navigate('notebooks');
    useAppStore.setState({ settingsSection: 'general' });
  });
});

describe('language switching', () => {
  it('updates visible text and <html lang> from Settings', () => {
    render(<App />);
    act(() => useAppStore.getState().navigate('settings'));
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('General');
    expect(document.documentElement.lang).toBe('en');

    const group = screen.getByRole('radiogroup', { name: 'Language' });
    fireEvent.click(within(group).getByRole('radio', { name: 'Русский' }));
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Основные');
    expect(document.documentElement.lang).toBe('ru');

    fireEvent.click(
      within(screen.getByRole('radiogroup', { name: 'Язык' })).getByRole('radio', {
        name: 'Қазақша',
      }),
    );
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Жалпы');
    expect(document.documentElement.lang).toBe('kk');
  });

  it('localises the home title and the top bar', () => {
    render(<App />);
    act(() => useAppStore.getState().setLanguage('ru'));
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Блокноты');
    expect(
      within(screen.getByRole('banner')).getByRole('button', { name: 'Новый блокнот' }),
    ).toBeVisible();
    act(() => useAppStore.getState().setLanguage('kk'));
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Дәптерлер');
  });
});
