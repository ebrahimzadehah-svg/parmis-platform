/* Work fronts WF-4a (docs/research/rnd/WORK-FRONTS-WF4.md §1-3): piping. The classes of the project's lines (processes
   of the welding procedure, material group, the share examined, the test pressure: project data with its source), the
   lines, the weld list of a work measured by tag pasted from the ISO list (row errors from the server, revisions with
   what changed; a welded weld changed is red), the progress in diameter-inches, the welders and their qualifications
   with their standing today, and a weld recorded with its welder and process (the server refuses an unqualified welder,
   a process outside the class, a lapsed continuity and a second record). The server decides every rule. */
import { useMemo, useState } from 'react';
import { AlertTriangle, ClipboardPaste, Flame, Link2, Plus, ScanSearch, UserCheck, Wrench } from 'lucide-react';
import { Badge, Button, cn, EmptyState, Panel } from '@pax/ui';
import { api } from '@/lib/api';
import { invalidate, useResource } from '@/lib/data';
import { fill, useT } from '@/lib/i18n';
import { FormDialog, SelectField, TextField, errorText, useToast } from '@/lib/ui';
import { Shell } from '@/shell/shell';
import { Loaded } from '../common';
import { useSite } from '../site/site';

interface PipeClass { id: string; code: string; processes: string[]; material: string; ndtBw: number | null; ndtOther: number | null; ndtMethod: string | null; testBar: number | null; pwhtMm?: number | null; hardnessMax?: number | null; hardnessScale?: string | null; source: string | null }
interface Qual { id: string; process: string; material: string; sizeMin: number; sizeMax: number; testedOn: string; suspended: boolean; certRef: string | null; today: string | null }
interface Welder { id: string; stamp: string; name: string; active: boolean; lastWeld: Record<string, string>; quals: Qual[] }
interface Setup { classes: PipeClass[]; lines: { line: string; classCode: string | null; system: string | null }[]; welders: Welder[]; can: { plan: boolean; report: boolean } }
interface Weld { id: string; tag: string; line: string; spool: string | null; type: string; size: number; material: string; pwht?: boolean; pwhtOn?: string | null; thickness?: number | null; pwhtNeed?: 'required' | 'not-required' | 'unknown'; pwhtDecision?: string | null; pwhtDecisionNote?: string | null; repairs?: number; active: boolean; red: boolean; state: string; weldedOn: string | null; welders: { stamp: string; process: string; lot?: string; arcEnergy?: number | null }[]; ends?: (WeldEnd | null)[] }
interface WeldEnd { serial: string; quality: 'pending' | 'released' | 'hold' | 'rejected'; heat: string | null; certified: boolean }
interface Welds { items: Weld[]; revisions: { revision: number; docRef: string | null; diff: { added: string[]; removed: { tag: string }[]; changed: { tag: string; red: boolean }[] } | null; warnings: { tag: string; code: string }[] }[]; di: { total: number; done: number; percent: number }; settings: { weldComponentId: string | null; testComponentId?: string | null; continuityMonths: number }; can: { plan: boolean; report: boolean } }

const faDigits = (v: string) => v.replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d))).replace(/٫/g, '.');
const split = (l: string) => l.split(l.includes('\t') ? '\t' : /[,;]/).map((x) => x.trim());
/* a pasted weld row: tag, line, spool, type, size (inch), schedule, material (tab or comma; a header row is skipped) */
export function parseWelds(text: string) {
  return text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).map(split)
    .filter((c) => c.length >= 7 && /\d/.test(c[4]!) && !/^tag$/i.test(c[0]!))
    .map((c) => ({ tag: c[0]!, line: c[1]!, spool: c[2] || null, type: c[3]!.toUpperCase(), size: Number(faDigits(c[4]!)), schedule: c[5] || null, material: c[6]!, thickness: c[7] && Number.isFinite(Number(faDigits(c[7]))) && Number(faDigits(c[7])) > 0 ? Number(faDigits(c[7])) : null }));
}
/* a pasted line row: line, class, system */
export function parseLines(text: string) {
  return text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).map(split).filter((c) => c.length >= 2 && !/^line$/i.test(c[0]!)).map((c) => ({ line: c[0]!, classCode: c[1]!, system: c[2] || null }));
}

export function PipingPage({ projectId }: { projectId: string }) {
  const { t, fmt } = useT();
  const W = t.wf; const PW = t.wf.piping;
  const toast = useToast();
  const site = useSite(projectId);
  const meas = useResource((signal) => api<{ items: { id: string; trackedBy: string; components: { id: string; code: string; name: string }[] }[] }>('GET', `/site/projects/${projectId}/measurement`, { signal }), [projectId]);
  const tagged = (meas.data?.items ?? []).filter((m) => m.trackedBy === 'tag' || m.trackedBy === 'tag+location');
  const names = new Map((site.data?.items ?? []).map((i) => [i.id, `${i.number} · ${i.title}`]));
  const [work, setWork] = useState('');
  const w = work || tagged[0]?.id || '';
  const setup = useResource((signal) => api<Setup>('GET', `/site/projects/${projectId}/piping`, { signal }), [projectId], ['workfronts']);
  const r = useResource((signal) => (w ? api<Welds>('GET', `/site/projects/${projectId}/welds?workItemId=${w}`, { signal }) : Promise.resolve(null)), [projectId, w], ['workfronts']);
  const [text, setText] = useState(''); const [doc, setDoc] = useState(''); const [errs, setErrs] = useState<string[]>([]);
  const rows = useMemo(() => parseWelds(text), [text]);
  const [recording, setRecording] = useState<Weld | null>(null);
  const [pwht, setPwht] = useState<Weld | null>(null);
  const [deciding, setDeciding] = useState<Weld | null>(null);
  const [ending, setEnding] = useState<Weld | null>(null);
  const comps = tagged.find((m) => m.id === w)?.components ?? [];
  return (
    <Shell crumbs={[{ label: t.nav.projects, path: '/projects' }, { label: W.tab, path: `/p/${projectId}?tab=fronts` }, { label: PW.title }]}>
      <section className="mx-auto w-full max-w-6xl px-4 pb-10">
        <h1 className="mt-4 flex items-center gap-2 text-lg font-semibold"><Flame className="size-5" />{PW.title}</h1>
        <p className="max-w-3xl text-sm text-fg-2">{PW.help}</p>
        <Loaded r={setup}>{(s) => (<>
          <ClassesPanel projectId={projectId} s={s} />
          <PwhtProceduresPanel projectId={projectId} canPlan={s.can.plan} />
          <WeldersPanel projectId={projectId} s={s} />
          {tagged.length === 0 ? <EmptyState icon={<Flame className="size-5" />} title={W.noTaggedWork} /> : <>
            <div className="mt-4 max-w-md"><SelectField label={W.work} value={w} onChange={setWork} options={tagged.map((m) => ({ value: m.id, label: names.get(m.id) ?? m.id }))} /></div>
            <Loaded r={r}>{(c) => c && (<>
              <div className="mt-3 grid gap-3 sm:grid-cols-3" data-di>
                <div className="rounded-lg border border-line p-3"><p className="text-2xs text-fg-2">{PW.di}</p><p className="num text-xl font-semibold" data-di-done={c.di.done}>{fmt.qty(c.di.done)} / {fmt.qty(c.di.total)}</p></div>
                <div className="rounded-lg border border-line p-3"><p className="text-2xs text-fg-2">{PW.diPercent}</p><p className="num text-xl font-semibold" data-di-percent={c.di.percent}>{fmt.qty(c.di.percent)}٪</p></div>
                <div className="rounded-lg border border-line p-3"><p className="text-2xs text-fg-2">{PW.weldedCount}</p><p className="num text-xl font-semibold">{fmt.num(c.items.filter((x) => x.active && x.state !== 'planned').length)} / {fmt.num(c.items.filter((x) => x.active).length)}</p></div>
              </div>
              {c.can.plan && <WeldSettings projectId={projectId} workItemId={w} c={c} comps={comps} />}
              {c.can.plan && <Panel title={PW.importList} className="mt-4">
                <div className="grid gap-2" data-weld-import>
                  <p className="text-2xs text-fg-2">{PW.importHelp}</p>
                  <textarea className="min-h-28 w-full rounded-lg border border-line-input bg-surface p-2 font-mono text-xs" dir="ltr" value={text} onChange={(e) => setText(e.target.value)} aria-label={PW.pasteWelds} data-weld-paste />
                  <input className="h-ctl max-w-sm rounded-lg border border-line-input bg-surface px-3 text-sm" dir="ltr" value={doc} onChange={(e) => setDoc(e.target.value)} placeholder={W.docRef} aria-label={W.docRef} />
                  <div><Button size="sm" disabled={!rows.length} onClick={async () => {
                    setErrs([]);
                    try { const res = await api<{ revision: number; warnings: unknown[] }>('POST', `/site/projects/${projectId}/welds/import`, { body: { workItemId: w, docRef: doc.trim() || null, rows } });
                      toast(fill(PW.imported, { r: fmt.num(res.revision), n: fmt.num(rows.length), w: fmt.num(res.warnings.length) })); setText(''); invalidate('workfronts'); }
                    catch (e) { const x = e as { errors?: { path: string; message: string }[] }; setErrs((x.errors ?? []).map((i) => `${i.path.replace('row.', '')} · ${i.message}`)); toast(errorText(t, e), 'danger'); }
                  }} data-weld-import-go><ClipboardPaste className="size-3.5" />{fill(PW.importN, { n: fmt.num(rows.length) })}</Button></div>
                  {errs.length > 0 && <ul className="text-xs text-danger" role="alert" data-weld-errors>{errs.slice(0, 30).map((e) => <li key={e} dir="ltr">{e}</li>)}</ul>}
                </div>
              </Panel>}
              {c.revisions[0] && <p className="mt-3 text-sm" data-weld-diff>{fill(W.revisionN, { n: fmt.num(c.revisions[0].revision) })}{c.revisions[0].docRef ? <> · <bdi dir="ltr">{c.revisions[0].docRef}</bdi></> : null} · {fill(W.diffSummary, { a: fmt.num(c.revisions[0].diff?.added.length ?? 0), r: fmt.num(c.revisions[0].diff?.removed.length ?? 0), c: fmt.num(c.revisions[0].diff?.changed.length ?? 0) })}</p>}
              <NdtPanel projectId={projectId} workItemId={w} welds={c.items} />
              <PacksPanel projectId={projectId} workItemId={w} lines={[...new Set(c.items.filter((x) => x.active).map((x) => x.line))]} />
              <FlangesPanel projectId={projectId} />
              <BondedPanel projectId={projectId} />
              <MaterialTracePanel projectId={projectId} />
              <Panel flush title={fill(PW.weldsN, { n: fmt.num(c.items.filter((x) => x.active).length) })} className="mt-3">
                {c.items.length === 0 ? <EmptyState icon={<Flame className="size-5" />} title={PW.noWelds} /> : (
                  <div className="overflow-x-auto"><table className="w-full min-w-[46rem] text-sm" data-welds>
                    <thead className="text-2xs text-fg-2"><tr className="[&>th]:px-3 [&>th]:py-2 [&>th]:text-start [&>th]:font-medium"><th>{W.tag}</th><th>{PW.line}</th><th>{PW.type}</th><th className="!text-end">{PW.size}</th><th>{PW.material}</th><th>{W.state}</th><th>{PW.welders}</th><th /></tr></thead>
                    <tbody>{c.items.map((x) => (
                      <tr key={x.id} className={cn('border-t border-line [&>td]:px-3 [&>td]:py-2', !x.active && 'text-fg-3 line-through')} data-weld={x.tag}>
                        <td className="num font-medium" dir="ltr">{x.tag}</td><td dir="ltr">{x.line}</td><td dir="ltr">{x.type}</td><td className="num text-end">{fmt.qty(x.size)}″</td><td dir="ltr">{x.material}</td>
                        <td><span className="flex items-center gap-1">{x.red && <span data-weld-red><Badge tone="danger"><AlertTriangle className="size-3" />{PW.redWeld}</Badge></span>}<span data-weld-state={x.state}>{(PW.states as Record<string, string>)[x.state] ?? x.state}</span>{x.weldedOn ? <span className="text-2xs text-fg-2"> · {fmt.date(x.weldedOn)}</span> : null}</span></td>
                        <td dir="ltr" className="text-xs" data-weld-welders={x.tag}>{x.welders.map((v) => `${v.stamp} (${v.process})${v.lot ? ` · ${v.lot}` : ''}${typeof v.arcEnergy === 'number' ? ` · ${fmt.qty(v.arcEnergy)} kJ/mm` : ''}`).join(', ') || '—'}</td>
                        <td>{c.can.report && x.active && x.state === 'planned' && <Button size="sm" variant="ghost" onClick={() => setRecording(x)} data-record={x.tag}><Flame className="size-3" />{PW.record}</Button>}
                          {(() => { const need = x.pwhtNeed ?? (x.pwht ? 'required' : 'not-required'); return <span data-pwht-need={x.tag} data-need={need}>
                            {need === 'required' && (x.pwhtOn ? <span className="text-2xs text-fg-2" data-pwht-done={x.tag}>{fill(PW.pwhtDone, { d: fmt.date(x.pwhtOn) })}</span> : c.can.report && x.state === 'welded' && <Button size="sm" variant="ghost" onClick={() => setPwht(x)} data-pwht={x.tag}>{PW.pwht}</Button>)}
                            {need === 'unknown' && <><Badge tone="warning">{PW.pwhtUndecided}</Badge>{c.can.plan && <Button size="sm" variant="ghost" onClick={() => setDeciding(x)} data-pwht-decide={x.tag}>{PW.pwhtDecide}</Button>}</>}
                            {x.pwhtDecision === 'exempt' && <span className="text-2xs text-fg-2" title={x.pwhtDecisionNote ?? undefined}>{PW.pwhtExempt}</span>}
                          </span>; })()}
                          {/* AUD-RD #20: the two pieces the weld joins (their heat and quality come from inventory) */}
                          <span className="ms-1 inline-flex items-center gap-1" data-weld-ends={x.tag}>
                            {(x.ends ?? []).filter(Boolean).map((e) => <span key={e!.serial} className={cn('text-2xs', e!.quality === 'released' && e!.certified ? 'text-fg-2' : 'text-warning')} dir="ltr" data-end={e!.serial} data-end-quality={e!.quality}>{e!.serial}</span>)}
                            {c.can.report && x.active && <Button size="sm" variant="ghost" onClick={() => setEnding(x)} data-ends={x.tag}><Link2 className="size-3" />{PW.mt.ends}</Button>}
                          </span></td>
                      </tr>))}</tbody>
                  </table></div>)}
              </Panel>
            </>)}</Loaded>
          </>}
          {recording && <RecordDialog weld={recording} s={s} onClose={() => setRecording(null)} />}
          {pwht && <PwhtDialog weld={pwht} onClose={() => setPwht(null)} />}
          {deciding && <PwhtDecideDialog weld={deciding} onClose={() => setDeciding(null)} />}
          {ending && <EndsDialog weld={ending} onClose={() => setEnding(null)} />}
        </>)}</Loaded>
      </section>
    </Shell>
  );
}

