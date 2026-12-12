/* Fixed assets and depreciation, step F-6c (ADR-073), and the register of F-10a (FA-02, FA-03, FA-05, FA-10): the
   register with each asset's tag, custodian, place, accumulated depreciation and book value; classes that fill in a new
   asset's accounts, method and tag; land that is not depreciated; opening assets already in the books (typed, or
   pasted from a spreadsheet and checked here before sending); moves to another custodian, place or cost centre; what
   each person holds. Booking depreciation through a date (one draft voucher per period) and the disposal (sale or
   scrap) with its gain or loss shown before sending. Rules: @pax/domain fixed-assets.ts and asset-register.ts.
   F-10b: each asset's card (asset-life.tsx), the units of production method, the exits (theft, fire, donation, exchange
   with the asset received made at its fair value) and the roll-forward tab. */
import { Fragment, useMemo, useState } from 'react';
import { Factory, FileSpreadsheet, Plus } from 'lucide-react';
import { Badge, Button, EmptyState, Panel, Segmented } from '@pax/ui';
import { EXIT_REASONS, exitLines, nextDepreciation, parseAssetPaste, type ExitReason } from '@pax/domain';
import { api } from '@/lib/api';
import { invalidate, useResource } from '@/lib/data';
import { fill, useT } from '@/lib/i18n';
import { navigate } from '@/lib/router';
import { FormDialog, SelectField, TextField, errorText, useToast } from '@/lib/ui';
import { Loaded } from '../common';
import { AssetCard, RollForward } from './asset-life';

interface Move { date: string; fromCustodian: string | null; toCustodian: string | null; fromLocation: string | null; toLocation: string | null; fromDetails: (string | null)[]; toDetails: (string | null)[]; note: string | null }
interface Asset {
  id: string; code: string; name: string; category: string | null; assetAccount: string; accumulatedAccount: string; expenseAccount: string; details: (string | null)[]; cost: string; residual: string; method: 'straight' | 'declining' | 'none' | 'units'; lifeMonths: number | null; rate: string | null; inService: string; startRule: 'same' | 'next'; version: number;
  state: 'active' | 'disposed'; disposedOn: string | null; disposalVoucherId: string | null; accumulated: string; bookValue: string; periods: number; lastPeriod: string | null; lines: { periodEnd: string; amount: string; voucherId: string }[];
  classId: string | null; tag: string | null; depreciable: boolean; custodian: string | null; location: string | null; openingAccumulated: string; openingMonths: number; depreciateFrom: string | null; moves: Move[];
  /* F-10b */
  costNow: string; unitsTotal: string | null; exitReason: ExitReason | null; idle: boolean; improvements: number;
}
interface AssetClass { id: string; code: string; name: string; assetAccount: string; accumulatedAccount: string | null; expenseAccount: string | null; depreciable: boolean; method: 'straight' | 'declining' | null; lifeMonths: number | null; rate: string | null; tagPrefix: string; nextTag: string; active: boolean; version: number }
interface List { book: { standard: 'ir' | 'fr'; decimals: number }; defaults: { gain: string | null; loss: string | null }; can: { write: boolean }; items: Asset[]; classes: AssetClass[] }
const field = 'h-8 rounded-lg border border-line-input bg-surface px-2 text-sm';
const today = () => new Date().toISOString().slice(0, 10);
const clean = (v: string) => v.replace(/[,٬\s]/g, '').replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)));
const acct = (v: string) => /^\d{2,20}$/.test(v);

