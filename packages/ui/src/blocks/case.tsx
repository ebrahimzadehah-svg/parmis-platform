import type { CSSProperties, ReactNode } from 'react';
import { ArrowLeft, ArrowRight, Check, CircleAlert, Inbox, Minus } from 'lucide-react';
import { cn } from '../cn';
import { toneClass, type Tone } from '../components/primitives';

/* The expressive layer (ADR-051, decision 5): the owner asked for a bolder, more modern design with "soul". Records that
   move through a lifecycle (incidents first, then NCRs, audits, vouchers…) open with a hero header, a numbered stage
   rail and one card that says what is needed next, by whom and what is still missing. Colour still never speaks alone:
   every state has an icon and a word. */

const TONE_VAR: Record<Tone, string> = {
  success: 'var(--success)', warning: 'var(--warning)', danger: 'var(--danger)', info: 'var(--info)', neutral: 'var(--neutral)', accent: 'var(--accent)', purple: 'var(--purple)',
};

/** Hero header of a record: a reference kicker, a large title, status chips, and a band of key facts below. */
export function CaseHero({ reference, title, kicker, tone = 'accent', chips, actions, facts, className }: {
  reference: ReactNode; title: ReactNode; kicker?: ReactNode; tone?: Tone; chips?: ReactNode; actions?: ReactNode; facts?: ReactNode; className?: string;
}) {
  const style = { '--hero': TONE_VAR[tone] } as CSSProperties;
  return (
    <header style={style} className={cn('relative mb-4 overflow-hidden rounded-2xl border border-line bg-surface', className)}>
      <div aria-hidden className="pointer-events-none absolute inset-0 bg-[radial-gradient(120%_140%_at_0%_0%,color-mix(in_srgb,var(--hero)_5%,transparent)_0%,transparent_55%)] rtl:bg-[radial-gradient(120%_140%_at_100%_0%,color-mix(in_srgb,var(--hero)_5%,transparent)_0%,transparent_55%)]" />
      <div aria-hidden className="absolute inset-x-0 top-0 h-px bg-[linear-gradient(90deg,color-mix(in_srgb,var(--hero)_45%,transparent),transparent_65%)] rtl:bg-[linear-gradient(270deg,color-mix(in_srgb,var(--hero)_45%,transparent),transparent_65%)]" />
      <div className="relative flex flex-wrap items-start gap-4 px-5 pb-4 pt-5">
        <div className="min-w-0 flex-1">
          <p className="num flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-semibold uppercase tracking-[0.08em] text-fg-2">
            <span className="rounded-md bg-fg px-1.5 py-0.5 text-[11px] tracking-[0.06em] text-surface">{reference}</span>
            {kicker && <span className="font-medium normal-case tracking-normal">{kicker}</span>}
          </p>
          <h1 className="mt-2 text-2xl font-bold leading-tight tracking-[-0.02em] text-fg sm:text-[28px]">{title}</h1>
          {chips && <div className="mt-3 flex flex-wrap items-center gap-1.5">{chips}</div>}
        </div>
        {actions && <div className="flex max-w-full shrink-0 flex-wrap items-center gap-1.5">{actions}</div>}
      </div>
      {facts && <div className="relative grid grid-cols-2 border-t border-line bg-surface/60 backdrop-blur sm:grid-cols-[repeat(auto-fit,minmax(150px,1fr))]">{facts}</div>}
    </header>
  );
}

/** One key fact of the hero band; a fact still to be assessed says so instead of showing a value. */
export function HeroFact({ label, children, tone, pending, icon }: { label: ReactNode; children?: ReactNode; tone?: Tone; pending?: ReactNode; icon?: ReactNode }) {
  return (
    <div className="min-w-0 border-e border-b border-line px-4 py-3 last:border-e-0 sm:border-b-0">
      <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-fg-2 [&_svg]:size-3.5">{icon}{label}</p>
      {pending
        ? <p className="mt-1 inline-flex items-center gap-1.5 rounded-md border border-dashed border-warning/60 bg-warning-soft px-2 py-0.5 text-xs font-semibold text-warning"><span className="size-1.5 animate-pulse rounded-full bg-warning" />{pending}</p>
        : <div className={cn('mt-1 truncate text-base font-semibold text-fg', tone && toneClass.text[tone])}>{children}</div>}
    </div>
  );
}

