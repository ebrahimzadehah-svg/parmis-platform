/* Employment decrees (ADR-097 P-01; F-13-payroll.md §7.1 "Contract"): the list of an employer's decrees and a new
   decree whose legal floor is checked while it is typed (UP-04): below the minimum daily wage or a statutory allowance,
   the save stays off and the reason is shown. One person writes, another issues; an issued decree is never edited. */
import { useEffect, useState } from 'react';
import { FileSignature, Plus } from 'lucide-react';
import { Badge, Button, Panel, cn } from '@pax/ui';
import { api } from '@/lib/api';
import { invalidate, useResource } from '@/lib/data';
import { fill, useT } from '@/lib/i18n';
import { Field, FormDialog, SelectField, TextField, errorText, useToast } from '@/lib/ui';
import { Loaded, usePeople } from '../common';
import { useShowAmounts, type PayEntity } from './payroll';

interface Decree {
  id: string; employeeId: string; name: string; no: number; validFrom: string; validTo: string | null; state: 'draft' | 'issued' | 'superseded' | 'cancelled'; contractType: string;
  terms: { dailyWage: string; seniorityDaily: string; housing: string | null; food: string | null; marriage: string | null; married: boolean; children: number; hardWork: boolean; shift: string; taxReduction: string; agreedNet?: string | null } | null;
  insuranceNo: string | null; workshopCode: string | null; preparedBy: string | null; issuedBy: string | null; canIssue: boolean; canCancel: boolean;
}
interface List { items: Decree[]; can: Record<string, boolean>; employees: { id: string; name: string; status: string }[] }
const TONE: Record<Decree['state'], 'neutral' | 'success' | 'warning' | 'danger'> = { draft: 'warning', issued: 'success', superseded: 'neutral', cancelled: 'danger' };

export function DecreesPanel({ entity }: { entity: PayEntity }) {
  const { t, fmt } = useT();
  const P = t.payroll; const D = P.decrees;
  const toast = useToast();
  const name = usePeople();
  const [show] = useShowAmounts();
  const r = useResource((signal) => api<List>('GET', `/hr/payroll/decrees?legalEntityId=${entity.id}`, { signal }), [entity.id], ['payroll']);
  const [adding, setAdding] = useState(false);
  const [cancelling, setCancelling] = useState<Decree | null>(null);
  const [reason, setReason] = useState('');
  return (
    <Loaded r={r}>{(d) => (
      <>
        <Panel title={D.title} icon={<FileSignature className="size-4" />} kind="people" flush meta={fmt.num(d.items.length)}
          actions={d.can.prepare ? <Button size="sm" variant="primary" onClick={() => setAdding(true)} data-testid="decree-new"><Plus className="size-3.5" />{D.new}</Button> : undefined}>
          <p className="border-b border-line bg-info-soft px-4 py-1.5 text-xs text-info">{D.secondPerson}</p>
          {d.items.length === 0 ? <p className="p-4 text-sm text-fg-2" data-decrees-empty>{D.empty}</p> : (
            <div className="overflow-x-auto scroll-thin">
              <table className="w-full min-w-[760px] text-sm" data-decrees>
                <thead className="bg-surface-2 text-2xs text-fg-2"><tr className="[&>th]:px-3 [&>th]:py-2 [&>th]:text-start [&>th]:font-medium"><th>{D.employee}</th><th>{D.no}</th><th>{D.validFrom}</th><th>{D.contractType}</th><th>{D.dailyWage}</th><th>{t.common.status}</th><th>{P.preparedBy}</th><th /></tr></thead>
                <tbody className="divide-y divide-line">{d.items.map((x) => (
                  <tr key={x.id} data-decree={`${x.name}#${x.no}`} data-state={x.state}>
                    <td className="px-3 py-2 font-semibold">{x.name}</td>
                    <td className="num px-3 py-2">{fmt.num(x.no)}</td>
                    <td className="px-3 py-2">{fmt.date(x.validFrom)}{x.validTo ? ` – ${fmt.date(x.validTo)}` : ''}</td>
                    <td className="px-3 py-2">{(D.ct as Record<string, string>)[x.contractType] ?? x.contractType}</td>
                    <td className="num px-3 py-2">{x.terms && show ? fmt.dec(x.terms.dailyWage) : '•••'}{x.terms?.agreedNet && show && <p className="text-2xs text-fg-3" data-agreed={x.terms.agreedNet}>{fill(D.agreedOn, { n: fmt.dec(x.terms.agreedNet) })}</p>}</td>
                    <td className="px-3 py-2"><Badge tone={TONE[x.state]}>{(D.st as Record<string, string>)[x.state]}</Badge></td>
                    <td className="px-3 py-2 text-xs text-fg-2">{name(x.preparedBy) ?? '—'}{x.issuedBy ? ` → ${name(x.issuedBy) ?? '—'}` : ''}</td>
                    <td className="px-3 py-2 text-end">
                      {x.canIssue && <Button size="sm" variant="primary" data-issue-decree={x.name} onClick={() => void api('POST', `/hr/payroll/decrees/${x.id}/issue`, {}).then(() => invalidate('payroll')).catch((e) => toast(errorText(t, e), 'danger'))}>{D.issue}</Button>}
                      {x.canCancel && <Button size="sm" variant="ghost" onClick={() => { setReason(''); setCancelling(x); }}>{D.cancel}</Button>}
                    </td>
                  </tr>))}</tbody>
              </table>
            </div>
          )}
        </Panel>
        {adding && <DecreeDialog entity={entity} employees={d.employees.filter((e) => e.status === 'active')} onClose={() => setAdding(false)} />}
        <FormDialog open={!!cancelling} onOpenChange={(o) => { if (!o) setCancelling(null); }} title={D.cancelTitle} description={P.reasonHint} submitLabel={D.cancel} canSubmit={reason.trim().length >= 5}
          onSubmit={async () => { await api('POST', `/hr/payroll/decrees/${cancelling!.id}/cancel`, { body: { reason } }); invalidate('payroll'); }}>
          <TextField label={P.reason} value={reason} onChange={setReason} required />
        </FormDialog>
      </>
    )}</Loaded>
  );
}