export function AssetsView({ e }: { e: { id: string } }) {
  const { t, fmt } = useT();
  const F = t.assets; const R = F.reg;
  const toast = useToast();
  const r = useResource((signal) => api<List>('GET', `/finance/entities/${e.id}/assets`, { signal }), [e.id], ['finance']);
  const [tab, setTab] = useState<'register' | 'classes' | 'held' | 'roll'>('register');
  const [through, setThrough] = useState(today());
  const [adding, setAdding] = useState(false);
  const [importing, setImporting] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const [disposing, setDisposing] = useState<Asset | null>(null);
  const [moving, setMoving] = useState<Asset | null>(null);
  const book = async () => {
    try { const x = await api<{ vouchers: number; lines: number; closed: number; waiting: number; unitsMissing: number }>('POST', `/finance/entities/${e.id}/assets/depreciate`, { body: { through } }); invalidate('finance'); toast(fill(F.bookedToast, { v: fmt.num(x.vouchers), n: fmt.num(x.lines), c: fmt.num(x.closed) }), x.closed ? 'danger' : undefined); }
    catch (z) { const m = errorText(t, z); if (m) toast(m, 'danger'); }
  };
  return (
    <Panel flush title={F.title} icon={<Factory className="size-4" />}>
      {/* the tabs and the actions in a row of their own, wrapping on a phone (four tabs do not fit the title row) */}
      <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-2" data-assets-toolbar>
        <div className="max-w-full overflow-x-auto">
          <Segmented ariaLabel={F.title} value={tab} onChange={(v) => setTab(v as typeof tab)} options={[{ value: 'register', label: R.tabs.register }, { value: 'classes', label: R.tabs.classes }, { value: 'held', label: R.tabs.held }, { value: 'roll', label: F.cycle.tabs.roll }]} />
        </div>
      {r.data?.can.write && tab === 'register' && <>
        <input type="date" aria-label={F.through} className={field} value={through} onChange={(x) => x.target.value && setThrough(x.target.value)} dir="ltr" />
        <Button size="sm" variant="secondary" onClick={() => void book()} data-depreciate>{F.book}</Button>
        <Button size="sm" variant="ghost" onClick={() => setImporting(true)} data-import-assets><FileSpreadsheet className="size-3.5" />{R.import}</Button>
        <Button size="sm" variant="secondary" onClick={() => setAdding(true)} data-new-asset><Plus className="size-3.5" />{F.add}</Button>
      </>}
      </div>
      <Loaded r={r}>{(d) => tab === 'classes' ? <Classes le={e.id} d={d} /> : tab === 'held' ? <Held d={d} /> : tab === 'roll' ? <RollForward le={e.id} /> : (<>
        <p className="border-b border-line bg-info-soft px-4 py-1.5 text-xs text-info">{F.hint}</p>
        {d.items.length === 0 ? <EmptyState title={F.none} /> : (
          <div className="overflow-x-auto"><table className="w-full min-w-[48rem] text-sm" data-assets>
            <thead className="bg-surface-2 text-2xs text-fg-2"><tr className="[&>th]:px-3 [&>th]:py-1.5 [&>th]:text-start [&>th]:font-medium"><th>{F.asset}</th><th>{R.custodian}</th><th>{F.method}</th><th>{F.cost}</th><th>{F.accumulated}</th><th>{F.bookValue}</th><th>{F.state}</th><th /></tr></thead>
            <tbody className="divide-y divide-line">{d.items.map((a) => (<Fragment key={a.id}>
              <tr className="cursor-pointer [&>td]:px-3 [&>td]:py-1.5 hover:bg-surface-2/60" onClick={() => setOpen(open === a.id ? null : a.id)} data-asset-row={a.code}>
                <td><span className="num">{a.code}</span> · {a.name}{a.tag && <span className="ms-2 rounded bg-surface-2 px-1 font-mono text-2xs text-fg-2" data-tag><bdi>{a.tag}</bdi></span>}<div className="text-2xs text-fg-3">{fmt.date(a.inService)}{fmt.sep}{a.assetAccount}{a.category ? `${fmt.sep}${a.category}` : ''}</div></td>
                <td className="text-xs"><bdi>{a.custodian ?? '—'}</bdi>{a.location && <span className="block text-2xs text-fg-3"><bdi>{a.location}</bdi></span>}</td>
                <td className="text-xs">{!a.depreciable ? <Badge tone="neutral">{R.land}</Badge> : a.method === 'straight' ? fill(F.straightN, { n: fmt.num(a.lifeMonths ?? 0) }) : a.method === 'units' ? fill(F.cycle.unitsN, { n: fmt.num(Number(a.unitsTotal)) }) : fill(F.decliningN, { r: fmt.num(Number(a.rate)) })}{a.depreciateFrom && <span className="ms-1"><Badge tone="info">{R.openingBadge}</Badge></span>}{a.idle && <span className="ms-1" data-idle-badge><Badge tone="warning">{F.cycle.idleBadge}</Badge></span>}</td>
                <td className="num" data-cost>{fmt.num(Number(a.costNow))}</td><td className="num" data-accumulated>{fmt.num(Number(a.accumulated))}</td><td className="num" data-book-value>{fmt.num(Number(a.bookValue))}</td>
                <td><span data-state={a.exitReason ?? a.state}><Badge tone={a.state === 'active' ? 'success' : 'neutral'}>{a.exitReason ? F.cycle.reasons[a.exitReason] : F.states[a.state]}</Badge></span></td>
                <td className="whitespace-nowrap text-end">{d.can.write && a.state === 'active' && <>
                  <Button size="sm" variant="ghost" onClick={(z) => { z.stopPropagation(); setMoving(a); }} data-move>{R.move}</Button>
                  <Button size="sm" variant="ghost" onClick={(z) => { z.stopPropagation(); setDisposing(a); }} data-dispose>{F.dispose}</Button></>}</td>
              </tr>
              {open === a.id && <tr><td colSpan={8} className="bg-surface-2 px-3 py-2">
                {/* on a phone the card stays in view while the wide table scrolls */}
                <div className="sticky start-0 max-w-[calc(100vw-3rem)] sm:static sm:max-w-none">
                <AssetCard le={e.id} a={a} />
                <ul className="mt-3 space-y-0.5 text-xs">{Number(a.openingAccumulated) > 0 && <li>{R.openingAccumulated}: {fmt.num(Number(a.openingAccumulated))}{fmt.sep}{R.openingMonths}: {fmt.num(a.openingMonths)}</li>}
                  {a.lines.length === 0 ? <li className="text-fg-3">{F.nothingBooked}</li> : a.lines.map((l) => <li key={l.periodEnd}>{fmt.date(l.periodEnd)}{fmt.sep}{fmt.num(Number(l.amount))}{fmt.sep}<button type="button" className="text-accent-text hover:underline" onClick={(z) => { z.stopPropagation(); navigate(`/finance/voucher/${l.voucherId}`); }}>{F.voucher}</button></li>)}
                  {a.disposalVoucherId && <li>{fill(F.disposedOn, { d: fmt.date(a.disposedOn!) })}{fmt.sep}<button type="button" className="text-accent-text hover:underline" onClick={(z) => { z.stopPropagation(); navigate(`/finance/voucher/${a.disposalVoucherId}`); }}>{F.voucher}</button></li>}</ul>
                {a.moves.length > 0 && <div className="mt-2" data-moves><b className="text-xs">{R.moves}</b><ul className="text-xs">{a.moves.map((m, i) => <li key={i}>{fmt.date(m.date)}{fmt.sep}<bdi>{m.fromCustodian ?? '—'} → {m.toCustodian ?? '—'}</bdi>{(m.fromLocation || m.toLocation) && `${fmt.sep}${m.fromLocation ?? '—'} → ${m.toLocation ?? '—'}`}{JSON.stringify(m.fromDetails) !== JSON.stringify(m.toDetails) && `${fmt.sep}${m.fromDetails.filter(Boolean).join(' ') || '—'} → ${m.toDetails.filter(Boolean).join(' ') || '—'}`}{m.note ? ` — ${m.note}` : ''}</li>)}</ul></div>}
                </div>
              </td></tr>}
            </Fragment>))}</tbody>
          </table></div>
        )}
        {adding && <NewAsset le={e.id} std={d.book.standard} decimals={d.book.decimals} classes={d.classes.filter((c) => c.active)} onClose={() => setAdding(false)} />}
        {importing && <ImportOpening le={e.id} classes={d.classes} onClose={() => setImporting(false)} />}
        {disposing && <Dispose a={disposing} defaults={d.defaults} decimals={d.book.decimals} classes={d.classes.filter((c) => c.active)} onClose={() => setDisposing(null)} />}
        {moving && <MoveDialog a={moving} onClose={() => setMoving(null)} />}
      </>)}</Loaded>
    </Panel>
  );
}

