import { forwardRef, type ComponentPropsWithoutRef, type ReactNode } from 'react';
import * as TabsPrimitive from '@radix-ui/react-tabs';
import * as CheckboxPrimitive from '@radix-ui/react-checkbox';
import * as SwitchPrimitive from '@radix-ui/react-switch';
import * as SelectPrimitive from '@radix-ui/react-select';
import * as ScrollAreaPrimitive from '@radix-ui/react-scroll-area';
import * as CollapsiblePrimitive from '@radix-ui/react-collapsible';
import { Check, ChevronDown, Minus } from 'lucide-react';
import { cn } from '../cn';

/* ---------------------------------------------------------------- tabs */

export const Tabs = TabsPrimitive.Root;
export const TabsContent = TabsPrimitive.Content;

/** variant line = underline tabs (page views); pill = segmented (options inside cards) */
export function TabsList({ children, className, variant = 'line' }: { children: ReactNode; className?: string; variant?: 'line' | 'pill' }) {
  return (
    <TabsPrimitive.List
      className={cn(
        'flex items-center',
        variant === 'line' ? 'gap-4 border-b border-line' : 'gap-1 rounded-xl bg-surface-2 p-1 ring-1 ring-line',
        className,
      )}
    >
      {children}
    </TabsPrimitive.List>
  );
}

export const TabsTrigger = forwardRef<HTMLButtonElement, ComponentPropsWithoutRef<typeof TabsPrimitive.Trigger> & { variant?: 'line' | 'pill'; count?: ReactNode }>(
  function TabsTrigger({ className, variant = 'line', count, children, ...props }, ref) {
    return (
      <TabsPrimitive.Trigger
        ref={ref}
        className={cn(
          'inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap text-sm font-medium outline-none transition-colors [&_svg]:size-4',
          variant === 'line'
            ? 'relative -mb-px h-9 border-b-2 border-transparent text-fg-2 hover:text-fg data-[state=active]:border-fg data-[state=active]:text-fg'
            : 'h-8 rounded-lg px-3 text-[13px] font-semibold text-fg-2 hover:text-fg data-[state=active]:bg-surface data-[state=active]:text-fg data-[state=active]:shadow-[0_1px_2px_rgb(0_0_0/0.08),0_4px_12px_-6px_rgb(0_0_0/0.18)] data-[state=active]:ring-1 data-[state=active]:ring-line',
          'focus-visible:outline-2 focus-visible:outline-focus',
          className,
        )}
        {...props}
      >
        {children}
        {count !== undefined && <span className="num rounded-sm bg-surface-2 px-1 text-2xs text-fg-2">{count}</span>}
      </TabsPrimitive.Trigger>
    );
  },
);

/* ---------------------------------------------------------------- checkbox, switch */

export const Checkbox = forwardRef<HTMLButtonElement, ComponentPropsWithoutRef<typeof CheckboxPrimitive.Root>>(function Checkbox(
  { className, ...props },
  ref,
) {
  return (
    <CheckboxPrimitive.Root
      ref={ref}
      className={cn(
        'peer inline-flex size-4 shrink-0 items-center justify-center rounded-xs border border-line-input bg-surface outline-none transition-colors',
        'data-[state=checked]:border-accent data-[state=checked]:bg-accent data-[state=checked]:text-on-accent',
        'data-[state=indeterminate]:border-accent data-[state=indeterminate]:bg-accent data-[state=indeterminate]:text-on-accent',
        'focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-focus disabled:opacity-40',
        className,
      )}
      {...props}
    >
      <CheckboxPrimitive.Indicator>
        {props.checked === 'indeterminate' ? <Minus className="size-3" strokeWidth={2.5} /> : <Check className="size-3" strokeWidth={2.5} />}
      </CheckboxPrimitive.Indicator>
    </CheckboxPrimitive.Root>
  );
});

export const Switch = forwardRef<HTMLButtonElement, ComponentPropsWithoutRef<typeof SwitchPrimitive.Root>>(function Switch({ className, ...props }, ref) {
  return (
    <SwitchPrimitive.Root
      ref={ref}
      className={cn(
        'inline-flex h-[18px] w-8 shrink-0 items-center rounded-full border border-transparent bg-line-strong p-px outline-none transition-colors',
        'data-[state=checked]:bg-accent focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-focus disabled:opacity-40',
        className,
      )}
      {...props}
    >
      <SwitchPrimitive.Thumb className="block size-3.5 rounded-full bg-white shadow-sm transition-transform data-[state=checked]:translate-x-3.5 rtl:data-[state=checked]:-translate-x-3.5" />
    </SwitchPrimitive.Root>
  );
});