/* the classes of the project's lines (project data with its source) and the lines pasted with their class */
function ClassesPanel({ projectId, s }: { projectId: string; s: Setup }) {
  const { t, fmt } = useT();
  const PW = t.wf.piping;
  const toast = useToast();
  const [code, setCode] = useState(''); const [procs, setProcs] = useState(''); const [mat, setMat] = useState(''); const [ndt, setNdt] = useState(''); const [bar, setBar] = useState(''); const [src, setSrc] = useState(''); const [pmm, setPmm] = useState(''); const [hmax, setHmax] = useState(''); const [hsc, setHsc] = useState('');
  const [lines, setLines] = useState('');
  const parsed = useMemo(() => parseLines(lines), [lines]);
  const act = async (f: () => Promise<unknown>, ok: string, done: () => void) => { try { await f(); toast(ok); done(); invalidate('workfronts'); } catch (e) { toast(errorText(t, e), 'danger'); } };
  return (
    <Panel title={PW.classes} className="mt-4">
      <div className="grid gap-3" data-classes>
        {s.classes.length === 0 ? <p className="text-sm text-fg-2">{PW.noClasses}</p> : <ul className="grid gap-1 text-sm">{s.classes.map((c) => <li key={c.id} data-class={c.code}><bdi dir="ltr" className="font-medium">{c.code}</bdi> · <bdi dir="ltr">{c.processes.join(' + ')}</bdi> · <bdi dir="ltr">{c.material}</bdi>{c.ndtBw !== null ? ` · ${fill(PW.ndtIs, { p: fmt.qty(c.ndtBw), m: c.ndtMethod ?? '' })}` : ''}{c.testBar !== null ? ` · ${fill(PW.testIs, { b: fmt.qty(c.testBar) })}` : ''}{c.pwhtMm ? ` · ${fill(PW.pwhtFromIs, { m: fmt.qty(c.pwhtMm) })}` : ''}{c.hardnessMax ? ` · ${fill(PW.hardnessIs, { m: fmt.qty(c.hardnessMax), s: c.hardnessScale ?? '' })}` : ''}{c.source ? <span className="text-fg-2"> · <bdi>{c.source}</bdi></span> : null} · {fill(PW.linesN, { n: fmt.num(s.lines.filter((l) => l.classCode === c.code).length) })}</li>)}</ul>}
        {s.can.plan && <>
          <div className="grid items-end gap-2 sm:grid-cols-5">
            <TextField label={PW.classCode} value={code} onChange={setCode} dir="ltr" maxLength={20} />
            <TextField label={PW.processes} value={procs} onChange={setProcs} dir="ltr" maxLength={40} />
            <TextField label={PW.material} value={mat} onChange={setMat} dir="ltr" maxLength={20} />
            <TextField label={PW.ndtShare} value={ndt} onChange={setNdt} inputMode="numeric" dir="ltr" />
            <TextField label={PW.testBar} value={bar} onChange={setBar} inputMode="numeric" dir="ltr" />
            <TextField label={PW.pwhtFromMm} value={pmm} onChange={setPmm} inputMode="numeric" dir="ltr" />
            <TextField label={PW.hardnessMax} value={hmax} onChange={setHmax} inputMode="numeric" dir="ltr" />
            <TextField label={PW.hardnessScale} value={hsc} onChange={setHsc} dir="ltr" maxLength={6} />
            <TextField label={t.wf.limitSource} value={src} onChange={setSrc} maxLength={200} />
            <Button size="sm" disabled={!code.trim() || !procs.trim() || !mat.trim()} onClick={() => act(() => api('PUT', `/site/projects/${projectId}/piping/classes`, { body: { code: code.trim(), processes: procs.split(/[\s,+]+/).filter(Boolean), material: mat.trim(), ndtBw: ndt.trim() ? Number(faDigits(ndt)) : null, ndtMethod: 'RT', testBar: bar.trim() ? Number(faDigits(bar)) : null, pwhtMm: pmm.trim() ? Number(faDigits(pmm)) : null, hardnessMax: hmax.trim() ? Number(faDigits(hmax)) : null, hardnessScale: hsc.trim() || null, source: src.trim() || null } }), PW.classSaved, () => { setCode(''); setProcs(''); setMat(''); setNdt(''); setBar(''); setSrc(''); setPmm(''); setHmax(''); setHsc(''); })} data-save-class><Plus className="size-3.5" />{PW.saveClass}</Button>
          </div>
          <div className="grid gap-2">
            <textarea className="min-h-16 w-full rounded-lg border border-line-input bg-surface p-2 font-mono text-xs" dir="ltr" value={lines} onChange={(e) => setLines(e.target.value)} aria-label={PW.pasteLines} placeholder="A1-1001, A1" data-lines-paste />
            <div><Button size="sm" variant="secondary" disabled={!parsed.length} onClick={() => act(() => api('PUT', `/site/projects/${projectId}/piping/lines`, { body: { rows: parsed } }), fill(PW.linesSaved, { n: fmt.num(parsed.length) }), () => setLines(''))} data-save-lines>{fill(PW.saveLinesN, { n: fmt.num(parsed.length) })}</Button></div>
          </div>
        </>}
      </div>
    </Panel>
  );
}

/* the welders and their qualifications, with each qualification's standing today (continuity included) */
function WeldersPanel({ projectId, s }: { projectId: string; s: Setup }) {
  const { t, fmt } = useT();
  const PW = t.wf.piping;
  const toast = useToast();
  const [stamp, setStamp] = useState(''); const [name, setName] = useState('');
  const [qualFor, setQualFor] = useState<Welder | null>(null);
  return (
    <Panel title={PW.welderList} className="mt-4">
      <div className="grid gap-2" data-welders>
        {s.welders.length === 0 && <p className="text-sm text-fg-2">{PW.noWelders}</p>}
        {s.welders.map((w) => (
          <div key={w.id} className="flex flex-wrap items-center gap-2 border-b border-line pb-2 text-sm" data-welder={w.stamp}>
            <bdi dir="ltr" className="font-medium">{w.stamp}</bdi><span>{w.name}</span>{!w.active && <Badge tone="neutral">{PW.inactive}</Badge>}
            {w.quals.map((q) => <span key={q.id} data-qual={`${w.stamp}:${q.process}:${q.material}`} data-qual-today={q.today ?? 'ok'}><Badge tone={q.today ? 'danger' : 'success'}><bdi dir="ltr">{q.process} {q.material} {fmt.qty(q.sizeMin)}–{fmt.qty(q.sizeMax)}″</bdi>{q.today ? ` · ${(PW.qualIssues as Record<string, string>)[q.today] ?? q.today}` : ''}</Badge></span>)}
            {Object.entries(w.lastWeld).map(([p, d]) => <span key={p} className="text-2xs text-fg-2">{fill(PW.lastWeld, { p, d: fmt.date(d) })}</span>)}
            {s.can.plan && <Button size="sm" variant="ghost" onClick={() => setQualFor(w)} data-add-qual={w.stamp}><UserCheck className="size-3" />{PW.addQual}</Button>}
          </div>))}
        {s.can.plan && <div className="grid items-end gap-2 sm:grid-cols-3">
          <TextField label={PW.stamp} value={stamp} onChange={setStamp} dir="ltr" maxLength={20} />
          <TextField label={PW.welderName} value={name} onChange={setName} maxLength={120} />
          <Button size="sm" variant="secondary" disabled={!stamp.trim() || name.trim().length < 2} onClick={async () => {
            try { await api('PUT', `/site/projects/${projectId}/welders`, { body: { stamp: stamp.trim(), name: name.trim() } }); toast(PW.welderSaved); setStamp(''); setName(''); invalidate('workfronts'); } catch (e) { toast(errorText(t, e), 'danger'); }
          }} data-save-welder><Plus className="size-3.5" />{PW.addWelder}</Button>
        </div>}
      </div>
      {qualFor && <QualDialog welder={qualFor} onClose={() => setQualFor(null)} />}
    </Panel>
  );
}

function QualDialog({ welder, onClose }: { welder: Welder; onClose: () => void }) {
  const { t } = useT();
  const PW = t.wf.piping;
  const toast = useToast();
  const [proc, setProc] = useState(''); const [mat, setMat] = useState(''); const [min, setMin] = useState(''); const [max, setMax] = useState(''); const [on, setOn] = useState(''); const [cert, setCert] = useState('');
  const ok = !!proc.trim() && !!mat.trim() && min.trim() !== '' && max.trim() !== '' && /^\d{4}-\d{2}-\d{2}$/.test(on);
  return (
    <FormDialog open onOpenChange={(o) => { if (!o) onClose(); }} title={fill(PW.qualTitle, { s: welder.stamp })} description={PW.qualHelp} submitLabel={PW.addQual} canSubmit={ok}
      onSubmit={async () => { await api('POST', `/site/welders/${welder.id}/quals`, { body: { process: proc.trim(), material: mat.trim(), sizeMin: Number(faDigits(min)), sizeMax: Number(faDigits(max)), testedOn: on, certRef: cert.trim() || null } }); toast(PW.qualSaved); invalidate('workfronts'); }}>
      <div className="grid gap-2 sm:grid-cols-2">
        <TextField label={PW.process} value={proc} onChange={setProc} dir="ltr" maxLength={10} />
        <TextField label={PW.material} value={mat} onChange={setMat} dir="ltr" maxLength={20} />
        <TextField label={PW.sizeMin} value={min} onChange={setMin} inputMode="numeric" dir="ltr" />
        <TextField label={PW.sizeMax} value={max} onChange={setMax} inputMode="numeric" dir="ltr" />
        <TextField label={PW.testedOn} value={on} onChange={setOn} dir="ltr" placeholder="2026-12-01" />
        <TextField label={PW.certRef} value={cert} onChange={setCert} dir="ltr" maxLength={80} />
      </div>
    </FormDialog>
  );
}