export type RailState = 'done' | 'current' | 'todo' | 'skipped';
/** Numbered stage rail: done stages are filled with a tick, the current one breathes, skipped ones are dashed. */
export function StageRail({ stages, tone = 'accent', label, className }: { stages: { key: string; label: ReactNode; state: RailState; hint?: ReactNode }[]; tone?: Tone; label: string; className?: string }) {
  const style = { '--halo': TONE_VAR[tone] } as CSSProperties;
  return (
    <nav aria-label={label} style={style} className={cn('mb-4 overflow-x-auto rounded-2xl border border-line bg-surface px-4 py-4 scroll-thin', className)}>
      <ol className="flex min-w-[600px] items-start">
        {stages.map((s, i) => {
          const next = stages[i + 1];
          return (
            <li key={s.key} className="flex flex-1 items-start last:flex-none" aria-current={s.state === 'current' ? 'step' : undefined}>
              <div className="flex w-24 shrink-0 flex-col items-center text-center">
                <span className={cn('grid size-10 place-items-center rounded-full text-sm font-bold transition-colors [&_svg]:size-5',
                  s.state === 'done' && 'bg-accent text-on-accent',
                  s.state === 'current' && 'bg-[var(--halo)] text-white ring-4 ring-[color-mix(in_srgb,var(--halo)_22%,transparent)] [animation:pax-halo_2s_ease-out_infinite]',
                  s.state === 'todo' && 'border-2 border-line-strong bg-surface text-fg-3',
                  s.state === 'skipped' && 'border-2 border-dashed border-line-strong bg-surface-2 text-fg-3')}>
                  {s.state === 'done' ? <Check strokeWidth={3} /> : s.state === 'skipped' ? <Minus /> : <span className="num">{i + 1}</span>}
                </span>
                <span className={cn('mt-2 text-xs', s.state === 'current' ? 'font-bold text-fg' : s.state === 'done' ? 'font-semibold text-fg' : 'font-medium text-fg-3')}>{s.label}</span>
                {s.hint && <span className={cn('mt-0.5 text-[11px] leading-tight', s.state === 'current' ? 'font-medium text-[var(--halo)]' : 'text-fg-3')}>{s.hint}</span>}
              </div>
              {next && <span aria-hidden className="mt-5 h-1 flex-1 -translate-y-1/2 overflow-hidden rounded-full bg-line">
                <span className={cn('block h-full rounded-full bg-accent transition-all', s.state === 'done' || s.state === 'skipped' ? (next.state === 'todo' ? 'w-1/2' : 'w-full') : 'w-0')} />
              </span>}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

export interface NextCheck { key: string; label: ReactNode; done: boolean; blocking: boolean; how?: ReactNode; onGo?: () => void; goLabel?: ReactNode }
/** The next required action: what is needed, the list of what is still missing (each opening the place where it is
 *  done), who does it and by when, and one large button that does the step once nothing blocks it. */
export function NextActionCard({ kicker, title, body, checks, ready, tone, primary, secondary, aside, blockedNote }: {
  kicker: ReactNode; title: ReactNode; body?: ReactNode; checks: NextCheck[]; ready: boolean; tone?: Tone;
  primary?: ReactNode; secondary?: ReactNode; aside?: ReactNode; blockedNote?: ReactNode;
}) {
  const t = tone ?? (ready ? 'accent' : 'warning');
  const style = { '--na': TONE_VAR[t] } as CSSProperties;
  return (
    <section style={style} aria-label={typeof kicker === 'string' ? kicker : undefined} data-next-action={ready ? 'ready' : 'blocked'}
      className="relative mb-4 overflow-hidden rounded-2xl border-2 border-[color-mix(in_srgb,var(--na)_45%,var(--line))] bg-surface shadow-[0_18px_40px_-24px_var(--na)]">
      <div aria-hidden className="pointer-events-none absolute inset-0 bg-[linear-gradient(135deg,color-mix(in_srgb,var(--na)_9%,transparent),transparent_60%)]" />
      <div className="relative grid gap-0 lg:grid-cols-[minmax(0,1fr)_260px]">
        <div className="p-5">
          <p className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.12em] text-[var(--na)]"><span className="size-2 rounded-full bg-[var(--na)] [animation:pax-halo_2s_ease-out_infinite] [--halo:var(--na)]" />{kicker}</p>
          <h2 className="mt-2 text-xl font-bold leading-snug tracking-[-0.01em] text-fg sm:text-2xl">{title}</h2>
          {body && <p className="mt-1.5 max-w-2xl text-sm text-fg-2">{body}</p>}
          {checks.length > 0 && <ul className="mt-4 flex flex-col gap-1.5">
            {checks.map((c) => (
              <li key={c.key} className={cn('flex items-start gap-3 rounded-xl border px-3 py-2', c.done ? 'border-transparent bg-success-soft/60' : c.blocking ? 'border-[color-mix(in_srgb,var(--na)_35%,var(--line))] bg-surface' : 'border-dashed border-line bg-surface')}>
                <span className={cn('mt-0.5 grid size-5 shrink-0 place-items-center rounded-full [&_svg]:size-3.5', c.done ? 'bg-success text-white' : c.blocking ? 'border-2 border-[var(--na)] text-[var(--na)]' : 'border-2 border-line-strong text-fg-3')}>
                  {c.done ? <Check strokeWidth={3} /> : c.blocking ? null : <CircleAlert />}
                </span>
                <div className="min-w-0 flex-1">
                  <p className={cn('text-sm', c.done ? 'text-fg-2 line-through decoration-fg-3/50' : 'font-semibold text-fg')}>{c.label}</p>
                  {!c.done && c.how && <p className="mt-0.5 text-xs text-fg-2">{c.how}</p>}
                </div>
                {!c.done && c.onGo && <button type="button" onClick={c.onGo} className="group inline-flex shrink-0 items-center gap-1 self-center rounded-lg px-2 py-1 text-xs font-semibold text-accent-text hover:bg-accent-soft">
                  {c.goLabel}<ArrowRight className="size-3.5 transition-transform group-hover:translate-x-0.5 rtl:hidden" /><ArrowLeft className="hidden size-3.5 transition-transform group-hover:-translate-x-0.5 rtl:block" />
                </button>}
              </li>))}
          </ul>}
          {(primary || secondary) && <div className="mt-5 flex flex-wrap items-center gap-3">{primary}{secondary}</div>}
          {!ready && blockedNote && <p className="mt-2 text-xs text-fg-2">{blockedNote}</p>}
        </div>
        {aside && <aside className="relative flex flex-col gap-3 border-t border-line bg-surface-2/70 p-5 lg:border-s lg:border-t-0">{aside}</aside>}
      </div>
    </section>
  );
}

/** A line of the next-action aside: responsible, next deadline, elapsed time. */
export function AsideStat({ icon, label, children, tone }: { icon?: ReactNode; label: ReactNode; children: ReactNode; tone?: Tone }) {
  return (
    <div className="flex items-start gap-2.5">
      {icon && <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-lg bg-surface text-fg-2 shadow-[0_1px_0_rgb(0_0_0/0.04)] ring-1 ring-line [&_svg]:size-4">{icon}</span>}
      <div className="min-w-0">
        <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-fg-2">{label}</p>
        <div className={cn('mt-0.5 text-sm font-semibold text-fg', tone === 'danger' && 'text-danger', tone === 'warning' && 'text-warning')}>{children}</div>
      </div>
    </div>
  );
}

/** The header of a list or workspace page, in the same language as the record hero (ADR-051 expressive layer). */
export function PageHero({ title, sub, icon, kicker, children, tone = 'accent', className }: { title: ReactNode; sub?: ReactNode; icon?: ReactNode; kicker?: ReactNode; children?: ReactNode; tone?: Tone; className?: string }) {
  const style = { '--hero': TONE_VAR[tone] } as CSSProperties;
  return (
    <header style={style} className={cn('relative mb-4 mt-5 overflow-hidden rounded-2xl border border-line bg-surface', className)}>
      <div aria-hidden className="absolute inset-x-0 top-0 h-px bg-[linear-gradient(90deg,color-mix(in_srgb,var(--hero)_45%,transparent),transparent_65%)] rtl:bg-[linear-gradient(270deg,color-mix(in_srgb,var(--hero)_45%,transparent),transparent_65%)]" />
      <div className="relative flex flex-wrap items-center gap-4 px-5 pb-4 pt-5">
        {icon && <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-[var(--hero)] text-white shadow-sm [&_svg]:size-5">{icon}</span>}
        {/* at least 14rem (or the whole width) before the actions take the room: on a phone they wrap below the title
            instead of squeezing it to a letter a line */}
        <div className="min-w-[min(100%,14rem)] flex-1">
          {kicker && <div className="mb-2">{kicker}</div>}
          <h1 className="text-balance break-words text-2xl font-bold leading-tight tracking-[-0.02em] text-fg [overflow-wrap:anywhere]">{title}</h1>
          {sub && <div className="mt-1 text-sm text-fg-2">{sub}</div>}
        </div>
        {children && <div className="flex max-w-full shrink-0 flex-wrap items-center gap-2">{children}</div>}
      </div>
    </header>
  );
}

/** An empty list says what the place is for and what to do first, never only "nothing here" (ADR-052 §21). */
export function EmptyState({ title, hint, icon, children, className }: { title: ReactNode; hint?: ReactNode; icon?: ReactNode; children?: ReactNode; className?: string }) {
  return (
    <div data-empty-state className={cn('flex flex-col items-center gap-2 px-6 py-9 text-center', className)}>
      <span className="grid size-12 place-items-center rounded-2xl bg-accent-soft text-accent-text ring-8 ring-accent-soft/40 [&_svg]:size-6">{icon ?? <Inbox />}</span>
      <p className="mt-1 text-sm font-semibold text-fg">{title}</p>
      {hint && <p className="max-w-md text-xs leading-relaxed text-fg-2">{hint}</p>}
      {children && <div className="mt-2 flex flex-wrap justify-center gap-2">{children}</div>}
    </div>
  );
}
