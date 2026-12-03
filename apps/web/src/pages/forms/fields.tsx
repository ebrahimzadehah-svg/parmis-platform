/* The form renderer (docs/modules/forms.md 3): one component draws any definition, to fill in (FormFields) or to read
   (FormValuesView, also used in the approval page and the print). Computed fields (days, hours) are shown live and are
   read-only; the same engine checks the data in the browser and on the server (@pax/domain forms.ts). */
import { Fragment, useMemo } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { Button, Checkbox, cn } from '@pax/ui';
import { daysBetween, fieldVisible, hoursBetween, tableSums, type FieldDef, type FormDefinition } from '@pax/domain';
import { api } from '@/lib/api';
import { useResource } from '@/lib/data';
import { fill, useT } from '@/lib/i18n';
import { useReady } from '@/lib/session';
import { usePeople } from '../common';
import { isUuid, loc } from './model';
import { FileChips, FilesInput } from './files';
import type { FileMeta } from '@/lib/files';

type Values = Record<string, unknown>;
type Errors = Record<string, string>;

interface ActivityRef { id: string; code: string; name: string }

/* schedule activities of the project (leaves only), when the company has project controls and the person may read it */
export function useActivities(projectId: string | null, needed: boolean) {
  const { ready } = useReady();
  const on = needed && !!projectId && ready.access.modules.includes('project-controls') && ready.access.permissions.includes('project-controls.schedule.view');
  return useResource(async (signal) => {
    if (!on) return [] as ActivityRef[];
    const d = await api<{ activities: { id: string; code: string; name: string; parentId: string | null }[] }>('GET', `/project-controls/projects/${projectId}/schedule`, { signal, quiet: true }).catch(() => ({ activities: [] }));
    const parents = new Set(d.activities.map((a) => a.parentId).filter(Boolean));
    return d.activities.filter((a) => !parents.has(a.id)).map((a) => ({ id: a.id, code: a.code, name: a.name }));
  }, [projectId, on]);
}

export function usePeopleList() {
  /* the members, and (ADR-057) the employees without an account, for those who file forms for others ("emp:…") */
  return useResource(async (signal) => {
    const [m, e] = await Promise.all([
      api<{ items: { userId: string; displayName: string | null }[] }>('GET', '/company-core/people', { signal }),
      api<{ items: { ref: string; name: string }[] }>('GET', '/staff/employees/picker', { signal, quiet: true }).catch(() => ({ items: [] as { ref: string; name: string }[] })),
    ]);
    return { items: [...m.items, ...e.items.map((x) => ({ userId: x.ref, displayName: x.name }))] };
  }, [], ['members', 'employees']);
}

const INPUT = 'h-9 w-full rounded-lg border bg-surface px-2 text-sm text-fg outline-none focus-visible:outline-2 focus-visible:outline-focus disabled:bg-surface-2 disabled:text-fg-2';
const border = (bad: boolean) => (bad ? 'border-danger' : 'border-line-input');

/* the live value of a computed field */
export function computedValue(f: FieldDef, v: Values): unknown {
  if (f.computeDays) return daysBetween(v[f.computeDays.from], v[f.computeDays.to]) ?? undefined;
  if (f.computeHours) return hoursBetween(v[f.computeHours.from], v[f.computeHours.to]) ?? undefined;
  return undefined;
}

function PersonInput({ value, onChange, bad, id, people }: { value: unknown; onChange: (v: unknown) => void; bad: boolean; id: string; people: { userId: string; displayName: string | null }[] }) {
  const { t } = useT();
  const { ready } = useReady();
  const me = ready.user.id;
  const member = isUuid(value) || (typeof value === 'string' && /^emp:[0-9a-f-]{36}$/i.test(value));
  const other = typeof value === 'string' && !member;
  const list = [...people].sort((a, b) => (a.userId === me ? -1 : b.userId === me ? 1 : (a.displayName ?? '').localeCompare(b.displayName ?? '')));
  return (
    <div className="flex gap-1.5">
      <select id={id} value={member ? (value as string) : other ? '__other' : ''} onChange={(e) => onChange(e.target.value === '__other' ? ' ' : e.target.value || undefined)} className={cn(INPUT, border(bad), other && 'w-40 shrink-0')}>
        <option value="">{t.forms.person.pick}</option>
        {list.map((p) => <option key={p.userId} value={p.userId}>{p.userId === me ? fill(t.forms.person.me, { name: p.displayName ?? '' }) : p.displayName ?? p.userId.slice(0, 8)}</option>)}
        <option value="__other">{t.forms.person.other}</option>
      </select>
      {other && <input value={(value as string).trimStart()} onChange={(e) => onChange(e.target.value || ' ')} placeholder={t.forms.person.name} maxLength={200} className={cn(INPUT, border(bad))} autoFocus />}
    </div>
  );
}

