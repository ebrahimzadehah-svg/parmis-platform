import { Fragment, useEffect, useRef, useState } from 'react';
import { Eye, FileUp, History, IdCard, Upload } from 'lucide-react';
import { Badge, Button, Panel, cn } from '@pax/ui';
import { api } from '@/lib/api';
import { invalidate, useResource } from '@/lib/data';
import { useT } from '@/lib/i18n';
import { errorText, useToast } from '@/lib/ui';
import { Loaded } from '../common';

type DateFormat = 'YYYY-MM-DD' | 'DD/MM/YYYY' | 'MM/DD/YYYY' | 'YYYY/MM/DD' | 'DD.MM.YYYY';
interface Mapping { delimiter: ',' | ';' | '\t'; header: boolean; badgeColumn: number; dateColumn: number; timeColumn: number; directionColumn: number | null; dateFormat: DateFormat; inCode: string | null; outCode: string | null; timeZone: string }
interface Summary { lines: number; punches: number; newPunches: number; duplicates: number; rejected: number; unknownBadges: string[]; intervals: number; incomplete: number; people: number; days: number; afterLock: number; from: string | null; to: string | null }
interface Result {
  summary: Summary;
  days: { ref: string; name: string; date: string; hours: number; incomplete: boolean }[];
  loose: { badge: string; workDate: string; local: string; reason: string; name: string | null }[];
  rejects: { line: number; raw: string; reason: string }[];
  afterLock: { ref: string; name: string; date: string }[];
}
interface ImportRow { id: string; fileName: string; at: string; summary: Summary; mapping: Mapping }