/* ---------------------------------------------------------------- select */

export function Select({
  value, onValueChange, options, className, ariaLabel, size = 'md',
}: {
  value: string;
  onValueChange: (v: string) => void;
  options: Array<{ value: string; label: ReactNode }>;
  className?: string;
  ariaLabel: string;
  size?: 'sm' | 'md' | 'lg';
}) {
  return (
    <SelectPrimitive.Root value={value} onValueChange={onValueChange}>
      <SelectPrimitive.Trigger
        aria-label={ariaLabel}
        className={cn(
          'inline-flex items-center justify-between gap-1.5 rounded-lg border border-line bg-surface text-fg outline-none hover:bg-surface-2',
          'focus-visible:outline-2 focus-visible:outline-focus data-[placeholder]:text-fg-2',
          size === 'sm' ? 'h-6 px-1.5 text-xs' : size === 'lg' ? 'h-10 px-3 text-base' : 'h-ctl px-2.5 text-sm',
          className,
        )}
      >
        <SelectPrimitive.Value />
        <SelectPrimitive.Icon>
          <ChevronDown className="size-3.5 text-fg-2" />
        </SelectPrimitive.Icon>
      </SelectPrimitive.Trigger>
      <SelectPrimitive.Portal>
        <SelectPrimitive.Content position="popper" sideOffset={4} className="z-50 min-w-[var(--radix-select-trigger-width)] rounded-lg border border-line bg-surface p-1 text-fg shadow-float animate-in">
          <SelectPrimitive.Viewport>
            {options.map((o) => (
              <SelectPrimitive.Item
                key={o.value}
                value={o.value}
                className="relative flex h-7 cursor-default select-none items-center rounded-md pe-2 ps-7 text-sm outline-none data-[highlighted]:bg-surface-2"
              >
                <SelectPrimitive.ItemIndicator className="absolute start-2">
                  <Check className="size-3.5 text-accent-text" />
                </SelectPrimitive.ItemIndicator>
                <SelectPrimitive.ItemText>{o.label}</SelectPrimitive.ItemText>
              </SelectPrimitive.Item>
            ))}
          </SelectPrimitive.Viewport>
        </SelectPrimitive.Content>
      </SelectPrimitive.Portal>
    </SelectPrimitive.Root>
  );
}

/* ---------------------------------------------------------------- scroll area, collapsible */

export function ScrollArea({ children, className, viewportClassName }: { children: ReactNode; className?: string; viewportClassName?: string }) {
  return (
    <ScrollAreaPrimitive.Root type="hover" className={cn('relative overflow-hidden', className)}>
      <ScrollAreaPrimitive.Viewport className={cn('size-full [&>div]:!block', viewportClassName)}>{children}</ScrollAreaPrimitive.Viewport>
      <ScrollAreaPrimitive.Scrollbar orientation="vertical" className="flex w-2 touch-none select-none p-0.5">
        <ScrollAreaPrimitive.Thumb className="relative flex-1 rounded-full bg-line-strong" />
      </ScrollAreaPrimitive.Scrollbar>
    </ScrollAreaPrimitive.Root>
  );
}

export const Collapsible = CollapsiblePrimitive.Root;
export const CollapsibleTrigger = CollapsiblePrimitive.Trigger;
export const CollapsibleContent = CollapsiblePrimitive.Content;

/** Segmented control (radio group look) */
export function Segmented<T extends string>({
  value, onChange, options, ariaLabel, className,
}: { value: T; onChange: (v: T) => void; options: Array<{ value: T; label: ReactNode; icon?: ReactNode }>; ariaLabel: string; className?: string }) {
  return (
    <div role="radiogroup" aria-label={ariaLabel} className={cn('inline-flex items-center gap-1 rounded-xl bg-surface-2 p-1 ring-1 ring-line', className)}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={cn(
            'inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-lg px-3 text-[13px] font-semibold outline-none transition-colors [&_svg]:size-4',
            'focus-visible:outline-2 focus-visible:outline-focus',
            value === o.value ? 'bg-surface text-fg shadow-[0_1px_2px_rgb(0_0_0/0.08),0_4px_12px_-6px_rgb(0_0_0/0.18)] ring-1 ring-line dark:bg-surface-3' : 'text-fg-2 hover:bg-surface/60 hover:text-fg',
          )}
        >
          {o.icon}
          {o.label}
        </button>
      ))}
    </div>
  );
}
