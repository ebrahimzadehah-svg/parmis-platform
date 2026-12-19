/* Schedule import wizard and export (PC-2; benchmark: P6 import options, Excel import with column mapping; legacy
   xlsimp.js matched columns automatically only). Files are read in the browser and nothing is sent until the person
   saves the schedule: the import is one undoable edit in the workspace, checked with the server's engine first. */
import { useMemo, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, ClipboardPaste, FileUp } from 'lucide-react';
import {
  buildFromTable, calculateSchedule, FIELDS, guessMapping, parseCsv, readMspXml, readXer, readXlsx, scheduleToRows, toCsv, writeMspXml, writeXer, writeXlsx,
  type Field, type IoSchedule, type IoWarning, type ScheduleActivity,
} from '@pax/domain';
import { Button, cn, Dialog, DialogContent } from '@pax/ui';
import { fill, useT } from '@/lib/i18n';
import { usePrefs } from '@/lib/prefs';

type Step = 'choose' | 'map' | 'preview';
interface TableSource { rows: string[][]; sheets?: string[]; sheet?: string; buf?: ArrayBuffer }

export function ImportDialog({ open, onOpenChange, existing, start, calendar, onApply }: {
  open: boolean; onOpenChange: (o: boolean) => void; existing: number; start: string; calendar: 'all' | 'fri' | 'thufri';
  onApply: (s: IoSchedule, mode: 'replace' | 'append') => void;
}) {
  const { t, fmt } = useT();
  const io = t.schedule.io;
  const [step, setStep] = useState<Step>('choose');
  const [error, setError] = useState('');
  const [table, setTable] = useState<TableSource | null>(null);
  const [mapping, setMapping] = useState<Field[]>([]);
  const [headerRow, setHeaderRow] = useState(true);
  const [result, setResult] = useState<IoSchedule | null>(null);
  const [mode, setMode] = useState<'replace' | 'append'>('replace');
  const [paste, setPaste] = useState('');
  const [drag, setDrag] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const reset = () => { setStep('choose'); setError(''); setTable(null); setResult(null); setPaste(''); };
  const dpw = calendar === 'all' ? 7 : calendar === 'thufri' ? 5 : 6;

  const useTable = (rows: string[][], extra?: Partial<TableSource>) => {
    if (!rows.length) { setError(io.noRows); return; }
    setTable({ rows, ...extra }); setMapping(guessMapping(rows[0]!)); setHeaderRow(true); setStep('map');
  };
  const readFile = async (f: File) => {
    setError('');
    try {
      const name = f.name.toLowerCase();
      if (name.endsWith('.xer')) { done(readXer(await f.text())); return; }
      if (name.endsWith('.xml') || name.endsWith('.mspdi')) { done(readMspXml(await f.text())); return; }
      if (name.endsWith('.xlsx') || name.endsWith('.xlsm')) { const buf = await f.arrayBuffer(); const r = await readXlsx(buf); useTable(r.rows, { sheets: r.sheets, sheet: r.sheets[0], buf }); return; }
      const text = await f.text();
      if (text.startsWith('ERMHDR')) { done(readXer(text)); return; }
      if (/<Project[\s>]/.test(text.slice(0, 2000))) { done(readMspXml(text)); return; }
      useTable(parseCsv(text));
    } catch { setError(io.unreadable); }
  };
  const done = (s: IoSchedule) => { if (!s.activities.length) { setError(io.noRows); return; } setResult(s); setStep('preview'); };
  const build = () => { if (table) done(buildFromTable({ rows: table.rows, mapping, headerRow, daysPerWeek: dpw })); };

  /* check with the engine (same as the server) before anything changes */
  const check = useMemo(() => {
    if (!result) return null;
    const r = calculateSchedule({
      start: result.start ?? start, calendar: { mode: calendar, holidays: [] },
      activities: result.activities.map((a): ScheduleActivity => ({ id: a.key, name: a.name, parentId: a.parentKey, durationDays: a.durationDays, milestone: a.milestone, milestoneKind: a.milestoneKind, predecessors: a.predecessors.map((p) => ({ id: p.key, type: p.type, lagDays: p.lagDays })), constraint: a.constraint ?? null })),
    });
    return r;
  }, [result, start, calendar]);
  const parents = new Set(result?.activities.map((a) => a.parentKey).filter(Boolean));
  const counts = result ? {
    a: result.activities.filter((a) => !parents.has(a.key) && !a.milestone).length, s: parents.size, m: result.activities.filter((a) => a.milestone).length,
    r: result.activities.reduce((n, a) => n + a.predecessors.length, 0),
  } : null;
  const warnText = (w: IoWarning) => {
    const tpl = (io.warnings as Record<string, string>)[w.code] ?? w.code;
    return fill(tpl, { n: 'count' in w ? fmt.num(w.count) : 'row' in w ? fmt.num(w.row) : '', a: 'activity' in w ? w.activity : '', r: 'reference' in w ? w.reference : '', v: 'value' in w ? w.value : '' });
  };

  return (
    <Dialog open={open} onOpenChange={(o) => { onOpenChange(o); if (!o) reset(); }}>
      <DialogContent title={io.title} description={step === 'choose' ? io.formats : step === 'map' ? io.mapHint : io.previewTitle} closeLabel={t.shell.close} className="w-[min(860px,calc(100vw-32px))]">
        <div className="max-h-[65vh] overflow-y-auto p-4 scroll-thin">
          {step === 'choose' && (
            <div className="flex flex-col gap-4">
              <div onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)} onDrop={(e) => { e.preventDefault(); setDrag(false); const f = e.dataTransfer.files[0]; if (f) void readFile(f); }}
                className={cn('flex flex-col items-center gap-2 rounded-lg border-2 border-dashed p-8 text-center transition-colors', drag ? 'border-accent bg-accent-soft' : 'border-line')}>
                <FileUp className="size-8 text-accent-text" />
                <p className="text-sm font-medium">{io.choose}</p>
                <p className="text-xs text-fg-2" dir="ltr">.xer · .xml · .xlsx · .csv</p>
                <input ref={fileRef} type="file" accept=".xer,.xml,.xlsx,.xlsm,.csv,.txt" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void readFile(f); e.target.value = ''; }} />
                <Button variant="primary" onClick={() => fileRef.current?.click()}>{io.browse}</Button>
              </div>
              <div>
                <div className="mb-1 flex items-center gap-1.5 text-sm font-medium"><ClipboardPaste className="size-4 text-fg-2" />{io.paste}</div>
                <textarea value={paste} onChange={(e) => setPaste(e.target.value)} rows={4} placeholder={io.pasteHint} className="w-full rounded-lg border border-line-input bg-surface p-2 font-mono text-xs outline-none focus:border-accent" dir="auto" />
                <Button size="sm" variant="secondary" disabled={!paste.trim()} onClick={() => useTable(parseCsv(paste))}>{io.read}</Button>
              </div>
            </div>
          )}

          {step === 'map' && table && (
            <div className="flex flex-col gap-3">
              <div className="flex flex-wrap items-center gap-4 text-sm">
                <label className="inline-flex items-center gap-2"><input type="checkbox" checked={headerRow} onChange={(e) => setHeaderRow(e.target.checked)} />{io.headerRow}</label>
                {table.sheets && table.sheets.length > 1 && (
                  <label className="inline-flex items-center gap-2">{io.sheet}
                    <select value={table.sheet} onChange={async (e) => { const r = await readXlsx(table.buf!, e.target.value); setTable({ ...table, rows: r.rows, sheet: e.target.value }); setMapping(guessMapping(r.rows[0] ?? [])); }} className="h-8 rounded-lg border border-line-input bg-surface px-2">
                      {table.sheets.map((s) => <option key={s}>{s}</option>)}
                    </select>
                  </label>
                )}
              </div>
              <div className="overflow-x-auto rounded-md border border-line">
                <table className="w-full text-xs">
                  <thead className="bg-surface-2">
                    <tr>{(table.rows[0] ?? []).map((h, i) => (
                      <th key={i} scope="col" className="min-w-36 border-e border-line p-2 text-start align-top font-medium">
                        <div className="mb-1 truncate text-fg-2" title={h}>{headerRow ? h : `#${i + 1}`}</div>
                        <select value={mapping[i] ?? 'ignore'} onChange={(e) => setMapping((m) => { const n = [...m]; n[i] = e.target.value as Field; return n; })} aria-label={headerRow ? h : `#${i + 1}`}
                          className={cn('h-7 w-full rounded border bg-surface px-1', mapping[i] && mapping[i] !== 'ignore' ? 'border-accent text-accent-text' : 'border-line-input')}>
                          {FIELDS.map((f) => <option key={f} value={f}>{(io.fields as Record<string, string>)[f]}</option>)}
                        </select>
                      </th>
                    ))}</tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {table.rows.slice(headerRow ? 1 : 0, (headerRow ? 1 : 0) + 6).map((r, ri) => <tr key={ri}>{(table.rows[0] ?? []).map((_, ci) => <td key={ci} className="max-w-48 truncate border-e border-line p-2" dir="auto">{r[ci] ?? ''}</td>)}</tr>)}
                  </tbody>
                </table>
              </div>
              <p className="text-xs text-fg-2">{fill(io.more, { n: fmt.num(Math.max(0, table.rows.length - (headerRow ? 7 : 6))) })}</p>
            </div>
          )}

          {step === 'preview' && result && counts && (
            <div className="flex flex-col gap-3">
              <p className="text-sm font-medium">{fill(io.counts, { a: fmt.num(counts.a), s: fmt.num(counts.s), m: fmt.num(counts.m), r: fmt.num(counts.r) })}</p>
              {check?.ok
                ? <p className="flex items-center gap-2 rounded-md bg-success-soft px-3 py-2 text-sm text-success"><CheckCircle2 className="size-4" />{fill(io.finish, { d: fmt.date(check.projectFinish) })}</p>
                : <p className="flex items-center gap-2 rounded-md bg-danger-soft px-3 py-2 text-sm text-danger"><AlertTriangle className="size-4" />{io.invalid}{check && !check.ok ? (t.schedule.issues as Record<string, string>)[check.issues[0]?.code ?? ''] : ''}</p>}
              {result.warnings.length > 0 && (
                <ul className="flex max-h-40 flex-col gap-1 overflow-y-auto rounded-md border border-warning/40 bg-warning-soft p-2 text-xs text-fg">
                  {result.warnings.slice(0, 30).map((w, i) => <li key={i} className="flex gap-1.5"><AlertTriangle className="mt-0.5 size-3 shrink-0 text-warning" />{warnText(w)}</li>)}
                  {result.warnings.length > 30 && <li className="text-fg-2">{fill(io.more, { n: fmt.num(result.warnings.length - 30) })}</li>}
                </ul>
              )}
              <div className="overflow-x-auto rounded-md border border-line">
                <table className="w-full text-xs">
                  <thead className="bg-surface-2 text-fg-2"><tr><th scope="col" className="p-2 text-start font-medium">{t.schedule.code}</th><th scope="col" className="p-2 text-start font-medium">{t.schedule.name}</th><th scope="col" className="p-2 text-end font-medium">{t.schedule.duration}</th><th scope="col" className="p-2 text-start font-medium">{t.schedule.predecessors}</th></tr></thead>
                  <tbody className="divide-y divide-line">
                    {(() => { const code = new Map(result.activities.map((a) => [a.key, a.code])); const lvl = new Map<string, number>(); for (const a of result.activities) lvl.set(a.key, a.parentKey ? (lvl.get(a.parentKey) ?? 0) + 1 : 0);
                      return result.activities.slice(0, 40).map((a) => (
                        <tr key={a.key} className={parents.has(a.key) ? 'bg-surface-2/60 font-semibold' : undefined}>
                          <td className="p-2" dir="ltr">{a.code}</td><td className="p-2" style={{ paddingInlineStart: 8 + (lvl.get(a.key) ?? 0) * 14 }}>{a.milestone ? '◆ ' : ''}{a.name}</td>
                          <td className="num p-2 text-end">{parents.has(a.key) || a.milestone ? '—' : fmt.num(a.durationDays)}</td>
                          <td className="p-2 text-fg-2" dir="ltr">{a.predecessors.map((p) => `${code.get(p.key)}${p.type === 'FS' ? '' : p.type}${p.lagDays ? (p.lagDays > 0 ? '+' : '') + p.lagDays : ''}`).join(', ')}</td>
                        </tr>
                      )); })()}
                  </tbody>
                </table>
                {result.activities.length > 40 && <p className="p-2 text-xs text-fg-2">{fill(io.more, { n: fmt.num(result.activities.length - 40) })}</p>}
              </div>
              {existing > 0 && (
                <fieldset className="flex flex-col gap-1.5 text-sm">
                  <label className="inline-flex items-center gap-2"><input type="radio" checked={mode === 'replace'} onChange={() => setMode('replace')} />{fill(io.replace, { n: fmt.num(existing) })}</label>
                  <label className="inline-flex items-center gap-2"><input type="radio" checked={mode === 'append'} onChange={() => setMode('append')} />{io.append}</label>
                </fieldset>
              )}
            </div>
          )}
          {error && <p className="mt-3 flex items-center gap-2 rounded-md bg-danger-soft px-3 py-2 text-sm text-danger"><AlertTriangle className="size-4" />{error}</p>}
        </div>
        <div className="flex justify-between gap-2 border-t border-line p-3">
          <Button variant="ghost" disabled={step === 'choose'} onClick={() => setStep(step === 'preview' && table ? 'map' : 'choose')}>{io.back}</Button>
          {step === 'map' && <Button variant="primary" disabled={!mapping.includes('name') && !mapping.includes('code')} onClick={build}>{io.next}</Button>}
          {step === 'preview' && result && <Button variant="primary" disabled={!check?.ok} onClick={() => { onApply(result, existing ? mode : 'replace'); onOpenChange(false); reset(); }}>{io.applyBtn}</Button>}
        </div>
      </DialogContent>
    </Dialog>
  );
}

