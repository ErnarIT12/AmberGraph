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
  children: ReactNode;
  className?: string;
}

export function DialogContent({
  title,
  description,
  showTitle = false,
  children,
  className,
}: DialogContentProps) {
  return (
    <DialogPrimitive.Portal>
      <DialogPrimitive.Overlay className="fixed inset-0 z-40 animate-fade-in bg-app/70" />
      <DialogPrimitive.Content
        {...(description ? {} : { 'aria-describedby': undefined })}
        className={cn(
          'fixed left-1/2 top-[14%] -translate-x-1/2 z-50 w-[min(560px,calc(100vw-32px))] animate-pop-in overflow-hidden rounded-dialog border border-border bg-elevated shadow-popover',
          className,
        )}
      >
        <DialogPrimitive.Title
          className={showTitle ? 'px-4 pt-4 text-md font-semibold' : 'sr-only'}
        >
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