function NewAsset({ le, std, decimals, classes, onClose }: { le: string; std: 'ir' | 'fr'; decimals: number; classes: AssetClass[]; onClose: () => void }) {
  const { t, fmt } = useT();
  const F = t.assets; const R = F.reg;
  const [cls, setCls] = useState('');
  const [code, setCode] = useState(''); const [name, setName] = useState(''); const [tag, setTag] = useState(''); const [cost, setCost] = useState(''); const [residual, setResidual] = useState('0');
  const [depreciable, setDepreciable] = useState(true);
  const [method, setMethod] = useState<'straight' | 'declining' | 'units'>('straight'); const [life, setLife] = useState('60'); const [rate, setRate] = useState('25'); const [units, setUnits] = useState('');
  const [inService, setInService] = useState(today()); const [startRule, setStartRule] = useState<'same' | 'next'>('same');
  const [assetAcc, setAssetAcc] = useState(std === 'ir' ? '121004' : '215400'); const [accAcc, setAccAcc] = useState(std === 'ir' ? '121103' : '281540'); const [expAcc, setExpAcc] = useState(std === 'ir' ? '611303' : '681100'); const [detail, setDetail] = useState('');
  const [custodian, setCustodian] = useState(''); const [location, setLocation] = useState('');
  const [opening, setOpening] = useState(false); const [openAcc, setOpenAcc] = useState('0'); const [openMonths, setOpenMonths] = useState('0'); const [from, setFrom] = useState(today());
  const pick = (id: string) => {
    setCls(id);
    const c = classes.find((x) => x.id === id);
    if (!c) return;
    setAssetAcc(c.assetAccount); setDepreciable(c.depreciable);
    if (c.depreciable) { if (c.accumulatedAccount) setAccAcc(c.accumulatedAccount); if (c.expenseAccount) setExpAcc(c.expenseAccount); if (c.method) setMethod(c.method); if (c.lifeMonths) setLife(String(c.lifeMonths)); if (c.rate) setRate(c.rate); }
  };
  const chosen = classes.find((x) => x.id === cls);
  const c = clean(cost); const res = clean(residual) || '0'; const oa = clean(openAcc) || '0'; const om = Number(clean(openMonths) || 0);
  const terms = { cost: c || '0', residual: res, lifeMonths: method === 'straight' ? Number(life) : null, rate: method === 'declining' ? clean(rate) : null };
  const first = depreciable && Number(c) > 0 && method !== 'units' ? nextDepreciation({ ...terms, method }, opening ? om : 0, opening ? oa : '0', decimals) : '0';
  const openingOk = !opening || (Number(oa) <= Number(c) - Number(res) && (!depreciable ? Number(oa) === 0 : true) && Number.isInteger(om) && om >= 0 && (method !== 'straight' || !depreciable || om < Number(life) || Number(oa) >= Number(c) - Number(res)) && (method !== 'straight' || !depreciable || om <= Number(life)) && from >= inService);
  const ok = code.trim().length > 0 && name.trim().length >= 2 && Number(c) > 0 && Number(res) < Number(c) && acct(assetAcc) && openingOk
    && (!depreciable || (acct(accAcc) && acct(expAcc) && (method === 'straight' ? Number(life) >= 1 && Number(life) <= 1200 : method === 'units' ? Number(clean(units)) > 0 : Number(clean(rate)) > 0 && Number(clean(rate)) <= 100)));
  return (
    <FormDialog open wide onOpenChange={(o) => { if (!o) onClose(); }} title={F.add} description={F.addHelp} submitLabel={t.common.save} canSubmit={ok}
      onSubmit={async () => { await api('POST', `/finance/entities/${le}/assets`, { body: { code: code.trim(), name: name.trim(), category: null, classId: cls || null, tag: tag.trim() || null, depreciable, assetAccount: assetAcc, accumulatedAccount: depreciable ? accAcc : '', expenseAccount: depreciable ? expAcc : '', details: [detail.trim() || null], cost: c, residual: res, method, lifeMonths: method === 'straight' ? Number(life) : null, rate: method === 'declining' ? clean(rate) : null, unitsTotal: method === 'units' ? clean(units) : null, inService, startRule,
        custodian: custodian.trim() || null, location: location.trim() || null, ...(opening ? { openingAccumulated: oa, openingMonths: om, depreciateFrom: from } : {}) } }); invalidate('finance'); onClose(); }}>
      <div className="grid gap-3 sm:grid-cols-3">
        <SelectField label={R.cls} value={cls} onChange={pick} options={[{ value: '', label: R.noClass }, ...classes.map((x) => ({ value: x.id, label: `${x.code} · ${x.name}` }))]} />
        <TextField label={F.code} value={code} onChange={setCode} dir="ltr" />
        <TextField label={F.name} value={name} onChange={setName} />
        <TextField label={`${R.tag}${chosen ? ` (${fill(R.tagAuto, { t: chosen.nextTag })})` : ''}`} value={tag} onChange={setTag} dir="ltr" optional />
        <TextField label={F.cost} value={cost} onChange={setCost} inputMode="numeric" dir="ltr" />
        <TextField label={F.residual} value={residual} onChange={setResidual} inputMode="numeric" dir="ltr" />
        <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1" checked={!depreciable} onChange={(x) => setDepreciable(!x.target.checked)} data-land /><span>{R.land}<span className="block text-2xs text-fg-2">{R.landHelp}</span></span></label>
        {depreciable && <>
          <SelectField label={F.method} value={method} onChange={(v) => setMethod(v as typeof method)} options={[{ value: 'straight', label: F.methods.straight }, { value: 'declining', label: F.methods.declining }, { value: 'units', label: F.cycle.units }]} />
          {method === 'straight' ? <TextField label={F.life} value={life} onChange={setLife} inputMode="numeric" dir="ltr" /> : method === 'units' ? <TextField label={F.cycle.unitsTotal} value={units} onChange={setUnits} inputMode="numeric" dir="ltr" /> : <TextField label={F.rate} value={rate} onChange={setRate} inputMode="numeric" dir="ltr" />}
        </>}
        <label className="grid gap-1 text-sm">{F.inService}<input type="date" className={field} value={inService} onChange={(x) => setInService(x.target.value)} aria-label={F.inService} dir="ltr" /></label>
        {depreciable && !opening && <SelectField label={F.startRule} value={startRule} onChange={(v) => setStartRule(v as typeof startRule)} options={[{ value: 'same', label: F.starts.same }, { value: 'next', label: F.starts.next }]} />}
        <TextField label={F.assetAccount} value={assetAcc} onChange={setAssetAcc} inputMode="numeric" dir="ltr" />
        {depreciable && <><TextField label={F.accumulatedAccount} value={accAcc} onChange={setAccAcc} inputMode="numeric" dir="ltr" /><TextField label={F.expenseAccount} value={expAcc} onChange={setExpAcc} inputMode="numeric" dir="ltr" /></>}
        <TextField label={R.costCenter} value={detail} onChange={setDetail} dir="ltr" optional />
        <TextField label={R.custodian} value={custodian} onChange={setCustodian} optional />
        <TextField label={R.location} value={location} onChange={setLocation} optional />
      </div>
      <label className="flex items-start gap-2 rounded-lg border border-line p-2 text-sm"><input type="checkbox" className="mt-1" checked={opening} onChange={(x) => setOpening(x.target.checked)} data-opening-asset /><span>{R.opening}<span className="block text-2xs text-fg-2">{R.openingHelp}</span></span></label>
      {opening && <div className="grid gap-3 sm:grid-cols-3">
        {depreciable && <TextField label={R.openingAccumulated} value={openAcc} onChange={setOpenAcc} inputMode="numeric" dir="ltr" />}
        {depreciable && <TextField label={R.openingMonths} value={openMonths} onChange={setOpenMonths} inputMode="numeric" dir="ltr" />}
        <label className="grid gap-1 text-sm">{R.depreciateFrom}<input type="date" className={field} value={from} onChange={(x) => setFrom(x.target.value)} aria-label={R.depreciateFrom} dir="ltr" /></label>
      </div>}
      {Number(first) > 0 && <p className="text-xs text-fg-2" data-first-depreciation>{fill(F.firstText, { a: fmt.num(Number(first)) })}</p>}
    </FormDialog>
  );
}