function Input({ f, value, onChange, bad, id, ctx, dense }: { f: FieldDef; value: unknown; onChange: (v: unknown) => void; bad: boolean; id: string; ctx: RenderCtx; dense?: boolean }) {
  const { t, lang } = useT();
  const cls = cn(INPUT, border(bad), dense && 'h-7 px-1.5');
  switch (f.type) {
    case 'textarea':
      return <textarea id={id} value={typeof value === 'string' ? value : ''} onChange={(e) => onChange(e.target.value || undefined)} rows={dense ? 1 : 3} maxLength={f.maxLength ?? 5000}
        className={cn('w-full rounded-md border bg-surface px-2 py-1.5 text-sm text-fg outline-none focus-visible:outline-2 focus-visible:outline-focus', border(bad))} />;
    case 'number': case 'money':
      return <input id={id} type="number" inputMode="decimal" dir="ltr" step="any" min={f.min} max={f.max} value={typeof value === 'number' ? value : ''}
        onChange={(e) => onChange(e.target.value === '' ? undefined : Number(e.target.value))} className={cn(cls, 'num text-end')} />;
    case 'currency':
      return <input id={id} dir="ltr" maxLength={3} value={typeof value === 'string' ? value : ''} placeholder={ctx.currency} list="pax-currencies"
        onChange={(e) => onChange(e.target.value.toUpperCase().replace(/[^A-Z]/g, '') || undefined)} className={cn(cls, 'w-24 uppercase')} />;
    case 'date':
      return <input id={id} type="date" dir="ltr" value={typeof value === 'string' ? value : ''} onChange={(e) => onChange(e.target.value || undefined)} className={cn(cls, 'num')} />;
    case 'time':
      return <input id={id} type="time" dir="ltr" value={typeof value === 'string' ? value : ''} onChange={(e) => onChange(e.target.value || undefined)} className={cn(cls, 'num w-32')} />;
    case 'select':
      return <select id={id} value={typeof value === 'string' ? value : ''} onChange={(e) => onChange(e.target.value || undefined)} className={cls}>
        <option value="">—</option>{(f.options ?? []).map((o) => <option key={o.value} value={o.value}>{loc(o.label, lang)}</option>)}
      </select>;
    case 'multiselect': {
      const cur = Array.isArray(value) ? (value as string[]) : [];
      return <div className="flex flex-wrap gap-3 py-1">{(f.options ?? []).map((o) => (
        <label key={o.value} className="flex items-center gap-1.5 text-sm"><Checkbox checked={cur.includes(o.value)} onCheckedChange={(c) => onChange(c ? [...cur, o.value] : cur.filter((x) => x !== o.value))} />{loc(o.label, lang)}</label>
      ))}</div>;
    }
    case 'boolean':
      return <Checkbox id={id} checked={value === true} onCheckedChange={(c) => onChange(c === true ? true : undefined)} />;
    case 'person':
      if (ctx.locked?.has(f.key)) return <div id={id} data-locked-person className="flex h-8 items-center text-sm">{ctx.people.find((p) => p.userId === value)?.displayName ?? '—'}</div>;
      return <PersonInput id={id} value={value} onChange={onChange} bad={bad} people={ctx.people} />;
    case 'activity':
      return ctx.activities.length === 0 ? <div className="flex h-8 items-center text-xs text-fg-3">{t.forms.activity.none}</div> : (
        <select id={id} value={typeof value === 'string' ? value : ''} onChange={(e) => onChange(e.target.value || undefined)} className={cls}>
          <option value="">{t.forms.activity.pick}</option>{ctx.activities.map((a) => <option key={a.id} value={a.id}>{a.code} — {a.name}</option>)}
        </select>
      );
    case 'files':
      return <FilesInput id={id} value={Array.isArray(value) ? (value as string[]) : []} onChange={(ids) => onChange(ids.length ? ids : undefined)} meta={ctx.files ?? {}} onMeta={(m) => ctx.addFile?.(m)} max={f.max ?? 10} compact={dense} />;
    case 'link':
      return <input id={id} type="url" dir="ltr" value={typeof value === 'string' ? value : ''} placeholder="https://" onChange={(e) => onChange(e.target.value || undefined)} className={cls} />;
    default:
      return <input id={id} dir="auto" value={typeof value === 'string' ? value : ''} maxLength={f.maxLength ?? 300} onChange={(e) => onChange(e.target.value || undefined)} className={cls} />;
  }
}

