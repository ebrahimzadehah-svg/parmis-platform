/* Small shared pieces of the design review (on top of @pax/ui). Everything here reads the alternative only through
   CSS variables, so screens look right in A and B without branching. */
import type { ReactNode } from 'react';
import { ArrowDownRight, ArrowUpRight, FlaskConical, Minus } from 'lucide-react';
import { cn, Sparkline } from '@pax/ui';
import { useL } from '../lib/i18n';
import { person, type Health } from '../data/core';

export function Page({ children, full, className }: { children: ReactNode; full?: boolean; className?: string }) {
  return <div className={cn(full ? 'flex min-h-0 flex-1 flex-col' : 'mx-auto w-full max-w-[1480px] px-[var(--page-pad)] py-5', className)}>{children}</div>;
}

export function PageTitle({ title, sub, actions, eyebrow }: { title: ReactNode; sub?: ReactNode; actions?: ReactNode; eyebrow?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        {eyebrow && <div className="mb-1 text-xs font-medium text-fg-2">{eyebrow}</div>}
        <h1 className="text-[length:var(--h1)] font-semibold tracking-tight text-fg">{title}</h1>
        {sub && <p className="mt-1 text-sm text-fg-2">{sub}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function Card({ title, meta, actions, children, className, bodyClass, flush }: {
  title?: ReactNode; meta?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string; bodyClass?: string; flush?: boolean;
}) {
  return (
    <section className={cn('flex min-w-0 flex-col rounded-[var(--radius-card)] border border-line bg-surface', className)}>
      {(title || actions) && (
        <header className="flex min-h-11 items-center justify-between gap-3 border-b border-line px-4 py-2">
          <div className="flex min-w-0 items-baseline gap-2"><h2 className="truncate text-sm font-semibold text-fg">{title}</h2>{meta && <span className="truncate text-xs text-fg-2">{meta}</span>}</div>
          {actions && <div className="flex shrink-0 items-center gap-1">{actions}</div>}
        </header>
      )}
      <div className={cn(flush ? '' : 'p-4', 'min-h-0 flex-1', bodyClass)}>{children}</div>
    </section>
  );
}

/* KPI with trend; delta is "good" or "bad" by meaning, not by sign */
export function Kpi({ label, value, delta, good, spark, hint, onClick }: {
  label: ReactNode; value: ReactNode; delta?: string; good?: boolean | null; spark?: number[]; hint?: ReactNode; onClick?: () => void;
}) {
  const Icon = good === null || good === undefined ? Minus : good ? ArrowUpRight : ArrowDownRight;
  return (
    <button type="button" onClick={onClick} disabled={!onClick}
      className="group flex min-w-0 flex-col gap-1 rounded-[var(--radius-card)] border border-line bg-surface p-4 text-start transition-colors enabled:hover:border-line-strong disabled:cursor-default">
      <span className="truncate text-xs font-medium text-fg-2">{label}</span>
      <span className="flex items-end justify-between gap-2">
        <span className="num text-2xl font-semibold tracking-tight text-fg">{value}</span>
        {spark && <span className="text-accent"><Sparkline values={spark} width={72} height={24} /></span>}
      </span>
      {(delta || hint) && (
        <span className="flex items-center gap-1 text-xs">
          {delta && <span className={cn('inline-flex items-center gap-0.5 font-medium', good === null || good === undefined ? 'text-fg-2' : good ? 'text-success' : 'text-danger')}><Icon className="size-3.5" />{delta}</span>}
          {hint && <span className="truncate text-fg-2">{hint}</span>}
        </span>
      )}
    </button>
  );
}

export function HealthDot({ h, label }: { h: Health; label?: boolean }) {
  const { t } = useL();
  const c = h === 'on-track' ? 'bg-success' : h === 'at-risk' ? 'bg-warning' : 'bg-danger';
  const txt = h === 'on-track' ? t('طبق برنامه', 'On track', 'Dans les temps') : h === 'at-risk' ? t('در خطر', 'At risk', 'À risque') : t('عقب', 'Late', 'En retard');
  return <span className="inline-flex items-center gap-1.5 text-xs"><span className={cn('size-2 rounded-full', c)} aria-hidden />{label !== false && <span className="text-fg-2">{txt}</span>}</span>;
}

export function Pill({ tone = 'neutral', children, className }: { tone?: 'neutral' | 'success' | 'warning' | 'danger' | 'info' | 'accent' | 'purple'; children: ReactNode; className?: string }) {
  const m = {
    neutral: 'bg-neutral-soft text-fg-2', success: 'bg-success-soft text-success', warning: 'bg-warning-soft text-warning', danger: 'bg-danger-soft text-danger',
    info: 'bg-info-soft text-info', accent: 'bg-accent-soft text-accent-text', purple: 'bg-purple-soft text-purple',
  }[tone];
  return <span className={cn('inline-flex h-5 items-center gap-1 whitespace-nowrap rounded-full px-2 text-[11px] font-medium', m, className)}>{children}</span>;
}

export function Av({ id, size = 24 }: { id: string; size?: number }) {
  const p = person(id);
  const hue = (p.initials.charCodeAt(0) * 37 + p.initials.charCodeAt(1) * 11) % 360;
  return <span title={p.name} className="inline-flex shrink-0 items-center justify-center rounded-full font-semibold text-white" style={{ width: size, height: size, fontSize: size * 0.4, background: `hsl(${hue} 42% 46%)` }}>{p.initials}</span>;
}

export function Progress({ value, plan, tone = 'accent' }: { value: number; plan?: number; tone?: 'accent' | 'warning' | 'danger' }) {
  const c = tone === 'accent' ? 'bg-accent' : tone === 'warning' ? 'bg-warning' : 'bg-danger';
  return (
    <span className="relative block h-1.5 w-full overflow-hidden rounded-full bg-surface-3">
      <span className={cn('absolute inset-y-0 start-0 rounded-full', c)} style={{ width: `${Math.round(value * 100)}%` }} />
      {plan !== undefined && <span className="absolute inset-y-[-2px] w-0.5 bg-fg" style={{ insetInlineStart: `${Math.round(plan * 100)}%` }} />}
    </span>
  );
}

/* honest label for concept screens and blocks (not operational features) */
export function Concept({ children, className }: { children?: ReactNode; className?: string }) {
  const { t } = useL();
  return (
    <span className={cn('inline-flex items-center gap-1 rounded-full border border-dashed border-warning px-2 py-0.5 text-[11px] font-medium text-warning', className)}>
      <FlaskConical className="size-3" />{children ?? t('طرح مفهومی، هنوز ساخته نشده', 'Concept — not built yet', 'Concept — pas encore développé')}
    </span>
  );
}

export function Empty({ icon, title, body, actions }: { icon: ReactNode; title: ReactNode; body?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 px-6 py-10 text-center">
      <span className="flex size-10 items-center justify-center rounded-full bg-accent-soft text-accent-text [&_svg]:size-5">{icon}</span>
      <p className="text-sm font-semibold text-fg">{title}</p>
      {body && <p className="max-w-sm text-sm text-fg-2">{body}</p>}
      {actions && <div className="mt-2 flex flex-wrap justify-center gap-2">{actions}</div>}
    </div>
  );
}

export function Toolbar({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn('flex flex-wrap items-center gap-2 border-b border-line bg-surface px-3 py-2', className)}>{children}</div>;
}

export function Seg<T extends string>({ value, onChange, items, label }: { value: T; onChange: (v: T) => void; items: { v: T; l: ReactNode; icon?: ReactNode }[]; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex h-7 items-center rounded-md border border-line bg-surface-2 p-0.5">
      {items.map((i) => (
        <button key={i.v} type="button" role="radio" aria-checked={value === i.v} onClick={() => onChange(i.v)}
          className={cn('inline-flex h-full items-center gap-1 rounded px-2 text-xs font-medium [&_svg]:size-3.5', value === i.v ? 'bg-surface text-fg shadow-sm' : 'text-fg-2 hover:text-fg')}>
          {i.icon}{i.l}
        </button>
      ))}
    </div>
  );
}
