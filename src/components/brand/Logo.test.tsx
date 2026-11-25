import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Logo } from './Logo';
import { LogoMark } from './LogoMark';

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

describe.each([
  ['Logo', Logo],
  ['LogoMark', LogoMark],
])('%s', (_name, Component) => {
  it('can render twice with no duplicate ids and every url(#id) resolves', () => {
    const { container } = render(
      <>
        <Component />
        <Component />
      </>,
    );
    const all = ids(container);
    expect(all.length).toBeGreaterThan(0);
    expect(new Set(all).size).toBe(all.length);
    const known = new Set(all);
    const refs = references(container);
    expect(refs.length).toBeGreaterThan(0);
    for (const ref of refs) expect(known.has(ref)).toBe(true);
  });

  it('is an accessible image named Amber and honours size', () => {
    const { getByRole } = render(<Component size={40} />);
    const svg = getByRole('img', { name: 'Amber' });
    expect(svg).toHaveAttribute('width', '40');
    expect(svg).toHaveAttribute('height', '40');
  });
});

describe('Logo animation', () => {
  it('scopes animated classes under .amber-logo', () => {
    const { container } = render(<Logo />);
    const svg = container.querySelector('svg');
    expect(svg).toHaveClass('amber-logo');
    expect(container.querySelector('.amb-core-glow')).not.toBeNull();
  });
});

describe('LogoMark', () => {
  it('drops the animated parts of the full logo', () => {
    const { container } = render(<LogoMark />);
    expect(container.querySelector('[class*="amb-"]')).toBeNull();
  });

  it('can be decorative', () => {
    const { container } = render(<LogoMark decorative />);
    expect(container.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
    expect(container.querySelector('[role="img"]')).toBeNull();
  });
});
