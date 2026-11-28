import { forwardRef, type ComponentPropsWithoutRef, type ReactNode } from 'react';
import * as DropdownPrimitive from '@radix-ui/react-dropdown-menu';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import * as PopoverPrimitive from '@radix-ui/react-popover';
import * as TooltipPrimitive from '@radix-ui/react-tooltip';
import { Check, ChevronRight, X } from 'lucide-react';
import { cn } from '../cn';

/* Floating layers: the only places that carry a shadow. */

const floating = 'z-50 rounded-xl border border-line bg-surface text-fg shadow-float animate-in';

/* ---------------------------------------------------------------- dropdown menu */

export const DropdownMenu = DropdownPrimitive.Root;
export const DropdownMenuTrigger = DropdownPrimitive.Trigger;
export const DropdownMenuGroup = DropdownPrimitive.Group;
export const DropdownMenuSub = DropdownPrimitive.Sub;
export const DropdownMenuRadioGroup = DropdownPrimitive.RadioGroup;

export const DropdownMenuContent = forwardRef<HTMLDivElement, ComponentPropsWithoutRef<typeof DropdownPrimitive.Content>>(
  function DropdownMenuContent({ className, sideOffset = 4, ...props }, ref) {
    return (
      <DropdownPrimitive.Portal>
        <DropdownPrimitive.Content ref={ref} sideOffset={sideOffset} className={cn(floating, 'min-w-44 p-1', className)} {...props} />
      </DropdownPrimitive.Portal>
    );
  },
);

const itemBase =
  'relative flex h-8 cursor-default select-none items-center gap-2 rounded-md px-2 text-sm outline-none ' +
  'data-[highlighted]:bg-surface-2 data-[disabled]:pointer-events-none data-[disabled]:opacity-50 [&_svg]:size-4 [&_svg]:shrink-0 [&_svg]:text-fg-2';

export const DropdownMenuItem = forwardRef<HTMLDivElement, ComponentPropsWithoutRef<typeof DropdownPrimitive.Item> & { shortcut?: ReactNode; danger?: boolean }>(
  function DropdownMenuItem({ className, children, shortcut, danger, ...props }, ref) {
    return (
      <DropdownPrimitive.Item ref={ref} className={cn(itemBase, danger && 'text-danger [&_svg]:text-danger', className)} {...props}>
        {children}
        {shortcut && <span className="ms-auto ps-4 text-xs text-fg-2">{shortcut}</span>}
      </DropdownPrimitive.Item>
    );
  },
);

export const DropdownMenuCheckboxItem = forwardRef<HTMLDivElement, ComponentPropsWithoutRef<typeof DropdownPrimitive.CheckboxItem>>(
  function DropdownMenuCheckboxItem({ className, children, ...props }, ref) {
    return (
      <DropdownPrimitive.CheckboxItem ref={ref} className={cn(itemBase, 'ps-8', className)} {...props}>
        <span className="absolute start-2 flex size-4 items-center justify-center">
          <DropdownPrimitive.ItemIndicator>
            <Check className="text-accent-text!" />
          </DropdownPrimitive.ItemIndicator>
        </span>
        {children}
      </DropdownPrimitive.CheckboxItem>
    );
  },
);

export const DropdownMenuRadioItem = forwardRef<HTMLDivElement, ComponentPropsWithoutRef<typeof DropdownPrimitive.RadioItem>>(
  function DropdownMenuRadioItem({ className, children, ...props }, ref) {
    return (
      <DropdownPrimitive.RadioItem ref={ref} className={cn(itemBase, 'ps-8', className)} {...props}>
        <span className="absolute start-2 flex size-4 items-center justify-center">
          <DropdownPrimitive.ItemIndicator>
            <Check className="text-accent-text!" />
          </DropdownPrimitive.ItemIndicator>
        </span>
        {children}
      </DropdownPrimitive.RadioItem>
    );
  },
);

export function DropdownMenuLabel({ children, className }: { children: ReactNode; className?: string }) {
  return <DropdownPrimitive.Label className={cn('px-2 pb-1 pt-1.5 text-xs font-medium text-fg-2', className)}>{children}</DropdownPrimitive.Label>;
}

export function DropdownMenuSeparator() {
  return <DropdownPrimitive.Separator className="-mx-1 my-1 h-px bg-line" />;
}

export function DropdownMenuSubTrigger({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <DropdownPrimitive.SubTrigger className={cn(itemBase, 'data-[state=open]:bg-surface-2', className)}>
      {children}
      <ChevronRight className="ms-auto flip-rtl" />
    </DropdownPrimitive.SubTrigger>
  );
}

export const DropdownMenuSubContent = forwardRef<HTMLDivElement, ComponentPropsWithoutRef<typeof DropdownPrimitive.SubContent>>(
  function DropdownMenuSubContent({ className, ...props }, ref) {
    return (
      <DropdownPrimitive.Portal>
        <DropdownPrimitive.SubContent ref={ref} className={cn(floating, 'min-w-40 p-1', className)} {...props} />
      </DropdownPrimitive.Portal>
    );
  },
);