function MoveDialog({ a, onClose }: { a: Asset; onClose: () => void }) {
  const { t } = useT();
  const R = t.assets.reg;
  const [date, setDate] = useState(today());
  const [custodian, setCustodian] = useState(a.custodian ?? ''); const [location, setLocation] = useState(a.location ?? ''); const [cc, setCc] = useState(a.details[0] ?? ''); const [note, setNote] = useState('');
  const same = custodian.trim() === (a.custodian ?? '') && location.trim() === (a.location ?? '') && cc.trim() === (a.details[0] ?? '');
  return (
    <FormDialog open onOpenChange={(o) => { if (!o) onClose(); }} title={fill(R.moveTitle, { c: a.tag ?? a.code })} description={R.moveHelp} submitLabel={R.move} canSubmit={!same}
      onSubmit={async () => { await api('POST', `/finance/assets/${a.id}/move`, { body: { date, custodian: custodian.trim() || null, location: location.trim() || null, details: [cc.trim() || null, ...a.details.slice(1)], note: note.trim() || null, expectedVersion: a.version } }); invalidate('finance'); onClose(); }}>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="grid gap-1 text-sm">{t.assets.date}<input type="date" className={field} value={date} onChange={(x) => setDate(x.target.value)} aria-label={t.assets.date} dir="ltr" /></label>
        <TextField label={R.custodian} value={custodian} onChange={setCustodian} />
        <TextField label={R.location} value={location} onChange={setLocation} />
        <TextField label={R.costCenter} value={cc} onChange={setCc} dir="ltr" />
        <TextField label={R.note} value={note} onChange={setNote} optional />
      </div>
      {same && <p className="text-xs text-fg-3">{R.nothingChanges}</p>}
    </FormDialog>
  );
}

