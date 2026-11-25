import { useEffect, type ReactNode } from 'react';
import { cn } from '@/lib/cn';
import { useChromeStore } from '@/store/chrome';

/** Column widths, all left-aligned on the page gutter. */
const WIDTHS = {
  content: 'max-w-[calc(var(--content-w)+var(--gutter)*2)]',
  wide: 'max-w-[calc(var(--wide-w)+var(--gutter)*2)]',
  form: 'max-w-[calc(var(--form-w)+var(--gutter)*2)]',
} as const;

/**
 * Scrolling page body. Reserves room for the floating toolbar, tells it when content has
 * scrolled beneath it, and keeps every page on the same 32px gutter. `data-scroll-root` is the
 * root for the large-title observer.
 */
export function Page({
  children,
  width = 'content',
}: {
  children: ReactNode;
  width?: keyof typeof WIDTHS;
}) {
  const setScrolled = useChromeStore((s) => s.setScrolled);
  useEffect(() => () => setScrolled(false), [setScrolled]);
  return (
    <div
      data-scroll-root
      onScroll={(event) => setScrolled(event.currentTarget.scrollTop > 4)}
      className="h-full min-w-0 overflow-y-auto pt-(--toolbar-h)"
    >
      <div className={cn('px-(--gutter) pb-12', WIDTHS[width])}>{children}</div>
    </div>
  );
}
