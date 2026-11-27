import { useState, type ReactNode } from 'react';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { cn } from '@/lib/cn';

export const Dialog = DialogPrimitive.Root;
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

export function DialogContent(props: DialogContentProps) {
  return (
    <DialogPrimitive.Portal>
      <DialogBody {...props} />
    </DialogPrimitive.Portal>
  );
}

/** Mounts only while open, so the first render sees the element that opened the dialog. */
function DialogBody({
  title,
  description,
  showTitle = false,
  size = 'md',
  children,
  className,
}: DialogContentProps) {
  // Without a DialogTrigger Radix cannot restore focus, so remember the opener ourselves.
  const [opener] = useState(() => document.activeElement);
  return (
    <>
      <DialogPrimitive.Overlay className="fixed inset-0 z-40 animate-fade-in bg-scrim" />
      <DialogPrimitive.Content
        onCloseAutoFocus={(event) => {
          const visible =
            opener instanceof HTMLElement &&
            opener !== document.body &&
            opener.isConnected &&
            opener.getClientRects().length > 0;
          if (visible) {
            event.preventDefault();
            opener.focus();
          }
        }}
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
    </>
  );
}