function ImportOpening({ le, classes, onClose }: { le: string; classes: AssetClass[]; onClose: () => void }) {
  const { t, fmt } = useT();
  const R = t.assets.reg;
  const toast = useToast();
  const [text, setText] = useState(''); const [from, setFrom] = useState(today());
  const p = useMemo(() => parseAssetPaste(text), [text]);
  const known = new Set(classes.filter((c) => c.active).map((c) => c.code));
  const unknown = p.rows.filter((x) => !known.has(x.cls));
  const ok = p.rows.length > 0 && p.issues.length === 0 && unknown.length === 0;
  return (
    <FormDialog open wide onOpenChange={(o) => { if (!o) onClose(); }} title={R.importTitle} description={R.importHelp} submitLabel={R.import} canSubmit={ok}
      onSubmit={async () => { const x = await api<{ created: number }>('POST', `/finance/entities/${le}/assets/import`, { body: { rows: p.rows, depreciateFrom: from } }); invalidate('finance'); toast(fill(R.importDone, { n: fmt.num(x.created) })); onClose(); }}>
      <label className="grid gap-1 text-sm">{R.paste}<textarea aria-label={R.paste} className="min-h-32 rounded-lg border border-line-input bg-surface p-2 font-mono text-xs" dir="ltr" value={text} onChange={(x) => setText(x.target.value)} /></label>
      <label className="grid gap-1 text-sm sm:w-1/3">{R.depreciateFrom}<input type="date" className={field} value={from} onChange={(x) => setFrom(x.target.value)} aria-label={R.depreciateFrom} dir="ltr" /></label>
      <div className="text-xs" data-import-check>
        {p.rows.length > 0 && <span className="text-success" data-ready>{fill(R.readyN, { n: fmt.num(p.rows.length - unknown.length) })}</span>}
        <ul className="mt-1 text-danger">{p.issues.map((x) => <li key={x.row} data-issue={x.row}>{fill(R.issueRow, { r: fmt.num(x.row), i: R.issues[x.issue] })}</li>)}
          {unknown.map((x) => <li key={x.code} data-unknown-class={x.cls}>{x.code}: {R.cls} «{x.cls}» ?</li>)}</ul>
      </div>
    </FormDialog>
  );
}