/* ---------------------------------------------------------------- export */

export function useExport() {
  const { t } = useT();
  const { lang } = usePrefs();
  const s = t.schedule;
  const download = (data: BlobPart, type: string, name: string) => {
    const url = URL.createObjectURL(new Blob([data], { type }));
    const a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    return name;
  };
  /* F-014: the Excel copy is the whole schedule: the importable WBS sheet first, then the sheets the caller adds (parameters, calendars, progress and weights, milestones, months) */
  return (kind: 'xer' | 'msp' | 'xlsx' | 'csv', x: { schedule: IoSchedule; projectCode: string; projectName: string; dates: Map<string, { start: string; finish: string; float: number | null }>; more?: { name: string; rows: (string | number | null)[][]; widths?: number[] }[] }) => {
    const base = `${x.projectCode.replace(/[^\w.-]+/g, '_')}-schedule`;
    if (kind === 'xer') return download(writeXer({ schedule: x.schedule, projectCode: x.projectCode, projectName: x.projectName, dates: x.dates }), 'text/plain;charset=utf-8', `${base}.xer`);
    if (kind === 'msp') return download(writeMspXml({ schedule: x.schedule, projectName: `${x.projectCode} ${x.projectName}`, dates: x.dates }), 'application/xml', `${base}.xml`);
    const rows = scheduleToRows(x.schedule, { code: s.code, name: s.name, level: t.schedule.io.fields.level, duration: s.duration, milestone: s.milestone, predecessors: s.predecessors, start: s.es, finish: s.ef, float: s.tf }, x.dates, lang === 'fa' ? 'بله' : lang === 'fr' ? 'oui' : 'yes');
    if (kind === 'csv') return download(toCsv(rows), 'text/csv;charset=utf-8', `${base}.csv`);
    return download(writeXlsx([{ name: s.title, rows, rtl: lang === 'fa', widths: [12, 48, 8, 10, 10, 24, 12, 12, 8] }, ...(x.more ?? []).map((m) => ({ ...m, name: m.name.slice(0, 31), rtl: lang === 'fa' }))]) as BlobPart, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', `${base}.xlsx`);
  };
}