export interface RenderCtx { /* ADR-056: fields shown but not editable (the person of a self-service request) */ locked?: ReadonlySet<string>; people: { userId: string; displayName: string | null }[]; activities: ActivityRef[]; currency: string; files?: Record<string, FileMeta>; addFile?: (m: FileMeta) => void }

function TableInput({ f, value, onChange, errors, ctx }: { f: FieldDef; value: unknown; onChange: (v: unknown) => void; errors: Errors; ctx: RenderCtx }) {
  const { t, lang, fmt } = useT();
  const rows = Array.isArray(value) ? (value as Values[]) : [];
  const cols = f.columns ?? [];
  const sums = tableSums({ schemaVersion: 1, fields: [f] }, { [f.key]: rows })[f.key] ?? {};
  const set = (i: number, k: string, v: unknown) => onChange(rows.map((r, j) => (j === i ? { ...r, [k]: v } : r)));
  return (
    <div className="overflow-x-auto rounded-md border border-line scroll-thin">
      <table className="w-full min-w-[560px] text-sm">
        <thead className="bg-surface-2 text-2xs text-fg-2"><tr className="[&>th]:px-2 [&>th]:py-1.5 [&>th]:text-start [&>th]:font-medium">
          <th className="w-8">#</th>{cols.map((c) => <th key={c.key} className={cn((c.type === 'number' || c.type === 'money') && 'text-end')}>{loc(c.label, lang)}{c.required && <span className="text-danger"> *</span>}</th>)}<th className="w-8" />
        </tr></thead>
        <tbody className="divide-y divide-line">
          {rows.map((r, i) => (
            <tr key={i} className="[&>td]:px-1.5 [&>td]:py-1 align-top">
              <td className="num pt-2 text-center text-2xs text-fg-3">{fmt.num(i + 1)}</td>
              {cols.map((c) => {
                const path = `${f.key}.${i}.${c.key}`;
                return <td key={c.key} className={cn(c.type === 'number' || c.type === 'money' ? 'w-28' : c.type === 'date' ? 'w-36' : '')}>
                  <Input f={c} value={r[c.key]} onChange={(v) => set(i, c.key, v)} bad={!!errors[path]} id={`${f.key}-${i}-${c.key}`} ctx={ctx} dense />
                  {errors[path] && <div className="text-2xs text-danger">{errors[path]}</div>}
                </td>;
              })}
              <td><Button type="button" size="sm" variant="ghost" aria-label={t.forms.removeRow} onClick={() => onChange(rows.filter((_, j) => j !== i))}><Trash2 className="size-3.5" /></Button></td>
            </tr>
          ))}
        </tbody>
        <tfoot className="border-t border-line">
          {f.sumOf?.length ? <tr className="bg-surface-2/60 text-xs font-semibold [&>td]:px-2 [&>td]:py-1.5">
            <td />{cols.map((c, i) => <td key={c.key} className={cn('num', f.sumOf!.includes(c.key) && 'text-end')}>{f.sumOf!.includes(c.key) ? fmt.num(sums[c.key] ?? 0) : i === 0 ? t.forms.total : ''}</td>)}<td />
          </tr> : null}
          <tr><td colSpan={cols.length + 2} className="p-1.5">
            <Button type="button" size="sm" variant="ghost" onClick={() => onChange([...rows, {}])} disabled={rows.length >= (f.maxRows ?? 200)}><Plus className="size-3.5" />{t.forms.addRow}</Button>
          </td></tr>
        </tfoot>
      </table>
    </div>
  );
}