function Classes({ le, d }: { le: string; d: List }) {
  const { t, fmt } = useT();
  const F = t.assets; const R = F.reg;
  const [edit, setEdit] = useState<AssetClass | 'new' | null>(null);
  return (
    <div>
      <div className="flex items-center justify-between border-b border-line px-4 py-2"><p className="text-xs text-fg-2">{R.classesHelp}</p>{d.can.write && <Button size="sm" variant="secondary" onClick={() => setEdit('new')} data-new-class><Plus className="size-3.5" />{R.classAdd}</Button>}</div>
      {d.classes.length === 0 ? <EmptyState title={R.noClasses} /> : (
        <div className="overflow-x-auto"><table className="w-full min-w-[40rem] text-sm" data-classes>
          <thead className="bg-surface-2 text-2xs text-fg-2"><tr className="[&>th]:px-3 [&>th]:py-1.5 [&>th]:text-start [&>th]:font-medium"><th>{R.classCode}</th><th>{F.name}</th><th>{F.method}</th><th>{F.assetAccount}</th><th>{R.nextTag}</th><th /></tr></thead>
          <tbody className="divide-y divide-line">{d.classes.map((c) => (
            <tr key={c.id} className="[&>td]:px-3 [&>td]:py-1.5" data-class={c.code}>
              <td className="font-mono text-xs">{c.code}</td><td>{c.name}{!c.active && <span className="ms-1"><Badge tone="neutral">—</Badge></span>}</td>
              <td className="text-xs">{!c.depreciable ? R.land : c.method === 'straight' ? fill(F.straightN, { n: fmt.num(c.lifeMonths ?? 0) }) : fill(F.decliningN, { r: fmt.num(Number(c.rate)) })}</td>
              <td className="num text-xs">{c.assetAccount}{c.accumulatedAccount ? ` / ${c.accumulatedAccount} / ${c.expenseAccount}` : ''}</td><td className="font-mono text-xs" data-next-tag>{c.nextTag}</td>
              <td className="text-end">{d.can.write && <Button size="sm" variant="ghost" onClick={() => setEdit(c)}>{t.common.edit}</Button>}</td>
            </tr>))}</tbody>
        </table></div>)}
      {edit && <ClassDialog le={le} c={edit === 'new' ? null : edit} std={d.book.standard} onClose={() => setEdit(null)} />}
    </div>
  );
}

function ClassDialog({ le, c, std, onClose }: { le: string; c: AssetClass | null; std: 'ir' | 'fr'; onClose: () => void }) {
  const { t } = useT();
  const F = t.assets; const R = F.reg;
  const [code, setCode] = useState(c?.code ?? ''); const [name, setName] = useState(c?.name ?? ''); const [prefix, setPrefix] = useState(c?.tagPrefix ?? '');
  const [depreciable, setDepreciable] = useState(c?.depreciable ?? true);
  const [method, setMethod] = useState<'straight' | 'declining'>(c?.method ?? 'straight'); const [life, setLife] = useState(String(c?.lifeMonths ?? 60)); const [rate, setRate] = useState(c?.rate ?? '25');
  const [assetAcc, setAssetAcc] = useState(c?.assetAccount ?? (std === 'ir' ? '121004' : '215400')); const [accAcc, setAccAcc] = useState(c?.accumulatedAccount ?? (std === 'ir' ? '121103' : '281540')); const [expAcc, setExpAcc] = useState(c?.expenseAccount ?? (std === 'ir' ? '611303' : '681100'));
  const [active, setActive] = useState(c?.active ?? true);
  const ok = !!code.trim() && name.trim().length >= 2 && /^[A-Za-z0-9]{1,12}$/.test(prefix) && acct(assetAcc) && (!depreciable || (acct(accAcc) && acct(expAcc) && (method === 'straight' ? Number(life) >= 1 && Number(life) <= 1200 : Number(clean(rate)) > 0 && Number(clean(rate)) <= 100)));
  return (
    <FormDialog open wide onOpenChange={(o) => { if (!o) onClose(); }} title={c ? R.classEdit : R.classAdd} description={R.classesHelp} submitLabel={t.common.save} canSubmit={ok}
      onSubmit={async () => { const body = { code: code.trim(), name: name.trim(), assetAccount: assetAcc, accumulatedAccount: depreciable ? accAcc : null, expenseAccount: depreciable ? expAcc : null, depreciable, method: depreciable ? method : null, lifeMonths: depreciable && method === 'straight' ? Number(life) : null, rate: depreciable && method === 'declining' ? clean(rate) : null, tagPrefix: prefix, active, ...(c ? { expectedVersion: c.version } : {}) };
        await api(c ? 'PUT' : 'POST', c ? `/finance/entities/${le}/asset-classes/${c.id}` : `/finance/entities/${le}/asset-classes`, { body }); invalidate('finance'); onClose(); }}>
      <div className="grid gap-3 sm:grid-cols-3">
        <TextField label={R.classCode} value={code} onChange={setCode} dir="ltr" />
        <TextField label={F.name} value={name} onChange={setName} />
        <TextField label={R.tagPrefix} value={prefix} onChange={setPrefix} dir="ltr" />
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={depreciable} onChange={(x) => setDepreciable(x.target.checked)} data-class-depreciable />{R.depreciable}</label>
        {depreciable && <><SelectField label={F.method} value={method} onChange={(v) => setMethod(v as typeof method)} options={[{ value: 'straight', label: F.methods.straight }, { value: 'declining', label: F.methods.declining }]} />
          {method === 'straight' ? <TextField label={F.life} value={life} onChange={setLife} inputMode="numeric" dir="ltr" /> : <TextField label={F.rate} value={rate} onChange={setRate} inputMode="numeric" dir="ltr" />}</>}
        <TextField label={F.assetAccount} value={assetAcc} onChange={setAssetAcc} inputMode="numeric" dir="ltr" />
        {depreciable && <><TextField label={F.accumulatedAccount} value={accAcc} onChange={setAccAcc} inputMode="numeric" dir="ltr" /><TextField label={F.expenseAccount} value={expAcc} onChange={setExpAcc} inputMode="numeric" dir="ltr" /></>}
        {c && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={active} onChange={(x) => setActive(x.target.checked)} />{t.pos.active}</label>}
      </div>
    </FormDialog>
  );
}

