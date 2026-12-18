/* Work fronts WF-3 (docs/research/rnd/WORK-FRONTS.md §6.1-6.4): the cable schedule of a work measured by tag, pasted
   from a spreadsheet (one cable a row), checked row by row by the server (errors refuse it, warnings stay), kept as
   revisions with what each changed (a cut cable made too short is red); and a package's cutting plan: its cables on the
   free drums of the project's stores, each drum a bar of its cuts and what is left, prepared by one person and approved
   by another, which reserves the length on each drum. The server decides every rule (@pax/domain cable-cutting.ts). */
import { useMemo, useState } from 'react';
import { AlertTriangle, Cable, CalendarClock, CheckCircle2, ClipboardPaste, Gauge, Scissors } from 'lucide-react';
import { Badge, Button, cn, EmptyState, Panel } from '@pax/ui';
import { api } from '@/lib/api';
import { invalidate, useResource } from '@/lib/data';
import { fill, useT } from '@/lib/i18n';
import { FormDialog, SelectField, TextField, errorText, useToast } from '@/lib/ui';
import { Shell } from '@/shell/shell';
import { Loaded } from '../common';
import { useSite } from '../site/site';

interface CableRow { id: string; tag: string; from: string | null; to: string | null; size: string; route: string | null; design: number; cutLength: number; revision: number; active: boolean; state: string; red: boolean; actual: number | null }
interface Revision { revision: number; docRef: string | null; rows: number; diff: { added: string[]; removed: { tag: string }[]; changed: { tag: string; red: boolean }[] } | null; warnings: { row: number; tag: string; field: string; code: string }[] }
interface Step { id: string; code: string; name: string | null; seq: number }
interface Settings { testComponentId: string | null; rule: { minMOhm: number; voltage: number } | null; source: string | null; instrumentRequired?: boolean }
interface Progress { done: string[]; test: { result: 'pass' | 'fail' | 'indeterminate'; lowest: number; limit: number; voltage: number; on: string } | null }
interface Cables { items: CableRow[]; revisions: Revision[]; can: { plan: boolean; report?: boolean }; settings?: Settings; steps?: Step[]; progress?: Record<string, Progress> }
type NcrProposal = { workItemId: string; componentId: string; tags: string[]; source: 'site'; severity: 'major'; title: string; requirement: string | null }
interface DrumPlan { drumId: string; serial: string; tags: string[]; used: number; left: number; waste: boolean }
interface Proposal { bound?: Record<string, number>; plan: { drums: DrumPlan[]; unplaced: string[]; opened: number; waste: number }; lengths: Record<string, number>; ids?: Record<string, string>; noSize: string[]; cut: string[] }
interface Plans { items: { id: string; revision: number; state: string; plan: (Proposal['plan'] & { noSize?: string[] }) | null; preparedBy: string; approvedBy: string | null; version: number }[]; can: { plan: boolean }; me: string | null }

/* a pasted row: tag, from, to, size, route, design length (tab or comma separated; a header row is skipped) */
export function parseCables(text: string) {
  return text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).map((l) => l.split(l.includes('\t') ? '\t' : /[,;]/).map((x) => x.trim()))
    .filter((c) => c.length >= 6 && /\d/.test(c[5]!) && !/^tag$/i.test(c[0]!))
    .map((c) => ({ tag: c[0]!, from: c[1] || null, to: c[2] || null, size: c[3]!, route: c[4] || null, design: Number(c[5]!.replace(/[,٬\s]/g, '').replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d))).replace('٫', '.')) }));
}

