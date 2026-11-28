/* The work sheet of a stage of the incident procedure (ADR-051; packages/domain hse-stage-sheets.ts). The owner: a stage
   must say what to do and give the form it is done with, not only "done / not done". Left: why the stage exists, the
   steps, and the places of the case where the related work is done. Right: the form, its progress and what is still
   missing; a draft can be saved, and the stage closes only with the form complete (the server checks the same). A
   stage closed by a step of the case or by data recorded elsewhere says so and leads there. */
import { useMemo, useState } from 'react';
import { ArrowLeft, ArrowRight, BookOpen, Check, CircleAlert, ListOrdered, MapPin, Save, Send } from 'lucide-react';
import { Badge, Button, cn } from '@pax/ui';
import { INCIDENT_STAGE_SHEETS, checkSheet, sheetProgress, type SheetData, type SheetField, type SheetLink, type SheetValue } from '@pax/domain';
import { api } from '@/lib/api';
import { invalidate } from '@/lib/data';
import { fill, useT } from '@/lib/i18n';
import { errorText, useToast } from '@/lib/ui';
import type { ProcNodeView } from '../workflow/procedure';

export interface SheetRecord { round: number; data: SheetData; savedBy: string; savedAt: string | null; submittedBy: string | null; submittedAt: string | null }

export function hasSheet(node: string) { return !!INCIDENT_STAGE_SHEETS[node]; }

/* a small chip for the stage's card: how far its form is */
export function SheetProgress({ n, record }: { n: ProcNodeView; record?: SheetRecord }) {
  const { t, fmt } = useT();
  const sheet = INCIDENT_STAGE_SHEETS[n.id];
  if (!sheet || sheet.closedBy !== 'form' || n.status === 'waiting' || n.status === 'skipped') return null;
  const data = record && record.round === n.round ? record.data : {};
  const p = sheetProgress(sheet, data);
  return <Badge tone={p.done === p.total ? 'success' : 'warning'} variant="outline">{fill(t.proc.sheet.progress, { d: fmt.num(p.done), t: fmt.num(p.total) })}</Badge>;
}

