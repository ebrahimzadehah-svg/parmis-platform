/* Work fronts WF-4d (docs/research/rnd/WORK-FRONTS-WF4.md §10): plates and profiles. The project's stock sizes, kerf
   and shortest usable remnant; the cut list of a work pasted from the drawings (a row with W×H is a plate, a row with a
   length a profile; errors by row from the server); the plan by section and grade: each bar a strip of its pieces and
   what is left (waste red), each sheet with its parts and use; the stock to buy; prepared by one, approved by another. */
import { useMemo, useState } from 'react';
import { CheckCircle2, ClipboardPaste, Grid3x3, Ruler } from 'lucide-react';
import { Badge, Button, cn, EmptyState, Panel } from '@pax/ui';
import { api } from '@/lib/api';
import { invalidate, useResource } from '@/lib/data';
import { fill, useT } from '@/lib/i18n';
import { SelectField, TextField, errorText, useToast } from '@/lib/ui';
import { Shell } from '@/shell/shell';
import { Loaded } from '../common';
import { useSite } from '../site/site';

interface Bar { id: string; length: number; pieces: string[]; left: number; usable: boolean; waste: number }
interface SheetP { id: string; w: number; h: number; parts: { mark: string; x: number; y: number; w: number; h: number; rotated: boolean }[]; used: number }
interface Group { kind: 'profile' | 'plate'; key: string; opened: number; unplaced: string[]; yield: number; bars?: Bar[]; sheets?: SheetP[]; waste?: number; weight?: { perUnit: string | null; label: string | null; issue: 'unknown' | 'ambiguous' | null; candidates: string[]; kgNet: number | null; kgBuy: number | null } }
interface Steel { parts: { mark: string; kind: string; section: string; grade: string | null; length: number | null; w: number | null; h: number | null; qty: number }[]; proposal: { groups: Group[]; buy: { key: string; count: number }[]; kgBuy?: number | null; settings: { kerf: number; minRemnant: number; barLength: number; sheetW: number; sheetH: number; plateKerf: number; set: boolean } }; plans: { id: string; revision: number; state: string; preparedBy: string; version: number }[]; can: { plan: boolean }; me: string | null }

const num = (v: string) => Number(v.replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d))).replace(/٫/g, '.').replace(/[,٬\s]/g, ''));
/* a pasted row: mark, section, grade, length or W×H (mm), quantity (tab or comma; a header row is skipped) */
export function parseCutList(text: string) {
  return text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).map((l) => l.split(l.includes('\t') ? '\t' : /[,;]/).map((x) => x.trim()))
    .filter((c) => c.length >= 5 && !/^mark$/i.test(c[0]!))
    .map((c) => { const dim = c[3]!.toLowerCase().replace('×', 'x'); const plate = dim.includes('x'); const [w, h] = dim.split('x').map(num);
      return plate ? { mark: c[0]!, kind: 'plate' as const, section: c[1]!, grade: c[2] || null, w: w!, h: h!, qty: num(c[4]!) } : { mark: c[0]!, kind: 'profile' as const, section: c[1]!, grade: c[2] || null, length: num(dim), qty: num(c[4]!) }; });
}