/* ---------------------------------------------------------------- dialog and sheet */

export const Dialog = DialogPrimitive.Root;
export const DialogTrigger = DialogPrimitive.Trigger;
export const DialogClose = DialogPrimitive.Close;
export const DialogTitle = DialogPrimitive.Title;
export const DialogDescription = DialogPrimitive.Description;

export function DialogContent({
  children, className, title, description, hideTitle, closeLabel,
}: { children: ReactNode; className?: string; title: string; description?: string; hideTitle?: boolean; closeLabel: string }) {
  return (
    <DialogPrimitive.Portal>
      <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-[var(--overlay)] animate-in" />
      <DialogPrimitive.Content
        aria-describedby={description ? undefined : undefined}
        className={cn(floating, 'fixed inset-x-0 top-[12vh] z-50 mx-auto w-[min(560px,calc(100vw-32px))] overflow-hidden rounded-2xl p-0 shadow-[0_24px_64px_-16px_rgb(0_0_0/0.35)]', className)}
      >
        <DialogPrimitive.Title className={hideTitle ? 'sr-only' : 'px-5 pt-5 text-xl font-bold tracking-[-0.01em]'}>{title}</DialogPrimitive.Title>
        {description ? (
          <DialogPrimitive.Description className={hideTitle ? 'sr-only' : 'px-4 pt-1 text-sm text-fg-2'}>{description}</DialogPrimitive.Description>
        ) : (
          <DialogPrimitive.Description className="sr-only">{title}</DialogPrimitive.Description>
        )}
        {children}
        {!hideTitle && (
          <DialogPrimitive.Close aria-label={closeLabel} className="absolute end-3 top-3 rounded-md p-1 text-fg-2 hover:bg-surface-2 hover:text-fg">
            <X className="size-4" />
          </DialogPrimitive.Close>
        )}
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  );
}

/** Side sheet that slides from the inline-end (left in Persian, right in English). */
export function SheetContent({
  children, className, title, width = 560, modal = true,
}: { children: ReactNode; className?: string; title: string; width?: number; modal?: boolean }) {
  return (
    <DialogPrimitive.Portal>
      {modal && <DialogPrimitive.Overlay className="fixed inset-0 z-40 bg-[var(--overlay)] animate-in" />}
      <DialogPrimitive.Content
        onInteractOutside={modal ? undefined : (e) => e.preventDefault()}
        className={cn('fixed inset-y-0 end-0 z-50 flex max-w-[calc(100vw-48px)] flex-col border-s border-line bg-surface shadow-float animate-sheet-in outline-none', className)}
        style={{ width }}
      >
        <DialogPrimitive.Title className="sr-only">{title}</DialogPrimitive.Title>
        <DialogPrimitive.Description className="sr-only">{title}</DialogPrimitive.Description>
        {children}
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  );
}

/* ---------------------------------------------------------------- popover */

export const Popover = PopoverPrimitive.Root;
export const PopoverTrigger = PopoverPrimitive.Trigger;
export const PopoverAnchor = PopoverPrimitive.Anchor;
export const PopoverClose = PopoverPrimitive.Close;

export const PopoverContent = forwardRef<HTMLDivElement, ComponentPropsWithoutRef<typeof PopoverPrimitive.Content>>(
  function PopoverContent({ className, sideOffset = 6, align = 'start', ...props }, ref) {
    return (
      <PopoverPrimitive.Portal>
        <PopoverPrimitive.Content ref={ref} sideOffset={sideOffset} align={align} className={cn(floating, 'p-0 outline-none', className)} {...props} />
      </PopoverPrimitive.Portal>
    );
  },
);

/* ---------------------------------------------------------------- tooltip */

export const TooltipProvider = TooltipPrimitive.Provider;

export function Tooltip({
  children, content, side = 'top', shortcut, disabled,
}: { children: ReactNode; content: ReactNode; side?: 'top' | 'bottom' | 'left' | 'right'; shortcut?: ReactNode; disabled?: boolean }) {
  if (disabled) return <>{children}</>;
  return (
    <TooltipPrimitive.Root>
      <TooltipPrimitive.Trigger asChild>{children}</TooltipPrimitive.Trigger>
      <TooltipPrimitive.Portal>
        <TooltipPrimitive.Content
          side={side}
          sideOffset={6}
          className="z-[60] flex items-center gap-2 rounded-md bg-[#18181b] px-2 py-1 text-xs font-medium text-white shadow-float animate-in dark:bg-[#27272a]"
        >
          {content}
          {shortcut && <span className="text-[#a1a1aa]">{shortcut}</span>}
        </TooltipPrimitive.Content>
      </TooltipPrimitive.Portal>
    </TooltipPrimitive.Root>
  );
}