/* which part of the work is the weld (its tick needs a recorded weld) and the continuity months */
function WeldSettings({ projectId, workItemId, c, comps }: { projectId: string; workItemId: string; c: Welds; comps: { id: string; code: string; name: string }[] }) {
  const { t } = useT();
  const PW = t.wf.piping;
  const toast = useToast();
  const [part, setPart] = useState(c.settings.weldComponentId ?? '');
  const [months, setMonths] = useState(String(c.settings.continuityMonths));
  const [tpart, setTpart] = useState(c.settings.testComponentId ?? '');
  if (!comps.length) return null;
  return (
    <div className="mt-3 grid items-end gap-2 sm:grid-cols-4" data-weld-settings>
      <SelectField label={PW.weldPart} value={part} onChange={setPart} options={[{ value: '', label: '—' }, ...comps.map((x) => ({ value: x.id, label: `${x.code} · ${x.name}` }))]} />
      <SelectField label={PW.testPart} value={tpart} onChange={setTpart} options={[{ value: '', label: '—' }, ...comps.map((x) => ({ value: x.id, label: `${x.code} · ${x.name}` }))]} />
      <TextField label={PW.continuity} value={months} onChange={setMonths} inputMode="numeric" dir="ltr" />
      <Button size="sm" variant="secondary" disabled={!(Number(faDigits(months)) >= 1)} onClick={async () => {
        try { await api('PUT', `/site/projects/${projectId}/welds/settings`, { body: { workItemId, weldComponentId: part || null, testComponentId: tpart || null, continuityMonths: Number(faDigits(months)) } }); toast(PW.settingsSaved); invalidate('workfronts'); } catch (e) { toast(errorText(t, e), 'danger'); }
      }} data-save-weld-settings>{t.wf.saveSettings}</Button>
    </div>
  );
}

/* §3: a weld recorded: the welder by stamp and the process (of the line's class); the server checks the qualification */
function RecordDialog({ weld, s, onClose }: { weld: Weld; s: Setup; onClose: () => void }) {
  const { t, fmt } = useT();
  const PW = t.wf.piping;
  const toast = useToast();
  const cls = s.classes.find((c) => c.code === s.lines.find((l) => l.line === weld.line)?.classCode);
  const [stamp, setStamp] = useState(s.welders.find((x) => x.active)?.stamp ?? '');
  const [proc, setProc] = useState(cls?.processes[0] ?? '');
  const [lot, setLot] = useState(''); const [volts, setVolts] = useState(''); const [amps, setAmps] = useState(''); const [mm, setMm] = useState(''); const [sec, setSec] = useState('');
  const read = [volts, amps, mm, sec].every((x) => x.trim() !== '') ? { volts: Number(faDigits(volts)), amps: Number(faDigits(amps)), lengthMm: Number(faDigits(mm)), seconds: Number(faDigits(sec)) } : null;
  const partial = !read && [volts, amps, mm, sec].some((x) => x.trim() !== '');
  return (
    <FormDialog open onOpenChange={(o) => { if (!o) onClose(); }} title={fill(PW.recordTitle, { t: weld.tag })} description={fill(PW.recordHelp, { s: fmt.qty(weld.size), m: weld.material, c: cls?.code ?? '—' })} submitLabel={PW.record} canSubmit={!!stamp && !!proc && !partial}
      onSubmit={async () => { const r = await api<{ on: string }>('POST', `/site/welds/${weld.id}/record`, { body: { welders: [{ stamp, process: proc, lot: lot.trim() || null, readings: read }] } }); toast(fill(PW.recorded, { t: weld.tag, d: fmt.date(r.on) }), 'success'); invalidate('workfronts'); }}>
      <div className="grid gap-2 sm:grid-cols-2">
        <SelectField label={PW.stamp} value={stamp} onChange={setStamp} options={s.welders.filter((x) => x.active).map((x) => ({ value: x.stamp, label: `${x.stamp} · ${x.name}` }))} />
        <SelectField label={PW.process} value={proc} onChange={setProc} options={(cls?.processes ?? []).map((p) => ({ value: p, label: p }))} />
      </div>
      <TextField label={PW.lot} value={lot} onChange={setLot} dir="ltr" maxLength={60} />
      <p className="text-2xs text-fg-2">{PW.readingsHelp}</p>
      <div className="grid gap-2 sm:grid-cols-4"><TextField label={PW.volts} value={volts} onChange={setVolts} inputMode="numeric" dir="ltr" /><TextField label={PW.amps} value={amps} onChange={setAmps} inputMode="numeric" dir="ltr" /><TextField label={PW.lengthMm} value={mm} onChange={setMm} inputMode="numeric" dir="ltr" /><TextField label={PW.seconds} value={sec} onChange={setSec} inputMode="numeric" dir="ltr" /></div>
    </FormDialog>
  );
}

interface NdtRec { id: string; tag: string; reason: string; for: string | null; result: string | null; reportRef: string | null; testedOn: string | null; replacedFrom: string | null; replaceReason: string | null }
interface Ndt { lots: { lot: string; cls: string; stamp: string; kind: string; pct: number; eligible: number; quota: number; records: NdtRec[]; cover?: { coverage: number | null; completion: number | null; firstAcceptance: number | null }; shortfall?: { for: string; missing: number }[] }[]; repair: { stamp: string; tested: number; rejected: number; rate: number; warn: boolean }[]; repairLimit: number; firstPassYield?: number | null; can: { plan: boolean; report: boolean } }
/* §4 (E19, E20): the welds chosen for examination in each lot (class, root welder, kind), their results; a reject calls
   its follow-up by itself; a repaired weld asks for its re-examination; a choice is replaced only with a reason */
function NdtPanel({ projectId, workItemId, welds }: { projectId: string; workItemId: string; welds: Weld[] }) {
  const { t, fmt } = useT();
  const PW = t.wf.piping;
  const toast = useToast();
  const r = useResource((signal) => api<Ndt>('GET', `/site/projects/${projectId}/ndt?workItemId=${workItemId}`, { signal }), [projectId, workItemId], ['workfronts']);
  const [dlg, setDlg] = useState<null | { kind: 'result' | 'sub'; rec: NdtRec; lot: string }>(null);
  const n = r.data;
  if (!n || (n.lots.length === 0 && !welds.some((w) => w.state !== 'planned'))) return null;
  const inRepair = welds.filter((w) => w.state === 'repair');
  const act = async (f: () => Promise<unknown>, ok: string) => { try { await f(); toast(ok); invalidate('workfronts'); } catch (e) { toast(errorText(t, e), 'danger'); } };
  return (
    <Panel title={PW.ndt} className="mt-4" actions={n.can.plan ? <Button size="sm" variant="secondary" onClick={() => act(async () => { const x = await api<{ added: unknown[] }>('POST', `/site/projects/${projectId}/ndt/select`, { body: { workItemId } }); return x; }, PW.selected)} data-ndt-select><ScanSearch className="size-3.5" />{PW.select}</Button> : undefined}>
      <div className="grid gap-3" data-ndt>
        <p className="text-2xs text-fg-2">{PW.ndtHelp}</p>
        {n.lots.map((l) => (
          <div key={l.lot} className="grid gap-1" data-lot={l.lot}>
            <p className="text-sm font-medium"><bdi dir="ltr">{l.cls} · {l.stamp} · {l.kind}</bdi> · {fill(PW.lotLine, { e: fmt.num(l.eligible), p: fmt.qty(l.pct), q: fmt.num(l.quota) })}</p>
            {l.cover && <p className="text-2xs text-fg-2" data-cover={`${l.cover.coverage ?? ''}|${l.cover.completion ?? ''}|${l.cover.firstAcceptance ?? ''}`}>{fill(PW.coverLine, { c: l.cover.coverage === null ? '—' : fmt.qty(l.cover.coverage), d: l.cover.completion === null ? '—' : fmt.qty(l.cover.completion), f: l.cover.firstAcceptance === null ? '—' : fmt.qty(l.cover.firstAcceptance) })}</p>}
            {(l.shortfall?.length ?? 0) > 0 && <p className="text-xs text-danger" role="alert" data-shortfall>{l.shortfall!.map((x) => fill(PW.shortfall, { t: x.for, n: fmt.num(x.missing) })).join('، ')}</p>}
            <div className="flex flex-wrap gap-1">{l.records.map((x) => (
              <span key={x.id} className="inline-flex items-center gap-1 rounded-md border border-line px-1.5 py-0.5 text-xs" data-ndt-rec={x.tag} data-ndt-reason={x.reason} data-ndt-result={x.result ?? 'open'}>
                <bdi dir="ltr">{x.tag}</bdi><span className="text-fg-2">{(PW.reasons as Record<string, string>)[x.reason] ?? x.reason}{x.reason === 'repair' && x.for ? ` ${x.for}` : ''}</span>
                {x.result ? <Badge tone={x.result === 'accept' ? 'success' : 'danger'}>{(PW.results as Record<string, string>)[x.result]}</Badge> : <>
                  {n.can.report && <Button size="sm" variant="ghost" onClick={() => setDlg({ kind: 'result', rec: x, lot: l.lot })} data-ndt-result-go={x.tag}>{PW.result}</Button>}
                  {n.can.plan && x.reason === 'random' && <Button size="sm" variant="ghost" onClick={() => setDlg({ kind: 'sub', rec: x, lot: l.lot })} data-ndt-sub={x.tag}>{PW.substitute}</Button>}
                </>}
                {x.replacedFrom && <span className="text-2xs text-fg-2" title={x.replaceReason ?? ''}>{fill(PW.replaced, { t: x.replacedFrom })}</span>}
              </span>))}</div>
          </div>))}
        {inRepair.length > 0 && <div className="flex flex-wrap items-center gap-1 text-xs" data-in-repair><Wrench className="size-3.5" />{PW.inRepair}: {inRepair.map((w) => <Button key={w.id} size="sm" variant="ghost" onClick={() => act(() => api('POST', `/site/welds/${w.id}/repaired`), PW.repairAsked)} data-repaired={w.tag}><bdi dir="ltr">{w.tag}</bdi> · {PW.repaired}</Button>)}</div>}
        {typeof n.firstPassYield === 'number' && <p className="text-xs" data-fpy={n.firstPassYield}>{fill(PW.fpy, { p: fmt.qty(n.firstPassYield) })}</p>}
        {n.repair.length > 0 && <ul className="text-xs" data-repair-rate>{n.repair.map((x) => <li key={x.stamp} className={x.warn ? 'text-danger' : 'text-fg-2'} data-rate={x.stamp} data-warn={x.warn ? '1' : '0'}><bdi dir="ltr">{x.stamp}</bdi>: {fill(PW.rateLine, { r: fmt.num(x.rejected), t: fmt.num(x.tested), p: fmt.qty(x.rate) })}{x.warn ? ` · ${fill(PW.rateWarn, { l: fmt.qty(n.repairLimit) })}` : ''}</li>)}</ul>}
      </div>
      {dlg?.kind === 'result' && <ResultDialog rec={dlg.rec} onClose={() => setDlg(null)} />}
      {dlg?.kind === 'sub' && <SubDialog rec={dlg.rec} options={welds.filter((w) => w.state !== 'planned' && !n.lots.find((l) => l.lot === dlg.lot)!.records.some((x) => x.tag === w.tag)).map((w) => w.tag)} onClose={() => setDlg(null)} />}
    </Panel>
  );
}
function ResultDialog({ rec, onClose }: { rec: NdtRec; onClose: () => void }) {
  const { t, fmt } = useT();
  const PW = t.wf.piping;
  const toast = useToast();
  const [res, setRes] = useState<'accept' | 'reject'>('accept'); const [ref, setRef] = useState('');
  return (
    <FormDialog open onOpenChange={(o) => { if (!o) onClose(); }} title={fill(PW.resultTitle, { t: rec.tag })} description={PW.resultHelp} submitLabel={PW.result} canSubmit={ref.trim().length >= 2}
      onSubmit={async () => { const r = await api<{ result: string; added: unknown[] }>('POST', `/site/ndt/${rec.id}/result`, { body: { result: res, reportRef: ref.trim() } }); toast(res === 'accept' ? PW.accepted : fill(PW.rejected, { n: fmt.num(r.added.length) }), res === 'accept' ? 'success' : 'danger'); invalidate('workfronts'); }}>
      <SelectField label={PW.result} value={res} onChange={(v) => setRes(v as 'accept' | 'reject')} options={[{ value: 'accept', label: PW.results.accept }, { value: 'reject', label: PW.results.reject }]} />
      <TextField label={PW.reportRef} value={ref} onChange={setRef} dir="ltr" maxLength={80} />
    </FormDialog>
  );
}
function SubDialog({ rec, options, onClose }: { rec: NdtRec; options: string[]; onClose: () => void }) {
  const { t } = useT();
  const PW = t.wf.piping;
  const toast = useToast();
  const [tag, setTag] = useState(options[0] ?? ''); const [why, setWhy] = useState('');
  return (
    <FormDialog open onOpenChange={(o) => { if (!o) onClose(); }} title={fill(PW.subTitle, { t: rec.tag })} description={PW.subHelp} submitLabel={PW.substitute} canSubmit={!!tag && why.trim().length >= 10}
      onSubmit={async () => { await api('POST', `/site/ndt/${rec.id}/substitute`, { body: { tag, reason: why.trim() } }); toast(PW.substituted); invalidate('workfronts'); }}>
      <SelectField label={t.wf.tag} value={tag} onChange={setTag} options={options.map((x) => ({ value: x, label: x }))} />
      <TextField label={PW.subWhy} value={why} onChange={setWhy} maxLength={300} />
    </FormDialog>
  );
}

