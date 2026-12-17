import { useId, useState, type ReactNode } from 'react';
import { Check, CircleAlert, CircleDashed, Clock3, Copy, Send, Undo2, X } from 'lucide-react';
import { cn } from '../cn';

/* The parts of statutory compliance pages (F-12 Iran; later F-14 France), generic: the page gives the words, the
   checks and the data. Status is never colour alone (WCAG 1.4.1): every state has its word and its icon. */

export type ComplianceState = 'ready' | 'incomplete' | 'sent' | 'accepted' | 'rejected' | 'withdrawn';
const STATE_STYLE: Record<ComplianceState, { cls: string; icon: ReactNode }> = {
  ready: { cls: 'bg-surface-2 text-fg-2 ring-line', icon: <CircleDashed /> },
  incomplete: { cls: 'bg-warning-soft text-warning ring-warning/30', icon: <CircleAlert /> },
  sent: { cls: 'bg-warning-soft text-warning ring-warning/30', icon: <Send /> },
  accepted: { cls: 'bg-accent-soft text-accent-text ring-accent/30', icon: <Check /> },
  rejected: { cls: 'bg-danger-soft text-danger ring-danger/30', icon: <X /> },
  withdrawn: { cls: 'bg-surface-2 text-fg-3 ring-line', icon: <Undo2 /> },
};
/** the pill of a statutory record: dot-free icon and word, with its detail (time, reference) on hover */
export function ComplianceStatus({ state, label, detail, className }: { state: ComplianceState; label: string; detail?: string; className?: string }) {
  const s = STATE_STYLE[state];
  return (
    <span title={detail} data-compliance={state} className={cn('inline-flex h-6 items-center gap-1 whitespace-nowrap rounded-full px-2 text-xs font-medium ring-1 ring-inset [&_svg]:size-3.5', s.cls, className)}>
      {s.icon}<span>{label}</span>
    </span>
  );
}

/** the chain of versions of a record (original → correction → cancellation): nodes on a hairline, horizontal on a wide
 *  screen and vertical on a phone; each node its kind, its amount difference and its state, and opens its record */
export function DocChain({ nodes, ariaLabel, className }: {
  nodes: { key: string; kind: string; amount: string; state: ComplianceState; stateLabel: string; current?: boolean; onSelect?: () => void }[];
  ariaLabel: string; className?: string;
}) {
  return (
    <ol aria-label={ariaLabel} data-doc-chain className={cn('flex flex-col gap-2 sm:flex-row sm:items-stretch sm:gap-0', className)}>
      {nodes.map((n, i) => (
        <li key={n.key} className="flex items-stretch sm:flex-1 sm:flex-row">
          <button type="button" onClick={n.onSelect} disabled={!n.onSelect} data-chain-node={n.key}
            className={cn('flex min-h-11 w-full flex-col items-start gap-1 rounded-xl border px-3 py-2 text-start transition-colors enabled:hover:bg-surface-2 focus-visible:outline-2 focus-visible:outline-accent', n.current ? 'border-accent bg-accent-soft/40' : 'border-line bg-surface')}>
            <span className="text-xs font-semibold text-fg">{n.kind}</span>
            <span className="num text-sm text-fg" dir="ltr">{n.amount}</span>
            <ComplianceStatus state={n.state} label={n.stateLabel} />
          </button>
          {i < nodes.length - 1 && <span aria-hidden className="mx-auto h-3 w-px bg-line-strong sm:mx-0 sm:my-auto sm:h-px sm:w-6 sm:shrink-0" />}
        </li>
      ))}
    </ol>
  );
}