export function CablesPage({ projectId }: { projectId: string }) {
  const { t, fmt } = useT();
  const W = t.wf;
  const toast = useToast();
  const site = useSite(projectId);
  const meas = useResource((signal) => api<{ items: { id: string; trackedBy: string }[] }>('GET', `/site/projects/${projectId}/measurement`, { signal }), [projectId]);
  const tagged = (meas.data?.items ?? []).filter((m) => m.trackedBy === 'tag' || m.trackedBy === 'tag+location');
  const names = new Map((site.data?.items ?? []).map((i) => [i.id, `${i.number} · ${i.title}`]));
  const [work, setWork] = useState('');
  const w = work || tagged[0]?.id || '';
  const r = useResource((signal) => (w ? api<Cables>('GET', `/site/projects/${projectId}/cables?workItemId=${w}`, { signal }) : Promise.resolve(null)), [projectId, w], ['workfronts']);
  const [text, setText] = useState(''); const [doc, setDoc] = useState(''); const [errs, setErrs] = useState<string[]>([]);
  const rows = useMemo(() => parseCables(text), [text]);
  const [testing, setTesting] = useState<CableRow | null>(null);
  const [ncr, setNcr] = useState<NcrProposal | null>(null);
  return (
    <Shell crumbs={[{ label: t.nav.projects, path: '/projects' }, { label: W.tab, path: `/p/${projectId}?tab=fronts` }, { label: W.cables }]}>
      <section className="mx-auto w-full max-w-6xl px-4 pb-10">
        <h1 className="mt-4 flex items-center gap-2 text-lg font-semibold"><Cable className="size-5" />{W.cables}</h1>
        <p className="max-w-3xl text-sm text-fg-2">{W.cablesHelp}</p>
        {tagged.length === 0 ? <EmptyState icon={<Cable className="size-5" />} title={W.noTaggedWork} /> : <>
          <div className="mt-3 max-w-md"><SelectField label={W.work} value={w} onChange={setWork} options={tagged.map((m) => ({ value: m.id, label: names.get(m.id) ?? m.id }))} /></div>
          <Loaded r={r}>{(c) => c && (<>
            {c.can.plan && <Panel title={W.importSchedule} className="mt-4">
              <div className="grid gap-2" data-import>
                <p className="text-2xs text-fg-2">{W.importHelp}</p>
                <textarea className="min-h-32 w-full rounded-lg border border-line-input bg-surface p-2 font-mono text-xs" dir="ltr" value={text} onChange={(e) => setText(e.target.value)} aria-label={W.pasteRows} data-paste />
                <input className="h-ctl max-w-sm rounded-lg border border-line-input bg-surface px-3 text-sm" dir="ltr" value={doc} onChange={(e) => setDoc(e.target.value)} placeholder={W.docRef} aria-label={W.docRef} />
                <div className="flex items-center gap-2"><Button size="sm" disabled={!rows.length} onClick={async () => {
                  setErrs([]);
                  try { const res = await api<{ revision: number; warnings: unknown[]; diff: Revision['diff'] }>('POST', `/site/projects/${projectId}/cables/import`, { body: { workItemId: w, docRef: doc.trim() || null, rows } });
                    toast(fill(W.imported, { r: fmt.num(res.revision), n: fmt.num(rows.length), w: fmt.num(res.warnings.length) })); setText(''); invalidate('workfronts'); }
                  catch (e) { const x = e as { code?: string; errors?: { path: string; message: string }[] }; setErrs((x.errors ?? []).map((i) => `${i.path.replace('row.', '')} · ${i.message}`)); toast(errorText(t, e), 'danger'); }
                }} data-import-go><ClipboardPaste className="size-3.5" />{fill(W.importN, { n: fmt.num(rows.length) })}</Button></div>
                {errs.length > 0 && <ul className="text-xs text-danger" role="alert" data-import-errors>{errs.slice(0, 30).map((e) => <li key={e} dir="ltr">{e}</li>)}</ul>}
              </div>
            </Panel>}
            {c.revisions[0] && <Panel title={fill(W.revisionN, { n: fmt.num(c.revisions[0].revision) })} className="mt-4">
              <p className="text-sm" data-diff>{c.revisions[0].docRef ? <bdi dir="ltr">{c.revisions[0].docRef} · </bdi> : null}{fill(W.diffSummary, { a: fmt.num(c.revisions[0].diff?.added.length ?? 0), r: fmt.num(c.revisions[0].diff?.removed.length ?? 0), c: fmt.num(c.revisions[0].diff?.changed.length ?? 0) })}</p>
              {c.revisions[0].warnings.length > 0 && <p className="mt-1 text-xs text-warning" data-warnings>{fill(W.warningsN, { n: fmt.num(c.revisions[0].warnings.length) })}: {c.revisions[0].warnings.slice(0, 6).map((x) => `${x.tag} ${(W.scheduleCodes as Record<string, string>)[x.code] ?? x.code}`).join('، ')}</p>}
            </Panel>}
            <ShortagePanel projectId={projectId} workItemId={w} />
            {(c.steps?.length ?? 0) > 0 && <TestSettings projectId={projectId} workItemId={w} c={c} />}
            <Panel flush title={fill(W.cablesN, { n: fmt.num(c.items.filter((x) => x.active).length) })} className="mt-4">
              {c.items.length === 0 ? <EmptyState icon={<Cable className="size-5" />} title={W.noCables} /> : (
                <div className="overflow-x-auto"><table className="w-full min-w-[44rem] text-sm" data-cables>
                  <thead className="text-2xs text-fg-2"><tr className="[&>th]:px-3 [&>th]:py-2 [&>th]:text-start [&>th]:font-medium"><th>{W.tag}</th><th>{W.ends}</th><th>{W.size}</th><th className="!text-end">{W.design}</th><th className="!text-end">{W.cutLength}</th><th>{W.state}</th>{(c.steps?.length ?? 0) > 0 && <><th>{W.stepsCol}</th><th>{W.testCol}</th></>}</tr></thead>
                  <tbody>{c.items.map((x) => (
                    <tr key={x.id} className={cn('border-t border-line [&>td]:px-3 [&>td]:py-2', !x.active && 'text-fg-3 line-through')} data-cable={x.tag}>
                      <td className="num font-medium" dir="ltr">{x.tag}</td><td dir="ltr">{x.from ?? '—'} → {x.to ?? '—'}</td><td dir="ltr">{x.size}</td>
                      <td className="num text-end">{fmt.qty(x.design)}</td><td className="num text-end font-medium">{fmt.qty(x.cutLength)}</td>
                      <td className="flex items-center gap-1">{x.red && <Badge tone="danger" data-red><AlertTriangle className="size-3" />{W.redCable}</Badge>}{!x.active ? W.removed : (W.cableStates as Record<string, string>)[x.state] ?? x.state}</td>
                      {(c.steps?.length ?? 0) > 0 && <StepCells c={c} x={x} onTest={() => setTesting(x)} />}
                    </tr>))}</tbody>
                </table></div>)}
            </Panel>
            {testing && c.settings?.rule && <TestDialog cable={testing} rule={c.settings.rule} onClose={() => setTesting(null)} onFail={setNcr} />}
          </>)}</Loaded>
          {ncr && <NcrDialog projectId={projectId} proposal={ncr} onClose={() => setNcr(null)} />}
        </>}
      </section>
    </Shell>
  );
}