interface Pack { id: string; code: string; lines: string[]; state: string; welds: number; ready: boolean; gaps: { tag: string; gap: string; detail?: string }[]; testBar: number | null; holdMin: number | null; test: { bar: number; minutes: number; on: string | null } | null; attempts?: { seq: number; bar: number; minutes: number; passed: boolean; on: string | null }[]; items?: { id: string; ref: string; kind: string; reinstatedOn: string | null; verifiedOn: string | null }[]; release?: { issue: string | null; open: string[]; verified: number; total: number }; jointsOpen?: string[] }
/* §5 (E21, E22): the pressure test packs: lines of one test pressure; ready only when every weld is complete; the test
   at least the class's pressure, held its minutes */
function PacksPanel({ projectId, workItemId, lines }: { projectId: string; workItemId: string; lines: string[] }) {
  const { t, fmt } = useT();
  const PW = t.wf.piping;
  const toast = useToast();
  const r = useResource((signal) => api<{ items: Pack[]; can: { plan: boolean; report: boolean } }>('GET', `/site/projects/${projectId}/test-packs?workItemId=${workItemId}`, { signal }), [projectId, workItemId], ['workfronts']);
  const [code, setCode] = useState(''); const [ls, setLs] = useState('');
  const [testing, setTesting] = useState<Pack | null>(null);
  const d = r.data;
  if (!d || (!d.items.length && !d.can.plan) || !lines.length) return null;
  return (
    <Panel title={PW.packs} className="mt-4">
      <div className="grid gap-2" data-packs>
        {d.items.map((p) => (
          <div key={p.id} className="grid gap-1 border-b border-line pb-2 text-sm" data-pack={p.code} data-pack-ready={p.ready ? '1' : '0'} data-pack-state={p.state}>
            <p className="flex flex-wrap items-center gap-2"><bdi dir="ltr" className="font-medium">{p.code}</bdi><bdi dir="ltr" className="text-xs">{p.lines.join(', ')}</bdi><span className="text-xs text-fg-2">{fill(PW.packLine, { n: fmt.num(p.welds), b: p.testBar === null ? '—' : fmt.qty(p.testBar) })}</span>
              {p.state === 'released' ? <span data-pack-released><Badge tone="success">{PW.packReleased}</Badge></span> : p.state === 'passed' ? <Badge tone="success">{fill(PW.packPassed, { b: fmt.qty(p.test?.bar ?? 0), d: p.test?.on ? fmt.date(p.test.on) : '—' })}</Badge> : p.ready ? <Badge tone="success">{PW.packReady}</Badge> : <Badge tone="danger">{fill(PW.packGaps, { n: fmt.num(p.gaps.length) })}</Badge>}
              {p.state === 'failed' && <Badge tone="danger">{PW.packFailed}</Badge>}
              {d.can.report && p.state !== 'passed' && p.state !== 'released' && <Button size="sm" variant="ghost" onClick={() => setTesting(p)} data-pack-test={p.code}>{PW.packTest}</Button>}</p>
            {(p.attempts?.length ?? 0) > 0 && <p className="text-2xs text-fg-2" data-attempts={p.attempts!.map((a) => (a.passed ? 'P' : 'F')).join('')}>{p.attempts!.map((a) => fill(PW.attemptLine, { n: fmt.num(a.seq), b: fmt.qty(a.bar), m: fmt.num(a.minutes), r: a.passed ? PW.results.accept : PW.results.reject })).join(' · ')}</p>}
            {(p.state === 'passed' || p.state === 'released' || (p.items?.length ?? 0) > 0) && <ReinstatePanel pack={p} canPlan={d.can.plan} canReport={d.can.report} />}
            {!p.ready && p.state !== 'passed' && p.state !== 'released' && p.gaps.length > 0 && <ul className="text-2xs text-danger" data-pack-gaps>{p.gaps.slice(0, 12).map((g) => <li key={`${g.tag}-${g.gap}`}><bdi dir="ltr">{g.tag}</bdi>: {(PW.gaps as Record<string, string>)[g.gap] ?? g.gap}{g.detail ? ` (${g.detail})` : ''}</li>)}{p.gaps.length > 12 ? <li>…</li> : null}</ul>}
          </div>))}
        {d.can.plan && <div className="grid items-end gap-2 sm:grid-cols-3">
          <TextField label={PW.packCode} value={code} onChange={setCode} dir="ltr" maxLength={40} />
          <TextField label={PW.packLines} value={ls} onChange={setLs} dir="ltr" placeholder={lines.slice(0, 2).join(', ')} />
          <Button size="sm" variant="secondary" disabled={!code.trim() || !ls.trim()} onClick={async () => {
            try { await api('PUT', `/site/projects/${projectId}/test-packs`, { body: { workItemId, code: code.trim(), lines: ls.split(/[\s,;]+/).filter(Boolean) } }); toast(PW.packSaved); setCode(''); setLs(''); invalidate('workfronts'); } catch (e) { toast(errorText(t, e), 'danger'); }
          }} data-save-pack><Plus className="size-3.5" />{PW.savePack}</Button>
        </div>}
      </div>
      {testing && <PackTestDialog pack={testing} onClose={() => setTesting(null)} />}
    </Panel>
  );
}
function PackTestDialog({ pack, onClose }: { pack: Pack; onClose: () => void }) {
  const { t, fmt } = useT();
  const PW = t.wf.piping;
  const toast = useToast();
  const [bar, setBar] = useState(pack.testBar ? String(pack.testBar) : ''); const [min, setMin] = useState(pack.holdMin ? String(pack.holdMin) : ''); const [gauge, setGauge] = useState(''); const [cal, setCal] = useState(''); const [ok, setOk] = useState('pass');
  return (
    <FormDialog open onOpenChange={(o) => { if (!o) onClose(); }} title={fill(PW.packTestTitle, { c: pack.code })} description={fill(PW.packTestHelp, { b: pack.testBar === null ? '—' : fmt.qty(pack.testBar), m: pack.holdMin === null ? '—' : fmt.num(pack.holdMin) })} submitLabel={PW.packTest}
      canSubmit={Number(faDigits(bar)) > 0 && Number(faDigits(min)) >= 1 && gauge.trim().length >= 2 && cal.trim().length >= 2}
      onSubmit={async () => { const r = await api<{ state: string }>('POST', `/site/test-packs/${pack.id}/test`, { body: { bar: Number(faDigits(bar)), minutes: Number(faDigits(min)), gaugeRef: gauge.trim(), calibRef: cal.trim(), passed: ok === 'pass' } }); toast(r.state === 'passed' ? PW.packPassedToast : PW.packFailed, r.state === 'passed' ? 'success' : 'danger'); invalidate('workfronts'); }}>
      <div className="grid gap-2 sm:grid-cols-2">
        <TextField label={PW.testBar} value={bar} onChange={setBar} inputMode="numeric" dir="ltr" />
        <TextField label={PW.holdMinutes} value={min} onChange={setMin} inputMode="numeric" dir="ltr" />
        <TextField label={PW.gauge} value={gauge} onChange={setGauge} dir="ltr" maxLength={80} />
        <TextField label={PW.calibration} value={cal} onChange={setCal} dir="ltr" maxLength={80} />
      </div>
      <SelectField label={PW.result} value={ok} onChange={setOk} options={[{ value: 'pass', label: PW.results.accept }, { value: 'fail', label: PW.results.reject }]} />
    </FormDialog>
  );
}
/* AUD-RD #29: the approved heat-treatment procedures (numbers with their source; a change is a new revision) */
interface PwhtProc { id: string; code: string; revision: number; low: number; high: number; holdMin: number; maxGapMin: number; uncertainty: number; channels: string[]; source: string }
interface PwhtResult { verdict: string; longestMin: number; maxSpread: number | null; missing: { t: number; channel: string }[]; gaps: [number, number][]; excursions: { t: number; channel: string; c: number }[]; guarded: { t: number; channel: string; c: number }[]; extra: string[] }
interface PwhtCycle { id: string; seq: number; procedure: PwhtProc | null; method: string; chartRef: string; hash: string | null; verdict: string; result: PwhtResult | null; recordedOn: string; mine: boolean; review: string | null; reviewedOn: string | null; note: string | null; hardness?: { readings: number[]; max: number | null; scale: string | null; verdict: string } | null }
interface PwhtView { tag: string; need?: string; hardnessMax?: number | null; hardnessScale?: string | null; treatedOn: string | null; can: { report: boolean }; procedures: PwhtProc[]; cycles: PwhtCycle[] }
function PwhtProceduresPanel({ projectId, canPlan }: { projectId: string; canPlan: boolean }) {
  const { t, fmt } = useT();
  const PW = t.wf.piping;
  const toast = useToast();
  const list = useResource((signal) => api<PwhtProc[]>('GET', `/site/projects/${projectId}/pwht-procedures`, { signal }), [projectId], ['workfronts']);
  const [code, setCode] = useState(''); const [low, setLow] = useState(''); const [high, setHigh] = useState(''); const [hold, setHold] = useState(''); const [gap, setGap] = useState(''); const [u, setU] = useState(''); const [ch, setCh] = useState(''); const [src, setSrc] = useState('');
  const num = (x: string) => Number(faDigits(x));
  const ok = code.trim() && low.trim() && high.trim() && hold.trim() && gap.trim() && ch.trim() && src.trim().length >= 2;
  return (
    <Panel title={PW.pwhtProcs} className="mt-4">
      <div className="grid gap-3" data-pwht-procs>
        <p className="text-xs text-fg-2">{PW.pwhtProcsHelp}</p>
        {(list.data ?? []).length === 0 ? <p className="text-sm text-fg-2">{PW.pwhtNoProcs}</p> : <ul className="grid gap-1 text-sm">{(list.data ?? []).map((x) => <li key={x.id} data-pwht-proc={x.code}><bdi dir="ltr" className="font-medium">{x.code}</bdi> · {fill(PW.pwhtProcLine, { r: fmt.num(x.revision), l: fmt.qty(x.low), h: fmt.qty(x.high), m: fmt.num(x.holdMin), g: fmt.qty(x.maxGapMin), u: fmt.qty(x.uncertainty), c: x.channels.join(' ') })} · <span className="text-fg-2"><bdi>{x.source}</bdi></span></li>)}</ul>}
        {canPlan && <div className="grid items-end gap-2 sm:grid-cols-4">
          <TextField label={PW.pwhtProcCode} value={code} onChange={setCode} dir="ltr" maxLength={40} />
          <TextField label={PW.pwhtLow} value={low} onChange={setLow} inputMode="numeric" dir="ltr" />
          <TextField label={PW.pwhtHigh} value={high} onChange={setHigh} inputMode="numeric" dir="ltr" />
          <TextField label={PW.pwhtHoldMin} value={hold} onChange={setHold} inputMode="numeric" dir="ltr" />
          <TextField label={PW.pwhtGap} value={gap} onChange={setGap} inputMode="numeric" dir="ltr" />
          <TextField label={PW.pwhtU} value={u} onChange={setU} inputMode="numeric" dir="ltr" />
          <TextField label={PW.pwhtChannels} value={ch} onChange={setCh} dir="ltr" maxLength={200} />
          <TextField label={t.wf.limitSource} value={src} onChange={setSrc} maxLength={200} />
          <div><Button size="sm" disabled={!ok} data-save-pwht-proc onClick={async () => {
            try { await api('PUT', `/site/projects/${projectId}/pwht-procedures`, { body: { code: code.trim(), low: num(low), high: num(high), holdMin: num(hold), maxGapMin: num(gap), uncertainty: u.trim() ? num(u) : 0, channels: ch.split(/[\s,]+/).filter(Boolean), source: src.trim() } }); toast(PW.pwhtProcSaved); setCode(''); setLow(''); setHigh(''); setHold(''); setGap(''); setU(''); setCh(''); setSrc(''); invalidate('workfronts'); } catch (e) { toast(errorText(t, e), 'danger'); }
          }}><Plus className="size-3.5" />{PW.pwhtSaveProc}</Button></div>
        </div>}
      </div>
    </Panel>
  );
}
/* AUD-RD #29 (D3): the engineer's decision on a weld whose need is unknown (its thickness under the class threshold is
   not known), or a change of it before treatment, with its reason */
