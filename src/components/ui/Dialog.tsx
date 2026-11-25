import type { ReactNode } from 'react';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { cn } from '@/lib/cn';

export const Dialog = DialogPrimitive.Root;
export const DialogTrigger = DialogPrimitive.Trigger;
export const DialogClose = DialogPrimitive.Close;

interface DialogContentProps {
  /** Accessible title. Hidden visually unless `showTitle` is set. */
  title: string;
  description?: string;
  showTitle?: boolean;
  /** md = command palette (600px), sm = sheet (480px). */
  size?: 'md' | 'sm';
  children: ReactNode;
  className?: string;
}

export function DialogContent({
  title,
  description,
  showTitle = false,
  size = 'md',
  children,
  className,
}: DialogContentProps) {
  return (
    <DialogPrimitive.Portal>
      <DialogPrimitive.Overlay className="fixed inset-0 z-40 animate-fade-in bg-scrim" />
      <DialogPrimitive.Content
        {...(description ? {} : { 'aria-describedby': undefined })}
        className={cn(
          'glass fixed left-1/2 top-[14%] z-50 -translate-x-1/2 animate-pop-in overflow-hidden rounded-dialog',
          size === 'md' ? 'w-[min(600px,calc(100vw-32px))]' : 'w-[min(480px,calc(100vw-32px))]',
          className,
        )}
      >
        <DialogPrimitive.Title className={showTitle ? 'px-6 pt-5 text-title3 text-fg' : 'sr-only'}>
          {title}
        </DialogPrimitive.Title>
        {description ? (
          <DialogPrimitive.Description className="sr-only">
            {description}
          </DialogPrimitive.Description>
        ) : null}
        {children}
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  );
}
