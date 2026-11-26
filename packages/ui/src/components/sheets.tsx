import { createContext, useContext, type ReactNode } from 'react';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { ArrowLeft, X } from 'lucide-react';
import { cn } from '../cn';
import { useLayout } from '../responsive';
import { Button } from './button';

/* Responsive sheets (DESIGN.md §4, §6.6, §10). All are Radix dialogs: focus is moved in and restored on close,
   Esc closes, modal variants trap focus and lock body scroll.

   RecordSheet   record detail: side sheet from the inline-end on tablet and desktop (non-modal by default, the list
                 stays usable); full-screen modal sheet with a back button on mobile.
   BottomSheet   mobile filters, sort and other option sets: anchored to the bottom edge, safe-area aware.
   Drawer        off-canvas navigation from the inline-start (right in Persian, left in English). */

export type SheetPresentation = 'side' | 'fullscreen';

const SheetCtx = createContext<SheetPresentation>('side');

/** How the enclosing RecordSheet is presented; detail headers show a back button when `fullscreen`. */
export function useSheetPresentation(): SheetPresentation {
  return useContext(SheetCtx);
}

export function RecordSheet({
  open, onOpenChange, title, width = 560, modal = false, children, className, onCloseAutoFocus, onOpenAutoFocus,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  width?: number;
  /** modal on tablet/desktop (always modal on mobile) */
  modal?: boolean;
  children: ReactNode;
  className?: string;
  /** where focus goes on close (default: the element focused before opening) */
  onCloseAutoFocus?: (e: Event) => void;
  /** where focus goes on open (default: the first focusable element) */
  onOpenAutoFocus?: (e: Event) => void;
}) {
  const layout = useLayout();
  const full = layout === 'mobile';
  const isModal = full || modal;
  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange} modal={isModal}>
      <DialogPrimitive.Portal>
        {/* the overlay also carries Radix's scroll lock, so it is rendered for the full-screen sheet too */}
        {isModal && <DialogPrimitive.Overlay className={cn('fixed inset-0 z-40', !full && 'bg-[var(--overlay)] animate-in')} />}
        <DialogPrimitive.Content
          onInteractOutside={isModal ? undefined : (e) => e.preventDefault()}
          onCloseAutoFocus={onCloseAutoFocus}
          onOpenAutoFocus={onOpenAutoFocus}
          className={cn(
            'fixed z-50 flex flex-col bg-surface outline-none',
            full ? 'inset-0 animate-sheet-up pb-safe pt-safe' : 'inset-y-0 end-0 max-w-[calc(100vw-48px)] border-s border-line shadow-float animate-sheet-in',
            className,
          )}
          // a docked inline-end companion (the Ask PAX panel) sets --pax-end-offset so sheets open beside it, not over it
          style={full ? undefined : { width, insetInlineEnd: 'var(--pax-end-offset, 0px)' }}
        >
          <DialogPrimitive.Title className="sr-only">{title}</DialogPrimitive.Title>
          <DialogPrimitive.Description className="sr-only">{title}</DialogPrimitive.Description>
          <SheetCtx.Provider value={full ? 'fullscreen' : 'side'}>{children}</SheetCtx.Provider>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

/** Dismiss control for record headers: a back arrow at the start when full-screen, a close (×) button otherwise. */
export function SheetDismiss({ onClick, closeLabel, backLabel, className }: { onClick: () => void; closeLabel: string; backLabel: string; className?: string }) {
  const full = useSheetPresentation() === 'fullscreen';
  return (
    <Button variant="ghost" size={full ? 'icon-lg' : 'icon-sm'} aria-label={full ? backLabel : closeLabel} onClick={onClick} className={className}>
      {full ? <ArrowLeft className="size-5 flip-rtl" /> : <X className="size-4" />}
    </Button>
  );
}

export function BottomSheet({
  open, onOpenChange, title, trigger, children, footer, closeLabel,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  trigger?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  closeLabel: string;
}) {
  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      {trigger && <DialogPrimitive.Trigger asChild>{trigger}</DialogPrimitive.Trigger>}
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-[var(--overlay)] animate-in" />
        <DialogPrimitive.Content className="fixed inset-x-0 bottom-0 z-50 flex max-h-[88dvh] flex-col rounded-t-lg border-t border-line bg-surface shadow-float outline-none animate-sheet-up">
          <div aria-hidden className="mx-auto mt-2 h-1 w-9 shrink-0 rounded-full bg-line-strong" />
          <div className="flex h-12 shrink-0 items-center gap-2 px-4">
            <DialogPrimitive.Title className="text-base font-semibold">{title}</DialogPrimitive.Title>
            <DialogPrimitive.Description className="sr-only">{title}</DialogPrimitive.Description>
            <DialogPrimitive.Close asChild>
              <Button variant="ghost" size="icon-lg" aria-label={closeLabel} className="ms-auto"><X className="size-5" /></Button>
            </DialogPrimitive.Close>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-4 scroll-thin">{children}</div>
          {footer && <div className="flex shrink-0 items-center gap-2 border-t border-line px-4 py-3 pb-safe">{footer}</div>}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

export function Drawer({
  open, onOpenChange, title, children, className,
}: { open: boolean; onOpenChange: (open: boolean) => void; title: string; children: ReactNode; className?: string }) {
  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-[var(--overlay)] animate-in" />
        <DialogPrimitive.Content
          className={cn('fixed inset-y-0 start-0 z-50 flex w-[min(300px,calc(100vw-56px))] flex-col bg-sidebar shadow-float outline-none animate-drawer-in pb-safe pt-safe', className)}
        >
          <DialogPrimitive.Title className="sr-only">{title}</DialogPrimitive.Title>
          <DialogPrimitive.Description className="sr-only">{title}</DialogPrimitive.Description>
          {children}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