function Held({ d }: { d: List }) {
  const { t, fmt } = useT();
  const R = t.assets.reg;
  const groups = useMemo(() => {
    const m = new Map<string, Asset[]>();
    for (const a of d.items.filter((x) => x.state === 'active')) { const k = a.custodian ?? ''; m.set(k, [...(m.get(k) ?? []), a]); }
    return [...m.entries()].sort(([a], [b]) => (a === '' ? 1 : b === '' ? -1 : a.localeCompare(b)));
  }, [d]);
  if (!groups.length) return <EmptyState title={t.assets.none} />;
  return (
    <div className="flex flex-col gap-3 p-4" data-held>
      <div className="flex items-center justify-between"><p className="text-xs text-fg-2">{R.heldHelp}</p><Button size="sm" variant="ghost" onClick={() => window.print()}>{R.print}</Button></div>
      {groups.map(([who, xs]) => (
        <section key={who || '—'} className="rounded-lg border border-line" data-held-by={who || 'none'}>
          <h3 className="flex flex-wrap items-center gap-2 border-b border-line px-3 py-1.5 text-sm font-semibold"><bdi>{who || R.nobody}</bdi><span className="text-xs font-normal text-fg-2" data-held-sum>{fill(R.heldN, { n: fmt.num(xs.length), b: fmt.num(xs.reduce((s, a) => s + Number(a.bookValue), 0)) })}</span></h3>
          <ul className="divide-y divide-line px-3 text-xs">{xs.map((a) => <li key={a.id} className="flex flex-wrap gap-2 py-1"><span className="font-mono"><bdi>{a.tag ?? a.code}</bdi></span><bdi>{a.name}</bdi>{a.location && <bdi className="text-fg-3">{a.location}</bdi>}<span className="num ms-auto">{fmt.num(Number(a.bookValue))}</span></li>)}</ul>
        </section>))}
    </div>
  );
}

