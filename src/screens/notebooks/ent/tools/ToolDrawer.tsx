import { X } from 'lucide-react';
import { useEffect, useId, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { IconButton } from '@/components/ui/IconButton';
import { cn } from '@/lib/cn';
import { CalculatorPad } from './CalculatorPad';
import { PeriodicTable } from './PeriodicTable';
import { SolubilityTable } from './SolubilityTable';
import type { Tool } from './tools';

/**
 * A reference tool beside or below the task, never over it: the calculator takes a side column
 * where there is room, the tables a strip along the bottom.
 */
export function ToolDrawer({ tool, onClose }: { tool: Tool; onClose: () => void }) {
  const { t } = useTranslation();
  const title = useId();
  const drawer = useRef<HTMLElement>(null);
  useEffect(() => {
    const root = drawer.current;
    (root?.querySelector<HTMLElement>('[data-tool-focus]') ?? root)?.focus();
  }, [tool]);
  return (
    <aside
      ref={drawer}
      data-tool
      tabIndex={-1}
      aria-labelledby={title}
      className={cn(
        'flex min-h-0 shrink-0 flex-col border-t-[0.5px] border-border bg-elevated outline-none',
        // The calculator needs its keys whole; a table scrolls in less.
        tool === 'calculator' ? 'max-h-[75%]' : 'max-h-[60%]',
        tool === 'calculator' &&
          '@min-[520px]:max-h-none @min-[520px]:w-64 @min-[520px]:border-l-[0.5px] @min-[520px]:border-t-0',
      )}
    >
      <div className="flex shrink-0 items-center justify-between gap-2 px-3 pt-2">
        <h3 id={title} className="text-headline text-fg">
          {t(`ent.tools.${tool}`)}
        </h3>
        <IconButton
          label={t('ent.tools.close')}
          icon={<X size={16} strokeWidth={1.6} aria-hidden="true" />}
          onClick={onClose}
        />
      </div>
      {/* The tables scroll, so the keyboard has to be able to get in. */}
      <div
        // Each tool starts at its top, whatever the one before it was scrolled to.
        key={tool}
        {...(tool === 'calculator' ? {} : { tabIndex: 0, 'data-tool-focus': true })}
        aria-labelledby={title}
        role="group"
        className="focus-ring min-h-0 overflow-auto p-3"
      >
        {tool === 'calculator' ? (
          <CalculatorPad />
        ) : tool === 'periodic' ? (
          <PeriodicTable />
        ) : (
          <SolubilityTable />
        )}
      </div>
    </aside>
  );
}