export function SteelPage({ projectId }: { projectId: string }) {
  const { t, fmt } = useT();
  const W = t.wf; const SW = t.wf.steel;
  const toast = useToast();
  const site = useSite(projectId);
  const items = site.data?.items ?? [];
  const [work, setWork] = useState('');
  const w = work || items[0]?.id || '';
  const r = useResource((signal) => (w ? api<Steel>('GET', `/site/projects/${projectId}/steel?workItemId=${w}`, { signal }) : Promise.resolve(null)), [projectId, w], ['workfronts']);
  const [text, setText] = useState(''); const [errs, setErrs] = useState<string[]>([]);
  const rows = useMemo(() => parseCutList(text), [text]);
  const act = async (f: () => Promise<unknown>, ok: string) => { try { await f(); toast(ok); invalidate('workfronts'); } catch (e) { toast(errorText(t, e), 'danger'); } };
  return (
    <Shell crumbs={[{ label: t.nav.projects, path: '/projects' }, { label: W.tab, path: `/p/${projectId}?tab=fronts` }, { label: SW.title }]}>
      <section className="mx-auto w-full max-w-6xl px-4 pb-10">
        <h1 className="mt-4 flex items-center gap-2 text-lg font-semibold"><Grid3x3 className="size-5" />{SW.title}</h1>
        <p className="max-w-3xl text-sm text-fg-2">{SW.help}</p>
        {items.length === 0 ? <EmptyState icon={<Grid3x3 className="size-5" />} title={SW.noWork} /> : <>
          <div className="mt-3 max-w-md"><SelectField label={W.work} value={w} onChange={setWork} options={items.map((i) => ({ value: i.id, label: `${i.number} · ${i.title}` }))} /></div>
          <Loaded r={r}>{(c) => c && (<>
            <StockSettings projectId={projectId} c={c} />
            {c.can.plan && <Panel title={SW.importList} className="mt-4">
              <div className="grid gap-2" data-steel-import>
                <p className="text-2xs text-fg-2">{SW.importHelp}</p>
                <textarea className="min-h-28 w-full rounded-lg border border-line-input bg-surface p-2 font-mono text-xs" dir="ltr" value={text} onChange={(e) => setText(e.target.value)} aria-label={SW.pasteRows} data-steel-paste />
                <div><Button size="sm" disabled={!rows.length} onClick={async () => {
                  setErrs([]);
                  try { const res = await api<{ revision: number }>('POST', `/site/projects/${projectId}/steel/import`, { body: { workItemId: w, rows } }); toast(fill(SW.imported, { r: fmt.num(res.revision), n: fmt.num(rows.length) })); setText(''); invalidate('workfronts'); }
                  catch (e) { const x = e as { errors?: { path: string; message: string }[] }; setErrs((x.errors ?? []).map((i) => `${i.path.replace('row.', '')} · ${i.message}`)); toast(errorText(t, e), 'danger'); }
                }} data-steel-import-go><ClipboardPaste className="size-3.5" />{fill(SW.importN, { n: fmt.num(rows.length) })}</Button></div>
                {errs.length > 0 && <ul className="text-xs text-danger" role="alert" data-steel-errors>{errs.slice(0, 30).map((e) => <li key={e} dir="ltr">{e}</li>)}</ul>}
              </div>
            </Panel>}
            {c.parts.length === 0 ? <EmptyState icon={<Grid3x3 className="size-5" />} title={SW.noParts} /> : <>
              <Panel title={SW.plan} className="mt-4" actions={c.can.plan ? <div className="flex gap-2">
                <Button size="sm" variant="secondary" onClick={() => act(() => api('POST', `/site/projects/${projectId}/steel/plans`, { body: { workItemId: w } }), SW.planSaved)} data-steel-save><Ruler className="size-3.5" />{SW.savePlan}</Button>
                {c.plans[0]?.state === 'draft' && <Button size="sm" disabled={c.plans[0].preparedBy === c.me} title={c.plans[0].preparedBy === c.me ? W.approveOther : undefined} onClick={() => act(() => api('POST', `/site/steel-plans/${c.plans[0]!.id}/approve`, { body: { expectedVersion: c.plans[0]!.version } }), SW.planApproved)} data-steel-approve><CheckCircle2 className="size-3.5" />{fill(W.approvePlanN, { n: fmt.num(c.plans[0].revision) })}</Button>}
              </div> : undefined}>
                <div className="grid gap-4" data-steel-plan>
                  {c.plans.find((x) => x.state === 'approved') && <p className="text-xs text-success" data-steel-approved>{fill(W.approvedRev, { n: fmt.num(c.plans.find((x) => x.state === 'approved')!.revision) })}</p>}
                  {c.proposal.buy.length > 0 && <p className="text-sm" data-steel-buy>{SW.buy}: {c.proposal.buy.map((b) => `${b.key.split(':')[1]} × ${fmt.num(b.count)}`).join('، ')}{c.proposal.kgBuy !== null && c.proposal.kgBuy !== undefined ? <span data-kg-buy={c.proposal.kgBuy}> · {fill(SW.kgTotal, { n: fmt.qty(c.proposal.kgBuy) })}</span> : null}</p>}
                  {c.proposal.groups.map((g) => (
                    <div key={`${g.kind}-${g.key}`} className="grid gap-1" data-group={g.key} data-yield={g.yield}>
                      <p className="text-sm font-medium"><bdi dir="ltr">{g.key}</bdi> · {fill(g.kind === 'profile' ? SW.barsLine : SW.sheetsLine, { n: fmt.num(g.opened), y: fmt.qty(g.yield) })}{g.kind === 'profile' && g.waste !== undefined ? ` · ${fill(SW.wasteMm, { n: fmt.qty(g.waste) })}` : ''}</p>
                      {g.weight && (g.weight.perUnit !== null
                        ? <p className="text-xs text-fg-2" data-weight={g.weight.kgNet ?? ''}>{fill(g.kind === 'profile' ? SW.weightLineM : SW.weightLineM2, { s: g.weight.label ?? g.key, u: g.weight.perUnit, n: fmt.qty(g.weight.kgNet ?? 0), b: fmt.qty(g.weight.kgBuy ?? 0) })}</p>
                        : <p className="text-xs text-warning" data-weight-issue={g.weight.issue ?? ''}>{g.weight.issue === 'ambiguous' ? fill(SW.weightAmbiguous, { c: g.weight.candidates.join('، ') }) : SW.weightUnknown}</p>)}
                      {g.bars?.map((b) => (
                        <div key={b.id} className="flex h-5 overflow-hidden rounded-md border border-line bg-surface-2" role="img" aria-label={`${b.id}: ${b.pieces.join(', ')}`} data-bar={b.id}>
                          {b.pieces.map((p, i) => <span key={p} className={cn('flex items-center justify-center border-e border-surface text-[10px]', i % 2 ? 'bg-accent/30' : 'bg-accent/50')} style={{ flex: 1 }} dir="ltr">{p}</span>)}
                          <span className={cn('px-1 text-[10px]', b.usable ? 'text-fg-2' : 'bg-danger/30')} data-left={b.left}>{fmt.qty(b.left)}</span>
                        </div>))}
                      {g.sheets?.map((s) => (
                        <div key={s.id} className="text-xs" data-sheet={s.id}><bdi dir="ltr">{fmt.qty(s.w)} × {fmt.qty(s.h)}</bdi> · {fill(SW.sheetUse, { n: fmt.num(s.parts.length), p: fmt.qty(Math.round((s.used / (s.w * s.h)) * 10000) / 100) })}: <bdi dir="ltr">{s.parts.map((x) => `${x.mark}${x.rotated ? '↻' : ''}`).join(', ')}</bdi></div>))}
                      {g.unplaced.length > 0 && <p className="text-xs text-danger" data-steel-unplaced>{fill(SW.unplaced, { t: g.unplaced.join('، ') })}</p>}
                    </div>))}
                </div>
              </Panel>
              <Panel flush title={fill(SW.partsN, { n: fmt.num(c.parts.length) })} className="mt-4">
                <div className="overflow-x-auto"><table className="w-full text-sm" data-steel-parts>
                  <thead className="text-2xs text-fg-2"><tr className="[&>th]:px-3 [&>th]:py-2 [&>th]:text-start [&>th]:font-medium"><th>{SW.mark}</th><th>{SW.section}</th><th>{SW.size}</th><th className="!text-end">{SW.qty}</th></tr></thead>
                  <tbody>{c.parts.map((p) => <tr key={p.mark} className="border-t border-line [&>td]:px-3 [&>td]:py-2" data-part={p.mark}><td dir="ltr">{p.mark}</td><td dir="ltr">{p.section}{p.grade ? ` ${p.grade}` : ''}</td><td dir="ltr">{p.kind === 'plate' ? `${fmt.qty(p.w ?? 0)} × ${fmt.qty(p.h ?? 0)}` : fmt.qty(p.length ?? 0)}</td><td className="num text-end">{fmt.num(p.qty)}</td></tr>)}</tbody>
                </table></div>
              </Panel>
            </>}
          </>)}</Loaded>
        </>}
      </section>
    </Shell>
  );
}