/* §6.4: the cutting plan of a package: each drum a bar of its cuts and what is left (waste red), cables with no drum red;
   prepared by one person, approved by another (the length is then reserved on each drum) */
export function CutPlanPanel({ packageId }: { packageId: string }) {
  const { t, fmt } = useT();
  const W = t.wf;
  const toast = useToast();
  const prop = useResource((signal) => api<Proposal>('GET', `/site/work-packages/${packageId}/cut-plan`, { signal, quiet: true }).catch(() => null), [packageId], ['workfronts']);
  const plans = useResource((signal) => api<Plans>('GET', `/site/work-packages/${packageId}/cut-plans`, { signal, quiet: true }).catch(() => null), [packageId], ['workfronts']);
  const [cutting, setCutting] = useState<null | { tag: string; drumId: string; serial: string }>(null);
  const p = prop.data;
  if (!p || (p.plan.drums.length === 0 && p.plan.unplaced.length === 0 && p.noSize.length === 0)) return null;
  const latest = plans.data?.items[0];
  const approved = plans.data?.items.find((x) => x.state === 'approved');
  const act = async (f: () => Promise<unknown>, ok: string) => { try { await f(); toast(ok); invalidate('workfronts'); } catch (e) { toast(errorText(t, e), 'danger'); } };
  return (
    <Panel title={W.cutPlan} className="mt-4" actions={plans.data?.can.plan ? <div className="flex gap-2">
      <Button size="sm" variant="secondary" onClick={() => act(() => api('POST', `/site/work-packages/${packageId}/cut-plans`), W.planSaved)} data-save-plan><Scissors className="size-3.5" />{W.savePlan}</Button>
      {latest?.state === 'draft' && <Button size="sm" disabled={latest.preparedBy === plans.data.me} title={latest.preparedBy === plans.data.me ? W.approveOther : undefined}
        onClick={() => act(() => api('POST', `/site/cut-plans/${latest.id}/approve`, { body: { expectedVersion: latest.version } }), W.planApproved)} data-approve-plan><CheckCircle2 className="size-3.5" />{fill(W.approvePlanN, { n: fmt.num(latest.revision) })}</Button>}
    </div> : undefined}>
      <div className="grid gap-2" data-cut-plan>
        <p className="text-xs text-fg-2">{fill(W.planSummary, { d: fmt.num(p.plan.drums.length), o: fmt.num(p.plan.opened), w: fmt.qty(p.plan.waste) })}{approved ? ` · ${fill(W.approvedRev, { n: fmt.num(approved.revision) })}` : ''}{p.bound && Object.keys(p.bound).length ? <span data-bound={Object.values(p.bound).reduce((t, x) => t + x, 0)}> · {fill(W.boundIs, { n: fmt.num(Object.values(p.bound).reduce((t, x) => t + x, 0)) })}</span> : null}</p>
        {p.plan.drums.map((d) => { const total = d.used + d.left; return (
          <div key={d.drumId} className="grid gap-1" data-drum={d.serial}>
            <div className="flex justify-between text-xs"><span className="flex items-center gap-2"><bdi dir="ltr" className="font-medium">{d.serial}</bdi>
              {approved && p.ids && d.tags.map((tag) => <Button key={tag} size="sm" variant="ghost" onClick={() => setCutting({ tag, drumId: d.drumId, serial: d.serial })} data-cut={tag}><Scissors className="size-3" /><bdi dir="ltr">{tag}</bdi></Button>)}</span><span className={d.waste ? 'text-danger' : 'text-fg-2'}>{fill(d.waste ? W.wasteLeft : W.remnantLeft, { n: fmt.qty(d.left) })}</span></div>
            <div className="flex h-5 overflow-hidden rounded-md border border-line bg-surface-2" role="img" aria-label={`${d.serial}: ${d.tags.join(', ')}`}>
              {d.tags.map((tag, i) => <span key={tag} className={cn('flex items-center justify-center border-e border-surface text-[10px] text-fg', i % 2 ? 'bg-accent/30' : 'bg-accent/50')} style={{ width: `${(100 * (p.lengths[tag] ?? d.used / d.tags.length)) / total}%` }} dir="ltr" title={`${tag} · ${fmt.qty(p.lengths[tag] ?? 0)}`}>{tag}</span>)}
              <span className={cn('flex-1', d.waste ? 'bg-danger/30' : '')} />
            </div>
          </div>); })}
        {p.plan.unplaced.length > 0 && <p className="text-xs text-danger" role="alert" data-unplaced>{fill(W.unplaced, { t: p.plan.unplaced.join('، ') })}</p>}
        {p.noSize.length > 0 && <p className="text-xs text-warning" data-no-size>{fill(W.noSize, { t: p.noSize.join('، ') })}</p>}
      </div>
      {cutting && p.ids && <CutDialog cableId={p.ids[cutting.tag]!} tag={cutting.tag} drumId={cutting.drumId} serial={cutting.serial} planned={p.lengths[cutting.tag] ?? 0} onClose={() => setCutting(null)} />}
    </Panel>
  );
}

