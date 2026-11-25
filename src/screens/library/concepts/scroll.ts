/** Smooth scrolling unless the user asked for reduced motion. */
export function scrollBehavior(): ScrollBehavior {
  const reduced =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  return reduced ? 'auto' : 'smooth';
}

/** The first element in `root` marking `id`, if any. */
export function findMark(root: HTMLElement | null, id: string): HTMLElement | null {
  const marks = root?.querySelectorAll<HTMLElement>('[data-mark-id]') ?? [];
  return Array.from(marks).find((mark) => mark.dataset.markId === id) ?? null;
}

/** Brings a marked passage to the middle of the reader. */
export function scrollToMark(root: HTMLElement | null, id: string): void {
  findMark(root, id)?.scrollIntoView?.({ block: 'center', behavior: scrollBehavior() });
}