function PwhtDecideDialog({ weld, onClose }: { weld: Weld; onClose: () => void }) {
  const { t } = useT();
  const PW = t.wf.piping;
  const toast = useToast();
  const [d, setD] = useState('required'); const [note, setNote] = useState('');
  return (
    <FormDialog open onOpenChange={(o) => { if (!o) onClose(); }} title={fill(PW.pwhtDecideTitle, { t: weld.tag })} description={PW.pwhtDecideHelp} submitLabel={PW.pwhtDecide} canSubmit={note.trim().length >= 3}
      onSubmit={async () => { await api('POST', `/site/welds/${weld.id}/pwht-decision`, { body: { decision: d, note: note.trim() } }); toast(PW.pwhtDecided, 'success'); invalidate('workfronts'); }}>
      <SelectField label={PW.pwhtDecision} value={d} onChange={setD} options={[{ value: 'required', label: PW.pwhtDecisions.required }, { value: 'exempt', label: PW.pwhtDecisions.exempt }]} />
      <TextField label={PW.pwhtDecisionWhy} value={note} onChange={setNote} maxLength={300} />
    </FormDialog>
  );
}
function PwhtDialog({ weld, onClose }: { weld: Weld; onClose: () => void }) {
  const { t, fmt } = useT();
  const PW = t.wf.piping;
  const toast = useToast();
  const v = useResource((signal) => api<PwhtView>('GET', `/site/welds/${weld.id}/pwht`, { signal }), [weld.id], ['workfronts']);
  const [proc, setProc] = useState(''); const [method, setMethod] = useState('resistance'); const [chart, setChart] = useState(''); const [unit, setUnit] = useState('C'); const [trace, setTrace] = useState('');
  const [note, setNote] = useState(''); const [hard, setHard] = useState('');
  const d = v.data;
  const hardVals = hard.split(/[\s,،]+/).map((x) => Number(faDigits(x))).filter((x) => Number.isFinite(x) && x > 0);
  const open = d?.cycles.find((c) => !c.review) ?? null;
  const procId = proc || d?.procedures[0]?.id || '';
  const canRecord = !!d && !open && !d.treatedOn && d.procedures.length > 0;
  const review = async (c: PwhtCycle, accept: boolean) => {
    try { await api('POST', `/site/pwht-cycles/${c.id}/review`, { body: { accept, note: note.trim() || null, hardness: hardVals.length ? hardVals : null } }); toast(accept ? PW.pwhtAccepted : PW.pwhtRejectedToast, accept ? "success" : undefined); setNote(''); setHard(''); invalidate('workfronts'); } catch (e) { toast(errorText(t, e), 'danger'); }
  };
  return (
    <FormDialog open wide onOpenChange={(o) => { if (!o) onClose(); }} title={fill(PW.pwhtTitle, { t: weld.tag })} submitLabel={PW.pwhtRecord} canSubmit={canRecord && chart.trim().length >= 2 && !!procId}
      onSubmit={async () => {
        const r = await api<{ verdict: string; same: boolean }>('POST', `/site/welds/${weld.id}/pwht`, { body: { procedureId: procId, method, chartRef: chart.trim(), unit, trace: trace.trim() || null } });
        toast(r.same ? PW.pwhtSame : fill(PW.pwhtRecorded, { v: (PW.pwhtVerdicts as Record<string, string>)[r.verdict] ?? r.verdict }), r.verdict === 'accepted' || r.verdict === "manual" ? "success" : undefined); invalidate('workfronts');
      }}>
      <Loaded r={v}>{(x) => <div className="grid gap-3" data-pwht-cycles>
        <p className="text-xs text-fg-2">{PW.pwhtHelp}</p>
        {x.cycles.map((c) => (
          <div key={c.id} className="grid gap-1 rounded-lg border border-line p-2 text-sm" data-pwht-cycle={c.seq} data-verdict={c.verdict} data-review={c.review ?? 'open'}>
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-medium">{fill(PW.pwhtCycleN, { n: fmt.num(c.seq) })}</span>
              <Badge tone={c.verdict === 'accepted' ? 'success' : c.verdict === 'manual' ? 'neutral' : 'danger'}>{(PW.pwhtVerdicts as Record<string, string>)[c.verdict] ?? c.verdict}</Badge>
              <span className="text-fg-2"><bdi dir="ltr">{c.procedure ? `${c.procedure.code} r${c.procedure.revision}` : ''}</bdi> · {(PW.pwhtMethods as Record<string, string>)[c.method] ?? c.method} · <bdi dir="ltr">{c.chartRef}</bdi> · {fmt.date(c.recordedOn)}</span>
              {c.review && <Badge tone={c.review === 'accepted' ? 'success' : 'danger'}>{c.review === 'accepted' ? PW.pwhtReviewAccepted : PW.pwhtReviewRejected}</Badge>}
            </div>
            {c.result && <div className="text-xs text-fg-2" data-pwht-result>
              {fill(PW.pwhtResultLine, { l: fmt.qty(c.result.longestMin), h: fmt.num(c.procedure?.holdMin ?? 0), s: c.result.maxSpread === null ? '—' : fmt.qty(c.result.maxSpread) })}
              {c.result.excursions.length > 0 && <div>{fill(PW.pwhtExcursions, { n: fmt.num(c.result.excursions.length), e: c.result.excursions.slice(0, 3).map((e) => `${e.channel}@${fmt.qty(e.t)}′ ${fmt.qty(e.c)}°`).join(', ') })}</div>}
              {c.result.missing.length > 0 && <div>{fill(PW.pwhtMissing, { n: fmt.num(c.result.missing.length), e: c.result.missing.slice(0, 3).map((e) => `${e.channel}@${fmt.qty(e.t)}′`).join(', ') })}</div>}
              {c.result.gaps.length > 0 && <div>{fill(PW.pwhtGaps, { n: fmt.num(c.result.gaps.length) })}</div>}
              {c.result.guarded.length > 0 && <div>{fill(PW.pwhtGuarded, { n: fmt.num(c.result.guarded.length) })}</div>}
              {c.result.extra.length > 0 && <div>{fill(PW.pwhtExtra, { c: c.result.extra.join(' ') })}</div>}
              {c.hash && <div><bdi dir="ltr" className="font-mono">#{c.hash.slice(0, 12)}</bdi></div>}
            </div>}
            {c.note && <div className="text-xs"><bdi>{c.note}</bdi></div>}
            {c.hardness && c.hardness.readings.length > 0 && <div className="text-xs" data-pwht-hardness={c.hardness.verdict}>{fill(PW.pwhtHardnessLine, { r: c.hardness.readings.map((h) => fmt.qty(h)).join(' '), m: c.hardness.max === null ? '—' : fmt.qty(c.hardness.max), s: c.hardness.scale ?? '' })}</div>}
            {!c.review && x.can.report && (c.mine ? <p className="text-xs text-fg-2">{PW.pwhtOther}</p> : <div className="flex flex-wrap items-end gap-2">
              <TextField label={PW.pwhtNote} value={note} onChange={setNote} maxLength={300} />
              {x.hardnessMax !== null && x.hardnessMax !== undefined && <TextField label={fill(PW.pwhtHardness, { m: fmt.qty(x.hardnessMax), s: x.hardnessScale ?? '' })} value={hard} onChange={setHard} dir="ltr" maxLength={200} />}
              <Button type="button" size="sm" disabled={!(c.verdict === 'accepted' || (c.verdict === 'manual' && note.trim())) || (x.hardnessMax !== null && x.hardnessMax !== undefined && !hardVals.length)} onClick={() => review(c, true)} data-pwht-accept={c.seq}>{PW.pwhtAccept}</Button>
              <Button type="button" size="sm" variant="secondary" disabled={!note.trim()} onClick={() => review(c, false)} data-pwht-reject={c.seq}>{PW.pwhtReject}</Button>
            </div>)}
          </div>
        ))}
        {x.treatedOn && <p className="text-sm" data-pwht-treated>{fill(PW.pwhtDone, { d: fmt.date(x.treatedOn) })}</p>}
        {!x.treatedOn && x.procedures.length === 0 && <p className="text-sm text-fg-2">{PW.pwhtNoProcs}</p>}
        {open && <p className="text-xs text-fg-2">{PW.pwhtOpen}</p>}
        {canRecord && x.can.report && <div className="grid gap-2">
          <div className="grid gap-2 sm:grid-cols-4">
            <SelectField label={PW.pwhtProc} value={procId} onChange={setProc} options={x.procedures.map((p) => ({ value: p.id, label: `${p.code} r${p.revision}` }))} />
            <SelectField label={PW.pwhtMethod} value={method} onChange={setMethod} options={['resistance', 'induction', 'furnace'].map((m) => ({ value: m, label: (PW.pwhtMethods as Record<string, string>)[m] ?? m }))} />
            <TextField label={PW.pwhtChart} value={chart} onChange={setChart} dir="ltr" maxLength={80} />
            <SelectField label={PW.pwhtUnit} value={unit} onChange={setUnit} options={[{ value: 'C', label: '°C' }, { value: 'F', label: '°F' }]} />
          </div>
          <textarea className="min-h-24 w-full rounded-lg border border-line-input bg-surface p-2 font-mono text-xs" dir="ltr" value={trace} onChange={(e) => setTrace(e.target.value)} aria-label={PW.pwhtTrace} placeholder="2026-12-16T08:00:00Z, TC1, 600" data-pwht-trace />
          <p className="text-xs text-fg-2">{PW.pwhtTraceHelp}</p>
        </div>}
      </div>}</Loaded>
    </FormDialog>
  );
}

/* AUD-RD #26: the flange joints of the lines, the engineer's bolting procedures, and each joint's assembly cycles with
   their bolt readings (append-only), submitted when complete and accepted by another person */
interface BoltProc { id: string; code: string; revision: number; quantity: string; unit: string; target: number; low: number; high: number; finalPass: number; source: string }
interface BoltEv { coverage: number; within: string[]; outside: string[]; missing: string[]; rows: { position: string; value: number | null; deviation: number | null; state: string }[]; complete: boolean }
interface FlgCycle { id: string; seq: number; config: string; procedure: BoltProc | null; gasketRef: string; boltLot: string; toolRef: string; calibRef: string; reason: string | null; state: string; startedOn: string; note: string | null; submittedByMe: boolean; readings: { id: string; position: string; pass: number; value: number; correctionOf: string | null }[]; evidence: BoltEv | null }
interface Joint { id: string; ref: string; line: string; drawing: string | null; size: number; rating: string; bolts: number; cycles: FlgCycle[] }
interface JointsView { procedures: BoltProc[]; can: { plan: boolean; report: boolean }; items: Joint[] }
function FlangesPanel({ projectId }: { projectId: string }) {
  const { t, fmt } = useT();
  const PW = t.wf.piping;
  const FL = PW.flg;
  const toast = useToast();
  const r = useResource((signal) => api<JointsView>('GET', `/site/projects/${projectId}/flange-joints`, { signal }), [projectId], ['workfronts']);
  const [code, setCode] = useState(''); const [qty, setQty] = useState('torque'); const [unit, setUnit] = useState('N·m'); const [target, setTarget] = useState(''); const [low, setLow] = useState(''); const [high, setHigh] = useState(''); const [fp, setFp] = useState('3'); const [src, setSrc] = useState('');
  const [rows, setRows] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const num = (x: string) => Number(faDigits(x));
  const parsed = useMemo(() => rows.split(/\r?\n/).map((l) => l.split(/[\t,;]/).map((x) => x.trim())).filter((f) => f.length >= 6 && f[0] && Number.isFinite(Number(f[3]))).map((f) => ({ ref: f[0]!, line: f[1]!, drawing: f[2] || null, size: Number(f[3]), rating: f[4]!, bolts: Number(f[5]) })), [rows]);
  const act = async (f: () => Promise<unknown>, ok: string, done?: () => void) => { try { await f(); toast(ok); done?.(); invalidate('workfronts'); } catch (e) { toast(errorText(t, e), 'danger'); } };
  return (
    <Panel title={FL.title} className="mt-4">
      <Loaded r={r}>{(v) => <div className="grid gap-3" data-flanges>
        <p className="text-xs text-fg-2">{FL.help}</p>
        <div className="grid gap-1 text-sm" data-bolting-procs>
          {v.procedures.length === 0 ? <p className="text-fg-2">{FL.noProcs}</p> : v.procedures.map((x) => <div key={x.id} data-bolting-proc={x.code}><bdi dir="ltr" className="font-medium">{x.code}</bdi> · {fill(FL.procLine, { r: fmt.num(x.revision), q: (FL.quantities as Record<string, string>)[x.quantity] ?? x.quantity, t: fmt.qty(x.target), l: fmt.qty(x.low), h: fmt.qty(x.high), u: x.unit, p: fmt.num(x.finalPass) })} · <span className="text-fg-2"><bdi>{x.source}</bdi></span></div>)}
        </div>
        {v.can.plan && <div className="grid items-end gap-2 sm:grid-cols-4">
          <TextField label={FL.procCode} value={code} onChange={setCode} dir="ltr" maxLength={40} />
          <SelectField label={FL.quantity} value={qty} onChange={setQty} options={['torque', 'tension', 'elongation'].map((q) => ({ value: q, label: (FL.quantities as Record<string, string>)[q] ?? q }))} />
          <TextField label={FL.unit} value={unit} onChange={setUnit} dir="ltr" maxLength={10} />
          <TextField label={FL.target} value={target} onChange={setTarget} inputMode="numeric" dir="ltr" />
          <TextField label={FL.low} value={low} onChange={setLow} inputMode="numeric" dir="ltr" />
          <TextField label={FL.high} value={high} onChange={setHigh} inputMode="numeric" dir="ltr" />
          <TextField label={FL.finalPass} value={fp} onChange={setFp} inputMode="numeric" dir="ltr" />
          <TextField label={t.wf.limitSource} value={src} onChange={setSrc} maxLength={200} />
          <div><Button size="sm" disabled={!code.trim() || !target.trim() || !low.trim() || !high.trim() || src.trim().length < 2} data-save-bolting onClick={() => act(() => api('PUT', `/site/projects/${projectId}/bolting-procedures`, { body: { code: code.trim(), quantity: qty, unit: unit.trim(), target: num(target), low: num(low), high: num(high), finalPass: num(fp) || 1, source: src.trim() } }), FL.procSaved, () => { setCode(''); setTarget(''); setLow(''); setHigh(''); setSrc(''); })}><Plus className="size-3.5" />{FL.saveProc}</Button></div>
        </div>}
        {v.can.plan && <div className="grid gap-2">
          <textarea className="min-h-16 w-full rounded-lg border border-line-input bg-surface p-2 font-mono text-xs" dir="ltr" value={rows} onChange={(e) => setRows(e.target.value)} aria-label={FL.pasteJoints} placeholder="J-101, A1-1003, ISO-1003-01, 6, 300, 12" data-joints-paste />
          <p className="text-xs text-fg-2">{FL.pasteHelp}</p>
          <div><Button size="sm" variant="secondary" disabled={!parsed.length} data-import-joints onClick={() => act(() => api('POST', `/site/projects/${projectId}/flange-joints/import`, { body: { rows: parsed } }), fill(FL.imported, { n: fmt.num(parsed.length) }), () => setRows(''))}><ClipboardPaste className="size-3.5" />{fill(FL.importN, { n: fmt.num(parsed.length) })}</Button></div>
        </div>}
        {v.items.length === 0 ? <p className="text-sm text-fg-2">{FL.noJoints}</p> : <ul className="grid gap-1 text-sm">{v.items.map((j) => {
          const last = j.cycles[j.cycles.length - 1];
          return <li key={j.id} className="flex flex-wrap items-center gap-2 border-b border-line pb-1" data-joint={j.ref} data-joint-state={last ? `${last.config}:${last.state}` : 'none'}>
            <bdi dir="ltr" className="font-medium">{j.ref}</bdi><span className="text-fg-2"><bdi dir="ltr">{j.line}</bdi> · {fmt.qty(j.size)}″ · <bdi dir="ltr">{j.rating}</bdi> · {fill(FL.boltsN, { n: fmt.num(j.bolts) })}</span>
            {last ? <Badge tone={last.state === 'accepted' ? 'success' : last.state === 'rejected' ? 'danger' : 'neutral'}>{fill(FL.cycleState, { n: fmt.num(last.seq), c: (FL.configs as Record<string, string>)[last.config] ?? last.config, s: (FL.states as Record<string, string>)[last.state] ?? last.state })}</Badge> : <Badge tone="neutral">{FL.notAssembled}</Badge>}
            <Button size="sm" variant="ghost" onClick={() => setOpen(j.id)} data-open-joint={j.ref}>{FL.open}</Button>
          </li>;
        })}</ul>}
        {open && v.items.find((j) => j.id === open) && <JointDialog joint={v.items.find((j) => j.id === open)!} procs={v.procedures} canReport={v.can.report} onClose={() => setOpen(null)} />}
      </div>}</Loaded>
    </Panel>
  );
}
function JointDialog({ joint, procs, canReport, onClose }: { joint: Joint; procs: BoltProc[]; canReport: boolean; onClose: () => void }) {
  const { t, fmt } = useT();
  const FL = t.wf.piping.flg;
  const toast = useToast();
  const last = joint.cycles[joint.cycles.length - 1];
  const live = last && (last.state === 'open' || last.state === 'submitted') ? last : null;
  const [proc, setProc] = useState(''); const [config, setConfig] = useState('final'); const [gasket, setGasket] = useState(''); const [lot, setLot] = useState(''); const [tool, setTool] = useState(''); const [calib, setCalib] = useState(''); const [reason, setReason] = useState('');
  const [vals, setVals] = useState<Record<string, string>>({}); const [note, setNote] = useState('');
  const procId = proc || procs[0]?.id || '';
  const run = async (f: () => Promise<unknown>, ok: string) => { try { await f(); toast(ok); invalidate('workfronts'); } catch (e) { toast(errorText(t, e), 'danger'); } };
  const ev = live?.evidence ?? null;
  const fp = live?.procedure?.finalPass ?? 1;
  const entered = Object.entries(vals).filter(([, x]) => x.trim() && Number.isFinite(Number(faDigits(x))));
  const reading = (pos: string) => { const rs = (live?.readings ?? []).filter((x) => x.position === pos && x.pass === fp); return rs[rs.length - 1] ?? null; };
  return (
    <FormDialog open wide onOpenChange={(o) => { if (!o) onClose(); }} title={fill(FL.dialogTitle, { j: joint.ref })} submitLabel={FL.start}
      canSubmit={!live && canReport && !!procId && !!gasket.trim() && !!lot.trim() && !!tool.trim() && !!calib.trim() && (last?.state !== 'accepted' || !!reason.trim())}
      onSubmit={async () => { await api('POST', `/site/flange-joints/${joint.id}/cycles`, { body: { procedureId: procId, config, gasketRef: gasket.trim(), boltLot: lot.trim(), toolRef: tool.trim(), calibRef: calib.trim(), reason: reason.trim() || null } }); toast(FL.started, 'success'); invalidate('workfronts'); }}>
      <div className="grid gap-3" data-joint-dialog>
        <p className="text-xs text-fg-2">{FL.dialogHelp}</p>
        {joint.cycles.map((c) => <div key={c.id} className="rounded-lg border border-line p-2 text-sm" data-flg-cycle={c.seq} data-flg-state={c.state}>
          <div className="flex flex-wrap items-center gap-2"><span className="font-medium">{fill(FL.cycleN, { n: fmt.num(c.seq) })}</span><Badge tone={c.state === 'accepted' ? 'success' : c.state === 'rejected' ? 'danger' : 'neutral'}>{(FL.states as Record<string, string>)[c.state] ?? c.state}</Badge>
            <span className="text-fg-2">{(FL.configs as Record<string, string>)[c.config] ?? c.config} · <bdi dir="ltr">{c.procedure ? `${c.procedure.code} r${c.procedure.revision}` : ''}</bdi> · {fill(FL.parts, { g: c.gasketRef, b: c.boltLot, t: c.toolRef, k: c.calibRef })} · {fmt.date(c.startedOn)}</span></div>
          {c.reason && <div className="text-xs">{fill(FL.reasonIs, { r: c.reason })}</div>}
          {c.evidence && <div className="text-xs text-fg-2" data-flg-evidence>{fill(FL.evidenceLine, { c: fmt.qty(c.evidence.coverage), w: fmt.num(c.evidence.within.length), o: fmt.num(c.evidence.outside.length), m: fmt.num(c.evidence.missing.length) })}{c.evidence.outside.length > 0 && ` · ${fill(FL.outsideAt, { p: c.evidence.outside.join(' ') })}`}{c.evidence.missing.length > 0 && ` · ${fill(FL.missingAt, { p: c.evidence.missing.join(' ') })}`}</div>}
          {c.note && <div className="text-xs"><bdi>{c.note}</bdi></div>}
        </div>)}
        {live && live.state === 'open' && canReport && ev && <div className="grid gap-2" data-bolt-entry>
          <p className="text-xs text-fg-2">{fill(FL.entryHelp, { p: fmt.num(fp), l: fmt.qty(live.procedure!.low), h: fmt.qty(live.procedure!.high), u: live.procedure!.unit })}</p>
          <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr className="text-start text-xs text-fg-2"><th className="p-1 text-start">{FL.position}</th><th className="p-1 text-start">{FL.reading}</th><th className="p-1 text-start">{FL.deviation}</th><th className="p-1 text-start">{FL.newValue}</th></tr></thead>
            <tbody>{ev.rows.map((x) => <tr key={x.position} className="border-t border-line" data-bolt={x.position} data-bolt-state={x.state}>
              <td className="p-1"><bdi dir="ltr">{x.position}</bdi></td>
              <td className="p-1">{x.value === null ? <span className="text-fg-2">{FL.missing}</span> : <span className={x.state === 'outside' ? 'text-danger' : undefined}>{fmt.qty(x.value)} {x.state === 'outside' ? `(${FL.outside})` : ''}</span>}</td>
              <td className="p-1"><bdi dir="ltr">{x.deviation === null ? '—' : `${x.deviation > 0 ? '+' : ''}${fmt.qty(x.deviation)}${(live.procedure?.target ?? 0) > 0 ? ' %' : ''}`}</bdi></td>
              <td className="p-1"><input className="w-24 rounded border border-line-input bg-surface px-1 py-0.5 text-sm" dir="ltr" inputMode="numeric" aria-label={fill(FL.valueFor, { p: x.position })} value={vals[x.position] ?? ''} onChange={(e) => setVals({ ...vals, [x.position]: e.target.value })} /></td>
            </tr>)}</tbody></table></div>
          <div className="flex flex-wrap gap-2">
            <Button type="button" size="sm" variant="secondary" disabled={!entered.length} data-save-readings onClick={() => run(() => api('POST', `/site/flange-cycles/${live.id}/readings`, { body: { readings: entered.map(([pos, x]) => ({ position: pos, pass: fp, value: Number(faDigits(x)), correctionOf: reading(pos)?.id ?? null })) } }).then(() => setVals({})), FL.readingsSaved)}>{fill(FL.saveReadingsN, { n: fmt.num(entered.length) })}</Button>
            <Button type="button" size="sm" disabled={!ev.complete} data-submit-cycle onClick={() => run(() => api('POST', `/site/flange-cycles/${live.id}/submit`), FL.submitted)}>{FL.submit}</Button>
          </div>
        </div>}
        {live && live.state === 'submitted' && canReport && (live.submittedByMe ? <p className="text-xs text-fg-2">{FL.otherReviews}</p> : <div className="flex flex-wrap items-end gap-2" data-flg-review>
          <TextField label={FL.note} value={note} onChange={setNote} maxLength={300} />
          <Button type="button" size="sm" data-flg-accept onClick={() => run(() => api('POST', `/site/flange-cycles/${live.id}/review`, { body: { accept: true, note: note.trim() || null } }), FL.accepted)}>{FL.accept}</Button>
          <Button type="button" size="sm" variant="secondary" disabled={!note.trim()} data-flg-reject onClick={() => run(() => api('POST', `/site/flange-cycles/${live.id}/review`, { body: { accept: false, note: note.trim() } }), FL.rejected)}>{FL.reject}</Button>
        </div>)}
        {!live && canReport && <div className="grid gap-2 sm:grid-cols-3" data-start-cycle>
          {procs.length === 0 ? <p className="text-sm text-fg-2 sm:col-span-3">{FL.noProcs}</p> : <SelectField label={FL.procedure} value={procId} onChange={setProc} options={procs.map((p) => ({ value: p.id, label: `${p.code} r${p.revision}` }))} />}
          <SelectField label={FL.config} value={config} onChange={setConfig} options={['temporary', 'final'].map((c) => ({ value: c, label: (FL.configs as Record<string, string>)[c] ?? c }))} />
          <TextField label={FL.gasket} value={gasket} onChange={setGasket} dir="ltr" maxLength={80} />
          <TextField label={FL.boltLot} value={lot} onChange={setLot} dir="ltr" maxLength={80} />
          <TextField label={FL.tool} value={tool} onChange={setTool} dir="ltr" maxLength={80} />
          <TextField label={FL.calib} value={calib} onChange={setCalib} dir="ltr" maxLength={80} />
          {last?.state === 'accepted' && <div className="sm:col-span-3"><TextField label={FL.reason} value={reason} onChange={setReason} maxLength={200} /></div>}
        </div>}
      </div>
    </FormDialog>
  );
}

/* AUD-RD #46: adhesive-bonded GRE joints: the adopted methods (manufacturer instruction as project data), the joints,
   and each attempt with its kit, fitter, instants and cure record, accepted by another person when it has no issue */
interface BondMethod { id: string; code: string; revision: number; series: string; kitCode: string; windowMin: number; low: number; high: number; holdMin: number; maxGapMin: number; uncertainty: number; channels: string[]; source: string }
interface BondAttempt { id: string; seq: number; method: BondMethod | null; kitLot: string; kitExpires: string | null; fitterRef: string; qualRef: string; mixedAt: string; appliedAt: string; window: { verdict: string; minutes: number | null }; hash: string | null; cure: PwhtResult | null; issues: string[]; state: string; recordedOn: string; mine: boolean; note: string | null }
interface BondJoint { id: string; ref: string; line: string; drawing: string | null; size: number; series: string; attempts: BondAttempt[] }
interface BondView { methods: BondMethod[]; can: { plan: boolean; report: boolean }; accepted: number; items: BondJoint[] }
function BondedPanel({ projectId }: { projectId: string }) {
  const { t, fmt } = useT();
  const BJ = t.wf.piping.bond;
  const toast = useToast();
  const r = useResource((signal) => api<BondView>('GET', `/site/projects/${projectId}/bond-joints`, { signal }), [projectId], ['workfronts']);
  const [f, setF] = useState<Record<string, string>>({});
  const set = (k: string) => (v: string) => setF({ ...f, [k]: v });
  const [rows, setRows] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const num = (x: string | undefined) => Number(faDigits(x ?? ''));
  const parsed = useMemo(() => rows.split(/\r?\n/).map((l) => l.split(/[\t,;]/).map((x) => x.trim())).filter((c) => c.length >= 5 && c[0] && Number.isFinite(Number(c[3]))).map((c) => ({ ref: c[0]!, line: c[1]!, drawing: c[2] || null, size: Number(c[3]), series: c[4]! })), [rows]);
  const act = async (fn: () => Promise<unknown>, ok: string, done?: () => void) => { try { await fn(); toast(ok); done?.(); invalidate('workfronts'); } catch (e) { toast(errorText(t, e), 'danger'); } };
  const need = ['code', 'series', 'kit', 'window', 'low', 'high', 'hold', 'gap', 'channels', 'source'];
  return (
    <Panel title={BJ.title} className="mt-4">
      <Loaded r={r}>{(v) => <div className="grid gap-3" data-bonded>
        <p className="text-xs text-fg-2">{BJ.help}</p>
        <div className="grid gap-1 text-sm" data-bond-methods>
          {v.methods.length === 0 ? <p className="text-fg-2">{BJ.noMethods}</p> : v.methods.map((m) => <div key={m.id} data-bond-method={m.code}><bdi dir="ltr" className="font-medium">{m.code}</bdi> · {fill(BJ.methodLine, { r: fmt.num(m.revision), s: m.series, k: m.kitCode, w: fmt.qty(m.windowMin), l: fmt.qty(m.low), h: fmt.qty(m.high), m: fmt.num(m.holdMin), c: m.channels.join(' ') })} · <span className="text-fg-2"><bdi>{m.source}</bdi></span></div>)}
        </div>
        {v.can.plan && <div className="grid items-end gap-2 sm:grid-cols-5">
          <TextField label={BJ.code} value={f.code ?? ''} onChange={set('code')} dir="ltr" maxLength={40} />
          <TextField label={BJ.series} value={f.series ?? ''} onChange={set('series')} dir="ltr" maxLength={60} />
          <TextField label={BJ.kitCode} value={f.kit ?? ''} onChange={set('kit')} dir="ltr" maxLength={60} />
          <TextField label={BJ.windowMin} value={f.window ?? ''} onChange={set('window')} inputMode="numeric" dir="ltr" />
          <TextField label={BJ.low} value={f.low ?? ''} onChange={set('low')} inputMode="numeric" dir="ltr" />
          <TextField label={BJ.high} value={f.high ?? ''} onChange={set('high')} inputMode="numeric" dir="ltr" />
          <TextField label={BJ.holdMin} value={f.hold ?? ''} onChange={set('hold')} inputMode="numeric" dir="ltr" />
          <TextField label={BJ.gap} value={f.gap ?? ''} onChange={set('gap')} inputMode="numeric" dir="ltr" />
          <TextField label={BJ.u} value={f.u ?? ''} onChange={set('u')} inputMode="numeric" dir="ltr" />
          <TextField label={BJ.channels} value={f.channels ?? ''} onChange={set('channels')} dir="ltr" maxLength={200} />
          <div className="sm:col-span-4"><TextField label={t.wf.limitSource} value={f.source ?? ''} onChange={set('source')} maxLength={200} /></div>
          <div><Button size="sm" disabled={need.some((k) => !(f[k] ?? '').trim())} data-save-bond-method onClick={() => act(() => api('PUT', `/site/projects/${projectId}/bond-methods`, { body: { code: f.code!.trim(), series: f.series!.trim(), kitCode: f.kit!.trim(), windowMin: num(f.window), low: num(f.low), high: num(f.high), holdMin: num(f.hold), maxGapMin: num(f.gap), uncertainty: (f.u ?? '').trim() ? num(f.u) : 0, channels: f.channels!.split(/[\s,]+/).filter(Boolean), source: f.source!.trim() } }), BJ.methodSaved, () => setF({}))}><Plus className="size-3.5" />{BJ.saveMethod}</Button></div>
        </div>}
        {v.can.plan && <div className="grid gap-2">
          <textarea className="min-h-16 w-full rounded-lg border border-line-input bg-surface p-2 font-mono text-xs" dir="ltr" value={rows} onChange={(e) => setRows(e.target.value)} aria-label={BJ.pasteJoints} placeholder="J01, A1-1003, ISO-1003-02, 4, S-2000" data-bond-paste />
          <p className="text-xs text-fg-2">{BJ.pasteHelp}</p>
          <div><Button size="sm" variant="secondary" disabled={!parsed.length} data-import-bond onClick={() => act(() => api('POST', `/site/projects/${projectId}/bond-joints/import`, { body: { rows: parsed } }), fill(BJ.imported, { n: fmt.num(parsed.length) }), () => setRows(''))}><ClipboardPaste className="size-3.5" />{fill(BJ.importN, { n: fmt.num(parsed.length) })}</Button></div>
        </div>}
        {v.items.length > 0 && <p className="text-sm" data-bond-accepted={v.accepted}>{fill(BJ.acceptedN, { a: fmt.num(v.accepted), n: fmt.num(v.items.length) })}</p>}
        {v.items.length === 0 ? <p className="text-sm text-fg-2">{BJ.noJoints}</p> : <ul className="grid gap-1 text-sm">{v.items.map((j) => {
          const last = j.attempts[j.attempts.length - 1];
          return <li key={j.id} className="flex flex-wrap items-center gap-2 border-b border-line pb-1" data-bond-joint={j.ref} data-bond-state={last ? last.state : 'none'}>
            <bdi dir="ltr" className="font-medium">{j.ref}</bdi><span className="text-fg-2"><bdi dir="ltr">{j.line}</bdi> · {fmt.qty(j.size)}″ · <bdi dir="ltr">{j.series}</bdi></span>
            {last ? <Badge tone={last.state === 'accepted' ? 'success' : last.state === 'rejected' ? 'danger' : 'neutral'}>{fill(BJ.attemptState, { n: fmt.num(last.seq), s: (BJ.states as Record<string, string>)[last.state] ?? last.state })}</Badge> : <Badge tone="neutral">{BJ.notMade}</Badge>}
            <Button size="sm" variant="ghost" onClick={() => setOpen(j.id)} data-open-bond={j.ref}>{BJ.open}</Button>
          </li>;
        })}</ul>}
        {open && v.items.find((j) => j.id === open) && <BondDialog joint={v.items.find((j) => j.id === open)!} methods={v.methods} canReport={v.can.report} onClose={() => setOpen(null)} />}
      </div>}</Loaded>
    </Panel>
  );
}
function BondDialog({ joint, methods, canReport, onClose }: { joint: BondJoint; methods: BondMethod[]; canReport: boolean; onClose: () => void }) {
  const { t, fmt } = useT();
  const BJ = t.wf.piping.bond;
  const toast = useToast();
  const last = joint.attempts[joint.attempts.length - 1];
  const closed = joint.attempts.some((a) => a.state === 'accepted');
  const pending = last && last.state === 'recorded' ? last : null;
  const [f, setF] = useState<Record<string, string>>({});
  const set = (k: string) => (v: string) => setF({ ...f, [k]: v });
  const [note, setNote] = useState('');
  const methodId = f.method || methods[0]?.id || '';
  const run = async (fn: () => Promise<unknown>, ok: string) => { try { await fn(); toast(ok); invalidate('workfronts'); } catch (e) { toast(errorText(t, e), 'danger'); } };
  const ok = ['lot', 'kseries', 'kcode', 'fitter', 'qual', 'mixed', 'applied'].every((k) => (f[k] ?? '').trim());
  const issueText = (x: string) => (BJ.issues as Record<string, string>)[x] ?? x;
  return (
    <FormDialog open wide onOpenChange={(o) => { if (!o) onClose(); }} title={fill(BJ.dialogTitle, { j: joint.ref })} submitLabel={BJ.record} canSubmit={canReport && !closed && !pending && !!methodId && ok}
      onSubmit={async () => {
        const res = await api<{ issues: string[]; same: boolean }>('POST', `/site/bond-joints/${joint.id}/attempts`, { body: { methodId, kitLot: f.lot!.trim(), kitSeries: f.kseries!.trim(), kitCode: f.kcode!.trim(), kitExpires: (f.expires ?? '').trim() || null, fitterRef: f.fitter!.trim(), qualRef: f.qual!.trim(), mixedAt: f.mixed!.trim(), appliedAt: f.applied!.trim(), trace: (f.trace ?? '').trim() || null } });
        toast(res.same ? BJ.same : res.issues.length ? fill(BJ.recordedIssues, { n: fmt.num(res.issues.length) }) : BJ.recordedClean, res.issues.length ? undefined : 'success'); invalidate('workfronts');
      }}>
      <div className="grid gap-3" data-bond-dialog>
        <p className="text-xs text-fg-2">{BJ.dialogHelp}</p>
        {joint.attempts.map((a) => <div key={a.id} className="grid gap-1 rounded-lg border border-line p-2 text-sm" data-bond-attempt={a.seq} data-bond-attempt-state={a.state}>
          <div className="flex flex-wrap items-center gap-2"><span className="font-medium">{fill(BJ.attemptN, { n: fmt.num(a.seq) })}</span><Badge tone={a.state === 'accepted' ? 'success' : a.state === 'rejected' ? 'danger' : 'neutral'}>{(BJ.states as Record<string, string>)[a.state] ?? a.state}</Badge>
            <span className="text-fg-2"><bdi dir="ltr">{a.method ? `${a.method.code} r${a.method.revision}` : ''}</bdi> · {BJ.kitLot} <bdi dir="ltr">{a.kitLot}</bdi> · {BJ.fitter} <bdi dir="ltr">{a.fitterRef} ({a.qualRef})</bdi> · {fmt.date(a.recordedOn)}</span></div>
          <div className="text-xs text-fg-2" data-bond-window={a.window.verdict}>{a.window.minutes === null ? BJ.windowInvalid : fill(BJ.windowLine, { m: fmt.qty(a.window.minutes), w: fmt.qty(a.method?.windowMin ?? 0) })}{a.cure ? ` · ${fill(BJ.cureLine, { l: fmt.qty(a.cure.longestMin), h: fmt.num(a.method?.holdMin ?? 0) })}` : ''}</div>
          {a.issues.length > 0 ? <div className="text-xs text-danger" data-bond-issues>{a.issues.map(issueText).join(' · ')}</div> : <div className="text-xs text-success" data-bond-issues>{BJ.noIssues}</div>}
          {a.note && <div className="text-xs"><bdi>{a.note}</bdi></div>}
        </div>)}
        {pending && canReport && (pending.mine ? <p className="text-xs text-fg-2">{BJ.otherReviews}</p> : <div className="flex flex-wrap items-end gap-2" data-bond-review>
          <TextField label={BJ.note} value={note} onChange={setNote} maxLength={300} />
          <Button type="button" size="sm" disabled={pending.issues.length > 0} data-bond-accept onClick={() => run(() => api('POST', `/site/bond-attempts/${pending.id}/review`, { body: { accept: true, note: note.trim() || null } }), BJ.accepted)}>{BJ.accept}</Button>
          <Button type="button" size="sm" variant="secondary" disabled={!note.trim()} data-bond-reject onClick={() => run(() => api('POST', `/site/bond-attempts/${pending.id}/review`, { body: { accept: false, note: note.trim() } }), BJ.rejected)}>{BJ.reject}</Button>
        </div>)}
        {closed && <p className="text-sm" data-bond-closed>{BJ.closed}</p>}
        {!closed && !pending && canReport && <div className="grid gap-2">
          <div className="grid gap-2 sm:grid-cols-3">
            {methods.length === 0 ? <p className="text-sm text-fg-2">{BJ.noMethods}</p> : <SelectField label={BJ.method} value={methodId} onChange={set('method')} options={methods.map((m) => ({ value: m.id, label: `${m.code} r${m.revision}` }))} />}
            <TextField label={BJ.kitLot} value={f.lot ?? ''} onChange={set('lot')} dir="ltr" maxLength={80} />
            <TextField label={BJ.kitSeries} value={f.kseries ?? ''} onChange={set('kseries')} dir="ltr" maxLength={60} />
            <TextField label={BJ.kitCodeUsed} value={f.kcode ?? ''} onChange={set('kcode')} dir="ltr" maxLength={60} />
            <TextField label={BJ.kitExpires} value={f.expires ?? ''} onChange={set('expires')} dir="ltr" placeholder="2027-03-31" maxLength={10} />
            <TextField label={BJ.fitter} value={f.fitter ?? ''} onChange={set('fitter')} dir="ltr" maxLength={80} />
            <TextField label={BJ.qual} value={f.qual ?? ''} onChange={set('qual')} dir="ltr" maxLength={80} />
            <TextField label={BJ.mixedAt} value={f.mixed ?? ''} onChange={set('mixed')} dir="ltr" placeholder="2026-12-17T08:00:00+03:30" maxLength={40} />
            <TextField label={BJ.appliedAt} value={f.applied ?? ''} onChange={set('applied')} dir="ltr" placeholder="2026-12-17T08:17:00+03:30" maxLength={40} />
          </div>
          <textarea className="min-h-20 w-full rounded-lg border border-line-input bg-surface p-2 font-mono text-xs" dir="ltr" value={f.trace ?? ''} onChange={(e) => set('trace')(e.target.value)} aria-label={BJ.cure} placeholder="0, A, 95" data-bond-trace />
          <p className="text-xs text-fg-2">{BJ.cureHelp}</p>
        </div>}
      </div>
    </FormDialog>
  );
}

/* AUD-RD #24: the temporary items of a pack put back after the test and verified by a second person, then the release */
function ReinstatePanel({ pack, canPlan, canReport }: { pack: Pack; canPlan: boolean; canReport: boolean }) {
  const { t, fmt } = useT();
  const PW = t.wf.piping;
  const toast = useToast();
  const [ref, setRef] = useState(''); const [kind, setKind] = useState('blind');
  const act = async (f: () => Promise<unknown>, ok: string) => { try { await f(); toast(ok); invalidate('workfronts'); } catch (e) { toast(errorText(t, e), 'danger'); } };
  const items = pack.items ?? [];
  return (
    <div className="grid gap-1 rounded-md bg-surface-2/50 p-2 text-xs" data-reinstate={pack.code}>
      <p className="font-medium">{fill(PW.reinstateLine, { v: fmt.num(pack.release?.verified ?? 0), t: fmt.num(pack.release?.total ?? 0) })}</p>
      {items.map((i) => (
        <p key={i.id} className="flex flex-wrap items-center gap-2" data-item={i.ref} data-item-state={i.verifiedOn ? 'verified' : i.reinstatedOn ? 'reinstated' : 'open'}>
          <bdi dir="ltr">{i.ref}</bdi><span className="text-fg-2">{(PW.itemKinds as Record<string, string>)[i.kind] ?? i.kind}</span>
          {i.verifiedOn ? <Badge tone="success">{fill(PW.itemVerified, { d: fmt.date(i.verifiedOn) })}</Badge> : i.reinstatedOn ? <><Badge tone="warning">{PW.itemReinstated}</Badge>{canReport && pack.state === 'passed' && <Button size="sm" variant="ghost" onClick={() => act(() => api('POST', `/site/test-pack-items/${i.id}/reinstate`, { body: { verify: true } }), PW.itemVerifiedToast)} data-verify={i.ref}>{PW.verify}</Button>}</>
            : canReport && pack.state === 'passed' && <Button size="sm" variant="ghost" onClick={() => act(() => api('POST', `/site/test-pack-items/${i.id}/reinstate`, { body: { verify: false } }), PW.itemReinstatedToast)} data-reinstate-item={i.ref}>{PW.reinstate}</Button>}
        </p>))}
      {canPlan && pack.state !== 'released' && <div className="flex flex-wrap items-end gap-2">
        <TextField label={PW.itemRef} value={ref} onChange={setRef} dir="ltr" maxLength={60} />
        <SelectField label={PW.itemKind} value={kind} onChange={setKind} options={['blind', 'valve', 'spool', 'instrument', 'other'].map((k) => ({ value: k, label: (PW.itemKinds as Record<string, string>)[k] ?? k }))} />
        <Button size="sm" variant="secondary" disabled={!ref.trim()} onClick={() => act(async () => { await api('POST', `/site/test-packs/${pack.id}/items`, { body: { ref: ref.trim(), kind } }); setRef(''); }, PW.itemAdded)} data-add-item><Plus className="size-3.5" />{PW.addItem}</Button>
        {pack.state === 'passed' && (pack.jointsOpen ?? []).length > 0 && <span className="text-xs text-danger" data-joints-open>{fill(PW.jointsOpen, { t: pack.jointsOpen!.join(' ') })}</span>}
        {pack.state === 'passed' && <Button size="sm" disabled={!!pack.release?.issue || (pack.jointsOpen ?? []).length > 0} title={pack.release?.issue ? fill(PW.releaseBlocked, { t: pack.release.open.join('، ') }) : undefined} onClick={() => act(() => api('POST', `/site/test-packs/${pack.id}/release`), PW.packReleasedToast)} data-release-pack>{PW.releasePack}</Button>}
      </div>}
    </div>
  );
}

/* ---------------------------------------------------------------- AUD-RD #20 (MAT-1): material traceability of the welds */
function EndsDialog({ weld, onClose }: { weld: Weld; onClose: () => void }) {
  const { t } = useT();
  const M = t.wf.piping.mt;
  const toast = useToast();
  const [a, setA] = useState(weld.ends?.[0]?.serial ?? ''); const [b, setB] = useState(weld.ends?.[1]?.serial ?? '');
  return (
    <FormDialog open onOpenChange={(o) => { if (!o) onClose(); }} title={fill(M.endsTitle, { t: weld.tag })} submitLabel={t.common.save}
      onSubmit={async () => { await api('POST', `/site/welds/${weld.id}/ends`, { body: { ends: [a.trim() || null, b.trim() || null] } }); invalidate('workfronts'); toast(M.endsSaved); }}>
      <p className="text-sm text-fg-2">{M.endsHelp}</p>
      <TextField label={M.end1} value={a} onChange={setA} dir="ltr" maxLength={60} optional />
      <TextField label={M.end2} value={b} onChange={setB} dir="ltr" maxLength={60} optional />
    </FormDialog>
  );
}

/* the project's traceability coverage: welds made whose two pieces are released, of a known heat, with a certificate in
   force; the gaps by weld (a revoked certificate shows here at once) and the heat-to-weld index */
function MaterialTracePanel({ projectId }: { projectId: string }) {
  const { t, fmt } = useT();
  const M = t.wf.piping.mt;
  const r = useResource((signal) => api<{ applicable: number; covered: number; percent: number | null; gaps: { id: string; gaps: string[] }[]; heats: { heat: string; welds: string[] }[] }>('GET', `/site/projects/${projectId}/material-trace`, { signal }), [projectId], ['workfronts', 'inventory']);
  if (!r.data || r.data.applicable === 0) return null;
  const d = r.data;
  return (
    <Panel title={M.title} className="mt-3" actions={<span className="num text-sm font-semibold" data-trace-coverage={d.percent ?? ''}>{fill(M.coverage, { c: fmt.num(d.covered), a: fmt.num(d.applicable), p: d.percent === null ? '—' : fmt.qty(d.percent) })}</span>}>
      <p className="text-2xs text-fg-2">{M.help}</p>
      {d.gaps.length > 0 && (
        <ul className="mt-2 grid gap-1 text-sm" data-trace-gaps={d.gaps.length}>{d.gaps.slice(0, 100).map((g) => (
          <li key={g.id} className="flex flex-wrap items-center gap-2" data-trace-gap={g.id}><bdi dir="ltr" className="num font-medium">{g.id}</bdi>{g.gaps.map((x) => <Badge key={x} tone="warning">{(M.gaps as Record<string, string>)[x] ?? x}</Badge>)}</li>))}</ul>
      )}
      {d.heats.length > 0 && (
        <details className="mt-3 text-sm" data-heat-index>
          <summary className="cursor-pointer text-fg-2">{fill(M.heatIndex, { n: fmt.num(d.heats.length) })}</summary>
          <ul className="mt-1 grid gap-0.5 text-xs">{d.heats.map((h) => <li key={h.heat} dir="ltr"><span className="font-medium">{h.heat}</span> · {h.welds.join(', ')}</li>)}</ul>
        </details>
      )}
    </Panel>
  );
}
