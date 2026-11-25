import { forwardRef, type HTMLAttributes, type InputHTMLAttributes, type ReactNode } from 'react';
import * as SeparatorPrimitive from '@radix-ui/react-separator';
import { cn } from '@/lib/cn';
import { usePrefs } from '@/lib/prefs';

/* Small presentational primitives (shadcn pattern, written in place). */

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement> & { icon?: ReactNode; size?: never }>(
  function Input({ className, icon, ...props }, ref) {
    if (!icon) {
      return (
        <input
          ref={ref}
          className={cn(
            'h-ctl w-full rounded-md border border-line-input bg-surface px-2.5 text-sm text-fg outline-none transition-colors',
            'focus-visible:border-focus focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-focus/30',
            className,
          )}
          {...props}
        />
      );
    }
    return (
      <label className={cn('relative flex items-center', className)}>
        <span className="pointer-events-none absolute start-2.5 text-fg-2 [&_svg]:size-4">{icon}</span>
        <input
          ref={ref}
          className={cn(
            'h-ctl w-full rounded-md border border-line-input bg-surface ps-8 pe-2.5 text-sm text-fg outline-none transition-colors',
            'focus-visible:border-focus focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-focus/30',
          )}
          {...props}
        />
      </label>
    );
  },
);

export function Kbd({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <kbd
      dir="ltr"
      className={cn(
        'inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-xs border border-line bg-surface px-1 font-sans text-2xs font-medium text-fg-2',
        className,
      )}
    >
      {children}
    </kbd>
  );
}

export function Separator({ orientation = 'horizontal', className }: { orientation?: 'horizontal' | 'vertical'; className?: string }) {
  return (
    <SeparatorPrimitive.Root
      orientation={orientation}
      className={cn('shrink-0 bg-line', orientation === 'horizontal' ? 'h-px w-full' : 'h-full w-px', className)}
    />
  );
}

export function Card({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('rounded-lg border border-line bg-surface', className)} {...props} />;
}

export function CardHeader({ title, meta, actions, className }: { title: ReactNode; meta?: ReactNode; actions?: ReactNode; className?: string }) {
  return (
    <div className={cn('flex h-10 items-center gap-2 border-b border-line px-3', className)}>
      <h3 className="truncate text-sm font-semibold text-fg">{title}</h3>
      {meta && <span className="truncate text-xs text-fg-2">{meta}</span>}
      {actions && <div className="ms-auto flex items-center gap-1">{actions}</div>}
    </div>
  );
}

/** Code-like identifiers (V-1405-0412, A-120) are always LTR, even inside Persian text. */
export function Code({ children, className, mono }: { children: ReactNode; className?: string; mono?: boolean }) {
  return (
    // outer span keeps the page direction (so ms-/me- margins resolve correctly); inner span isolates the LTR code
    <span className={cn('num inline-block whitespace-nowrap', mono && 'font-mono text-[0.92em]', className)}>
      <span dir="ltr">{children}</span>
    </span>
  );
}

const AVATAR_TINTS = [
  'bg-[#e8eef9] text-[#2d4f8f] dark:bg-[#1a2740] dark:text-[#a9c2ef]',
  'bg-[#e9f3ef] text-[#245d4f] dark:bg-[#15302a] dark:text-[#9fd6c6]',
  'bg-[#f6ede4] text-[#7a4a1e] dark:bg-[#33251a] dark:text-[#e5bd95]',
  'bg-[#efeaf7] text-[#553a85] dark:bg-[#261d38] dark:text-[#c6b2ec]',
  'bg-[#f1f1f3] text-[#45454c] dark:bg-[#232327] dark:text-[#c8c8cf]',
  'bg-[#f8e9ec] text-[#86304a] dark:bg-[#341a22] dark:text-[#eba9bb]',
];