/* §6.6: the cut on site: the two metre marks printed on the sheath before and after (the length is their difference);
   typed only when the marks cannot be read, with the reason. The server blocks a wrong drum, a second cut and a cable too
   short to terminate (E5-E7) and takes the length off the drum by its reservation. */
function CutDialog({ cableId, tag, drumId, serial, planned, onClose }: { cableId: string; tag: string; drumId: string; serial: string; planned: number; onClose: () => void }) {
  const { t, fmt } = useT();
  const W = t.wf;
  const toast = useToast();
  const num = (v: string) => { const x = Number(v.replace(/[,٬\s]/g, '').replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d))).replace('٫', '.')); return Number.isFinite(x) && v.trim() !== '' ? x : null; };
  const [before, setBefore] = useState(''); const [after, setAfter] = useState(''); const [unreadable, setUnreadable] = useState(false); const [typed, setTyped] = useState(''); const [why, setWhy] = useState('');
  const b = num(before); const a = num(after);
  const length = unreadable ? num(typed) : b !== null && a !== null ? Math.abs(a - b) : null;
  const ok = unreadable ? (length ?? 0) > 0 && why.trim().length >= 5 : b !== null && a !== null && length! > 0;
  return (
    <FormDialog open onOpenChange={(o) => { if (!o) onClose(); }} title={fill(W.cutTitle, { t: tag })} description={fill(W.cutHelp, { d: serial, p: fmt.qty(planned) })} submitLabel={W.recordCut} canSubmit={ok}
      onSubmit={async () => {
        const r = await api<{ actual: number; warn: string | null; restFits: boolean }>('POST', `/site/cables/${cableId}/cut`, { body: { unitId: drumId, marks: unreadable ? null : { before: b, after: a }, typed: unreadable ? { length, reason: why.trim() } : null } });
        toast(fill(W.cutDone, { n: fmt.qty(r.actual) }) + (r.warn ? ` · ${W.cutLong}` : '') + (r.restFits ? '' : ` · ${W.restNoFit}`), r.warn || !r.restFits ? 'danger' : undefined);
        invalidate('workfronts');
      }}>
      {!unreadable && <div className="grid gap-2 sm:grid-cols-2"><TextField label={W.markBefore} value={before} onChange={setBefore} inputMode="numeric" dir="ltr" /><TextField label={W.markAfter} value={after} onChange={setAfter} inputMode="numeric" dir="ltr" /></div>}
      <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1" checked={unreadable} onChange={(e) => setUnreadable(e.target.checked)} data-unreadable /><span>{W.marksUnreadable}</span></label>
      {unreadable && <div className="grid gap-2 sm:grid-cols-2"><TextField label={W.lengthTyped} value={typed} onChange={setTyped} inputMode="numeric" dir="ltr" /><TextField label={W.whyTyped} value={why} onChange={setWhy} maxLength={300} /></div>}
      <p className="text-sm" aria-live="polite" data-cut-length={length ?? ''}>{length === null ? '—' : fill(W.cutLengthIs, { n: fmt.qty(length), p: fmt.qty(planned) })}</p>
    </FormDialog>
  );
}