/* wide fields take the whole row: long text, tables, choices with many options */
const wide = (f: FieldDef) => f.type === 'textarea' || f.type === 'table' || f.type === 'multiselect' || f.type === 'section' || f.type === 'files';

export function FormFields({ def, values, onChange, errors, ctx }: { def: FormDefinition; values: Values; onChange: (v: Values) => void; errors: Errors; ctx: RenderCtx }) {
  const { t, lang, fmt } = useT();
  return (
    <div className="grid gap-x-4 gap-y-3 sm:grid-cols-2 lg:grid-cols-3">
      <datalist id="pax-currencies">{['IRR', 'EUR', 'USD', 'AED', 'CNY', 'GBP', 'TRY', 'IQD'].map((c) => <option key={c} value={c} />)}</datalist>
      {def.fields.filter((f) => fieldVisible(f, values)).map((f) => {
        if (f.type === 'section') return <h3 key={f.key} className="col-span-full border-b border-line pb-1 pt-2 text-sm font-semibold">{loc(f.label, lang)}</h3>;
        const computed = f.computeDays || f.computeHours;
        const live = computed ? computedValue(f, values) : undefined;
        const err = errors[f.key];
        return (
          <div key={f.key} className={cn('flex min-w-0 flex-col gap-1', wide(f) && 'col-span-full')}>
            <label htmlFor={`fld-${f.key}`} className="text-xs font-medium text-fg-2">
              {loc(f.label, lang)}{f.required && <span className="text-danger" title={t.forms.required}> *</span>}
              {computed && <span className="ms-1 font-normal text-fg-3">({t.forms.computed})</span>}
            </label>
            {computed ? <div id={`fld-${f.key}`} className="num flex h-8 items-center rounded-md border border-line bg-surface-2 px-2 text-sm text-fg-2">{live !== undefined ? fmt.num(live as number) : typeof values[f.key] === 'number' ? fmt.num(values[f.key] as number) : '—'}</div>
              : f.type === 'table' ? <TableInput f={f} value={values[f.key]} onChange={(v) => onChange({ ...values, [f.key]: v })} errors={errors} ctx={ctx} />
              : <Input f={f} value={values[f.key]} onChange={(v) => onChange({ ...values, [f.key]: v })} bad={!!err} id={`fld-${f.key}`} ctx={ctx} />}
            {err ? <p role="alert" className="text-2xs text-danger">{err}</p> : f.help && loc(f.help, lang) ? <p className="text-2xs text-fg-3">{loc(f.help, lang)}</p> : null}
          </div>
        );
      })}
    </div>
  );
}

/* ---------------------------------------------------------------- reading */

export function useValueText(ctx: { names: Record<string, string | null>; activities: ActivityRef[]; files?: Record<string, FileMeta> }) {
  const { lang, fmt } = useT();
  const people = usePeople();
  return (f: FieldDef, v: unknown): string => {
    if (v === undefined || v === null || v === '') return '—';
    switch (f.type) {
      case 'person': return isUuid(v) || /^emp:/.test(String(v)) ? ctx.names[String(v)] ?? people(String(v)) ?? '—' : String(v);
      case 'select': return loc(f.options?.find((o) => o.value === v)?.label, lang) || String(v);
      case 'multiselect': return (v as string[]).map((x) => loc(f.options?.find((o) => o.value === x)?.label, lang) || x).join(lang === 'fa' ? '، ' : ', ');
      case 'date': return fmt.date(v as string);
      case 'boolean': return v === true ? '✓' : '—';
      case 'number': case 'money': return fmt.num(v as number);
      case 'activity': { const a = ctx.activities.find((x) => x.id === v); return a ? `${a.code} — ${a.name}` : '—'; }
      case 'files': return (v as string[]).map((x) => ctx.files?.[x]?.name ?? '—').join(lang === 'fa' ? '، ' : ', ');
      default: return String(v);
    }
  };
}