function Dispose({ a, defaults, decimals, classes, onClose }: { a: Asset; defaults: { gain: string | null; loss: string | null }; decimals: number; classes: AssetClass[]; onClose: () => void }) {
  const { t, fmt } = useT();
  const F = t.assets; const C = F.cycle;
  const [reason, setReason] = useState<ExitReason>('sale');
  const [date, setDate] = useState(today()); const [proceeds, setProceeds] = useState('0'); const [to, setTo] = useState('111001'); const [note, setNote] = useState('');
  const [gain, setGain] = useState(defaults.gain ?? ''); const [loss, setLoss] = useState(defaults.loss ?? '');
  const [rCode, setRCode] = useState(''); const [rName, setRName] = useState(''); const [rCls, setRCls] = useState(classes[0]?.id ?? ''); const [rValue, setRValue] = useState('');
  const [cashDir, setCashDir] = useState<'none' | 'in' | 'out'>('none'); const [cash, setCash] = useState(''); const [cashAcc, setCashAcc] = useState('111001');
  const exchange = reason === 'exchange';
  const p = reason === 'donation' || exchange ? '0' : clean(proceeds) || '0';
  const v = clean(rValue) || '0'; const cs = clean(cash) || '0';
  const rc = classes.find((c) => c.id === rCls);
  const preview = exitLines({ cost: a.costNow, accumulated: a.accumulated, assetAccount: a.assetAccount, accumulatedAccount: a.accumulatedAccount || a.assetAccount, gainAccount: gain, lossAccount: loss,
    incoming: [...(Number(p) > 0 ? [{ account: to, amount: p }] : []), ...(exchange && rc ? [{ account: rc.assetAccount, amount: v }] : []), ...(exchange && cashDir === 'in' ? [{ account: cashAcc, amount: cs }] : [])],
    outgoing: exchange && cashDir === 'out' ? [{ account: cashAcc, amount: cs }] : [] }, decimals, null);
  const result = Number(preview.result);
  const ok = isAmt(p) && acct(gain) && acct(loss) && (Number(p) === 0 || acct(to))
    && (!exchange || (rCode.trim().length > 0 && rName.trim().length >= 2 && !!rc && isAmt(v) && Number(v) > 0 && (cashDir === 'none' || (isAmt(cs) && Number(cs) > 0 && acct(cashAcc)))));
  const proceedsLabel = reason === 'theft' || reason === 'fire' ? C.claim : F.proceeds;
  return (
    <FormDialog open wide onOpenChange={(o) => { if (!o) onClose(); }} title={fill(F.disposeTitle, { c: a.code })} description={F.disposeHelp} submitLabel={F.dispose} canSubmit={ok}
      onSubmit={async () => { await api('POST', `/finance/assets/${a.id}/dispose`, { body: { date, reason, proceeds: p, proceedsAccount: Number(p) > 0 ? to : null, gainAccount: gain, lossAccount: loss, note: note.trim() || null, expectedVersion: a.version,
        ...(exchange ? { received: { code: rCode.trim(), name: rName.trim(), classId: rCls, value: v }, cash: cashDir === 'none' ? null : { amount: cs, direction: cashDir, account: cashAcc } } : {}) } }); invalidate('finance'); onClose(); }}>
      <div className="grid gap-3 sm:grid-cols-3">
        <SelectField label={C.reason} value={reason} onChange={(x) => setReason(x as ExitReason)} options={EXIT_REASONS.map((x) => ({ value: x, label: C.reasons[x] }))} />
        <label className="grid gap-1 text-sm">{F.date}<input type="date" className={field} value={date} onChange={(x) => setDate(x.target.value)} aria-label={F.date} dir="ltr" /></label>
        {reason !== 'donation' && !exchange && <TextField label={proceedsLabel} value={proceeds} onChange={setProceeds} inputMode="numeric" dir="ltr" />}
        {Number(p) > 0 && <TextField label={reason === 'theft' || reason === 'fire' ? C.claimAccount : F.proceedsAccount} value={to} onChange={setTo} inputMode="numeric" dir="ltr" />}
        <TextField label={F.gainAccount} value={gain} onChange={setGain} inputMode="numeric" dir="ltr" />
        <TextField label={F.lossAccount} value={loss} onChange={setLoss} inputMode="numeric" dir="ltr" />
        <TextField label={C.note} value={note} onChange={setNote} optional />
      </div>
      {exchange && <fieldset className="grid gap-3 rounded-lg border border-line p-2 sm:grid-cols-3" data-exchange>
        <legend className="px-1 text-xs font-semibold">{C.received}</legend>
        <TextField label={C.receivedCode} value={rCode} onChange={setRCode} dir="ltr" />
        <TextField label={C.receivedName} value={rName} onChange={setRName} />
        <SelectField label={C.receivedClass} value={rCls} onChange={setRCls} options={classes.map((c) => ({ value: c.id, label: `${c.code} · ${c.name}` }))} />
        <TextField label={C.receivedValue} value={rValue} onChange={setRValue} inputMode="numeric" dir="ltr" />
        <SelectField label={C.cash} value={cashDir} onChange={(x) => setCashDir(x as typeof cashDir)} options={[{ value: 'none', label: C.cashNone }, { value: 'out', label: C.cashOut }, { value: 'in', label: C.cashIn }]} />
        {cashDir !== 'none' && <><TextField label={C.cashAmount} value={cash} onChange={setCash} inputMode="numeric" dir="ltr" /><TextField label={C.cashAccount} value={cashAcc} onChange={setCashAcc} inputMode="numeric" dir="ltr" /></>}
      </fieldset>}
      <p className={`text-xs ${result >= 0 ? 'text-success' : 'text-danger'}`} data-disposal-result>{fill(F.bookValueText, { b: fmt.num(Number(a.bookValue)) })} {result >= 0 ? fill(F.gainText, { a: fmt.num(result) }) : fill(F.lossText, { a: fmt.num(-result) })}</p>
    </FormDialog>
  );
}
const isAmt = (v: string) => /^\d+(\.\d+)?$/.test(v);