export function StageSheetPanel({ incidentId, version, n, record, canEdit, names, onGo }: {
  incidentId: string; version: number; n: ProcNodeView; record?: SheetRecord; canEdit: boolean; names: Record<string, string | null>; onGo: (l: SheetLink) => void;
}) {
  const { t, lang, fmt } = useT();
  const s = t.proc.sheet;
  const toast = useToast();
  const sheet = INCIDENT_STAGE_SHEETS[n.id]!;
  const current = record && record.round === n.round ? record : undefined;
  const [data, setData] = useState<SheetData>(() => current?.data ?? {});
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const editable = canEdit && n.status === 'active' && sheet.closedBy === 'form';
  const issues = useMemo(() => checkSheet(sheet, data, true), [sheet, data]);
  const byField = new Map(issues.map((i) => [i.path, i]));
  const progress = sheetProgress(sheet, data);
  const set = (id: string, v: SheetValue) => setData((d) => ({ ...d, [id]: v }));
  const name = (u: string | null) => (u ? names[u] ?? '—' : '—');
  const Arrow = <><ArrowRight className="size-3.5 rtl:hidden" /><ArrowLeft className="hidden size-3.5 rtl:block" /></>;
  const issueText = (path: string) => {
    const i = byField.get(path);
    if (!i) return null;
    const f = sheet.fields.find((x) => x.id === path);
    if (i.code === 'blocking' && f?.blocking) return f.blocking.why[lang];
    return (s.issues as Record<string, string>)[i.code] ?? i.code;
  };
  const save = async (submit: boolean) => {
    if (submit && issues.length) { setTried(true); return; }
    setBusy(true);
    try {
      if (submit) await api('POST', `/hse/incidents/${incidentId}/procedure/stages/${n.id}`, { body: { note: null, expectedVersion: version, data } });
      else { await api('PUT', `/hse/incidents/${incidentId}/procedure/stages/${n.id}/sheet`, { body: { data } }); toast(s.saved, 'success'); }
      invalidate('hse');
    } catch (e) { const m = errorText(t, e); if (m) toast(m, 'danger'); }
    finally { setBusy(false); }
  };
  const closeData = async () => {
    setBusy(true);
    try { await api('POST', `/hse/incidents/${incidentId}/procedure/stages/${n.id}`, { body: { note: null, expectedVersion: version } }); invalidate('hse'); }
    catch (e) { const m = errorText(t, e); if (m) toast(m, 'danger'); }
    finally { setBusy(false); }
  };

  return (
    <div data-stage-sheet={n.id} className="grid gap-4 rounded-2xl border border-line bg-surface-2/50 p-4 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
      {/* the guidance */}
      <div className="flex flex-col gap-4">
        <section className="rounded-xl bg-accent-soft/70 p-3">
          <h4 className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.08em] text-accent-text"><BookOpen className="size-3.5" />{s.why}</h4>
          <p className="mt-1.5 text-sm leading-relaxed text-fg">{sheet.purpose[lang]}</p>
          {sheet.reference && <p className="mt-1.5 text-2xs text-fg-2">{s.reference}: <span dir="ltr">{sheet.reference}</span></p>}
        </section>
        <section>
          <h4 className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.08em] text-fg-2"><ListOrdered className="size-3.5" />{s.what}</h4>
          <ol className="mt-2 flex flex-col gap-2">{sheet.steps.map((x, i) => (
            <li key={i} className="flex gap-2.5 text-sm"><span className="num grid size-6 shrink-0 place-items-center rounded-full bg-fg text-[11px] font-bold text-surface">{fmt.num(i + 1)}</span><span className="pt-0.5 leading-snug">{x[lang]}</span></li>))}</ol>
        </section>
        {sheet.links.length > 0 && <section>
          <h4 className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.08em] text-fg-2"><MapPin className="size-3.5" />{s.where}</h4>
          <div className="mt-2 flex flex-wrap gap-1.5">{sheet.links.map((l) => (
            <button key={l} type="button" onClick={() => onGo(l)} className="group inline-flex items-center gap-1 rounded-xl border border-line bg-surface px-2.5 py-1.5 text-xs font-semibold text-accent-text hover:border-accent/50 hover:bg-accent-soft">{s.links[l]}{Arrow}</button>))}</div>
        </section>}
        <p className="inline-flex items-center gap-1.5 self-start rounded-full bg-surface px-2.5 py-1 text-2xs font-medium text-fg-2 ring-1 ring-line">{s.closedBy[sheet.closedBy]}{sheet.closeHint && <> · {sheet.closeHint[lang]}</>}</p>
      </div>

      {/* the form */}
      <div className="flex flex-col gap-3">
        {sheet.closedBy === 'form' ? <>
          <div className="flex flex-wrap items-center gap-2">
            <h4 className="text-sm font-bold">{s.form}</h4>
            <div className="ms-auto flex min-w-[160px] flex-1 items-center gap-2 sm:max-w-[260px]">
              <span className="h-2 flex-1 overflow-hidden rounded-full bg-line"><span className={cn('block h-full rounded-full transition-all', progress.done === progress.total ? 'bg-success' : 'bg-accent')} style={{ width: `${progress.total ? (progress.done / progress.total) * 100 : 100}%` }} /></span>
              <span className="num shrink-0 text-2xs font-semibold text-fg-2">{fill(s.progress, { d: fmt.num(progress.done), t: fmt.num(progress.total) })}</span>
            </div>
          </div>
          {current?.submittedAt && <p className="text-2xs font-medium text-success">{fill(s.submittedBy, { n: name(current.submittedBy), d: fmt.dateTime(current.submittedAt) })}</p>}
          {!current?.submittedAt && current?.savedAt && <p className="text-2xs text-fg-2">{fill(s.savedBy, { n: name(current.savedBy), d: fmt.dateTime(current.savedAt) })}</p>}
          {!editable && !current?.submittedAt && n.status === 'active' && <p className="text-2xs text-fg-2">{s.readOnly}</p>}
          <div className="flex flex-col gap-3">
            {sheet.fields.map((f) => <Field key={f.id} f={f} v={data[f.id] ?? null} edit={editable} onChange={(v) => set(f.id, v)} error={tried || (f.blocking && byField.get(f.id)?.code === 'blocking') ? issueText(f.id) : null} />)}
            {(sheet.atLeastOne ?? []).map((g, i) => tried && byField.has(`atLeastOne.${i}`) && <p key={i} role="alert" className="flex items-center gap-1.5 text-xs font-medium text-danger"><CircleAlert className="size-3.5" />{g.label[lang]}</p>)}
          </div>
          {editable && <div className="mt-1 flex flex-wrap items-center gap-2 border-t border-line pt-3">
            <Button size="lg" variant="primary" disabled={busy} onClick={() => void save(true)} data-testid="sheet-submit"><Send className="size-4" />{s.submit}</Button>
            <Button size="lg" variant="secondary" disabled={busy} onClick={() => void save(false)}><Save className="size-4" />{s.saveDraft}</Button>
            {tried && issues.length > 0 && <p role="alert" className="w-full text-xs font-medium text-danger">{s.missing}: {[...new Set(issues.map((i) => i.path.startsWith('atLeastOne.') ? sheet.atLeastOne![Number(i.path.split('.')[1])]!.label[lang] : sheet.fields.find((x) => x.id === i.path)?.label[lang] ?? i.path))].join('، ')}</p>}
          </div>}
        </> : <div className="flex h-full flex-col items-start justify-center gap-3 rounded-xl border border-dashed border-line bg-surface p-4">
          <p className="text-sm text-fg-2">{sheet.closeHint?.[lang] ?? s.closedBy[sheet.closedBy]}</p>
          {sheet.links[0] && <Button variant="primary" onClick={() => onGo(sheet.links[0]!)}>{s.links[sheet.links[0]]}{Arrow}</Button>}
          {canEdit && n.status === 'active' && sheet.closedBy === 'data' && <Button variant="secondary" disabled={busy} onClick={() => void closeData()}>{s.closeDataStage}</Button>}
        </div>}
      </div>
    </div>
  );
}

