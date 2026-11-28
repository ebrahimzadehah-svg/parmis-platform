import { forwardRef, type ButtonHTMLAttributes } from 'react';
import { Slot } from '@radix-ui/react-slot';
import { cn } from '../cn';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'subtle' | 'danger' | 'link';
export type ButtonSize = 'xs' | 'sm' | 'md' | 'lg' | 'xl' | 'icon' | 'icon-sm' | 'icon-xs' | 'icon-lg';

const base =
  'inline-flex shrink-0 select-none items-center justify-center gap-1.5 whitespace-nowrap font-medium transition-colors ' +
  'disabled:pointer-events-none disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-focus ' +
  '[&_svg]:pointer-events-none [&_svg]:shrink-0';

const variants: Record<ButtonVariant, string> = {
  primary: 'bg-accent text-on-accent shadow-[0_1px_2px_rgb(0_0_0/0.10),0_6px_16px_-8px_var(--accent)] hover:bg-accent-hover',
  secondary: 'border border-line bg-surface text-fg shadow-[0_1px_2px_rgb(0_0_0/0.05)] hover:border-line-strong hover:bg-surface-2',
  ghost: 'text-fg-2 hover:bg-surface-2 hover:text-fg data-[state=open]:bg-surface-2 data-[state=open]:text-fg',
  subtle: 'bg-surface-2 text-fg hover:bg-surface-3',
  danger: 'border border-line bg-surface text-danger hover:bg-danger-soft',
  link: 'text-accent-text underline-offset-2 hover:underline px-0! h-auto!',
};

const sizes: Record<ButtonSize, string> = {
  xs: 'h-6 rounded-sm px-2 text-xs',
  sm: 'h-7 rounded-lg px-2.5 text-xs',
  md: 'h-ctl rounded-lg px-3.5 text-sm',
  /** 40-px touch target: primary actions on mobile (DESIGN.md §10) */
  lg: 'h-10 rounded-lg px-4 text-sm font-semibold',
  /** 48-px hero action: the one next step of a record (ADR-051 expressive layer) */
  xl: 'h-12 rounded-lg px-6 text-base font-semibold shadow-[0_8px_24px_-8px_var(--accent)] [&_svg]:size-5',
  icon: 'size-ctl rounded-md',
  'icon-sm': 'size-7 rounded-md',
  'icon-xs': 'size-6 rounded-sm',
  'icon-lg': 'size-10 rounded-md',
};

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  asChild?: boolean;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'secondary', size = 'md', asChild, className, type, ...props },
  ref,
) {
  const Comp = asChild ? Slot : 'button';
  return <Comp ref={ref} type={asChild ? undefined : (type ?? 'button')} className={cn(base, variants[variant], sizes[size], className)} {...props} />;
});
