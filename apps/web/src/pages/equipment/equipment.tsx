/* Equipment P0 (docs/research/rnd/EQUIPMENT.md): the machines of the places one works in, with the state of their
   certificates; a machine's card: its assignments, usage, meter, certificates, maintenance plans with their state, work
   orders and the HSE officer's safety permission. The rules (one place at a time, one day, meters never back, expired
   certificates blocking) are the server's; the page shows what they decided. */
import { useRef, useState } from 'react';
import { CalendarClock, Gauge, Plus, ShieldAlert, ShieldCheck, Truck, Wrench } from 'lucide-react';
import { Badge, Button, CaseHero, EmptyState, HeroFact, Panel, type Tone } from '@pax/ui';
import { api } from '@/lib/api';
import { invalidate, useResource } from '@/lib/data';
import { fill, useT } from '@/lib/i18n';
import { navigate } from '@/lib/router';
import { FormDialog, SelectField, TextField } from '@/lib/ui';
import { Shell } from '@/shell/shell';
import { Loaded } from '../common';

type CertState = 'valid' | 'warn-30' | 'warn-7' | 'expired' | 'superseded';
interface Band { from: string; rate: number; idlePct: number }
interface Rate { id: string; forMachine: boolean; machineClass: string | null; projectId: string; project: string | null; unit: string; bands: Band[]; minimumUnits: number | null; state: string; mine: boolean; version: number }
interface Hire { rate: { id: string; unit: string; bands: Band[] } | null; amount: number | null; lines: { from: string; work: number; idle: number; rate: number; idleRate: number; amount: number }[]; unrated: number }
interface InspItem { id: string; text: string; critical: boolean }
interface Settings { certKinds: string[]; noPermitKinds?: string[]; permitMaxDays: number; checklists?: Record<string, InspItem[]>; requireCheck?: boolean; version: number; can: { kinds: boolean; permit: boolean } }
interface Can { view: boolean; manage: boolean; usage: boolean; maint: boolean; rate: boolean; permit: boolean; inspect?: boolean }
interface Machine { id: string; legalEntityId: string; code: string; name: string; machineClass: string; maker: string | null; model: string | null; plate: string | null; ownership: string; meterUnit: string; meter: number; fuelNorm?: number | null; idleDays?: number | null; status: string; certificate?: CertState | null; permit?: { reason: string | null; until: string } | null; version: number }
interface Places { settingsEntities?: { id: string; name: string }[]; hireEntities?: { id: string; name: string }[]; entities: { id: string; name: string }[]; projects: { id: string; code: string; name: string; legalEntityId: string }[] }
interface Card {
  machine: Machine; can: Can;
  assignments: { id: string; projectId: string; project: string | null; from: string; to: string | null; state: string; safetyPermission: string | null; current?: boolean }[];
  certificates: { id: string; kind: string; reference: string | null; validUntil: string; state: CertState }[];
  plans: { id: string; name: string; everyHours: number | null; everyDays: number | null; lastHours: number; lastDay: string; state: 'ok' | 'due-soon' | 'due'; hoursLeft: number | null; daysLeft: number | null }[];
  usage: { id: string; project: string | null; day: string; work: number; idle: number; down: number; state: string; source: string; splitReason: string | null; note?: string | null; version?: number }[];
  inspections?: { id: string; day: string; result: 'pass' | 'defect' | 'critical'; failed: { text: string; note: string | null; critical: boolean }[] }[];
  checklist?: InspItem[];
  fuel?: { id: string; day: string; source: string; litres: number; meter: number; full?: boolean; cost: number | null; reference: string | null; hours: number | null; rate: number | null; anomaly: boolean }[];
  workOrders: { id: string; number: string | null; kind: string; title: string; state: string; openedOn: string; closedOn: string | null; cost: number | null; version: number }[];
  readings: { day: string; value: number; replaced: boolean; reason: string | null }[];
}

const CERT_TONE: Record<CertState, Tone> = { valid: 'success', 'warn-30': 'warning', 'warn-7': 'warning', expired: 'danger', superseded: 'neutral' };
const STATUS_TONE: Record<string, Tone> = { available: 'neutral', assigned: 'accent', down: 'danger' };
const PM_TONE: Record<string, Tone> = { ok: 'success', 'due-soon': 'warning', due: 'danger' };
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const clean = (v: string) => v.replace(/[,٬\s]/g, '').replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d))).replace('٫', '.');
const num = (v: string) => /^\d{1,9}(\.\d{1,2})?$/.test(clean(v));
const val = (v: string) => Number(clean(v));

/* ---------------------------------------------------------------- the list */
export function EquipmentPage() {
  const { t, fmt } = useT();
  const E = t.eqp;
  const places = useResource((signal) => api<Places>('GET', '/equipment/places', { signal }), [], ['equipment']);
  const r = useResource((signal) => api<{ items: Machine[] }>('GET', '/equipment/machines', { signal }), [], ['equipment']);
  const [adding, setAdding] = useState(false);
  const canAdd = (places.data?.entities.length ?? 0) > 0;
  const [settings, setSettings] = useState(false);
  const [hireRun, setHireRun] = useState(false);
  return (
    <Shell crumbs={[{ label: E.title }]}>
      <section className="mx-auto w-full max-w-6xl px-4 pb-10">
        <header className="relative mb-4 mt-5 flex flex-wrap items-center gap-4 rounded-2xl border border-line bg-surface px-5 pb-4 pt-5">
          <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-accent text-white shadow-sm"><Truck className="size-5" /></span>
          <div className="min-w-[min(100%,14rem)] flex-1"><h1 className="text-2xl font-bold tracking-[-0.02em] text-fg">{E.title}</h1><p className="mt-1 text-sm text-fg-2">{E.sub}</p></div>
          {(places.data?.hireEntities?.length ?? 0) > 0 && <Button variant="secondary" onClick={() => setHireRun(true)} data-hire-run>{E.hireRun}</Button>}
          {(places.data?.settingsEntities?.length ?? 0) > 0 && <Button variant="secondary" onClick={() => setSettings(true)} data-eqp-settings>{E.settings}</Button>}
          {canAdd && <Button onClick={() => setAdding(true)} data-new-machine><Plus className="size-4" />{E.newMachine}</Button>}
        </header>
        <Panel flush title={E.machines}>
          <Loaded r={r}>{(d) => d.items.length === 0 ? <EmptyState icon={<Truck className="size-5" />} title={E.noMachine} hint={canAdd ? E.noMachineHelp : E.noRight} /> : (
            <div className="overflow-x-auto"><table className="w-full min-w-[40rem] text-sm" data-machines>
              <thead className="text-2xs text-fg-2"><tr className="[&>th]:px-3 [&>th]:py-2 [&>th]:text-start [&>th]:font-medium"><th>{E.code}</th><th>{E.name}</th><th>{E.machineClass}</th><th>{E.status}</th><th>{E.certificate}</th><th className="!text-end">{E.meter}</th></tr></thead>
              <tbody>{d.items.map((m) => (
                <tr key={m.id} className="cursor-pointer border-t border-line hover:bg-surface-2 [&>td]:px-3 [&>td]:py-2" onClick={() => navigate(`/equipment/${m.id}`)} data-machine={m.code}>
                  <td className="num whitespace-nowrap font-medium" dir="ltr"><a href={`#/equipment/${m.id}`} onClick={(z) => z.stopPropagation()} className="hover:underline">{m.code}</a></td>
                  <td>{m.name}</td><td className="text-fg-2">{clsLabel(E, m.machineClass)}</td>
                  <td><Badge tone={STATUS_TONE[m.status] ?? 'neutral'}>{(E.statuses as Record<string, string>)[m.status] ?? m.status}</Badge>{m.idleDays ? <span className="ms-1" data-idle={m.idleDays}><Badge tone="warning">{fill(E.idleDays, { n: String(m.idleDays) })}</Badge></span> : null}</td>
                  <td>{m.certificate ? <span data-cert={m.certificate}><Badge tone={CERT_TONE[m.certificate]}>{E.certStates[m.certificate]}</Badge></span> : <span className="text-fg-2">—</span>}</td>
                  <td className="num whitespace-nowrap text-end">{fmt.qty(m.meter)} <span className="text-2xs text-fg-2">{(E.units as Record<string, string>)[m.meterUnit] ?? m.meterUnit}</span></td>
                </tr>))}</tbody>
            </table></div>
          )}</Loaded>
        </Panel>
      </section>
      {adding && places.data && <MachineDialog places={places.data} onClose={() => setAdding(false)} />}
      {hireRun && places.data?.hireEntities && <HireRunDialog entities={places.data.hireEntities} onClose={() => setHireRun(false)} />}
      {settings && places.data?.settingsEntities && <SettingsDialog entities={places.data.settingsEntities} onClose={() => setSettings(false)} />}
    </Shell>
  );
}

function MachineDialog({ places, onClose }: { places: Places; onClose: () => void }) {
  const { t } = useT();
  const E = t.eqp;
  const [le, setLe] = useState(places.entities[0]?.id ?? '');
  const [code, setCode] = useState(''); const [name, setName] = useState(''); const [cls, setCls] = useState(''); const [maker, setMaker] = useState(''); const [plate, setPlate] = useState('');
  const [ownership, setOwnership] = useState<'own' | 'hired' | 'leased'>('own'); const [unit, setUnit] = useState<'hour' | 'km'>('hour');
  return (
    <FormDialog open onOpenChange={(o) => { if (!o) onClose(); }} title={E.newMachine} submitLabel={E.create} canSubmit={!!le && !!code.trim() && !!name.trim() && !!cls.trim()}
      onSubmit={async () => { const res = await api<{ id: string }>('POST', '/equipment/machines', { body: { legalEntityId: le, code: code.trim(), name: name.trim(), machineClass: cls.trim(), maker: maker.trim() || null, plate: plate.trim() || null, ownership, meterUnit: unit } }); invalidate('equipment'); onClose(); navigate(`/equipment/${res.id}`); }}>
      {places.entities.length > 1 && <SelectField label={E.entity} value={le} onChange={setLe} options={places.entities.map((e) => ({ value: e.id, label: e.name }))} />}
      <div className="grid gap-2 sm:grid-cols-2">
        <TextField label={E.code} value={code} onChange={setCode} dir="ltr" maxLength={40} />
        <TextField label={E.name} value={name} onChange={setName} maxLength={200} />
        <TextField label={E.machineClass} value={cls} onChange={setCls} maxLength={40} hint={E.classHint} />
        <TextField label={E.maker} value={maker} onChange={setMaker} optional maxLength={100} />
        <TextField label={E.plate} value={plate} onChange={setPlate} optional maxLength={40} dir="ltr" />
        <SelectField label={E.ownership} value={ownership} onChange={(v) => setOwnership(v as typeof ownership)} options={(['own', 'hired', 'leased'] as const).map((k) => ({ value: k, label: E.ownerships[k] }))} />
        <SelectField label={E.meterUnit} value={unit} onChange={(v) => setUnit(v as typeof unit)} options={(['hour', 'km'] as const).map((k) => ({ value: k, label: E.units[k] }))} />
      </div>
    </FormDialog>
  );
}

