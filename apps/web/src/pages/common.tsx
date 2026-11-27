/* Shared page pieces: loading and error states, status badges, people names */
import type { ReactNode } from 'react';
import { Loader2 } from 'lucide-react';
import { Badge, Button, type Tone } from '@pax/ui';
import type { ApiError } from '@/lib/api';
import { useResource } from '@/lib/data';
import { api } from '@/lib/api';
import { fill, useT } from '@/lib/i18n';
import { loc, useFormCatalogue } from './forms/model';
import type { Person } from '@/lib/types';
import { Alert, errorText } from '@/lib/ui';

export function Loading() {
  const { t } = useT();
  return <div role="status" className="flex items-center gap-2 py-10 text-sm text-fg-2"><Loader2 className="size-4 animate-spin" />{t.common.loading}</div>;
}

export function LoadError({ error, onRetry }: { error: ApiError; onRetry?: () => void }) {
  const { t } = useT();
  return <div className="py-6"><Alert>{errorText(t, error)}{onRetry && <div className="mt-2"><Button size="sm" variant="secondary" onClick={onRetry}>{t.common.retry}</Button></div>}</Alert></div>;
}

/* Renders the children once data is there; a reload keeps the old data on screen */
export function Loaded<T>({ r, children }: { r: { data: T | undefined; error: ApiError | null; loading: boolean; reload: () => void }; children: (data: T) => ReactNode }) {
  if (r.data !== undefined) return <>{r.error && <LoadError error={r.error} onRetry={r.reload} />}{children(r.data)}</>;
  if (r.error) return <LoadError error={r.error} onRetry={r.reload} />;
  return <Loading />;
}

const TONES: Record<string, Tone> = {
  active: 'success', approved: 'success', planned: 'info', in_progress: 'info', suspended: 'warning', returned: 'warning',
  rejected: 'danger', inactive: 'neutral', ended: 'neutral', closed: 'neutral', archived: 'neutral', withdrawn: 'neutral', cancelled: 'neutral',
};
export function StatusBadge({ status }: { status: string }) {
  const { t } = useT();
  return <Badge tone={TONES[status] ?? 'neutral'}>{(t.status as Record<string, string>)[status] ?? status}</Badge>;
}

/* Names of colleagues (GET /company-core/people; any member). Unknown ids show a neutral label, never the raw id. */
export function usePeople() {
  const r = useResource((signal) => api<{ items: Person[] }>('GET', '/company-core/people', { signal }), [], ['members']);
  const map = new Map((r.data?.items ?? []).map((p) => [p.userId, p.displayName ?? '']));
  return (id: string | null | undefined) => (id ? map.get(id) || null : null);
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

/* Role names are stored per language ({fa, en, fr}); fall back to English, then the key */
export function roleName(name: Record<string, string> | string, lang: string, key: string): string {
  if (typeof name === 'string') return name || key;
  return name[lang] ?? name.en ?? key;
}

/* Names of shipped request types, steps and groups are translated here; company-defined names are shown as written */
export function useWorkflowNames() {
  const { t, lang } = useT();
  const forms = useFormCatalogue();
  const shipped = (type: string) => type in t.request.types;
  /* forms.<key>: the form's name and the labels of its route (6.2) */
  const form = (type: string) => (type.startsWith('forms.') ? forms.data?.find((f) => `forms.${f.key}` === type) : undefined);
  return {
    type: (type: string) => (t.request.types as Record<string, string>)[type] ?? (form(type) ? loc(form(type)!.name, lang) : type),
    stage: (type: string, key: string, name: string) => {
      const f = form(type);
      if (f) return loc(f.stages.find((s) => s.key === key)?.label, lang) || name;
      return shipped(type) ? (t.request.stages as Record<string, string>)[key] ?? name : name;
    },
    group: (type: string, label: string, fallback?: boolean) => {
      if (fallback || label === 'fallback') return t.request.groups.fallback;
      const f = form(type);
      if (f) return loc(f.stages.find((s) => s.label.en === label)?.label, lang) || label;
      return shipped(type) ? (t.request.groups as Record<string, string>)[label] ?? label : label;
    },
  };
}

/* Notification text in the reader's language: known kinds are worded here from the subject (and the decision) */
export function useNotificationText() {
  const { t } = useT();
  return (n: { kind: string; title: string; body: string | null }): { title: string; body: string | null } => {
    const tpl = (t.notifications.kinds as Record<string, string>)[n.kind];
    if (!tpl) return { title: n.title, body: n.body };
    const status = n.body ? (t.status as Record<string, string>)[n.body] ?? n.body : '';
    return { title: fill(tpl, { subject: n.title, status }), body: n.kind === 'workflow.decided' ? null : n.body };
  };
}

/* Initials come from the name without a bracketed role, e.g. "Paul Durand (Subcontractor)" -> "Paul Durand" */
export const avatarName = (n: string | null | undefined) => (n ?? '?').replace(/\s*[(（][^)）]*[)）]\s*/g, ' ').trim() || '?';