export function FormValuesView({ def, values, names, activities, print, files, fileHref }: {
  def: FormDefinition; values: Values; names: Record<string, string | null>; activities: ActivityRef[]; print?: boolean; files?: Record<string, FileMeta>; fileHref?: (id: string) => string | null;
}) {
  const { t, lang, fmt } = useT();
  const text = useValueText({ names, activities, files });
  const sums = useMemo(() => tableSums(def, values), [def, values]);
  const shown = def.fields.filter((f) => fieldVisible(f, values));
  return (
    <div className={cn('grid gap-x-6 gap-y-3', print ? 'grid-cols-2' : 'sm:grid-cols-2 lg:grid-cols-3')}>
      {shown.map((f) => {
        if (f.type === 'section') return <h3 key={f.key} className="col-span-full border-b border-line pb-1 pt-2 text-sm font-semibold">{loc(f.label, lang)}</h3>;
        if (f.type === 'table') {
          const rows = Array.isArray(values[f.key]) ? (values[f.key] as Values[]) : [];
          const cols = f.columns ?? [];
          return (
            <div key={f.key} className="col-span-full flex flex-col gap-1">
              <div className="text-xs font-medium text-fg-2">{loc(f.label, lang)}</div>
              {rows.length === 0 ? <div className="text-sm text-fg-3">—</div> : (
                <table className="w-full border border-line text-sm">
                  <thead className="bg-surface-2 text-2xs text-fg-2"><tr className="[&>th]:border [&>th]:border-line [&>th]:px-2 [&>th]:py-1 [&>th]:text-start [&>th]:font-medium"><th className="w-8">#</th>{cols.map((c) => <th key={c.key}>{loc(c.label, lang)}</th>)}</tr></thead>
                  <tbody>{rows.map((r, i) => <tr key={i} className="[&>td]:border [&>td]:border-line [&>td]:px-2 [&>td]:py-1"><td className="num text-center text-2xs">{fmt.num(i + 1)}</td>{cols.map((c) => <td key={c.key} className={cn((c.type === 'number' || c.type === 'money') && 'num text-end')}><bdi>{text(c, r[c.key])}</bdi></td>)}</tr>)}</tbody>
                  {f.sumOf?.length ? <tfoot><tr className="bg-surface-2/60 text-xs font-semibold [&>td]:border [&>td]:border-line [&>td]:px-2 [&>td]:py-1"><td />{cols.map((c, i) => <td key={c.key} className={cn(f.sumOf!.includes(c.key) && 'num text-end')}>{f.sumOf!.includes(c.key) ? fmt.num(sums[f.key]?.[c.key] ?? 0) : i === 0 ? t.forms.total : ''}</td>)}</tr></tfoot> : null}
                </table>
              )}
            </div>
          );
        }
        if (f.type === 'files') return (
          <div key={f.key} className="col-span-full flex flex-col gap-1">
            <div className="text-xs font-medium text-fg-2">{loc(f.label, lang)}</div>
            <FileChips ids={Array.isArray(values[f.key]) ? (values[f.key] as string[]) : []} meta={files ?? {}} href={fileHref} print={print} />
          </div>
        );
        return (
          <Fragment key={f.key}>
            <div className={cn('flex min-w-0 flex-col gap-0.5', wide(f) && 'col-span-full')}>
              <div className="text-xs font-medium text-fg-2">{loc(f.label, lang)}</div>
              <div className={cn('text-sm', f.type === 'textarea' && 'whitespace-pre-wrap', (f.type === 'number' || f.type === 'money') && 'num')}><bdi>{text(f, values[f.key] ?? computedValue(f, values))}</bdi></div>
            </div>
          </Fragment>
        );
      })}
    </div>
  );
}