/* §6.7: the cable's steps (the parts of its work, in order) as ticks, and its latest insulation test; a cut cable can be
   tested by whoever reports (the server refuses a test before its earlier steps, E10) */
function StepCells({ c, x, onTest }: { c: Cables; x: CableRow; onTest: () => void }) {
  const { t, fmt } = useT();
  const W = t.wf;
  const pr = c.progress?.[x.id];
  const done = new Set(pr?.done ?? []);
  const canTest = !!c.can.report && !!c.settings?.rule && x.active && x.state !== 'planned';
  return <>
    <td><span className="flex flex-wrap gap-0.5" data-steps={x.tag}>{(c.steps ?? []).map((s) => <span key={s.id} title={s.name ?? s.code} className={cn('rounded px-1 text-[10px]', done.has(s.id) ? 'bg-success/20 text-success' : 'bg-surface-2 text-fg-3')} data-step={s.code} data-done={done.has(s.id) ? '1' : '0'} dir="ltr">{s.code}</span>)}</span></td>
    <td><span className="flex items-center gap-1">
      {pr?.test && <span data-test-result={pr.test.result}><Badge tone={pr.test.result === 'pass' ? 'success' : pr.test.result === 'indeterminate' ? 'warning' : 'danger'}>{(W.testResults as Record<string, string>)[pr.test.result] ?? pr.test.result} · {fmt.qty(pr.test.lowest)} MΩ</Badge></span>}
      {canTest && <Button size="sm" variant="ghost" onClick={onTest} data-test={x.tag}><Gauge className="size-3" />{W.recordTest}</Button>}
    </span></td>
  </>;
}