function Field({ f, v, edit, onChange, error }: { f: SheetField; v: SheetValue; edit: boolean; onChange: (v: SheetValue) => void; error: string | null }) {
  const { lang, fmt } = useT();
  const req = f.required || f.mustTick || !!f.requiredWhen;
  const label = <span className="text-sm font-semibold text-fg">{f.label[lang]}{req && f.kind !== 'check' && <span className="text-danger"> *</span>}</span>;
  const err = error && <p role="alert" className="mt-1 flex items-center gap-1 text-xs font-medium text-danger"><CircleAlert className="size-3.5" />{error}</p>;
  const inp = cn('w-full rounded-lg border bg-surface px-3 py-2 text-sm outline-none focus:border-accent focus:ring-2 focus:ring-accent/20 disabled:bg-surface-2 disabled:text-fg-2', error ? 'border-danger' : 'border-line-input');
  if (f.kind === 'check') return (
    <div>
      <button type="button" role="checkbox" aria-checked={v === true} disabled={!edit} onClick={() => onChange(v !== true)}
        className={cn('flex w-full items-center gap-3 rounded-xl border-2 px-3 py-2.5 text-start transition-colors disabled:cursor-default', v === true ? 'border-success/60 bg-success-soft' : error ? 'border-danger/60 bg-surface' : 'border-line bg-surface hover:border-accent/50')}>
        <span className={cn('grid size-5 shrink-0 place-items-center rounded-md', v === true ? 'bg-success text-white' : 'border-2 border-line-strong')}>{v === true && <Check className="size-3.5" strokeWidth={3} />}</span>
        <span className="text-sm font-semibold">{f.label[lang]}</span>
      </button>{err}
    </div>);
  if (f.kind === 'multi' || f.kind === 'choice') {
    const list = f.kind === 'multi' ? (Array.isArray(v) ? v : []) : typeof v === 'string' ? [v] : [];
    const toggle = (x: string) => onChange(f.kind === 'multi' ? (list.includes(x) ? list.filter((y) => y !== x) : [...list, x]) : list.includes(x) ? null : x);
    return (
      <fieldset>
        <legend className="mb-1.5">{label}</legend>
        <div role={f.kind === 'choice' ? 'radiogroup' : 'group'} aria-label={f.label[lang]} className="flex flex-wrap gap-1.5">{(f.options ?? []).map((o) => {
          const on = list.includes(o.value);
          return <button key={o.value} type="button" disabled={!edit} role={f.kind === 'choice' ? 'radio' : 'checkbox'} aria-checked={on} onClick={() => toggle(o.value)}
            className={cn('inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors disabled:cursor-default', on ? 'border-accent bg-accent text-on-accent shadow-sm' : 'border-line bg-surface text-fg hover:border-accent/60 hover:bg-accent-soft disabled:hover:bg-surface')}>
            {on && <Check className="size-3.5" strokeWidth={3} />}{o.label[lang]}</button>; })}</div>
        {err}
      </fieldset>);
  }
  const value = typeof v === 'string' ? v : '';
  return (
    <label className="block">
      {label}
      <div className="mt-1.5">
        {!edit ? <p className="whitespace-pre-wrap rounded-lg bg-surface px-3 py-2 text-sm text-fg">{value ? (f.kind === 'datetime' ? fmt.dateTime(value) : value) : '—'}</p>
          : f.kind === 'long' ? <textarea className={cn(inp, 'min-h-[84px] resize-y')} value={value} maxLength={4000} onChange={(e) => onChange(e.target.value)} />
          : <input className={inp} type={f.kind === 'datetime' ? 'datetime-local' : 'text'} dir={f.kind === 'datetime' ? 'ltr' : undefined} value={value} maxLength={4000} onChange={(e) => onChange(e.target.value)} />}
      </div>
      {f.help && <p className="mt-1 text-2xs text-fg-2">{f.help[lang]}</p>}
      {err}
    </label>);
}