function DecreeDialog({ entity, employees, onClose }: { entity: PayEntity; employees: { id: string; name: string }[]; onClose: () => void }) {
  const { t, fmt } = useT();
  const P = t.payroll; const D = P.decrees;
  const [f, setF] = useState({
    employeeId: employees[0]?.id ?? '', validFrom: '', validTo: '', contractType: 'permanent', dailyWage: '', seniorityDaily: '0', housing: '', food: '', marriage: '', married: false, children: '0',
    hardWork: false, shift: 'none', taxReduction: 'none', insuranceNo: '', nationalId: '', workshopCode: '', contractRef: '', note: '',
  });
  const set = (k: keyof typeof f) => (v: string | boolean) => setF((x) => ({ ...x, [k]: v }));
  const digits = (v: string) => v.replace(/[۰-۹]/g, (c) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(c))).replace(/[^\d]/g, '');
  const terms = { validFrom: f.validFrom, validTo: f.validTo || null, dailyWage: digits(f.dailyWage), seniorityDaily: digits(f.seniorityDaily) || '0', housing: digits(f.housing) || null, food: digits(f.food) || null, marriage: digits(f.marriage) || null, married: f.married, children: Number(digits(f.children) || '0') };
  const [check, setCheck] = useState<{ issues: string[]; minimum: string | null } | null>(null);
  const ready = /^\d{4}-\d{2}-\d{2}$/.test(f.validFrom) && terms.dailyWage.length > 0;
  /* UP-04: the legal floor while typing (debounced; the server's rules of that day) */
  useEffect(() => {
    if (!ready) { setCheck(null); return; }
    const h = setTimeout(() => { void api<{ issues: string[]; minimum: string | null }>('POST', '/hr/payroll/decrees/check', { body: terms, quiet: true }).then(setCheck).catch(() => setCheck(null)); }, 300);
    return () => clearTimeout(h);
  }, [JSON.stringify(terms), ready]);
  /* F-075: worked out from an agreed net (a proposal: the decree is still issued by a second person) */
  const els = useResource((signal) => api<{ elements: { code: string; kind: string; label: Record<string, string> }[] }>('GET', '/hr/payroll/rules', { signal }), [], ['payroll']);
  const { lang } = useT();
  const STATUTORY = new Set(['wage', 'seniority', 'housing', 'food', 'marriage', 'child', 'shift', 'overtime', 'holiday-work', 'night', 'eidi', 'severance', 'leave-buyout']);
  const ownEarnings = (els.data?.elements ?? []).filter((e) => e.kind === 'earning' && !STATUTORY.has(e.code));
  const [net, setNet] = useState({ on: false, agreed: '', residual: 'wage' as 'wage' | 'item', item: '' });
  const [items, setItems] = useState<{ code: string; amount: string; basis: 'monthly' | 'daily' }[]>([]);
  const [solved, setSolved] = useState<{ ok: boolean; issue: string | null; net: string | null; diff: string | null; tolerance: string; minimumNet: string; atCeiling: boolean; value: string | null } | null>(null);
  const [solveErr, setSolveErr] = useState<string | null>(null);
  const solve = async () => {
    setSolveErr(null);
    try {
      const r = await api<NonNullable<typeof solved> & { terms: { dailyWage: string; items: typeof items } | null }>('POST', '/hr/payroll/decrees/solve', { body: {
        legalEntityId: entity.id, validFrom: f.validFrom, agreedNet: digits(net.agreed), residual: net.residual, itemCode: net.residual === 'item' ? net.item || null : null,
        dailyWage: digits(f.dailyWage) || null, seniorityDaily: terms.seniorityDaily, housing: terms.housing, food: terms.food, marriage: terms.marriage, married: f.married, children: terms.children,
        hardWork: f.hardWork, shift: f.shift, taxReduction: f.taxReduction, items: [] } });
      setSolved(r);
      if (r.ok && r.terms) { setF((x) => ({ ...x, dailyWage: r.terms!.dailyWage })); setItems(r.terms.items); }
    } catch (e) { setSolveErr(errorText(t, e)); }
  };
  const ok = ready && !!check && check.issues.length === 0 && !!f.employeeId && (!net.on || !!solved?.ok);
  const floorText = (i: string) => fill((D.floor as Record<string, string>)[i] ?? i, { m: check?.minimum ? fmt.dec(check.minimum) : '' });
  const amount = (k: 'dailyWage' | 'seniorityDaily' | 'housing' | 'food' | 'marriage', label: string, hint?: string) => <TextField label={label} value={f[k]} onChange={set(k)} inputMode="numeric" dir="ltr" hint={hint ?? (digits(f[k]) ? fmt.dec(digits(f[k])) : undefined)} optional={k !== 'dailyWage'} required={k === 'dailyWage'} />;
  return (
    <FormDialog open wide onOpenChange={(o) => { if (!o) onClose(); }} title={D.new} description={D.hint} submitLabel={t.common.save} canSubmit={ok}
      onSubmit={async () => {
        await api('POST', '/hr/payroll/decrees', { body: { ...terms, employeeId: f.employeeId, legalEntityId: entity.id, contractType: f.contractType, hardWork: f.hardWork, shift: f.shift, taxReduction: f.taxReduction, items: net.on ? items : [],
          agreedNet: net.on && solved?.ok ? digits(net.agreed) : null, residual: net.on && solved?.ok ? net.residual : null,
          insuranceNo: f.insuranceNo || null, nationalId: digits(f.nationalId) || null, workshopCode: f.workshopCode || null, contractRef: f.contractRef || null, note: f.note || null } });
        invalidate('payroll');
      }}>
      <div className="grid gap-3 sm:grid-cols-2" data-decree-form>
        <SelectField label={D.employee} value={f.employeeId} onChange={set('employeeId')} options={employees.map((e) => ({ value: e.id, label: e.name }))} />
        <SelectField label={D.contractType} value={f.contractType} onChange={set('contractType')} options={Object.entries(D.ct).map(([v, l]) => ({ value: v, label: l }))} />
        <TextField label={D.validFrom} value={f.validFrom} onChange={set('validFrom')} type="date" required />
        <TextField label={D.validTo} value={f.validTo} onChange={set('validTo')} type="date" optional />
        {amount('dailyWage', D.dailyWage, check?.minimum ? fill(D.minimum, { m: fmt.dec(check.minimum) }) : undefined)}
        {amount('seniorityDaily', D.seniorityDaily)}
        {amount('housing', D.housing, D.statutory)}
        {amount('food', D.food, D.statutory)}
        <Field label={D.married}>{(id) => <input id={id} type="checkbox" checked={f.married} onChange={(e) => set('married')(e.target.checked)} className="size-5" data-married />}</Field>
        {f.married ? amount('marriage', D.marriage, D.statutory) : <span />}
        <TextField label={D.children} value={f.children} onChange={set('children')} inputMode="numeric" dir="ltr" />
        <Field label={D.hardWork}>{(id) => <input id={id} type="checkbox" checked={f.hardWork} onChange={(e) => set('hardWork')(e.target.checked)} className="size-5" />}</Field>
        <SelectField label={D.shift} value={f.shift} onChange={set('shift')} options={Object.entries(D.sh).map(([v, l]) => ({ value: v, label: l }))} />
        <SelectField label={D.taxReduction} value={f.taxReduction} onChange={set('taxReduction')} options={Object.entries(D.tr).map(([v, l]) => ({ value: v, label: l }))} />
        <TextField label={D.insuranceNo} value={f.insuranceNo} onChange={set('insuranceNo')} dir="ltr" optional inputMode="numeric" />
        <TextField label={D.nationalId} value={f.nationalId} onChange={set('nationalId')} dir="ltr" optional inputMode="numeric" maxLength={10} />
        <TextField label={D.workshopCode} value={f.workshopCode} onChange={set('workshopCode')} dir="ltr" optional />
        <TextField label={D.contractRef} value={f.contractRef} onChange={set('contractRef')} dir="ltr" optional />
      </div>
      <section className="rounded-xl border border-line p-3" data-agreed-net>
        <label className="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" checked={net.on} onChange={(e) => { setNet({ ...net, on: e.target.checked }); setSolved(null); }} className="size-5" data-agreed-net-on />{D.fromNet}</label>
        {net.on && <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <TextField label={D.agreedNet} value={net.agreed} onChange={(v) => { setNet({ ...net, agreed: v }); setSolved(null); }} inputMode="numeric" dir="ltr" required hint={digits(net.agreed) ? fmt.dec(digits(net.agreed)) : D.netHint} />
          <SelectField label={D.residual} value={net.residual} onChange={(v) => { setNet({ ...net, residual: v as 'wage' | 'item' }); setSolved(null); }} options={[{ value: 'wage', label: D.res.wage }, { value: 'item', label: D.res.item }]} />
          {net.residual === 'item' && <SelectField label={D.residualItem} value={net.item} onChange={(v) => { setNet({ ...net, item: v }); setSolved(null); }} options={[{ value: '', label: '—' }, ...ownEarnings.map((e) => ({ value: e.code, label: e.label[lang] ?? e.code }))]} />}
          <div className="flex items-end"><Button type="button" variant="secondary" disabled={!/^\d{4}-\d{2}-\d{2}$/.test(f.validFrom) || !digits(net.agreed) || (net.residual === 'item' && !net.item)} onClick={() => void solve()} data-testid="decree-solve">{D.solve}</Button></div>
          {solveErr && <p className="text-sm text-danger sm:col-span-2" role="alert">{solveErr}</p>}
          {solved && <div className={cn('rounded-lg px-3 py-2 text-sm sm:col-span-2', solved.ok ? 'bg-success-soft text-success' : 'bg-danger-soft text-danger')} data-solve-result={solved.ok ? 'ok' : solved.issue ?? 'no'}>
            {solved.ok ? fill(D.solvedOk, { n: fmt.dec(solved.net!), d: fmt.dec(solved.diff!.replace('-', '')), v: fmt.dec(solved.value!) })
              : solved.issue === 'below-minimum-net' ? fill(D.belowMinNet, { m: fmt.dec(solved.minimumNet) }) : solved.issue === 'no-residual-item' ? D.noResidual : D.notFound}
            {solved.atCeiling && <p className="mt-1 text-xs">{D.atCeiling}</p>}
          </div>}
        </div>}
      </section>
      {check && (check.issues.length ? (
        <ul className="rounded-lg border border-danger/50 bg-danger-soft px-3 py-2 text-sm text-danger" role="alert" data-decree-floor="blocked">{check.issues.map((i) => <li key={i}>{floorText(i)}</li>)}</ul>
      ) : <p className="rounded-lg bg-success-soft px-3 py-2 text-sm text-success" data-decree-floor="ok">{D.floorOk}</p>)}
    </FormDialog>
  );
}
