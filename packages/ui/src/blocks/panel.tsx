import type { ReactNode } from 'react';
import { Check, Clock } from 'lucide-react';
import { cn } from '../cn';
import { HeadingIcon, type HeadingKind } from './heading-icon';
import { toneClass, type Tone } from '../components/primitives';

/* Generic page building blocks (DESIGN.md §4 and §6): panel, page title, KPI tile, approval timeline. */

/** Card with a 40-px header: white surface, 1-px border, 8-px radius, no shadow. */
export function Panel({
  title, meta, actions, icon, kind, children, className, bodyClassName, flush, id,
}: {
  /** what the section is about, when its icon does not say it (ADR-083) */
  kind?: HeadingKind;
  title?: ReactNode;
  meta?: ReactNode;
  actions?: ReactNode;
  icon?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
  /** no body padding (tables and lists) */
  flush?: boolean;
  id?: string;
}) {
  return (
    <section id={id} className={cn('flex min-w-0 flex-col overflow-hidden rounded-2xl border border-line bg-surface shadow-[0_1px_2px_rgb(0_0_0/0.04)]', className)}>
      {title && (
        <header className="flex min-h-12 items-center gap-2.5 border-b border-line px-4 py-2">
          {icon && <HeadingIcon icon={icon} kind={kind} />}
          <h2 className="truncate text-[15px] font-bold tracking-[-0.01em] text-fg">{title}</h2>
          {meta !== undefined && <span className="num truncate text-xs text-fg-2">{meta}</span>}
          {actions && <div className="ms-auto flex shrink-0 items-center gap-1">{actions}</div>}
        </header>
      )}
      <div className={cn('min-h-0 flex-1', !flush && 'p-4', bodyClassName)}>{children}</div>
    </section>
  );
}

/** Page header: H1 20 px, record count, optional subtitle, actions at the inline-end. */
export function PageTitle({ title, count, sub, children }: { title: ReactNode; count?: ReactNode; sub?: ReactNode; children?: ReactNode }) {
  return (
    <div className="flex h-12 min-w-0 items-center gap-3">
      <div className="flex min-w-0 items-baseline gap-2">
        <h1 className="truncate text-2xl font-bold tracking-[-0.02em] text-fg">{title}</h1>
        {count !== undefined && <span className="num shrink-0 text-sm text-fg-2">{count}</span>}
        {sub && <span className="truncate text-sm text-fg-2">{sub}</span>}
      </div>
      {children && <div className="ms-auto flex shrink-0 items-center gap-1.5">{children}</div>}
    </div>
  );
}

/** KPI tile: label · value (tabular) · comparison with icon. A single number is a tile, not a chart. */
export function KpiTile({
  label, value, sub, icon, tone, trailing, onClick,
}: { label: string; value: ReactNode; sub?: ReactNode; icon?: ReactNode; tone?: Tone; trailing?: ReactNode; onClick?: () => void }) {
  const Comp = onClick ? 'button' : 'div';
  return (
    <Comp
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      className="group relative flex min-w-0 flex-col items-start gap-1 overflow-hidden rounded-2xl border border-line bg-surface px-4 py-3.5 text-start shadow-[0_1px_2px_rgb(0_0_0/0.04)] outline-none transition-colors hover:border-line-strong focus-visible:outline-2 focus-visible:outline-focus"
    >
      <span aria-hidden className="absolute inset-x-0 top-0 h-px bg-[linear-gradient(90deg,var(--accent),transparent_55%)] opacity-35 rtl:bg-[linear-gradient(270deg,var(--accent),transparent_55%)]" />
      <span className="w-full truncate text-[11px] font-semibold uppercase tracking-[0.06em] text-fg-2">{label}</span>
      <span className="flex w-full min-w-0 items-center gap-2">
        <span className="num min-w-0 truncate text-2xl font-bold tracking-[-0.02em] text-fg">{value}</span>
        {trailing && <span className="ms-auto">{trailing}</span>}
      </span>
      {sub && (
        <span className={cn('flex w-full min-w-0 items-center gap-1 text-xs', tone ? toneClass.text[tone] : 'text-fg-2')}>
          {icon}
          <span className="truncate">{sub}</span>
        </span>
      )}
    </Comp>
  );
}

export type StepState = 'done' | 'current' | 'upcoming';

export interface TimelineStep {
  title: ReactNode;
  actor: ReactNode;
  state: StepState;
  /** absolute time or state label */
  when?: ReactNode;
  badges?: ReactNode;
  comment?: ReactNode;
}

/** Vertical approval timeline: read-only view of the workflow engine's steps. */
export function ApprovalTimeline({ steps }: { steps: TimelineStep[] }) {
  return (
    <ol className="relative">
      {steps.map((st, i) => (
        <li key={i} className="relative flex gap-3 pb-3 last:pb-0">
          {i < steps.length - 1 && <span aria-hidden className={cn('absolute start-[9px] top-5 h-[calc(100%-16px)] w-px', st.state === 'done' ? 'bg-success' : 'bg-line')} />}
          <span
            className={cn(
              'z-[1] mt-0.5 flex size-[19px] shrink-0 items-center justify-center rounded-full border',
              st.state === 'done' ? 'border-success bg-success-soft text-success' : st.state === 'current' ? 'border-info bg-info-soft text-info' : 'border-line bg-surface text-fg-3',
            )}
          >
            {st.state === 'done' ? <Check className="size-3" strokeWidth={2.5} /> : st.state === 'current' ? <Clock className="size-3" /> : <span className="size-1 rounded-full bg-current" />}
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-x-2 text-sm">
              <span className="font-medium">{st.title}</span>
              <span className="text-fg-2">{st.actor}</span>
              {st.badges}
              {st.when && <span className="ms-auto text-xs text-fg-2">{st.when}</span>}
            </div>
            {st.comment && <p className="mt-1 rounded-md bg-surface-2 px-2.5 py-1.5 text-sm text-fg">{st.comment}</p>}
          </div>
        </li>
      ))}
    </ol>
  );
}
