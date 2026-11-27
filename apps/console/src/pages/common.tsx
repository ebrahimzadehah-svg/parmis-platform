/* Shared page pieces: loading and error states, headers, status badges, empty rows */
import { useState, type ReactNode } from 'react';
import { Loader2 } from 'lucide-react';
import { Badge, Button, type Tone } from '@pax/ui';
import { api, type ApiError } from '@/lib/api';
import { useResource } from '@/lib/data';
import { useT } from '@/lib/i18n';
import type { Catalogue, Diff, EventRow } from '@/lib/types';
import { Alert, FormDialog, TextArea, errorText, nameIn, setDetailNames } from '@/lib/ui';

export function Loading() {
  const { t } = useT();
  return <div role="status" className="flex items-center gap-2 py-10 text-sm text-fg-2"><Loader2 className="size-4 animate-spin" />{t.common.loading}</div>;
}

export function LoadError({ error, onRetry }: { error: ApiError; onRetry?: () => void }) {
  const { t } = useT();
  return <div className="py-6"><Alert>{errorText(t, error)}{onRetry && <div className="mt-2"><Button size="sm" variant="secondary" onClick={onRetry}>{t.common.retry}</Button></div>}</Alert></div>;
}

export function Loaded<T>({ r, children }: { r: { data: T | undefined; error: ApiError | null; loading: boolean; reload: () => void }; children: (data: T) => ReactNode }) {
  if (r.data !== undefined) return <>{r.error && <LoadError error={r.error} onRetry={r.reload} />}{children(r.data)}</>;
  if (r.error) return <LoadError error={r.error} onRetry={r.reload} />;
  return <Loading />;
}

export function PageHeader({ title, sub, children }: { title: string; sub?: ReactNode; children?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-3 pb-4 pt-5">
      <div className="min-w-0 flex-1">
        <h1 className="truncate text-xl font-semibold tracking-[-0.01em] text-fg">{title}</h1>
        {sub && <p className="mt-0.5 text-sm text-fg-2">{sub}</p>}
      </div>
      {children && <div className="flex shrink-0 flex-wrap items-center gap-2">{children}</div>}
    </div>
  );
}

const TONES: Record<string, Tone> = {
  active: 'success', ga: 'success', enabled: 'success', done: 'success', trialing: 'info', beta: 'info', running: 'info', provisioning: 'info',
  'coming-soon': 'warning', planned: 'neutral', draft: 'neutral', locked: 'danger', failed: 'danger', blocked_dependency: 'danger',
  read_only: 'warning', hidden: 'neutral', retired: 'neutral', archived: 'neutral', disabled: 'neutral', suspended: 'warning', grace: 'warning', cancelled: 'neutral',
};
export function StatusBadge({ status }: { status: string }) {
  const { t } = useT();
  return <Badge tone={TONES[status] ?? 'neutral'}>{(t.status as Record<string, string>)[status] ?? status}</Badge>;
}

export function EmptyRow({ children }: { children: ReactNode }) {
  return <p className="py-6 text-center text-sm text-fg-2">{children}</p>;
}

/* A plain table with the design-system look (lists here are small: tens of rows) */
export function Table({ head, children }: { head: ReactNode[]; children: ReactNode }) {
  return (
    <div className="overflow-x-auto rounded-lg border border-line bg-surface">
      <table className="w-full text-sm">
        <thead className="border-b border-line bg-surface-2 text-xs text-fg-2"><tr>{head.map((h, i) => <th key={i} className="px-3 py-2 text-start font-medium">{h}</th>)}</tr></thead>
        <tbody className="divide-y divide-line">{children}</tbody>
      </table>
    </div>
  );
}

/* ---------------------------------------------------------------- shared data and dialogs */

export function useCatalogue() {
  const { lang } = useT();
  const r = useResource((signal) => api<Catalogue>('GET', '/console/catalogue', { signal }), [], ['catalogue']);
  /* error details from the server name modules and features by key: show their names instead */
  if (r.data) {
    const c = r.data;
    setDetailNames((k) => nameIn(c.modules.find((m) => m.key === k)?.name ?? c.features.find((f) => f.key === k)?.name, lang, k));
  }
  return r;
}