/* the project's stock sizes, kerf and shortest usable remnant (project data; the defaults are shown as such) */
function StockSettings({ projectId, c }: { projectId: string; c: Steel }) {
  const { t, fmt } = useT();
  const SW = t.wf.steel;
  const toast = useToast();
  const s = c.proposal.settings;
  const [v, setV] = useState({ kerf: String(s.kerf), minRemnant: String(s.minRemnant), barLength: String(s.barLength), sheetW: String(s.sheetW), sheetH: String(s.sheetH), plateKerf: String(s.plateKerf) });
  const f = (k: keyof typeof v) => (x: string) => setV({ ...v, [k]: x });
  const ok = Object.values(v).every((x) => x.trim() !== '' && num(x) >= 0) && num(v.barLength) > 0 && num(v.sheetW) > 0 && num(v.sheetH) > 0;
  return (
    <Panel title={SW.stock} className="mt-4">
      <div className="grid gap-2" data-steel-settings>
        <p className="text-xs text-fg-2">{fill(SW.stockLine, { b: fmt.qty(s.barLength), w: fmt.qty(s.sheetW), h: fmt.qty(s.sheetH), k: fmt.qty(s.kerf), r: fmt.qty(s.minRemnant) })}{!s.set && <> · <Badge tone="warning">{SW.defaults}</Badge></>}</p>
        {c.can.plan && <div className="grid items-end gap-2 sm:grid-cols-7">
          <TextField label={SW.barLength} value={v.barLength} onChange={f('barLength')} inputMode="numeric" dir="ltr" />
          <TextField label={SW.kerf} value={v.kerf} onChange={f('kerf')} inputMode="numeric" dir="ltr" />
          <TextField label={SW.minRemnant} value={v.minRemnant} onChange={f('minRemnant')} inputMode="numeric" dir="ltr" />
          <TextField label={SW.sheetW} value={v.sheetW} onChange={f('sheetW')} inputMode="numeric" dir="ltr" />
          <TextField label={SW.sheetH} value={v.sheetH} onChange={f('sheetH')} inputMode="numeric" dir="ltr" />
          <TextField label={SW.plateKerf} value={v.plateKerf} onChange={f('plateKerf')} inputMode="numeric" dir="ltr" />
          <Button size="sm" variant="secondary" disabled={!ok} onClick={async () => {
            try { await api('PUT', `/site/projects/${projectId}/steel/settings`, { body: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, num(x)])) }); toast(SW.stockSaved); invalidate('workfronts'); } catch (e) { toast(errorText(t, e), 'danger'); }
          }} data-steel-settings-save>{t.wf.saveSettings}</Button>
        </div>}
      </div>
    </Panel>
  );
}