/* the project's acceptance for the insulation test and which part is the test: project data with its source, never a
   number in the code (§6.7, E9) */
function TestSettings({ projectId, workItemId, c }: { projectId: string; workItemId: string; c: Cables }) {
  const { t, fmt } = useT();
  const W = t.wf;
  const toast = useToast();
  const st = c.settings;
  const [part, setPart] = useState(st?.testComponentId ?? c.steps?.[c.steps.length - 1]?.id ?? '');
  const [min, setMin] = useState(st?.rule ? String(st.rule.minMOhm) : '');
  const [volt, setVolt] = useState(st?.rule ? String(st.rule.voltage) : '');
  const [src, setSrc] = useState(st?.source ?? '');
  const [instReq, setInstReq] = useState(!!st?.instrumentRequired);
  const ok = !!part && Number(min) > 0 && Number.isInteger(Number(volt)) && Number(volt) > 0;
  return (
    <Panel title={W.stepsTests} className="mt-4">
      <div className="grid gap-2" data-test-settings>
        <p className="text-2xs text-fg-2">{W.testSettingsHelp}</p>
        {st?.rule ? <p className="text-sm" data-rule>{fill(W.ruleIs, { m: fmt.qty(st.rule.minMOhm), v: fmt.num(st.rule.voltage) })}{st.source ? <> · <bdi>{st.source}</bdi></> : null}{st.instrumentRequired ? <> · <span data-instrument-required>{W.instrumentRequiredIs}</span></> : null}</p> : <p className="text-sm text-warning" data-no-rule>{W.noRule}</p>}
        {c.can.plan && <div className="grid items-end gap-2 sm:grid-cols-5">
          <SelectField label={W.testPart} value={part} onChange={setPart} options={(c.steps ?? []).map((s) => ({ value: s.id, label: `${s.code}${s.name ? ` · ${s.name}` : ''}` }))} />
          <TextField label={W.insulationMin} value={min} onChange={setMin} inputMode="numeric" dir="ltr" />
          <TextField label={W.testVoltage} value={volt} onChange={setVolt} inputMode="numeric" dir="ltr" />
          <TextField label={W.limitSource} value={src} onChange={setSrc} maxLength={200} />
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={instReq} onChange={(e) => setInstReq(e.target.checked)} data-instrument-required-box />{W.instrumentRequired}</label>
          <Button size="sm" disabled={!ok} onClick={async () => {
            try { await api('PUT', `/site/projects/${projectId}/cables/settings`, { body: { workItemId, testComponentId: part, insulationMin: Number(min), testVoltage: Number(volt), source: src.trim() || null, instrumentRequired: instReq } }); toast(W.settingsSaved); invalidate('workfronts'); }
            catch (e) { toast(errorText(t, e), 'danger'); }
          }} data-save-settings>{W.saveSettings}</Button>
        </div>}
      </div>
    </Panel>
  );
}

