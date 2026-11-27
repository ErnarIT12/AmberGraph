import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Logo } from './Logo';

function ids(root: HTMLElement): string[] {
  return Array.from(root.querySelectorAll('[id]')).map((el) => el.id);
}

function references(root: HTMLElement): string[] {
  const found: string[] = [];
  root.querySelectorAll('*').forEach((el) => {
    for (const attr of Array.from(el.attributes)) {
      const match = /url\(#([^)]+)\)/.exec(attr.value);
      if (match) found.push(match[1]);
    }
  });
  return found;
}

const Icon = (props: { size?: number }) => <Logo {...props} variant="icon" />;

describe.each([
  ['Logo mark', (props: { size?: number }) => <Logo {...props} variant="mark" />],
  ['Logo icon', Icon],
])('%s', (_name, Component) => {
  it('can render twice with no duplicate ids and every url(#id) resolves', () => {
    const { container } = render(
      <>
        <Component />
        <Component />
      </>,
    );
    const all = ids(container);
    expect(new Set(all).size).toBe(all.length);
    const known = new Set(all);
    const refs = references(container);
    for (const ref of refs) expect(known.has(ref)).toBe(true);
  });

  it('is an accessible image named Amber and honours size', () => {
    const { getByRole } = render(<Component size={40} />);
    const svg = getByRole('img', { name: 'Amber' });
    expect(svg).toHaveAttribute('width', '40');
    expect(svg).toHaveAttribute('height', '40');
  });
});

describe('Logo variants', () => {
  it('defaults to the minimal mark at header size', () => {
    const { getByRole } = render(<Logo />);
    const svg = getByRole('img', { name: 'Amber' });
    expect(svg).toHaveClass('amber-mark');
    expect(svg).toHaveAttribute('width', '24');
  });

  it('renders the animated icon scoped under .amber-logo', () => {
    const { container } = render(<Logo variant="icon" />);
    expect(container.querySelector('svg')).toHaveClass('amber-logo');
    expect(container.querySelector('.amber-logo-float')).not.toBeNull();
  });
});
