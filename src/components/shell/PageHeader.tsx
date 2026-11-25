import { useEffect, useLayoutEffect, useRef, type ReactNode } from 'react';
import { useChromeStore } from '@/store/chrome';

interface PageHeaderProps {
  title: string;
  /** Secondary line under the title. */
  subtitle?: string;
  children?: ReactNode;
}

/**
 * The page's single large title. While it is in view the toolbar stays quiet; once it scrolls
 * out, the toolbar shows the title instead, like macOS.
 */
export function PageHeader({ title, subtitle, children }: PageHeaderProps) {
  const ref = useRef<HTMLHeadingElement>(null);
  const setTitleVisible = useChromeStore((s) => s.setTitleVisible);

  useLayoutEffect(() => {
    setTitleVisible(true);
    return () => setTitleVisible(false);
  }, [setTitleVisible]);

  useEffect(() => {
    const heading = ref.current;
    if (!heading || typeof IntersectionObserver === 'undefined') return;
    const root = heading.closest('[data-scroll-root]');
    const observer = new IntersectionObserver(([entry]) => setTitleVisible(entry.isIntersecting), {
      root,
    });
    observer.observe(heading);
    return () => observer.disconnect();
  }, [setTitleVisible]);

  return (
    <div className="mb-8 pt-2">
      <h1 ref={ref} className="text-largetitle text-fg">
        {title}
      </h1>
      {subtitle && <p className="mt-1 text-body text-fg-muted">{subtitle}</p>}
      {children}
    </div>
  );
}