export function Avatar({ name, size = 20, className, seed }: { name: string; size?: number; className?: string; seed?: string }) {
  const parts = name.trim().split(/\s+/);
  const initials = (parts[0]?.[0] ?? '') + (parts.length > 1 ? parts[parts.length - 1][0] : '');
  const key = seed ?? name;
  let h = 0;
  for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) >>> 0;
  return (
    <span
      aria-hidden
      className={cn('inline-flex shrink-0 select-none items-center justify-center rounded-full font-semibold leading-none', AVATAR_TINTS[h % AVATAR_TINTS.length], className)}
      style={{ width: size, height: size, fontSize: Math.max(9, Math.round(size * 0.42)) }}
    >
      {initials}
    </span>
  );
}

export type Tone = 'success' | 'warning' | 'danger' | 'info' | 'neutral' | 'accent' | 'purple';

const toneText: Record<Tone, string> = {
  success: 'text-success', warning: 'text-warning', danger: 'text-danger', info: 'text-info', neutral: 'text-neutral', accent: 'text-accent-text', purple: 'text-purple',
};
const toneBg: Record<Tone, string> = {
  success: 'bg-success-soft', warning: 'bg-warning-soft', danger: 'bg-danger-soft', info: 'bg-info-soft', neutral: 'bg-neutral-soft', accent: 'bg-accent-soft', purple: 'bg-purple-soft',
};
const toneDot: Record<Tone, string> = {
  success: 'bg-success', warning: 'bg-warning', danger: 'bg-danger', info: 'bg-info', neutral: 'bg-neutral', accent: 'bg-accent', purple: 'bg-purple',
};

export const toneClass = { text: toneText, bg: toneBg, dot: toneDot };

/** Status = dot or icon + label (never colour alone). */
export function Badge({
  tone = 'neutral', children, icon, variant = 'soft', className,
}: { tone?: Tone; children: ReactNode; icon?: ReactNode; variant?: 'soft' | 'outline' | 'plain'; className?: string }) {
  // Option B is monochrome: status keeps its coloured glyph but drops the tinted background.
  const { option } = usePrefs();
  if (option === 'B' && variant === 'soft') variant = 'plain';
  return (
    <span
      className={cn(
        'inline-flex h-5 max-w-full items-center gap-1 whitespace-nowrap rounded-sm px-1.5 text-xs font-medium',
        variant === 'soft' && cn(toneBg[tone], toneText[tone]),
        variant === 'outline' && cn('border border-line bg-surface text-fg', ''),
        variant === 'plain' && 'px-0 text-fg',
        '[&_svg]:size-3.5 [&_svg]:shrink-0',
        className,
      )}
    >
      <span className={cn('inline-flex shrink-0', variant !== 'soft' && toneText[tone])}>{icon ?? <span aria-hidden className={cn('size-1.5 rounded-full', toneDot[tone])} />}</span>
      <span className={cn('truncate', variant !== 'soft' && 'text-fg')}>{children}</span>
    </span>
  );
}

export function Dot({ tone, className }: { tone: Tone; className?: string }) {
  return <span aria-hidden className={cn('inline-block size-1.5 shrink-0 rounded-full', toneDot[tone], className)} />;
}

export function Progress({ value, tone = 'accent', className, marker }: { value: number; tone?: Tone; className?: string; marker?: number }) {
  return (
    <div className={cn('relative h-1.5 overflow-hidden rounded-full bg-surface-3', className ?? 'w-full')} role="progressbar" aria-valuenow={Math.round(value)} aria-valuemin={0} aria-valuemax={100}>
      <div className={cn('h-full rounded-full', toneDot[tone])} style={{ width: `${Math.min(100, value)}%` }} />
      {marker !== undefined && <div className="absolute top-[-2px] h-2.5 w-0.5 rounded bg-fg" style={{ insetInlineStart: `calc(${marker}% - 1px)` }} />}
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="px-3 py-6 text-center text-sm text-fg-2">{children}</div>;
}