/* ---------------------------------------------------------------- a machine's card */
export function MachinePage({ id }: { id: string }) {
  const { t, fmt } = useT();
  const E = t.eqp;
  const r = useResource((signal) => api<Card>('GET', `/equipment/machines/${id}`, { signal }), [id], ['equipment']);
  const places = useResource((signal) => api<Places>('GET', '/equipment/places', { signal }), [], ['equipment']);
  const [dlg, setDlg] = useState<null | 'assign' | 'usage' | 'meter' | 'cert' | 'plan' | 'wo' | 'permit' | 'end' | 'rate' | 'hire' | { amend: Rate } | { renew: string } | 'check' | 'fuel' | 'edit' | { close: Card['workOrders'][number] }>(null);
  const m = r.data?.machine;
  return (
    <Shell crumbs={[{ label: E.title, path: '/equipment' }, { label: m ? m.code : '…' }]}>
      <section className="mx-auto w-full max-w-6xl px-4 pb-10">
        <Loaded r={r}>{(c) => {
          /* EQP-R1: the assignment covering today, by its dates */
          const active = c.assignments.find((a) => a.current);
          const expired = c.certificates.some((x) => x.state === 'expired');
          return (<>
            <CaseHero reference={<bdi dir="ltr">{c.machine.code}</bdi>} kicker={clsLabel(E, c.machine.machineClass)} title={c.machine.name}
              chips={<><span data-machine-status={c.machine.status}><Badge tone={STATUS_TONE[c.machine.status] ?? 'neutral'}>{(E.statuses as Record<string, string>)[c.machine.status] ?? c.machine.status}</Badge></span>{expired && <span className="ms-1" data-cert-expired><Badge tone="danger">{E.certStates.expired}</Badge></span>}</>}
              facts={<><HeroFact label={E.meter}>{fmt.qty(c.machine.meter)} {(E.units as Record<string, string>)[c.machine.meterUnit] ?? ''}</HeroFact><HeroFact label={E.assignedTo}>{active?.project ?? '—'}</HeroFact><HeroFact label={E.ownership}>{(E.ownerships as Record<string, string>)[c.machine.ownership] ?? c.machine.ownership}</HeroFact></>}
              actions={<div className="flex flex-wrap gap-2">
                {c.can.manage && <Button size="sm" variant="ghost" onClick={() => setDlg('edit')} data-edit-machine>{E.editMachine}</Button>}
                {(c.can.usage || c.can.inspect) && <Button size="sm" variant="secondary" onClick={() => setDlg('fuel')} data-record-fuel>{E.recordFuel}</Button>}
                {c.can.inspect && (c.checklist?.length ?? 0) > 0 && <Button size="sm" onClick={() => setDlg('check')} data-daily-check><ShieldCheck className="size-3.5" />{E.dailyCheck}</Button>}
                {c.can.manage && !active && <Button size="sm" onClick={() => setDlg('assign')} data-assign><Truck className="size-3.5" />{E.assign}</Button>}
                {c.can.manage && active && <Button size="sm" variant="ghost" onClick={() => setDlg('end')} data-end-assignment>{E.endAssignment}</Button>}
                {c.can.usage && active && <Button size="sm" onClick={() => setDlg('usage')} data-record-usage><CalendarClock className="size-3.5" />{E.recordUsage}</Button>}
                {c.can.usage && <Button size="sm" variant="secondary" onClick={() => setDlg('meter')} data-read-meter><Gauge className="size-3.5" />{E.readMeter}</Button>}
                {c.can.maint && <Button size="sm" variant="ghost" onClick={() => setDlg('wo')} data-open-wo><Wrench className="size-3.5" />{E.openWo}</Button>}
                {c.can.permit && expired && <Button size="sm" variant="ghost" onClick={() => setDlg('permit')} data-permit><ShieldCheck className="size-3.5" />{E.permit}</Button>}
              </div>} />
            {expired && <p className="mt-3 rounded-lg border border-danger/40 bg-danger/5 px-3 py-2 text-sm" data-expired-help><ShieldAlert className="me-1 inline size-4 text-danger" />{c.machine.permit ? fill(E.permitted, { r: c.machine.permit.reason ?? '', d: fmt.date(c.machine.permit.until) }) : E.expiredHelp}</p>}
            <div className="mt-4 grid gap-4 lg:grid-cols-2">
              <Panel flush title={E.certificates} actions={c.can.manage ? <Button size="sm" variant="ghost" onClick={() => setDlg('cert')} data-add-cert><Plus className="size-3.5" />{E.addCert}</Button> : undefined}>
                {c.certificates.length === 0 ? <EmptyState icon={<ShieldCheck className="size-5" />} title={E.noCert} /> : (
                  <ul className="divide-y divide-line text-sm" data-certificates>{c.certificates.map((x) => (
                    <li key={x.id} className="flex items-center justify-between gap-2 px-4 py-2" data-certificate={x.kind}><span>{x.kind}{x.reference && <span className="ms-2 text-2xs text-fg-2"> · <bdi dir="ltr">{x.reference}</bdi></span>}</span><span className="flex items-center gap-2"><span className="num text-xs">{fmt.date(x.validUntil)}</span><Badge tone={CERT_TONE[x.state]}>{E.certStates[x.state]}</Badge>{c.can.manage && x.state !== 'superseded' && <Button size="sm" variant="ghost" onClick={() => setDlg({ renew: x.kind })} data-renew-cert>{E.renew}</Button>}</span></li>))}</ul>
                )}
              </Panel>
              <Panel flush title={E.plans} actions={c.can.manage ? <Button size="sm" variant="ghost" onClick={() => setDlg('plan')} data-add-plan><Plus className="size-3.5" />{E.addPlan}</Button> : undefined}>
                {c.plans.length === 0 ? <EmptyState icon={<Wrench className="size-5" />} title={E.noPlan} /> : (
                  <ul className="divide-y divide-line text-sm" data-plans>{c.plans.map((p) => (
                    <li key={p.id} className="flex items-center justify-between gap-2 px-4 py-2" data-plan={p.name}>
                      <span>{p.name}<span className="block text-2xs text-fg-2">{[p.hoursLeft !== null ? fill(E.hoursLeft, { n: fmt.qty(p.hoursLeft) }) : null, p.daysLeft !== null ? fill(E.daysLeft, { n: fmt.num(p.daysLeft) }) : null].filter(Boolean).join(' · ')}</span></span>
                      <span data-pm-state={p.state}><Badge tone={PM_TONE[p.state]}>{E.pmStates[p.state]}</Badge></span>
                    </li>))}</ul>
                )}
              </Panel>
            </div>
            {/* UE-02: a machine stopped by its daily check says so, in words and with a symbol */}
            {c.machine.status === 'down' && c.inspections?.[0]?.result === 'critical' && (
              <div role="alert" className="mt-4 flex items-start gap-3 rounded-xl border border-danger bg-danger/10 px-4 py-3 text-sm" data-do-not-operate>
                <ShieldAlert className="mt-0.5 size-5 shrink-0 text-danger" />
                <span><b className="text-danger">{E.doNotOperate}</b><span className="block text-fg-2">{c.inspections[0].failed.filter((f) => f.critical).map((f) => `${f.text}: ${f.note ?? ''}`).join(' · ')}</span></span>
              </div>
            )}
            {(c.inspections?.length ?? 0) > 0 && (
              <Panel flush title={E.dailyChecks} className="mt-4">
                <ul className="divide-y divide-line text-sm" data-inspections>{c.inspections!.slice(0, 7).map((x) => (
                  <li key={x.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2" data-inspection={x.result}>
                    <span><span className="num">{fmt.date(x.day)}</span>{x.failed.length > 0 && <span className="ms-2 text-2xs text-fg-2">{x.failed.map((f) => f.text).join('، ')}</span>}</span>
                    <Badge tone={x.result === 'pass' ? 'success' : x.result === 'critical' ? 'danger' : 'warning'}>{(E.checkResults as Record<string, string>)[x.result]}</Badge>
                  </li>))}</ul>
              </Panel>
            )}
            {(c.fuel?.length ?? 0) > 0 && (
              <Panel flush title={E.fuel} className="mt-4" actions={c.machine.fuelNorm ? <span className="text-2xs text-fg-2">{fill(E.fuelNormIs, { n: fmt.qty(c.machine.fuelNorm), u: c.machine.meterUnit === 'km' ? E.perKm : E.perHour })}</span> : undefined}>
                <div className="overflow-x-auto"><table className="w-full min-w-[34rem] text-sm" data-fuel>
                  <thead className="text-2xs text-fg-2"><tr className="[&>th]:px-3 [&>th]:py-2 [&>th]:text-start [&>th]:font-medium"><th>{E.day}</th><th>{E.fuelSource}</th><th className="!text-end">{E.litres}</th><th className="!text-end">{E.meter}</th><th className="!text-end">{c.machine.meterUnit === 'km' ? E.litresPerKm : E.litresPerHour}</th></tr></thead>
                  <tbody>{c.fuel!.map((f) => (
                    <tr key={f.id} className="border-t border-line [&>td]:px-3 [&>td]:py-2" data-fuel-row={f.day}><td className="num whitespace-nowrap">{fmt.date(f.day)}</td><td>{(E.fuelSources as Record<string, string>)[f.source] ?? f.source}</td><td className="num text-end">{fmt.qty(f.litres)}{f.full === false && <span className="ms-1 text-2xs text-fg-2" data-fuel-partial>{E.partialFill}</span>}</td><td className="num text-end">{fmt.qty(f.meter)}</td>
                      <td className="num text-end">{f.rate === null ? '—' : <span className={f.anomaly ? 'font-semibold text-danger' : ''} data-fuel-anomaly={f.anomaly ? 'yes' : undefined}>{fmt.qty(f.rate)}{f.anomaly && <span className="ms-1 text-2xs">{E.aboveNorm}</span>}</span>}</td></tr>))}</tbody>
                </table></div>
              </Panel>
            )}
            <Panel flush title={E.usage} className="mt-4">
              {c.usage.length === 0 ? <EmptyState icon={<CalendarClock className="size-5" />} title={E.noUsage} /> : (
                <div className="overflow-x-auto"><table className="w-full min-w-[36rem] text-sm" data-usage>
                  <thead className="text-2xs text-fg-2"><tr className="[&>th]:px-3 [&>th]:py-2 [&>th]:text-start [&>th]:font-medium"><th>{E.day}</th><th>{E.project}</th><th className="!text-end">{E.work}</th><th className="!text-end">{E.idle}</th><th className="!text-end">{E.down}</th><th>{E.state}</th></tr></thead>
                  <tbody>{c.usage.map((u) => (
                    <tr key={u.id} className="border-t border-line [&>td]:px-3 [&>td]:py-2" data-usage-row={u.day}><td className="num whitespace-nowrap">{fmt.date(u.day)}</td><td>{u.project ?? '—'}</td><td className="num text-end">{fmt.qty(u.work)}</td><td className="num text-end">{fmt.qty(u.idle)}</td><td className="num text-end">{fmt.qty(u.down)}</td><td>{u.state === 'proposed' && c.can.usage ? <UsageDecision u={u} others={c.usage.filter((x) => x.day === u.day && x.state === 'accepted' && x.id !== u.id)} /> : <Badge tone={u.state === 'accepted' ? 'success' : u.state === 'refused' ? 'danger' : u.state === 'withdrawn' || u.state === 'superseded' ? 'neutral' : 'warning'}>{(E.usageStates as Record<string, string>)[u.state] ?? u.state}</Badge>}{u.source === 'daily-report' && <span className="ms-2 text-2xs text-fg-2" data-from-report>{E.fromReport}</span>}{u.note && <span className="mt-1 block text-2xs text-warning" data-usage-note>{u.note.startsWith('the report was taken back') ? E.noteTakenBack : u.note.startsWith('corrects') ? E.noteCorrects : u.note.startsWith('replaced by') ? E.noteReplaced : u.note}</span>}</td></tr>))}</tbody>
                </table></div>
              )}
            </Panel>
            {c.can.manage && c.machine.ownership !== 'own' && <ExternalPanel machine={c.machine} />}
            {<RatesPanel can={c.can.rate} machine={c.machine} onNew={() => setDlg('rate')} onHire={() => setDlg('hire')} onAmend={(x) => setDlg({ amend: x })} />}
            <div className="mt-4 grid gap-4 lg:grid-cols-2">
              <Panel flush title={E.workOrders}>
                {c.workOrders.length === 0 ? <EmptyState icon={<Wrench className="size-5" />} title={E.noWo} /> : (
                  <ul className="divide-y divide-line text-sm" data-work-orders>{c.workOrders.map((w) => (
                    <li key={w.id} className="flex items-center justify-between gap-2 px-4 py-2" data-work-order={w.number ?? ''}>
                      <span><span className="num font-medium" dir="ltr">{w.number}</span> · {w.title}<span className="block text-2xs text-fg-2">{(E.woKinds as Record<string, string>)[w.kind] ?? w.kind} · {fmt.date(w.openedOn)}</span></span>
                      {w.state === 'open' && c.can.maint ? <Button size="sm" variant="ghost" onClick={() => setDlg({ close: w })} data-close-wo>{E.closeWo}</Button> : <Badge tone={w.state === 'open' ? 'warning' : 'neutral'}>{(E.woStates as Record<string, string>)[w.state] ?? w.state}</Badge>}
                    </li>))}</ul>
                )}
              </Panel>
              <Panel flush title={E.assignments}>
                {c.assignments.length === 0 ? <EmptyState icon={<Truck className="size-5" />} title={E.noAssignment} /> : (
                  <ul className="divide-y divide-line text-sm" data-assignments>{c.assignments.map((a) => (
                    <li key={a.id} className="px-4 py-2" data-assignment={a.state}><span className="font-medium">{a.project}</span> · <span className="num">{fmt.date(a.from)}</span>{a.to ? <> – <span className="num">{fmt.date(a.to)}</span></> : ''}{a.safetyPermission && <span className="mt-1 block text-2xs text-warning" data-assignment-permit>{fill(E.withPermit, { r: a.safetyPermission })}</span>}</li>))}</ul>
                )}
              </Panel>
            </div>
            {dlg === 'assign' && places.data && <AssignDialog machine={c.machine} places={places.data} onClose={() => setDlg(null)} />}
            {dlg === 'usage' && active && <UsageDialog machineId={id} projectId={active.projectId} onClose={() => setDlg(null)} />}
            {dlg === 'meter' && <MeterDialog machine={c.machine} onClose={() => setDlg(null)} />}
            {dlg === 'cert' && <CertDialog machineId={id} le={c.machine.legalEntityId} held={c.certificates.map((x) => x.kind)} onClose={() => setDlg(null)} />}
            {dlg === 'plan' && <PlanDialog machine={c.machine} onClose={() => setDlg(null)} />}
            {dlg === 'wo' && <WoDialog machineId={id} plans={c.plans} onClose={() => setDlg(null)} />}
            {dlg === 'fuel' && <FuelDialog machineId={id} onClose={() => setDlg(null)} />}
            {dlg === 'edit' && <EditMachineDialog m={c.machine} onClose={() => setDlg(null)} />}
            {dlg === 'check' && <CheckRunner machineId={id} items={c.checklist ?? []} onClose={() => setDlg(null)} />}
            {dlg === 'permit' && <PermitDialog machineId={id} le={c.machine.legalEntityId} onClose={() => setDlg(null)} />}
            {dlg === 'rate' && places.data && <RateDialog machine={c.machine} places={places.data} onClose={() => setDlg(null)} />}
            {dlg === 'hire' && places.data && <HireDialog machine={c.machine} places={places.data} onClose={() => setDlg(null)} />}
            {dlg && typeof dlg === 'object' && 'amend' in dlg && <AmendDialog rate={dlg.amend} onClose={() => setDlg(null)} />}
            {dlg === 'end' && active && <EndDialog assignmentId={active.id} from={active.from} onClose={() => setDlg(null)} />}
            {dlg && typeof dlg === 'object' && 'renew' in dlg && <CertDialog machineId={id} le={c.machine.legalEntityId} held={c.certificates.map((x) => x.kind)} preset={dlg.renew} onClose={() => setDlg(null)} />}
            {dlg && typeof dlg === 'object' && 'close' in dlg && <CloseWoDialog wo={dlg.close} onClose={() => setDlg(null)} />}
          </>);
        }}</Loaded>
      </section>
    </Shell>
  );
}

/* the dialog shows the server's refusal itself; a success refreshes the card */
function useSubmit() {
  const run = async (f: () => Promise<unknown>) => { await f(); invalidate('equipment'); };
  return { run };
}

function AssignDialog({ machine, places, onClose }: { machine: Machine; places: Places; onClose: () => void }) {
  const { t } = useT();
  const E = t.eqp;
  const projects = places.projects.filter((p) => p.legalEntityId === machine.legalEntityId);
  const [projectId, setProject] = useState(projects[0]?.id ?? ''); const [from, setFrom] = useState(today()); const [to, setTo] = useState('');
  const s = useSubmit();
  return (
    <FormDialog open onOpenChange={(o) => { if (!o) onClose(); }} title={E.assign} submitLabel={E.assign} canSubmit={!!projectId && !!from}
      onSubmit={() => s.run(async () => { await api('POST', `/equipment/machines/${machine.id}/assign`, { body: { projectId, from, to: to || null } }); onClose(); })}>
      <SelectField label={E.project} value={projectId} onChange={setProject} options={projects.map((p) => ({ value: p.id, label: `${p.code} · ${p.name}` }))} />
      <div className="grid gap-2 sm:grid-cols-2"><TextField label={E.from} type="date" value={from} onChange={setFrom} dir="ltr" /><TextField label={E.to} type="date" value={to} onChange={setTo} dir="ltr" optional /></div>
    </FormDialog>
  );
}

function UsageDialog({ machineId, projectId, onClose }: { machineId: string; projectId: string; onClose: () => void }) {
  const { t } = useT();
  const E = t.eqp;
  const [d, setD] = useState(today()); const [work, setWork] = useState(''); const [idle, setIdle] = useState(''); const [down, setDown] = useState(''); const [split, setSplit] = useState('');
  const s = useSubmit();
  const ok = num(work) && (!idle || num(idle)) && (!down || num(down)) && val(work) + (idle ? val(idle) : 0) + (down ? val(down) : 0) > 0 && val(work) + (idle ? val(idle) : 0) + (down ? val(down) : 0) <= 24;
  return (
    <FormDialog open onOpenChange={(o) => { if (!o) onClose(); }} title={E.recordUsage} submitLabel={t.common.save} canSubmit={ok}
      onSubmit={() => s.run(async () => { await api('POST', `/equipment/machines/${machineId}/usage`, { body: { projectId, day: d, work: val(work), idle: idle ? val(idle) : 0, down: down ? val(down) : 0, splitReason: split.trim() || null } }); onClose(); })}>
      <TextField label={E.day} type="date" value={d} onChange={setD} dir="ltr" />
      <div className="grid grid-cols-3 gap-2"><TextField label={E.work} value={work} onChange={setWork} inputMode="numeric" dir="ltr" /><TextField label={E.idle} value={idle} onChange={setIdle} inputMode="numeric" dir="ltr" optional /><TextField label={E.down} value={down} onChange={setDown} inputMode="numeric" dir="ltr" optional /></div>
      <TextField label={E.splitReason} value={split} onChange={setSplit} optional maxLength={500} hint={E.splitHint} />
    </FormDialog>
  );
}

function MeterDialog({ machine, onClose }: { machine: Machine; onClose: () => void }) {
  const { t, fmt } = useT();
  const E = t.eqp;
  const [d, setD] = useState(today()); const [v, setV] = useState(''); const [replaced, setReplaced] = useState(false); const [reason, setReason] = useState('');
  const s = useSubmit();
  return (
    <FormDialog open onOpenChange={(o) => { if (!o) onClose(); }} title={E.readMeter} description={fill(E.meterNow, { n: fmt.qty(machine.meter) })} submitLabel={t.common.save} canSubmit={num(v) && (!replaced || reason.trim().length >= 5)}
      onSubmit={() => s.run(async () => { await api('POST', `/equipment/machines/${machine.id}/meter`, { body: { day: d, value: val(v), replaced, reason: reason.trim() || null } }); onClose(); })}>
      <TextField label={E.day} type="date" value={d} onChange={setD} dir="ltr" />
      <TextField label={E.reading} value={v} onChange={setV} inputMode="numeric" dir="ltr" />
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={replaced} onChange={(e) => setReplaced(e.target.checked)} data-meter-replaced />{E.meterReplaced}</label>
      {replaced && <TextField label={E.replaceReason} value={reason} onChange={setReason} maxLength={500} />}
    </FormDialog>
  );
}

function CertDialog({ machineId, le, held, preset, onClose }: { machineId: string; le: string; held: string[]; preset?: string; onClose: () => void }) {
  const st = useResource((signal) => api<Settings>('GET', `/equipment/settings/${le}`, { signal }), [le], ['equipment']);
  /* EQP2-01: the company list, and the kinds this machine already holds (renewable as spelled there) */
  const listed = st.data?.certKinds ?? [];
  const kinds = listed.length ? [...new Map([...held, ...listed].map((k) => [k.toLowerCase(), k])).values()] : [];
  const { t } = useT();
  const E = t.eqp;
  const [kind, setKind] = useState(preset ?? ''); const [ref, setRef] = useState(''); const [until, setUntil] = useState('');
  const s = useSubmit();
  return (
    <FormDialog open onOpenChange={(o) => { if (!o) onClose(); }} title={E.addCert} submitLabel={t.common.save} canSubmit={!!kind.trim() && !!until}
      onSubmit={() => s.run(async () => { await api('POST', `/equipment/machines/${machineId}/certificates`, { body: { kind: kind.trim(), reference: ref.trim() || null, validUntil: until } }); onClose(); })}>
      {kinds.length ? <><SelectField label={E.certKind} value={kind} onChange={setKind} options={[{ value: '', label: E.choose }, ...kinds.map((k) => ({ value: k, label: held.some((h) => h.toLowerCase() === k.toLowerCase()) ? fill(E.heldKind, { k }) : k }))]} />{held.length > 0 && <p className="-mt-2 text-2xs text-fg-2">{E.heldKindHint}</p>}</>
        : <TextField label={E.certKind} value={kind} onChange={setKind} maxLength={100} hint={E.certKindHint} />}
      <TextField label={E.reference} value={ref} onChange={setRef} optional maxLength={100} dir="ltr" />
      <TextField label={E.validUntil} type="date" value={until} onChange={setUntil} dir="ltr" />
    </FormDialog>
  );
}

function PlanDialog({ machine, onClose }: { machine: Machine; onClose: () => void }) {
  const { t } = useT();
  const E = t.eqp;
  const [name, setName] = useState(''); const [hours, setHours] = useState(''); const [days, setDays] = useState(''); const [lastH, setLastH] = useState(String(machine.meter)); const [lastD, setLastD] = useState(today());
  const s = useSubmit();
  return (
    <FormDialog open onOpenChange={(o) => { if (!o) onClose(); }} title={E.addPlan} submitLabel={t.common.save} canSubmit={!!name.trim() && (num(hours) || /^\d{1,4}$/.test(clean(days))) && num(lastH) && !!lastD}
      onSubmit={() => s.run(async () => { await api('POST', `/equipment/machines/${machine.id}/plans`, { body: { name: name.trim(), everyHours: num(hours) ? val(hours) : null, everyDays: /^\d{1,4}$/.test(clean(days)) ? val(days) : null, lastHours: val(lastH), lastDay: lastD } }); onClose(); })}>
      <TextField label={E.planName} value={name} onChange={setName} maxLength={200} />
      <div className="grid grid-cols-2 gap-2"><TextField label={E.everyHours} value={hours} onChange={setHours} inputMode="numeric" dir="ltr" optional /><TextField label={E.everyDays} value={days} onChange={setDays} inputMode="numeric" dir="ltr" optional /></div>
      <div className="grid grid-cols-2 gap-2"><TextField label={E.lastHours} value={lastH} onChange={setLastH} inputMode="numeric" dir="ltr" /><TextField label={E.lastDay} type="date" value={lastD} onChange={setLastD} dir="ltr" /></div>
    </FormDialog>
  );
}

function WoDialog({ machineId, plans, onClose }: { machineId: string; plans: Card['plans']; onClose: () => void }) {
  const { t } = useT();
  const E = t.eqp;
  const [kind, setKind] = useState<'preventive' | 'corrective' | 'inspection'>('corrective'); const [title, setTitle] = useState(''); const [planId, setPlan] = useState(plans[0]?.id ?? '');
  const s = useSubmit();
  return (
    <FormDialog open onOpenChange={(o) => { if (!o) onClose(); }} title={E.openWo} submitLabel={E.openWo} canSubmit={!!title.trim() && (kind !== 'preventive' || !!planId)}
      onSubmit={() => s.run(async () => { await api('POST', `/equipment/machines/${machineId}/work-orders`, { body: { kind, title: title.trim(), planId: kind === 'preventive' ? planId : null } }); onClose(); })}>
      <SelectField label={E.woKind} value={kind} onChange={(v) => setKind(v as typeof kind)} options={(['corrective', 'preventive', 'inspection'] as const).filter((k) => k !== 'preventive' || plans.length).map((k) => ({ value: k, label: E.woKinds[k] }))} />
      {kind === 'preventive' && <SelectField label={E.plan} value={planId} onChange={setPlan} options={plans.map((p) => ({ value: p.id, label: p.name }))} />}
      <TextField label={E.woTitle} value={title} onChange={setTitle} maxLength={300} />
    </FormDialog>
  );
}

function CloseWoDialog({ wo, onClose }: { wo: Card['workOrders'][number]; onClose: () => void }) {
  const { t } = useT();
  const E = t.eqp;
  const [cost, setCost] = useState(''); const [labour, setLabour] = useState(''); const [cause, setCause] = useState('');
  const s = useSubmit();
  return (
    <FormDialog open onOpenChange={(o) => { if (!o) onClose(); }} title={fill(E.closeWoTitle, { n: wo.number ?? '' })} submitLabel={E.closeWo} canSubmit={(wo.kind !== 'corrective' || !!cause.trim()) && (!cost || /^\d{1,15}$/.test(clean(cost)))}
      onSubmit={() => s.run(async () => { await api('POST', `/equipment/work-orders/${wo.id}/close`, { body: { cost: cost ? val(cost) : null, labourHours: num(labour) ? val(labour) : null, cause: cause.trim() || null, expectedVersion: wo.version } }); onClose(); })}>
      {wo.kind === 'corrective' && <TextField label={E.cause} value={cause} onChange={setCause} maxLength={500} />}
      <div className="grid grid-cols-2 gap-2"><TextField label={E.cost} value={cost} onChange={setCost} inputMode="numeric" dir="ltr" optional /><TextField label={E.labourHours} value={labour} onChange={setLabour} inputMode="numeric" dir="ltr" optional /></div>
    </FormDialog>
  );
}

function PermitDialog({ machineId, le, onClose }: { machineId: string; le: string; onClose: () => void }) {
  const st = useResource((signal) => api<Settings>('GET', `/equipment/settings/${le}`, { signal }), [le], ['equipment']);
  const { t } = useT();
  const E = t.eqp;
  const [reason, setReason] = useState(''); const [until, setUntil] = useState('');
  const s = useSubmit();
  return (
    <FormDialog open onOpenChange={(o) => { if (!o) onClose(); }} title={E.permit} description={E.permitHelp} submitLabel={E.permit} canSubmit={reason.trim().length >= 10 && !!until}
      onSubmit={() => s.run(async () => { await api('POST', `/equipment/machines/${machineId}/permit`, { body: { reason: reason.trim(), until } }); onClose(); })}>
      <TextField label={E.permitReason} value={reason} onChange={setReason} maxLength={500} />
      <TextField label={E.permitUntil} type="date" value={until} onChange={setUntil} dir="ltr" hint={st.data ? fill(E.permitUpTo, { n: String(st.data.permitMaxDays) }) : undefined} />
    </FormDialog>
  );
}

/* EQP-UI1: an assignment ends on a day; until then the machine stays there */
function EndDialog({ assignmentId, from, onClose }: { assignmentId: string; from: string; onClose: () => void }) {
  const { t } = useT();
  const E = t.eqp;
  const [to, setTo] = useState(today());
  const s = useSubmit();
  return (
    <FormDialog open onOpenChange={(o) => { if (!o) onClose(); }} title={E.endAssignment} submitLabel={E.endAssignment} canSubmit={!!to && to >= from}
      onSubmit={() => s.run(async () => { await api('POST', `/equipment/assignments/${assignmentId}/end`, { body: { to } }); onClose(); })}>
      <TextField label={E.endOn} type="date" value={to} onChange={setTo} dir="ltr" hint={E.endHint} />
    </FormDialog>
  );
}

/* EQP low: a known machine class shows translated; anything else as typed */
function clsLabel(E: { classNames: Record<string, string> }, c: string) { return E.classNames[c.trim().toLowerCase()] ?? c; }

/* Equipment P1: the hours proposed (from the daily report, later) are accepted or refused by a recorder of the project */
function UsageDecision({ u, others }: { u: Card['usage'][number]; others: Card['usage'] }) {
  const { t, fmt } = useT();
  const E = t.eqp;
  const [busy, setBusy] = useState(false);
  const [choose, setChoose] = useState(false);
  const go = async (accept: boolean, extra: { replaces?: string; splitReason?: string } = {}) => { setBusy(true); try { await api('POST', `/equipment/usage/${u.id}/decide`, { body: { accept, expectedVersion: u.version ?? 1, ...extra } }); invalidate('equipment'); } finally { setBusy(false); } };
  return (
    <span className="flex gap-1" data-usage-decide>
      {/* DR-01: on a day that already has accepted hours, accepting says whether these replace them or are a second job */}
      <Button size="sm" variant="secondary" disabled={busy} onClick={() => (others.length ? setChoose(true) : go(true))} data-accept-usage>{E.accept}</Button>
      <Button size="sm" variant="ghost" disabled={busy} onClick={() => go(false)} data-refuse-usage>{E.refuse}</Button>
      {choose && <AcceptChoice others={others} onClose={() => setChoose(false)} onAccept={(extra) => go(true, extra)} fmt={fmt} E={E} />}
    </span>
  );
}

function AcceptChoice({ others, onClose, onAccept, fmt, E }: { others: Card['usage']; onClose: () => void; onAccept: (x: { replaces?: string; splitReason?: string }) => Promise<void>; fmt: ReturnType<typeof useT>['fmt']; E: ReturnType<typeof useT>['t']['eqp'] }) {
  const [mode, setMode] = useState<string>(others[0]!.id);
  const [reason, setReason] = useState('');
  const second = mode === 'second';
  return (
    <FormDialog open onOpenChange={(o) => { if (!o) onClose(); }} title={E.acceptTitle} description={E.acceptHelp} submitLabel={E.accept} canSubmit={!second || reason.trim().length >= 5}
      onSubmit={() => onAccept(second ? { splitReason: reason.trim() } : { replaces: mode })}>
      <SelectField label={E.acceptAs} value={mode} onChange={setMode} options={[...others.map((o) => ({ value: o.id, label: fill(E.replacesLine, { w: fmt.qty(o.work), s: o.source === 'daily-report' ? E.fromReport : E.entered }) })), { value: 'second', label: E.secondJob }]} />
      {second && <TextField label={E.splitReasonLabel} value={reason} onChange={setReason} maxLength={500} />}
    </FormDialog>
  );
}

/* the internal hire rates of the machine (its own, or its class's), approved by someone other than their author; an
   approved rate is amended from a day, never edited */
function RatesPanel({ can, machine, onNew, onHire, onAmend }: { can: boolean; machine: Machine; onNew: () => void; onHire: () => void; onAmend: (r: Rate) => void }) {
  const { t, fmt } = useT();
  const E = t.eqp;
  const r = useResource((signal) => api<{ items: Rate[] }>('GET', `/equipment/machines/${machine.id}/rates`, { signal }), [machine.id], ['equipment']);
  const [err, setErr] = useState<string | null>(null);
  const approve = async (x: Rate) => { setErr(null); try { await api('POST', `/equipment/rates/${x.id}/approve`, { body: { expectedVersion: x.version } }); invalidate('equipment'); } catch (e) { setErr((e as Error).message); } };
  const items = r.data?.items ?? [];
  /* EQP2-03: the rate right may be held on one project only: the server returns the rates one may read */
  if (!can && !items.length) return null;
  return (
    <Panel flush title={E.rates} className="mt-4" actions={<span className="flex gap-1"><Button size="sm" variant="secondary" onClick={onHire} data-hire>{E.hire}</Button><Button size="sm" onClick={onNew} data-new-rate><Plus className="size-3.5" />{E.newRate}</Button></span>}>
      {err && <p className="px-4 pt-2 text-sm text-danger" role="alert">{err}</p>}
      {items.length === 0 ? <EmptyState icon={<Gauge className="size-5" />} title={E.noRates} /> : (
        <ul className="divide-y divide-line text-sm" data-rates>{items.map((x) => { const last = x.bands.at(-1); return (
          <li key={x.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2" data-rate={x.state}>
            <span><span className="font-medium">{x.project ?? '—'}</span> · {x.forMachine ? E.thisMachine : fill(E.forClass, { c: clsLabel(E, x.machineClass ?? '') })}
              <span className="block text-2xs text-fg-2"><span className="num">{last ? fmt.num(last.rate) : '—'}</span> / {(E.rateUnits as Record<string, string>)[x.unit] ?? x.unit}{last && last.idlePct ? ` · ${fill(E.idleShare, { p: String(last.idlePct) })}` : ''}{x.minimumUnits ? ` · ${fill(E.minimum, { n: String(x.minimumUnits) })}` : ''}{x.bands.length > 1 ? ` · ${fill(E.bandsN, { n: String(x.bands.length) })}` : ''}</span></span>
            <span className="flex items-center gap-1">
              <Badge tone={x.state === 'approved' ? 'success' : 'warning'}>{(E.rateStates as Record<string, string>)[x.state] ?? x.state}</Badge>
              {x.state === 'draft' && !x.mine && <Button size="sm" variant="secondary" onClick={() => approve(x)} data-approve-rate>{E.approve}</Button>}
              {x.state === 'draft' && x.mine && <span className="text-2xs text-fg-2">{E.otherApproves}</span>}
              {x.state === 'approved' && <Button size="sm" variant="ghost" onClick={() => onAmend(x)} data-amend-rate>{E.amend}</Button>}
            </span>
          </li>); })}</ul>
      )}
    </Panel>
  );
}

function RateDialog({ machine, places, onClose }: { machine: Machine; places: Places; onClose: () => void }) {
  const { t } = useT();
  const E = t.eqp;
  const projects = places.projects.filter((p) => p.legalEntityId === machine.legalEntityId);
  const [projectId, setProject] = useState(projects[0]?.id ?? ''); const [scope, setScope] = useState<'machine' | 'class'>('machine');
  const [unit, setUnit] = useState('hour'); const [rate, setRate] = useState(''); const [idle, setIdle] = useState('0'); const [min, setMin] = useState(''); const [from, setFrom] = useState(today());
  const s = useSubmit();
  const ok = !!projectId && Number(rate) >= 0 && rate !== '' && Number(idle) >= 0 && Number(idle) <= 100;
  return (
    <FormDialog open onOpenChange={(o) => { if (!o) onClose(); }} title={E.newRate} submitLabel={t.common.save} canSubmit={ok}
      onSubmit={() => s.run(async () => { await api('POST', '/equipment/rates', { body: { legalEntityId: machine.legalEntityId, projectId, machineId: scope === 'machine' ? machine.id : null, machineClass: scope === 'class' ? machine.machineClass : null, unit, bands: [{ from, rate: Number(rate), idlePct: Number(idle) }], minimumUnits: min ? Number(min) : null } }); onClose(); })}>
      <SelectField label={E.project} value={projectId} onChange={setProject} options={projects.map((p) => ({ value: p.id, label: `${p.code} · ${p.name}` }))} />
      <SelectField label={E.rateFor} value={scope} onChange={(v) => setScope(v as 'machine' | 'class')} options={[{ value: 'machine', label: E.thisMachine }, { value: 'class', label: fill(E.forClass, { c: clsLabel(E, machine.machineClass) }) }]} />
      <div className="grid gap-2 sm:grid-cols-2">
        <SelectField label={E.rateUnit} value={unit} onChange={setUnit} options={(['hour', 'day', 'month'] as const).map((u) => ({ value: u, label: (E.rateUnits as Record<string, string>)[u] }))} />
        <TextField label={E.rateFrom} type="date" value={from} onChange={setFrom} dir="ltr" />
        <TextField label={E.rateAmount} value={rate} onChange={setRate} inputMode="text" dir="ltr" hint={E.rateCurrency} />
        <TextField label={E.idlePct} value={idle} onChange={setIdle} inputMode="text" dir="ltr" hint={E.idleHint} />
      </div>
      <TextField label={E.minimumUnits} value={min} onChange={setMin} inputMode="numeric" dir="ltr" optional hint={E.minimumHint} />
    </FormDialog>
  );
}

function AmendDialog({ rate, onClose }: { rate: Rate; onClose: () => void }) {
  const { t } = useT();
  const E = t.eqp;
  const last = rate.bands.at(-1);
  const [from, setFrom] = useState(today()); const [amount, setAmount] = useState(last ? String(last.rate) : ''); const [idle, setIdle] = useState(last ? String(last.idlePct) : '0'); const [reason, setReason] = useState('');
  const s = useSubmit();
  return (
    <FormDialog open onOpenChange={(o) => { if (!o) onClose(); }} title={E.amend} submitLabel={E.amend} canSubmit={amount !== '' && reason.trim().length >= 5 && (!last || from > last.from)}
      onSubmit={() => s.run(async () => { await api('POST', `/equipment/rates/${rate.id}/amend`, { body: { band: { from, rate: Number(amount), idlePct: Number(idle) }, reason: reason.trim(), expectedVersion: rate.version } }); onClose(); })}>
      <p className="text-sm text-fg-2">{E.amendHelp}</p>
      <div className="grid gap-2 sm:grid-cols-3">
        <TextField label={E.rateFrom} type="date" value={from} onChange={setFrom} dir="ltr" />
        <TextField label={E.rateAmount} value={amount} onChange={setAmount} inputMode="text" dir="ltr" />
        <TextField label={E.idlePct} value={idle} onChange={setIdle} inputMode="text" dir="ltr" />
      </div>
      <TextField label={E.reasonLabel} value={reason} onChange={setReason} maxLength={500} />
    </FormDialog>
  );
}

/* the internal hire over a period: accepted hours × the approved rate, band by band */
function HireDialog({ machine, places, onClose }: { machine: Machine; places: Places; onClose: () => void }) {
  const { t, fmt } = useT();
  const E = t.eqp;
  const projects = places.projects.filter((p) => p.legalEntityId === machine.legalEntityId);
  const first = new Date(); first.setDate(1);
  const [projectId, setProject] = useState(projects[0]?.id ?? '');
  const [from, setFrom] = useState(`${first.getFullYear()}-${String(first.getMonth() + 1).padStart(2, '0')}-01`); const [to, setTo] = useState(today());
  const [res, setRes] = useState<Hire | null>(null);
  /* the dialog closes after a submit: a computation keeps it open to show the result */
  const computed = useRef(false);
  const run = async () => { setRes(null); setRes(await api<Hire>('GET', `/equipment/machines/${machine.id}/hire?projectId=${projectId}&from=${from}&to=${to}`)); computed.current = true; };
  return (
    <FormDialog open onOpenChange={(o) => { if (o) return; if (computed.current) { computed.current = false; return; } onClose(); }} title={E.hire} submitLabel={E.compute} canSubmit={!!projectId && !!from && to >= from} onSubmit={run}>
      <SelectField label={E.project} value={projectId} onChange={setProject} options={projects.map((p) => ({ value: p.id, label: `${p.code} · ${p.name}` }))} />
      <div className="grid gap-2 sm:grid-cols-2"><TextField label={E.from} type="date" value={from} onChange={setFrom} dir="ltr" /><TextField label={E.to} type="date" value={to} onChange={setTo} dir="ltr" /></div>
      {res && (res.rate === null ? <p className="text-sm text-warning" data-hire-result="no-rate">{E.noApprovedRate}</p> : (
        <div className="rounded-md border border-line p-3 text-sm" data-hire-result="ok">
          <p className="flex items-baseline justify-between"><span className="text-fg-2">{E.hireAmount}</span><span className="num text-lg font-semibold" data-hire-amount>{fmt.num(res.amount ?? 0)}</span></p>
          {res.lines.map((l) => <p key={l.from} className="mt-1 flex justify-between text-2xs text-fg-2"><span>{fill(E.bandLine, { d: fmt.date(l.from) })} · <span className="num">{fmt.qty(l.work)}</span> × <span className="num">{fmt.num(l.rate)}</span></span><span className="num">{fmt.num(l.amount)}</span></p>)}
          {res.unrated > 0 && <p className="mt-2 text-2xs text-warning" data-hire-unrated>{fill(E.unrated, { n: fmt.qty(res.unrated) })}</p>}
        </div>
      ))}
    </FormDialog>
  );
}

/* the equipment settings of a legal entity: the list of certificate kinds (equipment manager) and the longest safety
   permission (HSE officer) */
function SettingsDialog({ entities, onClose }: { entities: { id: string; name: string }[]; onClose: () => void }) {
  const [le, setLe] = useState(entities[0]!.id);
  const st = useResource((signal) => api<Settings>('GET', `/equipment/settings/${le}`, { signal }), [le], ['equipment']);
  return st.data ? <SettingsForm key={`${le}-${st.data.version}`} le={le} entities={entities} setLe={setLe} st={st.data} onClose={onClose} /> : null;
}
function SettingsForm({ le, entities, setLe, st, onClose }: { le: string; entities: { id: string; name: string }[]; setLe: (v: string) => void; st: Settings; onClose: () => void }) {
    const { t, fmt } = useT();
    const E = t.eqp;
    const [kinds, setKinds] = useState(st.certKinds.join('\n')); const [days, setDays] = useState(String(st.permitMaxDays)); const [reason, setReason] = useState('');
    /* E-07: the daily checklist of a machine class, one item a line, "!" first for a critical item */
    const toLines = (c: string) => (st.checklists?.[c.trim().toLowerCase()] ?? []).map((x) => `${x.critical ? '! ' : ''}${x.text}`).join('\n');
    const [cls, setCls] = useState(Object.keys(st.checklists ?? {})[0] ?? '');
    const [req, setReq] = useState(!!st.requireCheck);
    const [lines, setLines] = useState(toLines(Object.keys(st.checklists ?? {})[0] ?? ''));
    const parsed = lines.split('\n').map((l) => l.trim()).filter(Boolean).map((l, i) => ({ id: `i${i + 1}`, text: l.replace(/^!\s*/, '').trim(), critical: l.startsWith('!') }));
    const d = Number(days);
    /* AUD #32: the kinds no safety permission may cover (a gas detector's calibration), set by the one who grants them */
    const listedKinds = (st.can.kinds ? kinds.split('\n') : st.certKinds).map((k) => k.trim()).filter(Boolean);
    const [never, setNever] = useState<string[]>(st.noPermitKinds ?? []);
    const isNever = (k: string) => never.some((x) => x.toLowerCase() === k.toLowerCase());
    const neverNow = listedKinds.filter(isNever);
    const dropped = (st.noPermitKinds ?? []).some((k) => !neverNow.some((x) => x.toLowerCase() === k.toLowerCase()));
    const needReason = d > 30 || dropped;
    return (
      <FormDialog open onOpenChange={(o) => { if (!o) onClose(); }} title={E.settings} submitLabel={t.common.save} canSubmit={!st.can.permit || (Number.isInteger(d) && d >= 1 && d <= 90 && (!needReason || reason.trim().length >= 10))}
        onSubmit={async () => { await api('PUT', `/equipment/settings/${le}`, { body: { ...(st.can.kinds ? { certKinds: kinds.split('\n').map((k) => k.trim()).filter(Boolean), ...(cls.trim() ? { checklists: { ...(st.checklists ?? {}), [cls.trim().toLowerCase()]: parsed } } : {}), requireCheck: req } : {}), ...(st.can.permit ? { permitMaxDays: d, noPermitKinds: neverNow, reason: needReason ? reason.trim() : null } : {}), expectedVersion: st.version } }); invalidate('equipment'); }}>
        {entities.length > 1 && <SelectField label={E.entity} value={le} onChange={setLe} options={entities.map((e) => ({ value: e.id, label: e.name }))} />}
        {st.can.kinds && <label className="block text-sm"><span className="mb-1 block font-medium">{E.certKinds}</span>
          <textarea className="min-h-28 w-full rounded-md border border-line bg-surface p-2 text-sm" value={kinds} onChange={(e) => setKinds(e.target.value)} data-cert-kinds />
          <span className="mt-1 block text-2xs text-fg-2">{E.certKindsHelp}</span></label>}
        {st.can.kinds && <div className="rounded-md border border-line p-3" data-checklist-editor>
          <TextField label={E.checklistClass} value={cls} onChange={(v) => { setCls(v); setLines(toLines(v)); }} maxLength={40} dir="ltr" hint={E.checklistClassHint} />
          <label className="mt-2 block text-sm"><span className="mb-1 block font-medium">{E.checklistItems}</span>
            <textarea className="min-h-28 w-full rounded-md border border-line bg-surface p-2 text-sm" value={lines} onChange={(e) => setLines(e.target.value)} data-checklist-lines />
            <span className="mt-1 block text-2xs text-fg-2">{E.checklistHelp}</span></label>
          <label className="mt-3 flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1" checked={req} onChange={(e) => setReq(e.target.checked)} data-require-check /><span>{E.requireCheck}<span className="block text-2xs text-fg-2">{E.requireCheckHelp}</span></span></label>
        </div>}
        {st.can.permit ? <TextField label={E.permitMaxDays} value={days} onChange={setDays} inputMode="numeric" dir="ltr" hint={E.permitMaxHelp} />
          : <p className="text-sm text-fg-2">{fill(E.permitMaxIs, { n: String(st.permitMaxDays) })}</p>}
        {st.can.permit && listedKinds.length > 0 && <fieldset className="rounded-md border border-line p-3" data-no-permit-kinds>
          <legend className="px-1 text-sm font-medium">{E.noPermitKinds}</legend>
          <span className="mb-2 block text-2xs text-fg-2">{E.noPermitKindsHelp}</span>
          {listedKinds.map((k) => <label key={k} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={isNever(k)} onChange={(e) => setNever(e.target.checked ? [...never.filter((x) => x.toLowerCase() !== k.toLowerCase()), k] : never.filter((x) => x.toLowerCase() !== k.toLowerCase()))} data-no-permit-kind={k} />{k}</label>)}
        </fieldset>}
        {!st.can.permit && (st.noPermitKinds?.length ?? 0) > 0 && <p className="text-sm text-fg-2" data-no-permit-list>{fill(E.noPermitKindsAre, { k: st.noPermitKinds!.join(fmt.sep) })}</p>}
        {st.can.permit && needReason && <TextField label={dropped ? E.noPermitDropReason : E.permitMaxReason} value={reason} onChange={setReason} maxLength={500} hint={E.permitMaxReasonHelp} />}
      </FormDialog>
    );
}

/* the monthly internal hire (ADR-095): for the accounting period of a date, each machine's hire to each project at its
   approved rate, posted to finance as the difference from what was posted before; a preview first */
interface HireRun { period: { startsOn: string; endsOn: string; open: boolean }; date: string | null; currency: string; posted: { machine: string; project: string; amount: string; seq: number; date: string }[]; unrated: { machine: string; project: string }[]; foreign?: { machine: string; project: string }[]; unchanged: number; dryRun: boolean }
function HireRunDialog({ entities, onClose }: { entities: { id: string; name: string }[]; onClose: () => void }) {
  const { t, fmt } = useT();
  const E = t.eqp;
  const lastMonth = new Date(); lastMonth.setDate(0);
  const [le, setLe] = useState(entities[0]!.id);
  const [d, setD] = useState(lastMonth.toISOString().slice(0, 10));
  const [res, setRes] = useState<HireRun | null>(null);
  const stay = useRef(false);
  const run = async (dryRun: boolean) => { const x = await api<HireRun>('POST', '/equipment/hire-runs', { body: { legalEntityId: le, date: d, dryRun } }); setRes(x); stay.current = true; if (!dryRun) invalidate('equipment'); };
  const previewed = !!res && res.dryRun;
  return (
    <FormDialog open onOpenChange={(o) => { if (o) return; if (stay.current) { stay.current = false; return; } onClose(); }} title={E.hireRun} description={E.hireRunHelp}
      submitLabel={previewed && res!.posted.length ? E.postHire : E.preview} canSubmit={!!le && !!d} onSubmit={() => run(!(previewed && res!.posted.length))}>
      {entities.length > 1 && <SelectField label={E.entity} value={le} onChange={(v) => { setLe(v); setRes(null); }} options={entities.map((e) => ({ value: e.id, label: e.name }))} />}
      <TextField label={E.dayInPeriod} type="date" value={d} onChange={(v) => { setD(v); setRes(null); }} dir="ltr" hint={E.dayInPeriodHint} />
      {res && (
        <div className="rounded-md border border-line p-3 text-sm" data-hire-run-result={res.dryRun ? 'preview' : 'posted'}>
          <p className="text-fg-2"><span className="num">{fmt.date(res.period.startsOn)}</span> – <span className="num">{fmt.date(res.period.endsOn)}</span>{!res.period.open && res.date ? ` · ${fill(E.closedPeriod, { d: fmt.date(res.date) })}` : ''}</p>
          {res.posted.length === 0 ? <p className="mt-2" data-hire-nothing>{res.dryRun ? E.nothingToPost : E.nothingPosted}</p> : (
            <ul className="mt-2 divide-y divide-line" data-hire-lines>{res.posted.map((x) => (
              <li key={`${x.machine}-${x.project}`} className="flex justify-between py-1"><span><bdi dir="ltr">{x.machine}</bdi> · {x.project}{x.seq ? <span className="ms-1 text-2xs text-fg-2">{E.difference}</span> : null}</span><span className="num" data-hire-line-amount>{fmt.num(Number(x.amount))} {res.currency}</span></li>))}</ul>
          )}
          {!res.dryRun && res.posted.length > 0 && <p className="mt-2 text-success" data-hire-posted>{E.hirePosted}</p>}
          {res.unchanged > 0 && <p className="mt-1 text-2xs text-fg-2">{fill(E.unchanged, { n: String(res.unchanged) })}</p>}
          {(res.foreign?.length ?? 0) > 0 && <p className="mt-1 text-2xs text-warning" data-hire-foreign>{fill(E.foreignProjects, { m: res.foreign!.map((x) => `${x.machine} (${x.project})`).join('، ') })}</p>}
          {res.unrated.length > 0 && <p className="mt-1 text-2xs text-warning" data-hire-unrated-list>{fill(E.unratedMachines, { m: res.unrated.map((x) => `${x.machine} (${x.project})`).join('، ') })}</p>}
        </div>
      )}
    </FormDialog>
  );
}

/* E-07 / UE-01: the daily check on a phone: one item a page, two large buttons, a note when something is wrong */
function CheckRunner({ machineId, items, onClose }: { machineId: string; items: InspItem[]; onClose: () => void }) {
  const { t } = useT();
  const E = t.eqp;
  const [i, setI] = useState(0);
  const [ans, setAns] = useState<Record<string, { ok: boolean; note: string }>>({});
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [done, setDone] = useState<null | { result: string; workOrder: string | null }>(null);
  const it = items[i];
  const cur = it ? ans[it.id] : undefined;
  const all = items.every((x) => ans[x.id] && (ans[x.id]!.ok || ans[x.id]!.note.trim().length >= 3));
  const set = (ok: boolean) => { if (!it) return; setAns({ ...ans, [it.id]: { ok, note: ans[it.id]?.note ?? '' } }); if (ok && i < items.length - 1) setI(i + 1); };
  const save = async () => { setBusy(true); setErr(null); try { const r = await api<{ result: string; workOrder: string | null }>('POST', `/equipment/machines/${machineId}/inspections`, { body: { answers: items.map((x) => ({ itemId: x.id, ok: ans[x.id]!.ok, note: ans[x.id]!.ok ? null : ans[x.id]!.note.trim() })) } }); setDone(r); invalidate('equipment'); } catch (e) { setErr((e as Error).message); } finally { setBusy(false); } };
  return (
    <FormDialog open onOpenChange={(o) => { if (!o) onClose(); }} title={E.dailyCheck} submitLabel={done ? E.checkFinished : E.saveCheck} canSubmit={done ? true : all && !busy}
      onSubmit={async () => { if (done) return; await save(); throw Object.assign(new Error(''), { shown: true }); }}>
      {done ? (
        <div className={`rounded-xl p-4 text-center ${done.result === 'critical' ? 'bg-danger/10' : done.result === 'defect' ? 'bg-warning/10' : 'bg-success/10'}`} data-check-done={done.result}>
          <p className="text-lg font-semibold">{(E.checkResults as Record<string, string>)[done.result]}</p>
          {done.workOrder && <p className="mt-1 text-sm">{fill(E.woOpened, { n: done.workOrder })}</p>}
        </div>
      ) : it && (
        <div data-check-step={i + 1}>
          <p className="text-2xs text-fg-2">{fill(E.checkStep, { i: String(i + 1), n: String(items.length) })}{it.critical && <span className="ms-2 text-danger">{E.criticalItem}</span>}</p>
          <p className="mt-2 min-h-12 text-lg font-medium" data-check-item={it.id}>{it.text}</p>
          <div className="mt-3 grid grid-cols-2 gap-3">
            <button type="button" className={`h-14 rounded-xl border text-base font-semibold ${cur?.ok === true ? 'border-success bg-success/15 text-success' : 'border-line'}`} onClick={() => set(true)} data-check-ok>{E.checkOk}</button>
            <button type="button" className={`h-14 rounded-xl border text-base font-semibold ${cur?.ok === false ? 'border-danger bg-danger/15 text-danger' : 'border-line'}`} onClick={() => set(false)} data-check-defect>{E.checkDefect}</button>
          </div>
          {cur?.ok === false && <div className="mt-3"><TextField label={E.whatsWrong} value={cur.note} onChange={(v) => setAns({ ...ans, [it.id]: { ok: false, note: v } })} maxLength={500} /></div>}
          <div className="mt-3 flex justify-between">
            <Button size="sm" variant="ghost" disabled={i === 0} onClick={() => setI(i - 1)}>{E.prevItem}</Button>
            <Button size="sm" variant="ghost" disabled={i >= items.length - 1 || !cur} onClick={() => setI(i + 1)} data-check-next>{E.nextItem}</Button>
          </div>
          {err && <p className="mt-2 text-sm text-danger" role="alert">{err}</p>}
        </div>
      )}
    </FormDialog>
  );
}

/* E-10: a fill of fuel */
function FuelDialog({ machineId, onClose }: { machineId: string; onClose: () => void }) {
  const { t } = useT();
  const E = t.eqp;
  const [full, setFull] = useState(true);
  const [d, setD] = useState(today()); const [source, setSource] = useState('tank'); const [litres, setLitres] = useState(''); const [meter, setMeter] = useState(''); const [cost, setCost] = useState(''); const [ref, setRef] = useState('');
  const s = useSubmit();
  const num = (v: string) => Number(v.replace(/,/g, ''));
  return (
    <FormDialog open onOpenChange={(o) => { if (!o) onClose(); }} title={E.recordFuel} submitLabel={t.common.save} canSubmit={num(litres) > 0 && meter !== '' && num(meter) >= 0}
      onSubmit={() => s.run(async () => { await api('POST', `/equipment/machines/${machineId}/fuel`, { body: { day: d, source, litres: num(litres), meter: num(meter), full, cost: source !== 'tank' && cost ? num(cost) : null, reference: ref.trim() || null } }); onClose(); })}>
      <div className="grid gap-2 sm:grid-cols-2">
        <TextField label={E.day} type="date" value={d} onChange={setD} dir="ltr" />
        <SelectField label={E.fuelSource} value={source} onChange={setSource} options={(['tank', 'station', 'supplier'] as const).map((x) => ({ value: x, label: (E.fuelSources as Record<string, string>)[x] }))} />
        <TextField label={E.litres} value={litres} onChange={setLitres} inputMode="numeric" dir="ltr" />
        <TextField label={E.meterAtFill} value={meter} onChange={setMeter} inputMode="numeric" dir="ltr" hint={E.meterAtFillHint} />
      </div>
      <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1" checked={full} onChange={(e) => setFull(e.target.checked)} data-fuel-full /><span>{E.fullTank}<span className="block text-2xs text-fg-2">{E.fullTankHint}</span></span></label>
      {source !== 'tank' && <div className="grid gap-2 sm:grid-cols-2"><TextField label={E.fuelCost} value={cost} onChange={setCost} inputMode="numeric" dir="ltr" optional /><TextField label={E.reference} value={ref} onChange={setRef} maxLength={100} dir="ltr" optional /></div>}
    </FormDialog>
  );
}

/* the machine's details, its fuel norm among them (EQP-UI: editing a machine) */
function EditMachineDialog({ m, onClose }: { m: Machine; onClose: () => void }) {
  const { t } = useT();
  const E = t.eqp;
  const [name, setName] = useState(m.name); const [maker, setMaker] = useState(m.maker ?? ''); const [model, setModel] = useState(m.model ?? ''); const [plate, setPlate] = useState(m.plate ?? ''); const [norm, setNorm] = useState(m.fuelNorm ? String(m.fuelNorm) : '');
  const s = useSubmit();
  return (
    <FormDialog open onOpenChange={(o) => { if (!o) onClose(); }} title={E.editMachine} submitLabel={t.common.save} canSubmit={name.trim().length >= 2 && (norm === '' || Number(norm) > 0)}
      onSubmit={() => s.run(async () => { await api('PUT', `/equipment/machines/${m.id}`, { body: { legalEntityId: m.legalEntityId, code: m.code, name: name.trim(), machineClass: m.machineClass, maker: maker.trim() || null, model: model.trim() || null, plate: plate.trim() || null, ownership: m.ownership, meterUnit: m.meterUnit, fuelNorm: norm ? Number(norm) : null, expectedVersion: m.version } }); onClose(); })}>
      <TextField label={E.name} value={name} onChange={setName} maxLength={200} />
      <div className="grid gap-2 sm:grid-cols-2"><TextField label={E.maker} value={maker} onChange={setMaker} maxLength={80} optional /><TextField label={E.model} value={model} onChange={setModel} maxLength={80} optional /></div>
      <div className="grid gap-2 sm:grid-cols-2"><TextField label={E.plate} value={plate} onChange={setPlate} maxLength={40} dir="ltr" optional /><TextField label={E.fuelNorm} value={norm} onChange={setNorm} inputMode="numeric" dir="ltr" optional hint={E.fuelNormHint} /></div>
    </FormDialog>
  );
}

/* E-09: external hire through procurement: the hired machine's term on a service line of an approved purchase order,
   its receipts from verified hours, and the idle alert */
interface ExtLine { orderId: string; lineId: string; number: string; supplier: string; currency: string; description: string; unit: string; unitPrice: number; qty: number; left: number }
interface External { term: null | { id: string; orderLineId: string; line: ExtLine | null; unit: string; minimumUnits: number | null; idlePct: number; fuelBy: string; operatorBy: string; idleDays: number }; receipts: { periodStart: string; periodEnd: string; seq: number; units: number; amount: number }[]; idle: { days: number } | null; lines: ExtLine[] }
function ExternalPanel({ machine }: { machine: Machine }) {
  const { t, fmt } = useT();
  const E = t.eqp;
  const r = useResource((signal) => api<External>('GET', `/equipment/machines/${machine.id}/external`, { signal }), [machine.id], ['equipment']);
  const [dlg, setDlg] = useState<null | 'term' | 'receive'>(null);
  const x = r.data;
  if (!x) return null;
  return (
    <Panel flush title={E.externalHire} className="mt-4" actions={<span className="flex gap-1">
      {x.term && <Button size="sm" onClick={() => setDlg('receive')} data-receive-hours>{E.receiveHours}</Button>}
      <Button size="sm" variant="secondary" onClick={() => setDlg('term')} data-hire-term>{x.term ? E.changeTerm : E.setTerm}</Button></span>}>
      {x.idle && <p role="alert" className="mx-4 mt-3 rounded-md bg-warning/10 px-3 py-2 text-sm text-warning" data-idle-alert>{fill(E.idleAlert, { n: String(x.idle.days) })}</p>}
      {!x.term ? <EmptyState icon={<Truck className="size-5" />} title={x.lines.length ? E.noTerm : E.noServiceLine} /> : (
        <div className="px-4 py-3 text-sm" data-hire-term-summary>
          <p><span className="font-medium">{x.term.line ? `${x.term.line.number} · ${x.term.line.supplier}` : '—'}</span>{x.term.line && <span className="ms-2 text-fg-2">{x.term.line.description}</span>}</p>
          <p className="mt-1 text-2xs text-fg-2">
            <span className="num">{x.term.line ? fmt.num(x.term.line.unitPrice) : '—'}</span> {x.term.line?.currency} / {(E.rateUnits as Record<string, string>)[x.term.unit] ?? x.term.unit}
            {x.term.minimumUnits ? ` · ${fill(E.minimum, { n: String(x.term.minimumUnits) })}` : ''} · {fill(E.fuelOperator, { f: (E.byWhom as Record<string, string>)[x.term.fuelBy], o: (E.byWhom as Record<string, string>)[x.term.operatorBy] })}
            {x.term.line ? ` · ${fill(E.leftOnOrder, { n: fmt.qty(x.term.line.left) })}` : ''}
          </p>
          {x.receipts.length > 0 && <ul className="mt-2 divide-y divide-line" data-hire-receipts>{x.receipts.map((rc) => (
            <li key={`${rc.periodStart}-${rc.seq}`} className="flex justify-between py-1 text-2xs"><span className="num">{fmt.date(rc.periodStart)} – {fmt.date(rc.periodEnd)}</span><span className="num">{fmt.qty(rc.units)} · {fmt.num(rc.amount)}</span></li>))}</ul>}
        </div>
      )}
      {dlg === 'term' && <TermDialog machine={machine} x={x} onClose={() => setDlg(null)} />}
      {dlg === 'receive' && <ReceiveDialog machine={machine} onClose={() => setDlg(null)} />}
    </Panel>
  );
}
function TermDialog({ machine, x, onClose }: { machine: Machine; x: External; onClose: () => void }) {
  const { t, fmt } = useT();
  const E = t.eqp;
  const [line, setLine] = useState(x.term?.orderLineId ?? x.lines[0]?.lineId ?? ''); const [unit, setUnit] = useState(x.term?.unit ?? 'hour');
  const [min, setMin] = useState(x.term?.minimumUnits ? String(x.term.minimumUnits) : ''); const [idle, setIdle] = useState(String(x.term?.idlePct ?? 0));
  const [fuel, setFuel] = useState(x.term?.fuelBy ?? 'us'); const [op, setOp] = useState(x.term?.operatorBy ?? 'supplier'); const [days, setDays] = useState(String(x.term?.idleDays ?? 3)); const [from, setFrom] = useState(today());
  const s = useSubmit();
  return (
    <FormDialog open onOpenChange={(o) => { if (!o) onClose(); }} title={E.setTerm} description={E.termHelp} submitLabel={t.common.save} canSubmit={!!line && Number(days) >= 1}
      onSubmit={() => s.run(async () => { await api('PUT', `/equipment/machines/${machine.id}/external`, { body: { orderLineId: line, unit, minimumUnits: min ? Number(min) : null, idlePct: Number(idle) || 0, fuelBy: fuel, operatorBy: op, idleDays: Number(days), from } }); onClose(); })}>
      <SelectField label={E.orderLine} value={line} onChange={setLine} options={x.lines.map((l) => ({ value: l.lineId, label: `${l.number} · ${l.supplier} · ${l.description} (${fmt.num(l.unitPrice)} ${l.currency}/${l.unit})` }))} />
      <div className="grid gap-2 sm:grid-cols-2">
        <SelectField label={E.rateUnit} value={unit} onChange={setUnit} options={(['hour', 'day', 'month'] as const).map((u) => ({ value: u, label: (E.rateUnits as Record<string, string>)[u] }))} />
        <TextField label={E.minimumUnits} value={min} onChange={setMin} inputMode="numeric" dir="ltr" optional />
        <SelectField label={E.fuelBy} value={fuel} onChange={setFuel} options={(['us', 'supplier'] as const).map((w) => ({ value: w, label: (E.byWhom as Record<string, string>)[w] }))} />
        <SelectField label={E.operatorBy} value={op} onChange={setOp} options={(['us', 'supplier'] as const).map((w) => ({ value: w, label: (E.byWhom as Record<string, string>)[w] }))} />
        <TextField label={E.idlePct} value={idle} onChange={setIdle} inputMode="numeric" dir="ltr" />
        <TextField label={E.idleAfter} value={days} onChange={setDays} inputMode="numeric" dir="ltr" />
        <TextField label={E.hireFrom} type="date" value={from} onChange={setFrom} dir="ltr" hint={E.hireFromHint} />
      </div>
    </FormDialog>
  );
}
interface Receive { period: { startsOn: string; endsOn: string }; units: number; already: number; diff: number; amount: number; unitPrice: number; currency: string; left: number; dryRun: boolean }
function ReceiveDialog({ machine, onClose }: { machine: Machine; onClose: () => void }) {
  const { t, fmt } = useT();
  const E = t.eqp;
  const lastMonth = new Date(); lastMonth.setDate(0);
  const [d, setD] = useState(lastMonth.toISOString().slice(0, 10));
  const [res, setRes] = useState<Receive | null>(null);
  const stay = useRef(false);
  const run = async (dryRun: boolean) => { const x = await api<Receive>('POST', `/equipment/machines/${machine.id}/external/receipts`, { body: { date: d, dryRun } }); setRes(x); stay.current = true; if (!dryRun) invalidate('equipment'); };
  const previewed = !!res && res.dryRun && Math.abs(res.diff) >= 1e-4;
  return (
    <FormDialog open onOpenChange={(o) => { if (o) return; if (stay.current) { stay.current = false; return; } onClose(); }} title={E.receiveHours} description={E.receiveHelp}
      submitLabel={previewed ? E.confirmReceipt : E.preview} canSubmit={!!d} onSubmit={() => run(!previewed)}>
      <TextField label={E.dayInPeriod} type="date" value={d} onChange={(v) => { setD(v); setRes(null); }} dir="ltr" />
      {res && (
        <div className="rounded-md border border-line p-3 text-sm" data-receipt-result={res.dryRun ? 'preview' : 'done'}>
          <p className="text-fg-2"><span className="num">{fmt.date(res.period.startsOn)}</span> – <span className="num">{fmt.date(res.period.endsOn)}</span></p>
          <p className="mt-1 flex justify-between"><span>{E.unitsDue}</span><span className="num" data-receipt-units>{fmt.qty(res.units)}</span></p>
          {res.already > 0 && <p className="flex justify-between text-2xs text-fg-2"><span>{E.alreadyReceived}</span><span className="num">{fmt.qty(res.already)}</span></p>}
          <p className="mt-1 flex justify-between font-semibold"><span>{E.thisReceipt}</span><span className="num" data-receipt-diff>{fmt.qty(res.diff)} · {fmt.num(res.amount)} {res.currency}</span></p>
          {!res.dryRun && Math.abs(res.diff) >= 1e-4 && <p className="mt-2 text-success" data-receipt-done>{E.receiptDone}</p>}
          {Math.abs(res.diff) < 1e-4 && <p className="mt-2 text-fg-2" data-receipt-nothing>{E.nothingToReceive}</p>}
        </div>
      )}
    </FormDialog>
  );
}