const FORMATS: DateFormat[] = ['YYYY-MM-DD', 'DD/MM/YYYY', 'MM/DD/YYYY', 'YYYY/MM/DD', 'DD.MM.YYYY'];
const DEFAULT: Mapping = { delimiter: ',', header: true, badgeColumn: 1, dateColumn: 2, timeColumn: 3, directionColumn: 4, dateFormat: 'YYYY-MM-DD', inCode: 'I', outCode: 'O', timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC' };
const field = 'h-8 rounded-lg border border-line-input bg-surface px-2 text-sm';

/* Time-clock file import (ADR-060, H-2b): a device's CSV export read with a mapping, previewed, then imported; the
   badges mapped to people; the imports kept with their rejected rows. Nothing biometric: badge, date, time, direction. */
export function ClockPanel() {
  const { t } = useT();
  const C = t.attendance.clock;
  const toast = useToast();
  const history = useResource((signal) => api<{ items: ImportRow[] }>('GET', '/hr/clock/imports', { signal }), [], ['attendance']);
  const [file, setFile] = useState<{ name: string; text: string } | null>(null);
  const [m, setM] = useState<Mapping>(DEFAULT);
  const [result, setResult] = useState<{ r: Result; key: string; imported: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  /* the last import's mapping is the starting point (a company has one or two devices) */
  const seeded = useRef(false);
  useEffect(() => { const last = history.data?.items[0]; if (last && !seeded.current) { seeded.current = true; setM(last.mapping); } }, [history.data]);
  const key = file ? `${file.name}|${file.text.length}|${JSON.stringify(m)}` : '';
  const set = (p: Partial<Mapping>) => setM((x) => ({ ...x, ...p }));
  const num = (v: string) => Math.max(1, Math.min(50, Number(v) || 1));

  const run = async (commit: boolean) => {
    if (!file) return;
    setBusy(true);
    try {
      const r = await api<Result>('POST', commit ? '/hr/clock/imports' : '/hr/clock/preview', { body: { fileName: file.name, text: file.text, mapping: m } });
      setResult({ r, key, imported: commit });
      if (commit) { invalidate('attendance'); toast(C.imported); }
    } catch (e) { const msg = errorText(t, e); if (msg) toast(msg, 'danger'); } finally { setBusy(false); }
  };
  const read = async (f: File) => {
    if (f.size > 1_000_000) { toast(C.tooBig, 'danger'); return; }
    setFile({ name: f.name, text: await f.text() }); setResult(null);
  };
  const fresh = !!result && result.key === key;
  const head = file ? file.text.split(/\r?\n/).slice(0, 4) : [];

  return (
    <div className="space-y-4">
      <Panel title={C.title} icon={<FileUp className="size-4" />} actions={<span className="flex items-center gap-2">
        <input ref={input} type="file" accept=".csv,.txt" className="hidden" data-clock-file onChange={(e) => { const f = e.target.files?.[0]; if (f) void read(f); e.target.value = ''; }} />
        <Button size="sm" variant="secondary" onClick={() => input.current?.click()}><Upload className="size-3.5" />{C.choose}</Button>
        <Button size="sm" variant="secondary" disabled={!file || busy} onClick={() => void run(false)} data-clock-preview><Eye className="size-3.5" />{C.preview}</Button>
        <Button size="sm" variant="primary" disabled={!fresh || busy || result?.imported} title={!fresh ? C.previewFirst : undefined} onClick={() => void run(true)} data-clock-import>{C.import}</Button>
      </span>}>
        <p className="mb-3 text-xs text-fg-2">{C.hint}</p>
        {file && <div className="mb-3 rounded-lg border border-line bg-surface-2 p-2" data-clock-head>
          <p className="mb-1 text-xs font-medium">{file.name}</p>
          <pre className="overflow-x-auto text-2xs text-fg-2" dir="ltr">{head.join('\n')}</pre>
        </div>}
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4" data-clock-mapping>
          <label className="grid gap-1 text-xs">{C.delimiter}
            <select className={field} value={m.delimiter} onChange={(e) => set({ delimiter: e.target.value as Mapping['delimiter'] })}>
              <option value=",">{C.comma}</option><option value=";">{C.semicolon}</option><option value={'\t'}>{C.tabChar}</option>
            </select></label>
          <label className="flex items-center gap-2 self-end text-xs"><input type="checkbox" checked={m.header} onChange={(e) => set({ header: e.target.checked })} />{C.header}</label>
          <label className="grid gap-1 text-xs">{C.dateFormat}
            <select className={field} value={m.dateFormat} onChange={(e) => set({ dateFormat: e.target.value as DateFormat })} dir="ltr">{FORMATS.map((f) => <option key={f} value={f}>{f}</option>)}</select></label>
          <label className="grid gap-1 text-xs">{C.timeZone}
            <input className={field} value={m.timeZone} onChange={(e) => set({ timeZone: e.target.value.trim() })} dir="ltr" placeholder="Asia/Tehran" /></label>
          <label className="grid gap-1 text-xs">{C.badgeColumn}<input type="number" min={1} max={50} className={cn(field, 'num')} value={m.badgeColumn} onChange={(e) => set({ badgeColumn: num(e.target.value) })} dir="ltr" /></label>
          <label className="grid gap-1 text-xs">{C.dateColumn}<input type="number" min={1} max={50} className={cn(field, 'num')} value={m.dateColumn} onChange={(e) => set({ dateColumn: num(e.target.value) })} dir="ltr" /></label>
          <label className="grid gap-1 text-xs">{C.timeColumn}<input type="number" min={1} max={50} className={cn(field, 'num')} value={m.timeColumn} onChange={(e) => set({ timeColumn: num(e.target.value) })} dir="ltr" /></label>
          <label className="grid gap-1 text-xs">{C.directionColumn}<input type="number" min={0} max={50} className={cn(field, 'num')} value={m.directionColumn ?? 0} onChange={(e) => { const v = Number(e.target.value) || 0; set({ directionColumn: v > 0 ? Math.min(50, v) : null }); }} dir="ltr" /></label>
          {m.directionColumn !== null && <>
            <label className="grid gap-1 text-xs">{C.inCode}<input className={field} value={m.inCode ?? ''} onChange={(e) => set({ inCode: e.target.value || null })} dir="ltr" /></label>
            <label className="grid gap-1 text-xs">{C.outCode}<input className={field} value={m.outCode ?? ''} onChange={(e) => set({ outCode: e.target.value || null })} dir="ltr" /></label>
          </>}
        </div>
        <p className="mt-2 text-2xs text-fg-3">{C.columnsHint}</p>
      </Panel>
      {result && <ResultPanel r={result.r} imported={result.imported} />}
      <BadgesPanel />
      <Panel title={C.history} icon={<History className="size-4" />} flush>
        <Loaded r={history}>{(d) => d.items.length === 0 ? <p className="p-4 text-sm text-fg-2">{C.noImports}</p> : <Imports items={d.items} />}</Loaded>
      </Panel>
    </div>
  );
}

function ResultPanel({ r, imported }: { r: Result; imported: boolean }) {
  const { t, fmt } = useT();
  const C = t.attendance.clock;
  const s = r.summary;
  const chips: [string, number, string?][] = [[C.sum.punches, s.punches], [C.sum.newPunches, s.newPunches], [C.sum.duplicates, s.duplicates], [C.sum.rejected, s.rejected, s.rejected ? 'danger' : undefined], [C.sum.intervals, s.intervals], [C.sum.incomplete, s.incomplete, s.incomplete ? 'warning' : undefined], [C.sum.people, s.people], [C.sum.days, s.days], [C.sum.afterLock, s.afterLock, s.afterLock ? 'warning' : undefined]];
  return (
    <div data-clock-result={imported ? 'imported' : 'preview'}><Panel title={imported ? C.resultImported : C.resultPreview}>
      <p className="mb-2 text-xs text-fg-2">{s.from && s.to ? `${fmt.date(s.from)} – ${fmt.date(s.to)}` : ''}</p>
      <div className="mb-3 flex flex-wrap gap-2">
        {chips.map(([l, v, tone]) => <span key={l} className={cn('rounded-lg border border-line px-2 py-1 text-xs', tone === 'danger' && 'border-danger text-danger', tone === 'warning' && 'border-warning text-warning')} data-clock-sum={l}>{l}: <b className="num">{fmt.qty(v)}</b></span>)}
      </div>
      {s.unknownBadges.length > 0 && <p className="mb-3 rounded-lg bg-warning-soft px-3 py-2 text-xs text-warning" data-clock-unknown>{C.unknown}: <span dir="ltr">{s.unknownBadges.join(', ')}</span></p>}
      <div className="grid gap-4 lg:grid-cols-2">
        <Table title={C.daysTitle} empty={C.none} head={[C.person, C.date, C.hours]} rows={r.days.map((d) => [d.name, fmt.date(d.date), d.incomplete ? <Badge key="i" tone="warning">{C.incomplete}</Badge> : fmt.qty(d.hours)])} attr="data-clock-days" />
        <Table title={C.looseTitle} empty={C.none} head={[C.badge, C.person, C.time, C.reason]} rows={r.loose.map((l) => [<span key="b" dir="ltr">{l.badge}</span>, l.name ?? '—', <span key="t" dir="ltr">{l.local.replace('T', ' ').slice(0, 16)}</span>, (C.reasons as Record<string, string>)[l.reason] ?? l.reason])} attr="data-clock-loose" />
        <Table title={C.rejectsTitle} empty={C.none} head={[C.line, C.reason, C.raw]} rows={r.rejects.map((x) => [fmt.qty(x.line), (C.reasons as Record<string, string>)[x.reason] ?? x.reason, <span key="r" dir="ltr" className="font-mono">{x.raw}</span>])} attr="data-clock-rejects" />
        {r.afterLock.length > 0 && <Table title={C.afterLockTitle} empty={C.none} head={[C.person, C.date]} rows={r.afterLock.map((x) => [x.name, fmt.date(x.date)])} attr="data-clock-after-lock" />}
      </div>
    </Panel></div>
  );
}

function Table({ title, head, rows, empty, attr }: { title: string; head: string[]; rows: React.ReactNode[][]; empty: string; attr: string }) {
  return (
    <div {...{ [attr]: true }}>
      <h3 className="mb-1 text-xs font-semibold">{title} <span className="num text-fg-3">({rows.length})</span></h3>
      {rows.length === 0 ? <p className="text-xs text-fg-3">{empty}</p> : (
        <div className="max-h-64 overflow-auto scroll-thin rounded-lg border border-line">
          <table className="w-full text-xs"><thead className="sticky top-0 bg-surface-2 text-fg-2"><tr className="[&>th]:px-2 [&>th]:py-1 [&>th]:text-start [&>th]:font-medium">{head.map((h) => <th key={h}>{h}</th>)}</tr></thead>
            <tbody className="divide-y divide-line">{rows.map((r, i) => <tr key={i} className="[&>td]:px-2 [&>td]:py-1">{r.map((c, j) => <td key={j}>{c}</td>)}</tr>)}</tbody></table>
        </div>
      )}
    </div>
  );
}

/* the badges: the person each one belongs to; a badge seen in punches without a person waits here */
function BadgesPanel() {
  const { t, fmt } = useT();
  const C = t.attendance.clock;
  const toast = useToast();
  const r = useResource((signal) => api<{ items: { badge: string; ref: string | null; name: string | null; punches: number }[]; people: { ref: string; name: string }[] }>('GET', '/hr/clock/badges', { signal }), [], ['attendance']);
  const [badge, setBadge] = useState('');
  const save = async (b: string, ref: string | null) => {
    try { await api('PUT', '/hr/clock/badges', { body: { badge: b, ref } }); invalidate('attendance'); toast(t.common.saved); setBadge(''); }
    catch (e) { const m = errorText(t, e); if (m) toast(m, 'danger'); }
  };
  return (
    <Panel title={C.badges} icon={<IdCard className="size-4" />} flush>
      <Loaded r={r}>{(d) => (
        <>
          <p className="border-b border-line bg-info-soft px-4 py-1.5 text-xs text-info">{C.badgesHint}</p>
          <table className="w-full text-sm" data-clock-badges>
            <thead className="bg-surface-2 text-2xs text-fg-2"><tr className="[&>th]:px-3 [&>th]:py-2 [&>th]:text-start [&>th]:font-medium"><th>{C.badge}</th><th>{C.person}</th><th>{C.sum.punches}</th></tr></thead>
            <tbody className="divide-y divide-line">
              {d.items.map((b) => (
                <tr key={b.badge} className="[&>td]:px-3 [&>td]:py-1.5" data-badge-row={b.badge}>
                  <td dir="ltr" className="font-mono text-xs">{b.badge}</td>
                  <td><select aria-label={`${C.person} · ${b.badge}`} className={cn(field, !b.ref && 'border-warning')} value={b.ref ?? ''} onChange={(e) => void save(b.badge, e.target.value || null)}>
                    <option value="">{C.nobody}</option>{d.people.map((p) => <option key={p.ref} value={p.ref}>{p.name}</option>)}
                  </select></td>
                  <td className="num text-xs text-fg-2">{fmt.qty(b.punches)}</td>
                </tr>
              ))}
              <tr className="[&>td]:px-3 [&>td]:py-1.5">
                <td><input aria-label={C.newBadge} placeholder={C.newBadge} className={cn(field, 'w-32')} value={badge} onChange={(e) => setBadge(e.target.value)} dir="ltr" /></td>
                <td colSpan={2}><select aria-label={`${C.person} · ${C.newBadge}`} className={field} disabled={!badge.trim()} value="" onChange={(e) => e.target.value && void save(badge.trim(), e.target.value)}>
                  <option value="">{C.pick}</option>{d.people.map((p) => <option key={p.ref} value={p.ref}>{p.name}</option>)}
                </select></td>
              </tr>
            </tbody>
          </table>
        </>
      )}</Loaded>
    </Panel>
  );
}

function Imports({ items }: { items: ImportRow[] }) {
  const { t, fmt } = useT();
  const C = t.attendance.clock;
  const [open, setOpen] = useState<string | null>(null);
  const rej = useResource((signal) => (open ? api<{ items: { line: number; raw: string; reason: string }[] }>('GET', `/hr/clock/imports/${open}/rejects`, { signal }) : Promise.resolve(null)), [open]);
  return (
    <table className="w-full text-sm" data-clock-imports>
      <thead className="bg-surface-2 text-2xs text-fg-2"><tr className="[&>th]:px-3 [&>th]:py-2 [&>th]:text-start [&>th]:font-medium"><th>{C.file}</th><th>{C.when}</th><th>{C.sum.newPunches}</th><th>{C.sum.duplicates}</th><th>{C.sum.rejected}</th><th>{C.sum.afterLock}</th><th /></tr></thead>
      <tbody className="divide-y divide-line">
        {items.map((x) => (<Fragment key={x.id}>
          <tr className="[&>td]:px-3 [&>td]:py-1.5" data-import-row={x.fileName}>
            <td>{x.fileName}</td><td className="text-xs text-fg-2">{fmt.dateTime(x.at)}</td>
            <td className="num">{fmt.qty(x.summary.newPunches)}</td><td className="num">{fmt.qty(x.summary.duplicates)}</td>
            <td className={cn('num', x.summary.rejected && 'text-danger')}>{fmt.qty(x.summary.rejected)}</td><td className="num">{fmt.qty(x.summary.afterLock)}</td>
            <td className="text-end">{x.summary.rejected > 0 && <Button size="sm" variant="ghost" onClick={() => setOpen(open === x.id ? null : x.id)}>{open === x.id ? C.hide : C.showRejects}</Button>}</td>
          </tr>
          {open === x.id && <tr><td colSpan={7} className="bg-surface-2 px-3 py-2">
            <Loaded r={rej}>{(d) => <ul className="space-y-0.5 text-xs" data-import-rejects>{(d?.items ?? []).map((y) => <li key={y.line}><b className="num">{fmt.qty(y.line)}</b>{fmt.sep}{(C.reasons as Record<string, string>)[y.reason] ?? y.reason}{fmt.sep}<span dir="ltr" className="font-mono">{y.raw}</span></li>)}</ul>}</Loaded>
          </td></tr>}
        </Fragment>))}
      </tbody>
    </table>
  );
}