/** the deadlines of a period on a time line with a "now" mark: near ones yellow, past ones red, always with words */
export function DeadlineRail({ from, to, today, items, ariaLabel, nowLabel, className }: {
  from: string; to: string; today: string; ariaLabel: string; nowLabel: string; className?: string;
  items: { key: string; label: string; due: string; dueText: string; state: 'open' | 'near' | 'overdue' | 'done' | 'none'; stateLabel: string; open: number; openLabel: string; onSelect?: () => void }[];
}) {
  const d = (s: string) => Date.parse(`${s}T00:00:00Z`);
  const span = Math.max(1, d(to) - d(from));
  const pos = (s: string) => Math.min(100, Math.max(0, ((d(s) - d(from)) / span) * 100));
  return (
    <div className={cn('grid gap-3', className)} data-deadline-rail>
      <div className="relative h-8" aria-hidden>
        <div className="absolute inset-x-0 top-4 h-px bg-line-strong" />
        <div className="absolute top-1 h-6 w-px bg-accent" style={{ insetInlineStart: `${pos(today)}%` }}><span className="absolute -top-0.5 ms-1 whitespace-nowrap text-2xs font-semibold text-accent-text">{nowLabel}</span></div>
        {items.map((it) => <span key={it.key} className={cn('absolute top-[11px] size-2.5 rounded-full ring-2 ring-surface', it.state === 'overdue' ? 'bg-danger' : it.state === 'near' ? 'bg-warning' : it.state === 'done' ? 'bg-success' : 'bg-fg-3')} style={{ insetInlineStart: `calc(${pos(it.due)}% - 5px)` }} />)}
      </div>
      <ul aria-label={ariaLabel} className="grid gap-1.5">
        {items.map((it) => (
          <li key={it.key} data-deadline={it.key} data-deadline-state={it.state}>
            <button type="button" onClick={it.onSelect} disabled={!it.onSelect} className="flex min-h-11 w-full flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-line px-3 py-2 text-start text-sm enabled:hover:bg-surface-2">
              <Clock3 className={cn('size-4 shrink-0', it.state === 'overdue' ? 'text-danger' : it.state === 'near' ? 'text-warning' : 'text-fg-3')} />
              <span className="min-w-0 flex-1 font-medium">{it.label}</span>
              <span className="num text-xs text-fg-2">{it.dueText}</span>
              <span className={cn('text-xs font-semibold', it.state === 'overdue' ? 'text-danger' : it.state === 'near' ? 'text-warning' : it.state === 'done' ? 'text-success' : 'text-fg-2')}>{it.stateLabel}</span>
              {it.open > 0 && <span className="text-xs text-fg-2">{it.openLabel}</span>}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** an identifier field (national ID, postal code, goods ID…): both Persian and Latin digits, grouped for reading, the
 *  check made while typing (a tick or the message), copied in one click */
export function IdField({ label, value, onChange, check, okLabel, badLabel, copyLabel, hint, groups, className }: {
  label: string; value: string; onChange: (v: string) => void; check: (v: string) => boolean | null; okLabel: string; badLabel: string; copyLabel: string; hint?: string; groups?: number[]; className?: string;
}) {
  const id = useId();
  const [copied, setCopied] = useState(false);
  const verdict = value.trim() ? check(value) : null;
  const grouped = groups && verdict ? (() => { const s = value.replace(/\D/g, ''); const out: string[] = []; let i = 0; for (const g of groups) { out.push(s.slice(i, i + g)); i += g; } return out.filter(Boolean).join(' '); })() : null;
  return (
    <div className={cn('flex flex-col gap-1.5', className)} data-id-field={verdict === null ? 'empty' : verdict ? 'ok' : 'bad'}>
      <label htmlFor={id} className="text-sm font-medium text-fg">{label}</label>
      <div className="flex items-center gap-1.5">
        <input id={id} value={value} onChange={(e) => onChange(e.target.value)} dir="ltr" inputMode="numeric" aria-invalid={verdict === false} aria-describedby={`${id}-m`}
          className={cn('num h-9 min-w-0 flex-1 rounded-lg border bg-surface px-2.5 text-sm outline-none focus-visible:ring-2 focus-visible:ring-accent', verdict === false ? 'border-danger' : 'border-line-input')} />
        <button type="button" aria-label={copyLabel} title={copyLabel} disabled={!value.trim()} onClick={() => { void navigator.clipboard?.writeText(value.trim()); setCopied(true); setTimeout(() => setCopied(false), 1200); }}
          className="grid size-9 shrink-0 place-items-center rounded-lg border border-line text-fg-2 enabled:hover:bg-surface-2 disabled:opacity-40">{copied ? <Check className="size-4" /> : <Copy className="size-4" />}</button>
      </div>
      <p id={`${id}-m`} className={cn('text-xs', verdict === false ? 'text-danger' : verdict ? 'text-success' : 'text-fg-3')} role={verdict === false ? 'alert' : undefined}>
        {verdict === false ? badLabel : verdict ? <>{okLabel}{grouped && <span className="num ms-2 text-fg-2" dir="ltr">{grouped}</span>}</> : hint}
      </p>
    </div>
  );
}