/* Names in the reader's language for modules, features, limits and items */
export function useNames(cat: Catalogue | undefined) {
  const { t, lang } = useT();
  return {
    module: (key: string) => nameIn(cat?.modules.find((m) => m.key === key)?.name, lang, key),
    feature: (key: string) => key.endsWith(':*') ? `${nameIn(cat?.modules.find((m) => m.key === key.slice(0, -2))?.name, lang, key.slice(0, -2))}: ${t.catalogue.allFeatures}` : nameIn(cat?.features.find((f) => f.key === key)?.name, lang, key),
    limit: (key: string) => (t.limits as Record<string, string>)[key] ?? key,
    item: (code: string) => nameIn(cat?.items.find((i) => i.code === code)?.name, lang, code),
    family: (key: string | null) => (key ? nameIn(cat?.families.find((f) => f.key === key)?.name, lang, key) : t.catalogue.noFamily),
  };
}

export function limitText(t: { common: { unlimited: string } }, fmt: { num: (n: number) => string }, unit: string | undefined, v: number | null | undefined): string {
  if (v === null) return t.common.unlimited;
  if (v === undefined) return '0';
  if (unit === 'bytes') return v >= 1024 ** 3 ? `${fmt.num(Math.round(v / 1024 ** 3))} GB` : `${fmt.num(Math.round(v / 1024 ** 2))} MB`;
  return fmt.num(v);
}

/* Every change in the console carries a reason (written to the activity log) */
export function ReasonDialog({ open, onOpenChange, title, description, submitLabel, onSubmit, children, canSubmit = true, wide }: {
  open: boolean; onOpenChange: (o: boolean) => void; title: string; description?: string; submitLabel: string;
  onSubmit: (reason: string) => Promise<void>; children?: ReactNode; canSubmit?: boolean; wide?: boolean;
}) {
  const { t } = useT();
  const [reason, setReason] = useState('');
  return (
    <FormDialog open={open} onOpenChange={(o) => { if (!o) setReason(''); onOpenChange(o); }} title={title} description={description} submitLabel={submitLabel} wide={wide}
      canSubmit={canSubmit && reason.trim().length >= 3} onSubmit={async () => { await onSubmit(reason.trim()); setReason(''); }}>
      {children}
      <TextArea label={t.common.reason} value={reason} onChange={setReason} hint={t.common.reasonHint} maxLength={500} rows={2} />
    </FormDialog>
  );
}

/* What a change does to a company: modules gained or lost, features, limits; overlaps and unsellable items */
export function DiffView({ diff, overlaps, notSellable, cat }: { diff: Diff; overlaps?: Record<string, string[]>; notSellable?: string[]; cat: Catalogue | undefined }) {
  const { t, fmt, lang } = useT();
  const n = useNames(cat);
  const to = lang === 'fa' ? ' ← ' : ' → ';
  const empty = !diff.accessMode && !diff.modules.length && !diff.featuresAdded.length && !diff.featuresRemoved.length && !diff.limits.length;
  const st = (s: string | null) => (s ? (t.status as Record<string, string>)[s] ?? s : t.preview.none);
  return (
    <div className="flex flex-col gap-2 rounded-md border border-line bg-surface-2 p-3 text-sm">
      <p className="text-xs font-semibold uppercase tracking-wide text-fg-2">{t.preview.title}</p>
      {empty && <p className="text-fg-2">{t.preview.noChange}</p>}
      {diff.accessMode && <p>{t.preview.access}: {st(diff.accessMode.from)}{to}<b>{st(diff.accessMode.to)}</b></p>}
      {diff.modules.map((m) => <p key={m.key}>{n.module(m.key)}: {st(m.from)}{to}<b>{st(m.to)}</b></p>)}
      {diff.featuresAdded.map((f) => <p key={`+${f}`} className="text-success">+ {n.feature(f)}</p>)}
      {diff.featuresRemoved.map((f) => <p key={`-${f}`} className="text-danger">− {n.feature(f)}</p>)}
      {diff.limits.map((l) => {
        const unit = cat?.limits.find((d) => d.key === l.key)?.unit;
        return <p key={l.key}>{n.limit(l.key)}: {limitText(t, fmt, unit, l.from)}{to}<b>{limitText(t, fmt, unit, l.to)}</b></p>;
      })}
      {overlaps && Object.keys(overlaps).length > 0 && <Alert tone="info">{t.preview.overlaps} {Object.entries(overlaps).map(([m, codes]) => `${n.module(m)} (${codes.map(n.item).join('، ')})`).join(' · ')}</Alert>}
      {notSellable && notSellable.length > 0 && <Alert>{t.preview.notSellable} {notSellable.map(n.item).join('، ')}</Alert>}
      {diff.modules.some((m) => m.to === 'blocked_dependency') && <Alert>{t.preview.blocked}</Alert>}
    </div>
  );
}

export function eventText(t: { events: Record<string, string> }, e: EventRow): string {
  return t.events[e.kind] ?? e.kind;
}
