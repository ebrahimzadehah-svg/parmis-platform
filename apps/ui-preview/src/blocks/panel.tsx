import type { ReactNode } from 'react';
import { usePrefs } from '@/lib/prefs';
import { cn, Panel as DsPanel, PageTitle as DsPageTitle } from '@pax/ui';

/* Section chrome that changes per option:
   A  card: white surface, 1-px border, 8-px radius, 40-px header
   B  flush: no card, hairline frame, tiny header in secondary text (Linear-like)
   C  module card: surface with a tinted header strip and an optional icon (Plane-like) */

export function Panel({
  title, meta, actions, icon, children, className, bodyClassName, flush, id,
}: {
  title?: ReactNode;
  meta?: ReactNode;
  actions?: ReactNode;
  icon?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
  /** no body padding (tables, lists) */
  flush?: boolean;
  id?: string;
}) {
  const { option } = usePrefs();
  if (option === 'A') return <DsPanel title={title} meta={meta} actions={actions} icon={icon} className={className} bodyClassName={bodyClassName} flush={flush} id={id}>{children}</DsPanel>;
  const headerB = 'flex h-8 items-center gap-2 px-3';
  const headerC = 'flex h-9 items-center gap-2 border-b border-line bg-surface-2/60 px-3';
  return (
    <section
      id={id}
      className={cn(
        'flex min-w-0 flex-col',
        option === 'B' && 'rounded-md border border-line bg-surface',
        option === 'C' && 'rounded-md border border-line bg-surface',
        className,
      )}
    >
      {title && (
        <header className={option === 'B' ? headerB : headerC}>
          {icon && <span className="text-fg-2 [&_svg]:size-4">{icon}</span>}
          <h2 className={cn('truncate font-semibold text-fg', option === 'B' ? 'text-xs text-fg-2' : 'text-sm')}>{title}</h2>
          {meta && <span className="num truncate text-xs text-fg-2">{meta}</span>}
          {actions && <div className="ms-auto flex shrink-0 items-center gap-1">{actions}</div>}
        </header>
      )}
      <div className={cn('min-h-0 flex-1', !flush && (option === 'B' ? 'px-3 pb-3' : 'p-3'), bodyClassName)}>{children}</div>
    </section>
  );
}

/** Page header used inside the content area (title, count, actions). Each option styles it differently. */
export function PageTitle({ title, count, children, sub }: { title: ReactNode; count?: ReactNode; children?: ReactNode; sub?: ReactNode }) {
  const { option } = usePrefs();
  if (option === 'A') return <DsPageTitle title={title} count={count} sub={sub}>{children}</DsPageTitle>;
  return (
    <div className={cn('flex min-w-0 items-center gap-3', option === 'B' ? 'h-11' : 'h-12')}>
      <div className="flex min-w-0 items-baseline gap-2">
        <h1 className={cn('truncate font-semibold tracking-[-0.01em] text-fg', option === 'B' ? 'text-sm' : option === 'C' ? 'text-lg' : 'text-xl')}>{title}</h1>
        {count !== undefined && <span className="num shrink-0 text-sm text-fg-2">{count}</span>}
        {sub && <span className="truncate text-sm text-fg-2">{sub}</span>}
      </div>
      {children && <div className="ms-auto flex shrink-0 items-center gap-1.5">{children}</div>}
    </div>
  );
}
