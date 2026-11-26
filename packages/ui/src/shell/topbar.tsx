import type { ReactNode } from 'react';
import { cn } from '../cn';

/* Top bar of the content area (44 px): breadcrumbs at the start, context controls at the end. */

export function TopBar({ children, end, className }: { children: ReactNode; end?: ReactNode; className?: string }) {
  return (
    <div className={cn('flex h-11 shrink-0 items-center gap-2 border-b border-line bg-surface px-4', className)}>
      {children}
      {end && <div className="ms-auto flex items-center gap-1.5">{end}</div>}
    </div>
  );
}

export interface Crumb {
  label: ReactNode;
  onClick?: () => void;
}

export function Breadcrumbs({ items, label }: { items: Crumb[]; label: string }) {
  return (
    <nav aria-label={label} className="flex min-w-0 items-center gap-1 text-sm">
      {items.map((it, i) => (
        <span key={i} className="flex min-w-0 items-center gap-1">
          {i > 0 && <span aria-hidden className="text-fg-3">/</span>}
          {it.onClick ? (
            <button type="button" onClick={it.onClick} className="truncate rounded-sm px-1 text-fg-2 hover:bg-surface-2 hover:text-fg">{it.label}</button>
          ) : (
            <span aria-current={i === items.length - 1 ? 'page' : undefined} className={cn('truncate px-1', i === items.length - 1 ? 'font-medium text-fg' : 'text-fg-2')}>{it.label}</span>
          )}
        </span>
      ))}
    </nav>
  );
}