/* §6.7, §9.5: an insulation test on site: one reading per core pair; the server judges the lowest against the project's
   limit and a failed test proposes a nonconformity on the cable */
function TestDialog({ cable, rule, onClose, onFail }: { cable: CableRow; rule: { minMOhm: number; voltage: number }; onClose: () => void; onFail: (p: NcrProposal) => void }) {
  const { t, fmt } = useT();
  const W = t.wf;
  const toast = useToast();
  const [volt, setVolt] = useState(String(rule.voltage));
  const [vals, setVals] = useState('');
  const [inst, setInst] = useState('');
  /* AUD #19: ">2000" or "<0.5" is an instrument's over- or under-range: a bound kept with its qualifier, never the number */
  const tokens = vals.replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d))).replace(/٫/g, '.').split(/[\s,،;]+/).filter(Boolean).map((x) => { const m = /^([<>])?(.+)$/.exec(x)!; return { q: (m[1] ?? null) as '>' | '<' | null, v: Number(m[2]) }; });
  const readings = tokens.map((x) => x.v);
  const qualifiers = tokens.some((x) => x.q) ? tokens.map((x) => x.q) : null;
  const ok = readings.length > 0 && readings.every((x) => Number.isFinite(x) && x >= 0) && Number(volt) > 0;
  return (
    <FormDialog open onOpenChange={(o) => { if (!o) onClose(); }} title={fill(W.testTitle, { t: cable.tag })} description={fill(W.testHelp, { m: fmt.qty(rule.minMOhm), v: fmt.num(rule.voltage) })} submitLabel={W.recordTest} canSubmit={ok}
      onSubmit={async () => {
        const r = await api<{ result: 'pass' | 'fail' | 'indeterminate'; lowest: number; limit: number; ncr: NcrProposal | null }>('POST', `/site/cables/${cable.id}/tests`, { body: { voltage: Number(volt), readings, qualifiers, instrument: inst.trim() || null } });
        toast(r.result === 'pass' ? fill(W.testPass, { n: fmt.qty(r.lowest) }) : r.result === 'indeterminate' ? W.testIndeterminate : fill(W.testFail, { n: fmt.qty(r.lowest), m: fmt.qty(r.limit) }), r.result === 'pass' ? 'success' : r.result === 'indeterminate' ? undefined : 'danger');
        invalidate('workfronts');
        if (r.ncr) onFail({ ...r.ncr, title: `${fill(W.testTitle, { t: cable.tag })}: ${fill(W.testFail, { n: fmt.qty(r.lowest), m: fmt.qty(r.limit) })} (${fmt.num(Number(volt))} V)` });
      }}>
      <div className="grid gap-2 sm:grid-cols-2"><TextField label={W.testVoltage} value={volt} onChange={setVolt} inputMode="numeric" dir="ltr" /><TextField label={W.instrument} value={inst} onChange={setInst} maxLength={120} dir="ltr" /></div>
      <p className="text-2xs text-fg-2">{W.instrumentHelp}</p>
      <TextField label={W.readings} value={vals} onChange={setVals} dir="ltr" />
      <p className="text-sm" aria-live="polite" data-lowest={ok ? Math.min(...readings) : ''}>{ok ? `${fmt.qty(Math.min(...readings))} MΩ` : '—'}</p>
    </FormDialog>
  );
}

