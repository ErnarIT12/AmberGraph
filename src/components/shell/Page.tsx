import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

/** Column widths, all left-aligned on the page gutter. */
const WIDTHS = {
  content: 'max-w-[calc(var(--content-w)+var(--gutter)*2)]',
  wide: 'max-w-[calc(var(--wide-w)+var(--gutter)*2)]',
  form: 'max-w-[calc(var(--form-w)+var(--gutter)*2)]',
  full: '',
} as const;

/** Scrolling page body that keeps every page on the same 32px gutter. */
export function Page({
  children,
  width = 'content',
}: {
  children: ReactNode;
  width?: keyof typeof WIDTHS;
}) {
  return (
    <div className="h-full min-w-0 overflow-y-auto pt-6">
      <div className={cn('px-(--gutter) pb-12', WIDTHS[width])}>{children}</div>
    </div>
  );
}