/* §9.5: the nonconformity a failed test proposes, on the cable's tag and test step (it holds the cell until closed) */
function NcrDialog({ projectId, proposal, onClose }: { projectId: string; proposal: NcrProposal; onClose: () => void }) {
  const { t } = useT();
  const W = t.wf;
  const toast = useToast();
  const [title, setTitle] = useState(proposal.title);
  return (
    <FormDialog open onOpenChange={(o) => { if (!o) onClose(); }} title={fill(W.ncrTitle, { t: proposal.tags.join(', ') })} description={W.ncrHelp} submitLabel={W.raiseNcr} canSubmit={title.trim().length >= 3}
      onSubmit={async () => { await api('POST', `/quality/projects/${projectId}/ncrs`, { body: { ...proposal, title: title.trim() } }); toast(W.ncrRaised, 'success'); invalidate('quality'); invalidate('workfronts'); }}>
      <TextField label={W.ncrSubject} value={title} onChange={setTitle} maxLength={300} />
    </FormDialog>
  );
}

interface ShortageItem { itemId: string; code: string | null; unit: string; leadDays: number | null; need: number; free: number; drumLength: number; missing: number; drums: number; needBy: string | null; late: boolean; packages: { id: string; code: string; start: string; length: number; red: boolean }[]; request: { legalEntityId: string; projectId: string; neededOn: string | null; note: string; lines: { itemId: string; description: string; unit: string; qty: number }[] } | null }
/* §9.3 (E13): the shortage of each size against the free stock, the date it is needed by and a draft requisition */
function ShortagePanel({ projectId, workItemId }: { projectId: string; workItemId: string }) {
  const { t, fmt } = useT();
  const W = t.wf;
  const toast = useToast();
  const r = useResource((signal) => api<{ items: ShortageItem[] }>('GET', `/site/projects/${projectId}/cables/shortage?workItemId=${workItemId}`, { signal, quiet: true }).catch(() => null), [projectId, workItemId], ['workfronts']);
  const items = r.data?.items ?? [];
  if (!items.length) return null;
  const short = items.filter((x) => x.missing > 0);
  return (
    <Panel title={W.shortage} className="mt-4">
      <div className="grid gap-2" data-shortage>
        <p className="text-2xs text-fg-2">{W.shortageHelp}</p>
        {short.length === 0 && <p className="text-sm text-success" data-no-shortage>{W.noShortage}</p>}
        {short.map((x) => (
          <div key={x.itemId} className="grid gap-1 rounded-lg border border-danger/40 p-2" data-short={x.code ?? x.itemId}>
            <p className="text-sm font-medium">{fill(W.shortageLine, { s: x.code ?? '—', need: fmt.qty(x.need), free: fmt.qty(x.free), m: fmt.qty(x.missing), d: fmt.num(x.drums), l: fmt.qty(x.drumLength) })}</p>
            {x.needBy && <p className={cn('flex items-center gap-1 text-xs', x.late ? 'text-danger' : 'text-fg-2')} data-need-by={x.needBy} data-late={x.late ? '1' : '0'}><CalendarClock className="size-3.5" />{fill(x.late ? W.needByLate : W.needBy, { d: fmt.date(x.needBy) })}{x.leadDays === null ? ` · ${W.noLead}` : ''}</p>}
            <p className="flex flex-wrap gap-1 text-xs">{x.packages.map((p) => <span key={p.id} data-pkg={p.code} data-red={p.red ? '1' : '0'}><Badge tone={p.red ? 'danger' : 'success'}>{p.code} · {fmt.qty(p.length)}</Badge></span>)}</p>
            {x.request && <div><Button size="sm" variant="secondary" onClick={async () => {
              try { await api('POST', '/procurement/requisitions', { body: { ...x.request, note: `${W.shortage}: ${x.packages.filter((p) => p.red).map((p) => p.code).join(', ')}` } }); toast(W.requestDrafted, 'success'); invalidate('procurement'); }
              catch (e) { toast(errorText(t, e), 'danger'); }
            }} data-draft-request>{W.draftRequest}</Button></div>}
          </div>))}
      </div>
    </Panel>
  );
}
