/* Contracts and progress certificates, step F-11a (ADR-090). A contract with the client (revenue) or a subcontractor
   (cost): its items, deduction rules and revisions; once signed, certificates of the work done to date. The certificate
   editor shows the same ladder the server computes (@pax/domain contracts.ts): gross to date, this certificate's part,
   each deduction to date and its difference, and the net. The four-eyes rules, the ceiling and the voucher are the
   server's. */
import { Fragment, useMemo, useState } from 'react';
import { CheckCircle2, FilePlus2, FileSignature, Lock, Plus, Scale, Send, Trash2, Undo2 } from 'lucide-react';
import { Badge, Button, CaseHero, EmptyState, HeroFact, Panel, Segmented, cn, type Tone } from '@pax/ui';
import { advanceCap, certificate, compareClaim, type CertificateResult, type ClaimReason, type DeductionKind } from '@pax/domain';
import { api } from '@/lib/api';
import { sepOf } from '@/lib/format';
import { invalidate, useResource } from '@/lib/data';
import { fill, useT } from '@/lib/i18n';
import { navigate } from '@/lib/router';
import { FormDialog, SelectField, TextField, errorText, useToast } from '@/lib/ui';
import { Shell } from '@/shell/shell';
import { Loaded } from '../common';

type Dir = 'client' | 'subcontract';
interface ListItem { id: string; code: string; title: string; direction: Dir; kind: string; state: string; partyCode: string; partyName: string | null; currency: string; ceiling: string; certifiedToDate: string; openCertificate: boolean }
interface Places { entities: { id: string; name: string; currency: string; country: string; companyWide: boolean }[]; projects: { id: string; code: string; name: string; legalEntityId: string }[] }
type PayRule = 'unit-complete' | 'staged' | 'measured' | 'measured-accepted';
const PAY_RULES: PayRule[] = ['unit-complete', 'staged', 'measured', 'measured-accepted'];
interface Item { id: string; code: string; description: string; unit: string; quantity: string; unitPrice: string | null; lumpSum: boolean; payRule?: PayRule | null; fromRevision: boolean; doneToDate: string; amountToDate: string | null }
interface Rule { code: string; kind: DeductionKind; ratePct: string; cap: string | null }
interface Revision { id: string; number: number; kind: string; amountChange: string; daysChange: number; reason: string; state: string; items: number; mine: boolean; decisionNote: string | null }
interface SiteLine { code: string; rule: string | null; quantity: string | null; waitingAcceptance: number; issues: string[]; partsDone?: { code: string; places: number }[]; factor?: string }
interface Dispute { reclaimedIn?: number | null; id: string; certificateId: string; itemCode: string; claimed: string; certified: string; amount: string | null; reason: string; state: 'open' | 'resolved' | 'withdrawn'; resolution: string | null }
interface Clearance { id: string; number: number; date: string; letterRef: string; branch: string | null; note: string | null; state: 'recorded' | 'approved' | 'rejected'; decisionNote: string | null; recordedByMe: boolean; alsoCovers?: string[] }
interface ClearanceCovering { id: string; number: number; date: string; letterRef: string; state: 'recorded' | 'approved' | 'rejected'; contractId: string; contractCode: string }
type RelCond = 'provisional-acceptance' | 'final-acceptance' | 'clearance' | 'other';
type RelMethod = 'release' | 'offset' | 'forfeit' | 'ssa';
interface Release { id: string; number: number; kind: 'retention' | 'insurance'; method: RelMethod; amount: string; date: string; condition: RelCond; evidence: string; state: 'requested' | 'approved' | 'rejected'; note: string | null; invoice: LinkedInv | null; requestedByMe: boolean }
interface AdvGuarantee { id: string; number: string; issuer: string | null; current: string; expiresOn: string | null; state: 'active' | 'released' | 'forfeited' }
interface Advance { id: string; number: number; amount: string; dueDate: string; condition: string | null; state: 'planned' | 'invoiced'; invoice: LinkedInv | null; plannedByMe: boolean; guarantee?: AdvGuarantee | null }
interface AdvAdvice { cover: string; reduceTo: string | null; releasable: boolean; short: string | null; expiring: boolean }
interface LinkedInv { id: string; label: string; open: string }
interface Cert { finalInstallment?: boolean; held?: boolean; invoice?: LinkedInv | null; clientInvoice?: LinkedInv | null; clientLines?: { code: string; certified: string; reason: string | null }[] | null; clientRef?: string | null; clientVoucherId?: string | null; id: string; number: number; periodEnd: string; state: 'draft' | 'submitted' | 'approved'; claimRef: string | null; siteSnapshot?: { asOf: string; at: string; hash: string; lines: SiteLine[] } | null; lines: { code: string; done: string; claimed?: string | null; reason?: string | null }[]; grossToDate: string | null; net: string | null; voucherId: string | null; version: number; preparedByMe: boolean; decisionNote: string | null }
interface Contract {
  id: string; code: string; title: string; direction: Dir; kind: string; state: string; legalEntityId: string; projectId: string | null; partyCode: string; partyName: string | null; currency: string;
  initialAmount: string; startsOn: string | null; endsOn: string | null; signedOn: string | null; allowancePct: string; version: number; pricesHidden: boolean; decimals: number; booksConnected: boolean;
  ceiling: string; certifiedToDate: string; remaining: string; deductionsToDate: { code: string; kind: DeductionKind; amount: string }[];
  items: Item[]; rules: Rule[]; revisions: Revision[]; certificates: Cert[]; disputes?: Dispute[];
  expectedLoss?: null | { state: 'no-forecast' } | { state: 'no-rate'; currency: string } | { state: 'ok'; currency: string; eac: string; revenue: string; loss: string; dataDate: string | null };
  advances?: Advance[]; advancePaid?: string | null; advanceGuarantee?: AdvAdvice | null;
  clearances?: Clearance[]; clearancesCovering?: ClearanceCovering[]; cleared?: boolean; clearanceOverdue?: boolean;
  deposits?: { held: Record<'retention' | 'insurance', string>; released: Record<'retention' | 'insurance', string> } | null; releases?: Release[];
  revenueMethod?: 'billing' | 'output'; positions?: { periodEnd: string; asset: string; liability: string; voucherId: string | null }[];
  can: { manage: boolean; revise: boolean; approveRevision: boolean; prepare: boolean; approve: boolean; rules: boolean };
}

const today = () => new Date().toISOString().slice(0, 10);
const clean = (v: string) => v.replace(/[,٬\s]/g, '').replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d))).replace('٫', '.');
const decRe = /^\d{1,20}(\.\d{1,6})?$/;
const STATE_TONE: Record<string, Tone> = { draft: 'neutral', signed: 'success', submitted: 'warning', approved: 'success', proposed: 'warning', rejected: 'danger' };

/* ---------------------------------------------------------------- the list */
export function ContractsPage() {
  const { t, fmt } = useT();
  const C = t.con;
  const [dir, setDir] = useState<'all' | Dir>('all');
  const r = useResource((signal) => api<{ items: ListItem[] }>('GET', `/contracts${dir === 'all' ? '' : `?direction=${dir}`}`, { signal }), [dir], ['contracts']);
  const places = useResource((signal) => api<Places>('GET', '/contracts/places', { signal }), [], ['contracts']);
  const [create, setCreate] = useState(false);
  const canCreate = (places.data?.entities.length ?? 0) > 0;
  return (
    <Shell crumbs={[{ label: C.title }]}>
      <section className="mx-auto w-full max-w-6xl px-4 pb-10">
        <header className="relative mb-4 mt-5 flex flex-wrap items-center gap-4 rounded-2xl border border-line bg-surface px-5 pb-4 pt-5">
          <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-accent text-white shadow-sm"><FileSignature className="size-5" /></span>
          <div className="min-w-[min(100%,14rem)] flex-1"><h1 className="text-2xl font-bold tracking-[-0.02em] text-fg">{C.title}</h1><p className="mt-1 text-sm text-fg-2">{C.sub}</p></div>
          {canCreate && <Button onClick={() => setCreate(true)} data-new-contract><Plus className="size-4" />{C.newContract}</Button>}
        </header>
        <Panel flush title={C.list} actions={<Segmented ariaLabel={C.direction} value={dir} onChange={(v) => setDir(v as typeof dir)} options={[{ value: 'all', label: C.all }, { value: 'client', label: C.dirs.client }, { value: 'subcontract', label: C.dirs.subcontract }]} />}>
          <Loaded r={r}>{(d) => d.items.length === 0 ? (
            <EmptyState icon={<FileSignature className="size-5" />} title={C.none} hint={canCreate ? C.noneHelp : C.noneNoRight}>{canCreate && <Button onClick={() => setCreate(true)}><Plus className="size-4" />{C.newContract}</Button>}</EmptyState>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm" data-contracts>
                <thead className="text-2xs text-fg-2"><tr className="[&>th]:px-3 [&>th]:py-2 [&>th]:text-start [&>th]:font-medium"><th>{C.code}</th><th>{C.titleField}</th><th>{C.party}</th><th>{C.direction}</th><th className="!text-end">{C.ceiling}</th><th className="!text-end">{C.certified}</th><th>{C.state}</th></tr></thead>
                <tbody>{d.items.map((x) => {
                  const pct = Number(x.ceiling) > 0 ? Math.round((Number(x.certifiedToDate) / Number(x.ceiling)) * 100) : 0;
                  return (
                    <tr key={x.id} className="cursor-pointer border-t border-line hover:bg-surface-2 [&>td]:px-3 [&>td]:py-2" onClick={() => navigate(`/contracts/${x.id}`)} data-contract-row={x.code}>
                      <td className="num font-medium"><a href={`#/contracts/${x.id}`} onClick={(z) => z.stopPropagation()} className="hover:underline">{x.code}</a></td>
                      <td className="max-w-[18rem] truncate">{x.title}</td>
                      <td>{x.partyName ?? x.partyCode}</td>
                      <td><Badge tone={x.direction === 'client' ? 'accent' : 'neutral'}>{C.dirs[x.direction]}</Badge></td>
                      <td className="num text-end">{fmt.dec(x.ceiling)} <span className="text-2xs text-fg-2">{x.currency}</span></td>
                      <td className="num text-end">{fmt.dec(x.certifiedToDate)} <span className="text-2xs text-fg-2">{fmt.num(pct)}٪</span></td>
                      <td><Badge tone={STATE_TONE[x.state] ?? 'neutral'}>{(C.states as Record<string, string>)[x.state] ?? x.state}</Badge>{x.openCertificate && <span className="ms-1 text-2xs text-warning" data-open-cert>{C.openCert}</span>}</td>
                    </tr>
                  );
                })}</tbody>
              </table>
            </div>
          )}</Loaded>
        </Panel>
      </section>
      {create && places.data && <CreateDialog places={places.data} onClose={() => setCreate(false)} />}
    </Shell>
  );
}

function CreateDialog({ places, onClose }: { places: Places; onClose: () => void }) {
  const { t } = useT();
  const C = t.con;
  const [projectId, setProject] = useState(places.projects[0]?.id ?? '');
  const companyWide = places.entities.filter((e) => e.companyWide);
  const [le, setLe] = useState(places.projects[0]?.legalEntityId ?? companyWide[0]?.id ?? '');
  const [direction, setDirection] = useState<Dir>('client');
  const [kind, setKind] = useState('unit-price');
  const [code, setCode] = useState(''); const [title, setTitle] = useState(''); const [party, setParty] = useState(''); const [partyName, setPartyName] = useState(''); const [amount, setAmount] = useState('');
  const ent = places.entities.find((e) => e.id === (projectId ? places.projects.find((p) => p.id === projectId)?.legalEntityId : le));
  const ok = !!ent && !!code.trim() && !!title.trim() && !!party.trim() && decRe.test(clean(amount));
  return (
    <FormDialog open onOpenChange={(o) => { if (!o) onClose(); }} title={C.newContract} description={C.newHelp} submitLabel={C.create} canSubmit={!!ok}
      onSubmit={async () => {
        const res = await api<{ id: string }>('POST', '/contracts', { body: { legalEntityId: ent!.id, projectId: projectId || null, direction, kind, code: code.trim(), title: title.trim(), partyCode: party.trim(), partyName: partyName.trim() || null, currency: ent!.currency, initialAmount: clean(amount) } });
        invalidate('contracts'); onClose(); navigate(`/contracts/${res.id}`);
      }}>
      <SelectField label={C.project} value={projectId} onChange={setProject} options={[...places.projects.map((p) => ({ value: p.id, label: `${p.code} · ${p.name}` })), ...(companyWide.length ? [{ value: '', label: C.companyWide }] : [])]} />
      {!projectId && <SelectField label={C.entity} value={le} onChange={setLe} options={companyWide.map((e) => ({ value: e.id, label: e.name }))} />}
      <SelectField label={C.direction} value={direction} onChange={(v) => setDirection(v as Dir)} options={[{ value: 'client', label: C.dirs.client }, { value: 'subcontract', label: C.dirs.subcontract }]} />
      <SelectField label={C.kind} value={kind} onChange={setKind} options={(['unit-price', 'lump-sum', 'price-list', 'cost-plus'] as const).map((k) => ({ value: k, label: C.kinds[k] }))} />
      <TextField label={C.code} value={code} onChange={setCode} dir="ltr" />
      <TextField label={C.titleField} value={title} onChange={setTitle} />
      <TextField label={C.partyCode} value={party} onChange={setParty} dir="ltr" hint={C.partyHint} />
      <TextField label={C.partyName} value={partyName} onChange={setPartyName} optional />
      <TextField label={fill(C.amount, { c: ent?.currency ?? '' })} value={amount} onChange={setAmount} dir="ltr" inputMode="numeric" />
    </FormDialog>
  );
}

/* ---------------------------------------------------------------- one contract */
export function ContractPage({ id }: { id: string }) {
  const { t, fmt } = useT();
  const C = t.con;
  const toast = useToast();
  const r = useResource((signal) => api<Contract>('GET', `/contracts/${id}`, { signal }), [id], ['contracts']);
  const [tab, setTab] = useState<'items' | 'rules' | 'revisions' | 'certificates' | 'site'>('certificates');
  const [cert, setCert] = useState<string | 'new' | null>(null);
  const [revise, setRevise] = useState(false);
  const [sign, setSign] = useState(false);
  const act = async (f: () => Promise<unknown>, ok: string) => { try { await f(); invalidate('contracts'); toast(ok); } catch (z) { const m = errorText(t, z); if (m) toast(m, 'danger'); } };
  return (
    <Shell crumbs={[{ label: C.title, path: '/contracts' }, { label: r.data?.code ?? '…' }]}>
      <section className="mx-auto w-full max-w-6xl px-4 pb-10 pt-5">
        <Loaded r={r}>{(c) => {
          const pct = Number(c.ceiling) > 0 ? Math.round((Number(c.certifiedToDate) / Number(c.ceiling)) * 100) : 0;
          const open = c.certificates.find((x) => x.state !== 'approved');
          return (<>
            <CaseHero reference={c.code} title={c.title} kicker={`${C.dirs[c.direction]} · ${c.partyName ?? c.partyCode}`} tone={c.direction === 'client' ? 'accent' : 'neutral'}
              chips={<><Badge tone={STATE_TONE[c.state] ?? 'neutral'}>{(C.states as Record<string, string>)[c.state] ?? c.state}</Badge><Badge tone="neutral">{C.kinds[c.kind as keyof typeof C.kinds] ?? c.kind}</Badge>
                {!c.booksConnected && <Badge tone="warning" data-no-books>{C.noBooks}</Badge>}</>}
              actions={<>
                {c.can.manage && <Button variant="secondary" onClick={() => setSign(true)} data-sign><FileSignature className="size-4" />{C.sign}</Button>}
                {c.can.prepare && !open && <Button onClick={() => setCert('new')} data-new-cert><FilePlus2 className="size-4" />{C.newCert}</Button>}
                {c.can.revise && <Button variant="secondary" onClick={() => setRevise(true)} data-propose><Plus className="size-4" />{C.propose}</Button>}
                {c.direction === 'client' && <Button variant="secondary" onClick={() => navigate(`/contracts/${c.id}/claim`)} data-open-claim><Scale className="size-4" />{t.claim.open}</Button>}
              </>}
              facts={<>
                <HeroFact label={C.ceiling}><span className="num" data-ceiling>{fmt.dec(c.ceiling)}</span></HeroFact>
                <HeroFact label={C.certified}><span className="num" data-certified>{fmt.dec(c.certifiedToDate)}</span> <span className="num text-sm font-normal text-fg-2" data-certified-pct>{fill(C.pctOf, { p: fmt.num(pct) })}</span></HeroFact>
                <HeroFact label={C.remaining}><span className="num">{fmt.dec(c.remaining)}</span></HeroFact>
                <HeroFact label={C.next}>{open ? <button type="button" className="text-start text-accent hover:underline" onClick={() => setCert(open.id)} data-next>{fill(C.nextCert, { n: fmt.num(open.number), s: C.states[open.state] })}</button> : <span className="text-fg-2">{c.state === 'draft' ? C.nextSign : C.nextNone}</span>}</HeroFact>
              </>} />
            {/* §7.4: the project's cost at completion above the revenue of its client contracts: the whole loss at once */}
            {c.expectedLoss?.state === 'ok' && Number(c.expectedLoss.loss) > 0 && <p className="mb-3 rounded-md border border-danger/40 bg-danger/10 px-3 py-2 text-sm text-danger" role="alert" data-expected-loss>{fill(C.recon.loss, { e: fmt.dec(c.expectedLoss.eac), r: fmt.dec(c.expectedLoss.revenue), l: fmt.dec(c.expectedLoss.loss), c: c.expectedLoss.currency, d: c.expectedLoss.dataDate ? fmt.date(c.expectedLoss.dataDate) : '—' })}</p>}
            {c.expectedLoss?.state === 'no-rate' && <p className="mb-3 text-xs text-fg-2" data-loss-no-rate>{fill(C.recon.lossNoRate, { c: c.expectedLoss.currency })}</p>}
            <div className="mb-3"><Segmented ariaLabel={C.title} value={tab} onChange={(v) => setTab(v as typeof tab)} options={[{ value: 'certificates', label: C.tabs.certificates }, { value: 'items', label: C.tabs.items }, { value: 'rules', label: C.tabs.rules }, { value: 'revisions', label: C.tabs.revisions }, ...(c.projectId ? [{ value: 'site', label: C.site.tab }] : [])]} /></div>
            {tab === 'items' && <ItemsPanel c={c} />}
            {tab === 'site' && c.projectId && <><ReconcilePanel c={c} /><SitePanel c={c} /></>}
            {tab === 'rules' && <><RulesPanel c={c} />{!c.pricesHidden && (c.rules.some((r) => r.kind === 'advance') || (c.advances?.length ?? 0) > 0) && <AdvancesPanel c={c} />}{!c.pricesHidden && c.deposits && (c.rules.some((r) => r.kind === 'retention' || r.kind === 'insurance') || (c.releases?.length ?? 0) > 0) && <DepositsPanel c={c} />}</>}
            {tab === 'revisions' && (
              <Panel flush title={C.tabs.revisions}>
                {c.revisions.length === 0 ? <p className="p-4 text-sm text-fg-2">{C.noRevisions}</p> : (
                  <ul className="divide-y divide-line" data-revisions>{c.revisions.map((x) => (
                    <li key={x.id} className="flex flex-wrap items-center gap-3 px-4 py-3 text-sm" data-revision={x.number}>
                      <span className="num font-medium">#{fmt.num(x.number)}</span><span>{C.revKinds[x.kind as keyof typeof C.revKinds] ?? x.kind}</span>
                      <span className="num">{Number(x.amountChange) >= 0 ? '+' : ''}{fmt.dec(x.amountChange)}</span>
                      <span className="min-w-0 flex-1 truncate text-fg-2">{x.reason}</span>
                      <Badge tone={STATE_TONE[x.state] ?? 'neutral'}>{(C.states as Record<string, string>)[x.state] ?? x.state}</Badge>
                      {x.state === 'proposed' && c.can.approveRevision && !x.mine && <>
                        <Button size="sm" onClick={() => void act(() => api('POST', `/contracts/revisions/${x.id}/decision`, { body: { approve: true } }), C.revApproved)} data-approve-revision><CheckCircle2 className="size-4" />{C.approve}</Button>
                        <Button size="sm" variant="ghost" onClick={() => { const note = window.prompt(C.whyReject); if (note?.trim()) void act(() => api('POST', `/contracts/revisions/${x.id}/decision`, { body: { approve: false, note } }), C.revRejected); }} data-reject-revision>{C.reject}</Button>
                      </>}
                      {x.state === 'proposed' && x.mine && <span className="text-2xs text-fg-2">{C.notYours}</span>}
                    </li>))}</ul>)}
              </Panel>
            )}
            {tab === 'certificates' && (
              <Panel flush title={C.tabs.certificates}>
                {c.certificates.length === 0 ? <p className="p-4 text-sm text-fg-2">{c.state === 'signed' ? C.noCerts : C.signFirst}</p> : (
                  <div className="overflow-x-auto"><table className="w-full min-w-[34rem] text-sm" data-certificates>
                    <thead className="text-2xs text-fg-2"><tr className="[&>th]:px-3 [&>th]:py-2 [&>th]:text-start [&>th]:font-medium"><th>#</th><th>{C.period}</th><th className="!text-end">{C.grossToDate}</th><th className="!text-end">{C.net}</th><th>{C.state}</th><th /></tr></thead>
                    <tbody>{c.certificates.map((x) => (
                      <tr key={x.id} className="border-t border-line [&>td]:px-3 [&>td]:py-2" data-cert={x.number}>
                        <td className="num"><button type="button" className="font-medium text-accent hover:underline" onClick={() => setCert(x.id)} aria-label={fill(C.certN, { n: fmt.num(x.number) })}>{fmt.num(x.number)}</button></td><td>{fmt.date(x.periodEnd)}</td>
                        <td className="num text-end">{x.grossToDate === null ? '—' : fmt.dec(x.grossToDate)}</td><td className="num text-end">{x.net === null ? '—' : fmt.dec(x.net)}</td>
                        <td><Badge tone={STATE_TONE[x.state] ?? 'neutral'}>{C.states[x.state]}</Badge>{x.voucherId && <a className="ms-2 text-2xs text-accent hover:underline" href={`#/finance/voucher/${x.voucherId}`} data-voucher>{C.voucher}</a>}
                          {[x.invoice, x.clientInvoice].filter((v): v is LinkedInv => !!v).map((v) => <a key={v.id} className="ms-2 text-2xs text-accent hover:underline" href={`#/finance?le=${c.legalEntityId}&v=invoices`} title={fill(C.invoiceOpen, { a: fmt.dec(v.open), c: c.currency })} data-cert-invoice={v.label}>{fill(C.invoice, { n: v.label })}</a>)}
                          {x.held && <span className="ms-2" title={C.clr.heldHint} data-cert-held><Badge tone="warning">{C.clr.held}</Badge></span>}</td>
                        <td className="text-end"><Button size="sm" variant="ghost" onClick={() => setCert(x.id)} data-open-cert={x.number}>{C.open}</Button></td>
                      </tr>))}</tbody>
                  </table></div>)}
              </Panel>
            )}
            {tab === 'certificates' && (c.disputes?.length ?? 0) > 0 && <DisputesPanel c={c} />}
            {tab === 'certificates' && c.direction === 'subcontract' && <ClearancesPanel c={c} />}
            {cert && <CertificateDialog c={c} certId={cert} onClose={() => setCert(null)} />}
            {revise && <RevisionDialog c={c} onClose={() => setRevise(false)} />}
            {sign && <FormDialog open onOpenChange={(o) => { if (!o) setSign(false); }} title={C.sign} description={C.signHelp} submitLabel={C.sign} canSubmit={c.items.length > 0}
              onSubmit={async () => { await api('POST', `/contracts/${c.id}/sign`, { body: { signedOn: today(), expectedVersion: c.version } }); invalidate('contracts'); setSign(false); toast(C.signed); }}>
              {c.items.length === 0 && <p className="text-sm text-warning">{C.signNeedsItems}</p>}
            </FormDialog>}
          </>);
        }}</Loaded>
      </section>
    </Shell>
  );
}

function ItemsPanel({ c }: { c: Contract }) {
  const { t, fmt } = useT();
  const C = t.con;
  const toast = useToast();
  const [rows, setRows] = useState(c.items.map((i) => ({ code: i.code, description: i.description, unit: i.unit, quantity: i.quantity, unitPrice: i.unitPrice ?? '', lumpSum: i.lumpSum, payRule: (i.payRule ?? null) as PayRule | null })));
  const total = rows.reduce((s, x) => s + Number(clean(x.quantity) || 0) * Number(clean(x.unitPrice) || 0), 0);
  const valid = rows.every((x) => x.code.trim() && x.description.trim() && x.unit.trim() && decRe.test(clean(x.quantity)) && decRe.test(clean(x.unitPrice))) && new Set(rows.map((x) => x.code.trim())).size === rows.length;
  const save = async () => { try { await api('PUT', `/contracts/${c.id}/items`, { body: { items: rows.map((x) => ({ ...x, code: x.code.trim(), quantity: clean(x.quantity), unitPrice: clean(x.unitPrice) })), expectedVersion: c.version } }); invalidate('contracts'); toast(t.common.saved); } catch (z) { const m = errorText(t, z); if (m) toast(m, 'danger'); } };
  const set = (i: number, k: keyof (typeof rows)[number], v: string | boolean | null) => setRows(rows.map((x, j) => (j === i ? { ...x, [k]: v } : x)));
  const cell = 'h-8 w-full rounded-md border border-line-input bg-surface px-2 text-sm';
  return (
    <Panel flush title={C.tabs.items} actions={c.can.manage ? <div className="flex gap-2"><Button size="sm" variant="ghost" onClick={() => setRows([...rows, { code: '', description: '', unit: '', quantity: '', unitPrice: '', lumpSum: false, payRule: null }])} data-add-item><Plus className="size-4" />{C.addItem}</Button><Button size="sm" disabled={!valid} onClick={() => void save()} data-save-items>{t.common.save}</Button></div> : undefined}>
      {c.pricesHidden && <p className="px-4 pt-3 text-xs text-fg-2" data-prices-hidden>{C.pricesHidden}</p>}
      <div className="overflow-x-auto">
        <table className="w-full text-sm" data-items>
          <thead className="text-2xs text-fg-2"><tr className="[&>th]:px-2 [&>th]:py-2 [&>th]:text-start [&>th]:font-medium"><th>{C.code}</th><th>{C.description}</th><th>{C.unit}</th><th className="!text-end">{C.quantity}</th><th className="!text-end">{C.unitPrice}</th>{c.can.manage ? <th>{C.site.rule}</th> : <th className="!text-end">{C.doneToDate}</th>}{c.can.manage && <th />}</tr></thead>
          <tbody>{c.can.manage ? rows.map((x, i) => (
            <tr key={i} className="border-t border-line [&>td]:px-2 [&>td]:py-1" data-item-row={i}>
              <td><input aria-label={`${C.code} ${i + 1}`} className={cn(cell, 'w-24')} value={x.code} onChange={(z) => set(i, 'code', z.target.value)} dir="ltr" /></td>
              <td><input aria-label={`${C.description} ${i + 1}`} className={cell} value={x.description} onChange={(z) => set(i, 'description', z.target.value)} /></td>
              <td><input aria-label={`${C.unit} ${i + 1}`} className={cn(cell, 'w-16')} value={x.unit} onChange={(z) => set(i, 'unit', z.target.value)} /></td>
              <td><input aria-label={`${C.quantity} ${i + 1}`} className={cn(cell, 'num w-24 text-end')} value={x.quantity} onChange={(z) => set(i, 'quantity', z.target.value)} dir="ltr" /></td>
              <td><input aria-label={`${C.unitPrice} ${i + 1}`} className={cn(cell, 'num w-28 text-end')} value={x.unitPrice} onChange={(z) => set(i, 'unitPrice', z.target.value)} dir="ltr" /></td>
              <td><select aria-label={`${C.site.rule} ${i + 1}`} className={cn(cell, 'w-36')} value={x.payRule ?? ''} onChange={(z) => set(i, 'payRule', z.target.value || null)} data-pay-rule={i}><option value="">{C.site.byHand}</option>{PAY_RULES.map((r) => <option key={r} value={r}>{C.site.rules[r]}</option>)}</select></td>
              <td><button type="button" aria-label={C.removeItem} className="grid size-7 place-items-center rounded-md text-fg-2 hover:bg-surface-2 hover:text-danger" onClick={() => setRows(rows.filter((_, j) => j !== i))}><Trash2 className="size-4" /></button></td>
            </tr>)) : c.items.map((x) => (
            <tr key={x.id} className="border-t border-line [&>td]:px-2 [&>td]:py-2" data-item={x.code}>
              <td className="num">{x.code}</td><td>{x.description}{x.fromRevision && <Badge tone="neutral" className="ms-2">{C.fromRevision}</Badge>}</td><td>{x.unit}</td>
              <td className="num text-end">{fmt.dec(x.quantity)}</td><td className="num text-end">{x.unitPrice === null ? '•••' : fmt.dec(x.unitPrice)}</td><td className="num text-end">{fmt.dec(x.doneToDate)}</td>
            </tr>))}</tbody>
          {c.can.manage && <tfoot><tr className="border-t border-line text-sm font-medium"><td colSpan={4} className="px-2 py-2 text-end text-fg-2">{C.itemsTotal}</td><td className="num px-2 py-2 text-end" data-items-total>{fmt.num(total)}</td><td colSpan={2} /></tr></tfoot>}
        </table>
      </div>
    </Panel>
  );
}

function RulesPanel({ c }: { c: Contract }) {
  const { t } = useT();
  const C = t.con;
  const toast = useToast();
  const [rows, setRows] = useState<Rule[]>(c.rules.length ? c.rules : []);
  const valid = rows.every((x) => x.code.trim() && decRe.test(clean(x.ratePct)) && Number(clean(x.ratePct)) <= 100 && (!x.cap || decRe.test(clean(x.cap)))) && new Set(rows.map((x) => x.code.trim())).size === rows.length;
  const save = async () => { try { await api('PUT', `/contracts/${c.id}/rules`, { body: { rules: rows.map((x) => ({ code: x.code.trim(), kind: x.kind, ratePct: clean(x.ratePct), cap: x.cap ? clean(x.cap) : null })), expectedVersion: c.version } }); invalidate('contracts'); toast(t.common.saved); } catch (z) { const m = errorText(t, z); if (m) toast(m, 'danger'); } };
  const set = (i: number, k: keyof Rule, v: string) => setRows(rows.map((x, j) => (j === i ? { ...x, [k]: v } : x)));
  const cell = 'h-8 rounded-md border border-line-input bg-surface px-2 text-sm';
  return (
    <Panel flush title={C.tabs.rules} actions={c.can.rules ? <div className="flex gap-2"><Button size="sm" variant="ghost" onClick={() => setRows([...rows, { code: '', kind: 'retention', ratePct: '', cap: null }])} data-add-rule><Plus className="size-4" />{C.addRule}</Button><Button size="sm" disabled={!valid} onClick={() => void save()} data-save-rules>{t.common.save}</Button></div> : undefined}>
      <p className="px-4 pt-3 text-xs text-warning" data-draft-rates>{C.draftRates}</p>
      {!c.can.rules && rows.length > 0 && <p className="px-4 pt-1 text-xs text-fg-2">{C.rulesLocked}</p>}
      <ul className="divide-y divide-line">{rows.map((x, i) => (
        <li key={i} className="flex flex-wrap items-center gap-2 px-4 py-2 text-sm" data-rule-row={i}>
          {c.can.rules ? <>
            <input aria-label={`${C.ruleCode} ${i + 1}`} className={cn(cell, 'w-20')} value={x.code} onChange={(z) => set(i, 'code', z.target.value)} dir="ltr" />
            <select aria-label={`${C.ruleKind} ${i + 1}`} className={cn(cell, 'w-44')} value={x.kind} onChange={(z) => set(i, 'kind', z.target.value)}>{(['retention', 'insurance', 'advance', 'wht', 'vat', 'other'] as const).map((k) => <option key={k} value={k}>{C.ruleKinds[k]}</option>)}</select>
            <input aria-label={`${C.rate} ${i + 1}`} className={cn(cell, 'num w-20 text-end')} value={x.ratePct} onChange={(z) => set(i, 'ratePct', z.target.value)} dir="ltr" /><span className="text-fg-2">٪</span>
            <input aria-label={`${C.cap} ${i + 1}`} placeholder={C.cap} className={cn(cell, 'num w-32 text-end')} value={x.cap ?? ''} onChange={(z) => set(i, 'cap', z.target.value)} dir="ltr" />
            <button type="button" aria-label={C.removeRule} className="grid size-7 place-items-center rounded-md text-fg-2 hover:bg-surface-2 hover:text-danger" onClick={() => setRows(rows.filter((_, j) => j !== i))}><Trash2 className="size-4" /></button>
          </> : <><span className="num w-20 font-medium">{x.code}</span><span className="w-44">{C.ruleKinds[x.kind]}</span><span className="num">{x.ratePct}٪</span>{x.cap && <span className="num text-fg-2">≤ {x.cap}</span>}</>}
        </li>))}</ul>
      {rows.length === 0 && <p className="p-4 text-sm text-fg-2">{C.noRules}</p>}
    </Panel>
  );
}

function RevisionDialog({ c, onClose }: { c: Contract; onClose: () => void }) {
  const { t } = useT();
  const C = t.con;
  const toast = useToast();
  const [kind, setKind] = useState('amendment'); const [amount, setAmount] = useState(''); const [reason, setReason] = useState('');
  const [item, setItem] = useState({ code: '', description: '', unit: '', quantity: '', unitPrice: '' });
  const withItem = item.code.trim() !== '';
  const a = clean(amount);
  const ok = /^-?\d{1,20}(\.\d{1,4})?$/.test(a) && reason.trim().length >= 5 && (!withItem || (!!item.description.trim() && !!item.unit.trim() && decRe.test(clean(item.quantity)) && decRe.test(clean(item.unitPrice))));
  return (
    <FormDialog open onOpenChange={(o) => { if (!o) onClose(); }} title={C.propose} description={C.proposeHelp} submitLabel={C.propose} canSubmit={ok}
      onSubmit={async () => { await api('POST', `/contracts/${c.id}/revisions`, { body: { kind, amountChange: a, reason: reason.trim(), ...(withItem ? { items: [{ ...item, code: item.code.trim(), quantity: clean(item.quantity), unitPrice: clean(item.unitPrice) }] } : {}) } }); invalidate('contracts'); toast(C.proposed); onClose(); }}>
      <SelectField label={C.revKind} value={kind} onChange={setKind} options={(['amendment', 'addendum', 'work-order', 'minutes'] as const).map((k) => ({ value: k, label: C.revKinds[k] }))} />
      <TextField label={C.amountChange} value={amount} onChange={setAmount} dir="ltr" hint={C.amountChangeHint} />
      <TextField label={C.reason} value={reason} onChange={setReason} />
      <fieldset className="grid gap-2 rounded-xl border border-line p-3"><legend className="px-1 text-xs text-fg-2">{C.newItem}</legend>
        <div className="grid grid-cols-2 gap-2"><TextField label={C.code} value={item.code} onChange={(v) => setItem({ ...item, code: v })} dir="ltr" optional /><TextField label={C.unit} value={item.unit} onChange={(v) => setItem({ ...item, unit: v })} optional /></div>
        <TextField label={C.description} value={item.description} onChange={(v) => setItem({ ...item, description: v })} optional />
        <div className="grid grid-cols-2 gap-2"><TextField label={C.quantity} value={item.quantity} onChange={(v) => setItem({ ...item, quantity: v })} dir="ltr" optional /><TextField label={C.unitPrice} value={item.unitPrice} onChange={(v) => setItem({ ...item, unitPrice: v })} dir="ltr" optional /></div>
      </fieldset>
    </FormDialog>
  );
}

/* the certificate: the quantities to date and, beside them, the ladder of deductions the server will compute */
/* F-11b-0: each line's link to the work measured by place it bills from (its parts, its factor, the staged shares) */
interface Links { works: { id: string; number: string; title: string; places: number; parts: { id: string; code: string; name: string; holdPoint: boolean }[] }[]; links: { itemCode: string; workItemId: string; componentIds: string[] | null; placeIds: string[] | null; factor: string; shares: Record<string, number> | null }[]; can: { manage: boolean } }
function SitePanel({ c }: { c: Contract }) {
  const r = useResource((signal) => api<Links>('GET', `/contracts/${c.id}/links`, { signal }), [c.id], ['contracts']);
  return <Loaded r={r}>{(d) => <SiteLinks c={c} d={d} />}</Loaded>;
}
function SiteLinks({ c, d }: { c: Contract; d: Links }) {
  const { t, fmt } = useT();
  const C = t.con;
  const toast = useToast();
  type Row = { itemCode: string; workItemId: string; componentIds: string[] | null; factor: string; shares: Record<string, string> };
  const [rows, setRows] = useState<Row[]>(() => c.items.map((i) => { const l = d.links.find((x) => x.itemCode === i.code); return { itemCode: i.code, workItemId: l?.workItemId ?? '', componentIds: l?.componentIds ?? null, factor: l?.factor ?? '1', shares: Object.fromEntries(Object.entries(l?.shares ?? {}).map(([k, v]) => [k, String(v * 100)])) }; }));
  const set = (i: number, x: Partial<Row>) => setRows(rows.map((y, j) => (j === i ? { ...y, ...x } : y)));
  const save = async () => {
    try {
      const links = rows.filter((x) => x.workItemId).map((x) => ({ itemCode: x.itemCode, workItemId: x.workItemId, componentIds: x.componentIds, factor: clean(x.factor) || '1', shares: Object.keys(x.shares).length ? Object.fromEntries(Object.entries(x.shares).map(([k, v]) => [k, Number(clean(v) || 0) / 100])) : null }));
      await api('PUT', `/contracts/${c.id}/links`, { body: { links, expectedVersion: c.version } }); invalidate('contracts'); toast(t.common.saved);
    } catch (z) { const m = errorText(t, z); if (m) toast(m, 'danger'); }
  };
  if (!d.works.length) return <Panel title={C.site.tab}><p className="text-sm text-fg-2" data-site-none>{C.site.noWorks}</p></Panel>;
  return (
    <Panel flush title={C.site.tab} actions={d.can.manage ? <Button size="sm" onClick={() => void save()} data-save-links>{t.common.save}</Button> : undefined}>
      <p className="px-4 pt-3 text-xs text-fg-2">{C.site.help}</p>
      <div className="flex flex-col divide-y divide-line">
        {c.items.map((i, n) => {
          const row = rows[n]!; const w = d.works.find((x) => x.id === row.workItemId);
          const parts = w ? (row.componentIds ? w.parts.filter((p) => row.componentIds!.includes(p.id)) : w.parts) : [];
          return (
            <div key={i.code} className="grid gap-2 px-4 py-3 md:grid-cols-[10rem_1fr]" data-site-line={i.code}>
              <div><p className="num text-sm font-medium">{i.code}</p><p className="text-xs text-fg-2">{i.description}</p><p className="mt-1 text-2xs">{i.payRule ? <Badge tone="neutral">{C.site.rules[i.payRule]}</Badge> : <span className="text-fg-3">{C.site.byHand}</span>}</p></div>
              <div className="flex flex-col gap-2">
                <select aria-label={`${C.site.work} ${i.code}`} disabled={!d.can.manage} className="h-8 rounded-md border border-line-input bg-surface px-2 text-sm" value={row.workItemId} onChange={(z) => set(n, { workItemId: z.target.value, componentIds: null, shares: {} })} data-link-work={i.code}>
                  <option value="">{C.site.noLink}</option>{d.works.map((x) => <option key={x.id} value={x.id}>{x.number} · {x.title} ({fill(C.site.places, { n: fmt.num(x.places) })})</option>)}
                </select>
                {w && <div className="flex flex-wrap items-center gap-3 text-xs">
                  {w.parts.map((p) => { const on = !row.componentIds || row.componentIds.includes(p.id); return (
                    <label key={p.id} className="flex items-center gap-1.5"><input type="checkbox" disabled={!d.can.manage} checked={on} onChange={(z) => { const cur = row.componentIds ?? w.parts.map((x) => x.id); const next = z.target.checked ? [...new Set([...cur, p.id])] : cur.filter((x) => x !== p.id); set(n, { componentIds: next.length === w.parts.length ? null : next }); }} data-link-part={`${i.code}:${p.code}`} />
                      <span className="num">{p.code}</span>{p.name}{p.holdPoint && <Badge tone="danger">{C.site.hold}</Badge>}
                      {i.payRule === 'staged' && on && <input aria-label={`${C.site.share} ${i.code} ${p.code}`} disabled={!d.can.manage} className="num h-7 w-14 rounded-md border border-line-input bg-surface px-1 text-end" value={row.shares[p.id] ?? ''} onChange={(z) => set(n, { shares: { ...row.shares, [p.id]: z.target.value } })} dir="ltr" data-link-share={`${i.code}:${p.code}`} />}{i.payRule === 'staged' && on && '٪'}
                    </label>); })}
                  <label className="flex items-center gap-1.5">{C.site.factor}<input aria-label={`${C.site.factor} ${i.code}`} disabled={!d.can.manage} className="num h-7 w-20 rounded-md border border-line-input bg-surface px-1 text-end" value={row.factor} onChange={(z) => set(n, { factor: z.target.value })} dir="ltr" data-link-factor={i.code} /></label>
                  <span className="text-fg-2">{fill(C.site.partsOf, { n: fmt.num(parts.length), m: fmt.num(w.parts.length) })}</span>
                </div>}
              </div>
            </div>);
        })}
      </div>
    </Panel>
  );
}

/* F-11b: the client's figure (D) on an approved certificate: for money it wins; only the difference is booked and each
   line cut opens a dispute with its reason */
function ClientDialog({ x, onClose }: { x: Cert; onClose: () => void }) {
  const { t, fmt } = useT();
  const C = t.con;
  const toast = useToast();
  const [vals, setVals] = useState<Record<string, string>>(() => Object.fromEntries(x.lines.map((l) => [l.code, l.done])));
  const [why, setWhy] = useState<Record<string, string>>({});
  const [ref, setRef] = useState('');
  const cut = (code: string) => Number(clean(vals[code] ?? '') || 0) < Number(x.lines.find((l) => l.code === code)?.done ?? 0);
  const above = x.lines.some((l) => Number(clean(vals[l.code] ?? '') || 0) > Number(l.done));
  const ok = ref.trim().length > 0 && !above && x.lines.every((l) => decRe.test(clean(vals[l.code] ?? '')) && (!cut(l.code) || !!why[l.code]?.trim()));
  return (
    <FormDialog open wide onOpenChange={(o) => { if (!o) onClose(); }} title={fill(C.client.title, { n: fmt.num(x.number) })} description={C.client.help} submitLabel={C.client.save} canSubmit={ok}
      onSubmit={async () => {
        try {
          const r = await api<{ correction: string }>('POST', `/contracts/certificates/${x.id}/client-decision`, { body: { lines: x.lines.map((l) => ({ code: l.code, certified: clean(vals[l.code] ?? l.done), reason: why[l.code]?.trim() || null })), ref: ref.trim(), expectedVersion: x.version } });
          invalidate('contracts'); toast(fill(C.client.done, { a: fmt.dec(r.correction) })); onClose();
        } catch (z) { const m = errorText(t, z); if (m) toast(m, 'danger'); }
      }}>
      <TextField label={C.client.ref} value={ref} onChange={setRef} maxLength={120} />
      <table className="w-full text-sm" data-client-lines>
        <thead className="text-2xs text-fg-2"><tr className="[&>th]:px-2 [&>th]:py-1 [&>th]:text-start [&>th]:font-medium"><th>{C.code}</th><th className="!text-end">{C.client.ours}</th><th className="!text-end">{C.client.theirs}</th><th>{C.site.reason}</th></tr></thead>
        <tbody>{x.lines.map((l) => (
          <tr key={l.code} className="border-t border-line [&>td]:px-2 [&>td]:py-1" data-client-line={l.code}>
            <td className="num">{l.code}</td><td className="num text-end text-fg-2">{fmt.dec(l.done)}</td>
            <td className="text-end"><input aria-label={`${C.client.theirs} ${l.code}`} className="num h-8 w-24 rounded-md border border-line-input bg-surface px-2 text-end text-sm" value={vals[l.code] ?? ''} onChange={(z) => setVals({ ...vals, [l.code]: z.target.value })} dir="ltr" data-client-val={l.code} /></td>
            <td>{cut(l.code) && <input aria-label={`${C.site.reason} ${l.code}`} className="h-8 w-full rounded-md border border-warning bg-surface px-2 text-sm" value={why[l.code] ?? ''} onChange={(z) => setWhy({ ...why, [l.code]: z.target.value })} data-client-reason={l.code} />}</td>
          </tr>))}</tbody>
      </table>
      {above && <p className="text-xs text-warning" data-client-above>{C.client.above}</p>}
    </FormDialog>
  );
}

/* F-11b §4.3: the contract's four numbers today, per line and in total: physical at contract price (A), billable by the rules
   (B), claimed (C), certified (D); what the contract does not pay yet, the client's cut, billing ahead of the work (red) and
   the contract asset or liability. The figures are the server's. */
interface Four { code: string; linked: boolean; physical: string | null; billable: string | null; claimed: string; certified: string; unbilledWork?: string; clientCut: string; overBilled?: string }
interface Recon { asOf: string; complete: boolean; retention?: string; assetWithRetention?: string; lines: Four[]; unlinked: { claimed: string; certified: string; clientCut: string }; pending: { number: number; amount: string | null } | null; total: { physical: string; billable: string; claimed: string; certified: string; unbilledWork: string; clientCut: string; overBilled: string; contractAsset: string; contractLiability: string } }
function ReconcilePanel({ c }: { c: Contract }) {
  const { t, fmt } = useT();
  const R = t.con.recon;
  const today = new Date().toISOString().slice(0, 10);
  const r = useResource((signal) => api<Recon>('GET', `/contracts/${c.id}/reconcile?asOf=${today}`, { signal }), [c.id, today], ['contracts']);
  const n = (x: string | null | undefined) => (x === null || x === undefined ? '—' : fmt.dec(x));
  return <Loaded r={r}>{(d) => (
    <div className="mb-4" data-recon>
      {Number(d.total.overBilled) > 0 && <p className="mb-2 rounded-md border border-danger/40 bg-danger/10 px-3 py-2 text-sm text-danger" role="alert" data-over-billed>{fill(R.overBilled, { a: fmt.dec(d.total.overBilled), c: c.currency })}</p>}
      <Panel flush title={R.title} actions={<span className="text-2xs text-fg-2">{fill(R.asOf, { d: fmt.date(d.asOf) })}</span>}>
        <p className="px-4 pt-3 text-xs text-fg-2">{R.help}</p>
        <div className="overflow-x-auto"><table className="w-full text-sm">
          <thead className="text-2xs text-fg-2"><tr className="[&>th]:px-3 [&>th]:py-2 [&>th]:text-end [&>th]:font-medium"><th className="!text-start">{t.con.code}</th><th>{R.a}</th><th>{R.b}</th><th>{R.c}</th><th>{R.d}</th><th>{R.unbilled}</th><th>{R.cut}</th></tr></thead>
          <tbody>{d.lines.filter((l) => l.linked).map((l) => (
            <tr key={l.code} className="border-t border-line [&>td]:px-3 [&>td]:py-2 [&>td]:text-end" data-recon-line={l.code}>
              <td className="num !text-start">{l.code}</td>
              <td className="num" data-a>{n(l.physical)}</td><td className="num">{n(l.billable)}</td><td className="num">{n(l.claimed)}</td><td className="num">{n(l.certified)}</td>
              <td className="num">{l.linked ? n(l.unbilledWork) : '—'}</td><td className="num">{n(l.clientCut)}</td>
            </tr>))}
            <tr className="border-t border-line font-medium [&>td]:px-3 [&>td]:py-2 [&>td]:text-end" data-recon-total>
              <td className="!text-start">{R.total}</td><td className="num">{n(d.total.physical)}</td><td className="num">{n(d.total.billable)}</td><td className="num">{n(d.total.claimed)}</td><td className="num">{n(d.total.certified)}</td><td className="num">{n(d.total.unbilledWork)}</td><td className="num">{n(d.total.clientCut)}</td>
            </tr>
            {/* audit RC-01: lines not linked to the site, C and D only, outside the position */}
            {!d.complete && <tr className="border-t border-line text-fg-2 [&>td]:px-3 [&>td]:py-2 [&>td]:text-end" data-recon-unlinked title={d.lines.filter((l) => !l.linked).map((l) => l.code).join(', ')}>
              <td className="!text-start">{R.unlinked}</td><td>—</td><td>—</td><td className="num">{n(d.unlinked.claimed)}</td><td className="num">{n(d.unlinked.certified)}</td><td>—</td><td className="num">{n(d.unlinked.clientCut)}</td>
            </tr>}</tbody>
        </table></div>
        <div className="flex flex-wrap gap-6 border-t border-line px-4 py-3 text-sm" data-position>
          {Number(d.total.contractLiability) > 0
            ? <span data-liability>{R.liability}: <span className="num font-medium">{fmt.dec(d.total.contractLiability)}</span> {c.currency}</span>
            : <span data-asset>{R.asset}: <span className="num font-medium">{fmt.dec(d.total.contractAsset)}</span> {c.currency}</span>}
          {Number(d.retention ?? 0) > 0 && <><span data-retention>{R.retention}: <span className="num font-medium">{fmt.dec(d.retention!)}</span> {c.currency}</span>
            <span data-asset-total>{R.assetWithRetention}: <span className="num font-medium">{fmt.dec(d.assetWithRetention ?? d.retention!)}</span> {c.currency}</span></>}
          {!d.complete && <span className="text-xs text-fg-2" data-recon-partial>{R.partial}</span>}
          {d.pending && <span className="text-xs text-fg-2" data-recon-pending>{fill(R.pending, { n: fmt.num(d.pending.number), a: d.pending.amount === null ? '—' : fmt.dec(d.pending.amount), c: c.currency })}</span>}
        </div>
        {c.direction === 'client' && <PositionBar c={c} />}
      </Panel>
    </div>)}</Loaded>;
}
/* F-11b §4.4: how revenue is recognised (the accountant's choice; fixed once a position is booked) and, with the output
   method, the period's contract position booked by its change only */
function PositionBar({ c }: { c: Contract }) {
  const { t, fmt } = useT();
  const R = t.con.recon;
  const toast = useToast();
  const method = c.revenueMethod ?? 'billing';
  const booked = c.positions ?? [];
  const [end, setEnd] = useState(() => new Date().toISOString().slice(0, 10));
  const [open, setOpen] = useState(false);
  const setMethod = async (m: 'billing' | 'output') => {
    try { await api('PUT', `/contracts/${c.id}/revenue-method`, { body: { method: m, expectedVersion: c.version } }); invalidate('contracts'); toast(t.common.saved); }
    catch (z) { const msg = errorText(t, z); if (msg) toast(msg, 'danger'); }
  };
  const last = booked[booked.length - 1];
  return (
    <div className="flex flex-wrap items-center gap-3 border-t border-line px-4 py-3 text-sm" data-position-bar>
      <span className="text-fg-2">{R.method}</span>
      {c.can.approve && !booked.length
        ? <span data-revenue-method><Segmented value={method} onChange={(v) => void setMethod(v as 'billing' | 'output')} options={[{ value: 'billing', label: R.methods.billing }, { value: 'output', label: R.methods.output }]} ariaLabel={R.method} /></span>
        : <span data-revenue-method-fixed><Badge tone="neutral">{R.methods[method]}</Badge></span>}
      {last && <span className="text-xs text-fg-2" data-position-last>{fill(R.lastBooked, { d: fmt.date(last.periodEnd) })}</span>}
      {method === 'output' && c.can.approve && <Button size="sm" variant="secondary" className="ms-auto" onClick={() => setOpen(true)} data-book-position>{R.book}</Button>}
      {open && <FormDialog open onOpenChange={setOpen} title={R.book} submitLabel={R.book} canSubmit={!!end}
        onSubmit={async () => { try { const x = await api<{ change: string; voucherId: string | null }>('POST', `/contracts/${c.id}/positions`, { body: { periodEnd: end } }); invalidate('contracts'); setOpen(false); toast(fill(R.booked, { a: fmt.dec(x.change), c: c.currency })); } catch (z) { const msg = errorText(t, z); if (msg) toast(msg, 'danger'); } }}>
        <p className="text-xs text-fg-2">{R.bookHelp}</p>
        <label className="grid gap-1 text-sm">{R.periodEnd}<input type="date" className="h-8 rounded-lg border border-line-input bg-surface px-2 text-sm" value={end} onChange={(z) => setEnd(z.target.value)} aria-label={R.periodEnd} dir="ltr" data-position-end /></label>
      </FormDialog>}
    </div>
  );
}
/* R-3, C-07: the advance installments. Who keeps the contract plans them; someone with the right to approve who did not
   plan one invoices it in finance (its voucher and invoice, R-6), where it is paid or received. What is paid to date caps
   the recovery on the certificates; what is paid and not yet recovered is the advance outstanding, to which the advance
   guarantee may be reduced (a suggestion, never automatic). */
function AdvancesPanel({ c }: { c: Contract }) {
  const { t, fmt, lang } = useT();
  const A = t.con.adv;
  const sep = sepOf(lang);
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState(''); const [due, setDue] = useState(today()); const [cond, setCond] = useState('');
  /* R-3: the guarantee that backs an installment, chosen among the company's active advance guarantees in the party's name */
  const [pick, setPick] = useState<Advance | null>(null); const [gid, setGid] = useState('');
  const cands = useResource((signal) => (pick ? api<{ items: AdvGuarantee[] }>('GET', `/contracts/${c.id}/advance-guarantees`, { signal }) : Promise.resolve({ items: [] })), [pick?.id ?? ''], []);
  const adv = c.advanceGuarantee ?? null;
  const gHref = `#/finance?le=${c.legalEntityId}&v=guarantees`;
  const advs = c.advances ?? [];
  const recovered = c.deductionsToDate.filter((d) => d.kind === 'advance').reduce((t2, d) => t2 + Number(d.amount), 0);
  const paid = c.advancePaid === null || c.advancePaid === undefined ? null : Number(c.advancePaid);
  const act = async (fn: () => Promise<unknown>, ok?: string) => { try { await fn(); invalidate('contracts'); if (ok) toast(ok); } catch (z) { const m = errorText(t, z); if (m) toast(m, 'danger'); } };
  return (
    <div className="mt-4" data-advances>
      <Panel flush title={A.title} actions={c.can.manage ? <Button size="sm" variant="ghost" onClick={() => { setAmount(''); setDue(today()); setCond(''); setOpen(true); }} data-add-advance><Plus className="size-4" />{A.add}</Button> : undefined}>
        <div className="grid grid-cols-3 gap-3 px-4 py-3 text-sm">
          <div><div className="text-2xs text-fg-2">{A.paid}</div><div className="num font-semibold" data-adv-paid>{paid === null ? '—' : fmt.dec(String(paid))}</div></div>
          <div><div className="text-2xs text-fg-2">{A.recovered}</div><div className="num font-semibold" data-adv-recovered>{fmt.dec(String(recovered))}</div></div>
          <div><div className="text-2xs text-fg-2">{A.outstanding}</div><div className="num font-semibold" data-adv-outstanding>{paid === null ? '—' : fmt.dec(String(Math.max(0, paid - recovered)))}</div></div>
        </div>
        <p className="px-4 pb-2 text-xs text-fg-2">{paid === null ? A.outside : A.capHint}</p>
        {adv && <div className="mx-4 mb-3 space-y-1 rounded-lg border border-line px-3 py-2 text-xs" data-adv-advice>
          <div className="text-fg-2">{fill(A.g.cover, { a: fmt.dec(adv.cover), c: c.currency })}</div>
          {adv.reduceTo && <div className="font-medium text-accent" data-adv-reduce={adv.reduceTo}>{fill(A.g.reduce, { a: fmt.dec(adv.reduceTo), c: c.currency })} <a className="hover:underline" href={gHref}>{A.g.open}</a></div>}
          {adv.releasable && <div className="font-medium text-success" data-adv-releasable>{A.g.release} <a className="hover:underline" href={gHref}>{A.g.open}</a></div>}
          {adv.short && <div className="font-medium text-danger" data-adv-short={adv.short}>{fill(A.g.short, { a: fmt.dec(adv.short), c: c.currency })}</div>}
          {adv.expiring && <div className="font-medium text-warning" data-adv-expiring>{A.g.expiring}</div>}
        </div>}
        {advs.length === 0 ? <p className="p-4 text-sm text-fg-2">{A.none}</p> : (
          <div className="overflow-x-auto"><table className="w-full text-sm">
            <thead className="text-2xs text-fg-2"><tr className="[&>th]:px-3 [&>th]:py-2 [&>th]:text-start [&>th]:font-medium"><th>#</th><th className="!text-end">{fill(A.amount, { c: c.currency })}</th><th>{A.due}</th><th className="hidden sm:table-cell">{A.condition}</th><th>{A.state}</th></tr></thead>
            <tbody>{advs.map((a) => (
              <tr key={a.id} className="border-t border-line [&>td]:px-3 [&>td]:py-2" data-advance={a.number}>
                <td className="num">{fmt.num(a.number)}</td><td className="num text-end">{fmt.dec(a.amount)}</td><td><span className="num">{fmt.date(a.dueDate)}</span>{a.condition && <div className="text-2xs text-fg-2 sm:hidden">{a.condition}</div>}</td>
                <td className="hidden max-w-[14rem] truncate sm:table-cell" title={a.condition ?? ''}>{a.condition ?? '—'}</td>
                <td><Badge tone={a.state === 'invoiced' ? 'success' : 'neutral'}>{A.states[a.state]}</Badge>
                  {a.invoice && <a className="ms-2 text-2xs text-accent hover:underline" href={`#/finance?le=${c.legalEntityId}&v=invoices`} title={fill(t.con.invoiceOpen, { a: fmt.dec(a.invoice.open), c: c.currency })} data-adv-invoice={a.invoice.label}>{fill(t.con.invoice, { n: a.invoice.label })}</a>}
                  <div className="mt-1 text-2xs text-fg-2">{a.guarantee
                    ? <a className="hover:underline" href={gHref} data-adv-guarantee={a.guarantee.number}>{fill(A.g.named, { n: a.guarantee.number, a: fmt.dec(a.guarantee.current), c: c.currency })}{a.guarantee.expiresOn && `${sep}${fill(A.g.until, { d: fmt.date(a.guarantee.expiresOn) })}`}{a.guarantee.state !== 'active' && `${sep}${A.g.states[a.guarantee.state]}`}</a>
                    : <span data-adv-no-guarantee>{A.g.none}</span>}
                    {c.can.manage && <button type="button" className="ms-2 text-accent hover:underline" onClick={() => { setPick(a); setGid(a.guarantee?.id ?? ''); }} data-adv-pick-guarantee={a.number}>{A.g.pick}</button>}</div>
                  <div className="mt-1 flex flex-wrap items-center gap-1">
                  {a.state === 'planned' && c.can.approve && !a.plannedByMe && c.booksConnected && <Button size="sm" variant="secondary" onClick={() => void act(() => api('POST', `/contracts/advances/${a.id}/invoice`), A.invoicedToast)} data-adv-issue={a.number}>{A.issue}</Button>}
                  {a.state === 'planned' && c.can.approve && a.plannedByMe && <span className="text-2xs text-fg-3" data-adv-not-yours>{A.notYours}</span>}
                  {a.state === 'planned' && c.can.manage && <button type="button" aria-label={A.remove} className="ms-1 inline-grid size-7 place-items-center rounded-md text-fg-2 hover:bg-surface-2 hover:text-danger" onClick={() => void act(() => api('DELETE', `/contracts/advances/${a.id}`))} data-adv-remove={a.number}><Trash2 className="size-4" /></button>}
                  </div></td>
              </tr>))}</tbody>
          </table></div>)}
        {!c.booksConnected && advs.some((a) => a.state === 'planned') && <p className="px-4 pb-3 text-xs text-warning" data-adv-no-books>{A.noBooks}</p>}
      </Panel>
      {open && <FormDialog open onOpenChange={(o) => { if (!o) setOpen(false); }} title={A.add} submitLabel={t.common.save} canSubmit={decRe.test(clean(amount)) && Number(clean(amount)) > 0 && !!due}
        onSubmit={async () => { await act(() => api('POST', `/contracts/${c.id}/advances`, { body: { amount: clean(amount), dueDate: due, condition: cond.trim() || null } })); setOpen(false); }}>
        <TextField label={fill(A.amount, { c: c.currency })} value={amount} onChange={setAmount} inputMode="numeric" dir="ltr" />
        <TextField label={A.due} type="date" value={due} onChange={setDue} />
        <TextField label={A.condition} value={cond} onChange={setCond} maxLength={300} />
      </FormDialog>}
      {pick && <FormDialog open onOpenChange={(o) => { if (!o) setPick(null); }} title={fill(A.g.pickTitle, { n: fmt.num(pick.number) })} submitLabel={t.common.save} canSubmit={gid !== (pick.guarantee?.id ?? '')}
        onSubmit={async () => { await act(() => api('PUT', `/contracts/advances/${pick.id}/guarantee`, { body: { guaranteeId: gid || null } })); setPick(null); }}>
        <div data-adv-guarantee-select><SelectField label={A.g.label} value={gid} onChange={setGid}
          options={[{ value: '', label: A.g.noneOption }, ...(pick.guarantee && !(cands.data?.items ?? []).some((g) => g.id === pick.guarantee!.id) ? [pick.guarantee] : []), ...(cands.data?.items ?? [])].map((g) => (typeof g === 'object' && 'id' in g ? { value: g.id, label: `${g.number}${g.issuer ? `${sep}${g.issuer}` : ''}${sep}${fmt.dec(g.current)} ${c.currency}` } : g))} /></div>
        <p className="text-2xs text-fg-2">{(cands.data?.items ?? []).length ? A.g.hint : A.g.noCandidates}</p>
      </FormDialog>}
    </div>
  );
}

/* C-08: the deposits held (retention, insurance) from the booked certificates, what was released and what is still held;
   a release is asked by who keeps the contract with its condition and evidence, and decided by someone else; approved, it
   is booked back to the party and invoiced in finance (R-6), never as revenue or cost */
function DepositsPanel({ c }: { c: Contract }) {
  const { t, fmt } = useT();
  const L = t.con.rel;
  const toast = useToast();
  const [ask, setAsk] = useState<'retention' | 'insurance' | null>(null);
  const [amount, setAmount] = useState(''); const [date, setDate] = useState(today()); const [cond, setCond] = useState<RelCond>('provisional-acceptance'); const [ev, setEv] = useState(''); const [method, setMethod] = useState<RelMethod>('release');
  const [refuse, setRefuse] = useState<string | null>(null); const [note, setNote] = useState('');
  const dep = c.deposits!;
  const left = (k: 'retention' | 'insurance') => Number(dep.held[k]) - Number(dep.released[k]);
  const act = async (fn: () => Promise<unknown>, ok?: string) => { try { await fn(); invalidate('contracts'); if (ok) toast(ok); return true; } catch (z) { const m = errorText(t, z); if (m) toast(m, 'danger'); return false; } };
  const over = ask !== null && decRe.test(clean(amount)) && Number(clean(amount)) > left(ask);
  /* offset and social security are a subcontractor's; social security only of insurance and only with no approved clearance */
  const methods = (k: 'retention' | 'insurance'): RelMethod[] => (['release', 'offset', 'forfeit', 'ssa'] as const).filter((m) =>
    m === 'release' || m === 'forfeit' || (c.direction === 'subcontract' && (m === 'offset' || (k === 'insurance' && !c.cleared))));
  return (
    <div className="mt-4" data-deposits>
      <Panel flush title={L.title}>
        <div className="grid grid-cols-1 gap-2 px-4 py-3 text-sm sm:grid-cols-2">{(['retention', 'insurance'] as const).map((k) => (
          <div key={k} className="rounded-lg border border-line px-3 py-2" data-deposit={k}>
            <div className="flex items-center justify-between gap-2"><span className="font-medium">{L.kinds[k]}</span>
              {c.can.manage && left(k) > 0 && <Button size="sm" variant="ghost" onClick={() => { setAsk(k); setAmount(''); setDate(today()); setCond('provisional-acceptance'); setEv(''); setMethod('release'); }} data-ask-release={k}>{L.ask}</Button>}</div>
            <div className="mt-1 grid grid-cols-3 gap-2 text-2xs text-fg-2">
              <div>{L.held}<div className="num text-sm font-semibold text-fg" data-held={k}>{fmt.dec(dep.held[k])}</div></div>
              <div>{L.released}<div className="num text-sm font-semibold text-fg" data-released={k}>{fmt.dec(dep.released[k])}</div></div>
              <div>{L.left}<div className="num text-sm font-semibold text-fg" data-left={k}>{fmt.dec(String(left(k)))}</div></div>
            </div>
          </div>))}</div>
        {(c.releases ?? []).length > 0 && (
          <div className="overflow-x-auto"><table className="w-full text-sm">
            <thead className="text-2xs text-fg-2"><tr className="[&>th]:px-3 [&>th]:py-2 [&>th]:text-start [&>th]:font-medium"><th>#</th><th>{L.kind}</th><th className="!text-end">{fill(L.amount, { c: c.currency })}</th><th>{L.condition}</th><th>{L.state}</th></tr></thead>
            <tbody>{(c.releases ?? []).map((x) => (
              <tr key={x.id} className="border-t border-line align-top [&>td]:px-3 [&>td]:py-2" data-release={x.number}>
                <td className="num">{fmt.num(x.number)}</td><td>{L.kinds[x.kind]}<div className="text-2xs text-fg-2" data-release-method={x.method}>{L.methods[x.method]}</div><div className="num text-2xs text-fg-2">{fmt.date(x.date)}</div></td><td className="num text-end">{fmt.dec(x.amount)}</td>
                <td>{L.conds[x.condition]}<div className="max-w-[14rem] truncate text-2xs text-fg-2" title={x.evidence}>{x.evidence}</div></td>
                <td><span data-release-state={x.state}><Badge tone={x.state === 'approved' ? 'success' : x.state === 'rejected' ? 'danger' : 'warning'}>{L.states[x.state]}</Badge></span>
                  {x.invoice && <a className="ms-2 text-2xs text-accent hover:underline" href={`#/finance?le=${c.legalEntityId}&v=invoices`} title={fill(t.con.invoiceOpen, { a: fmt.dec(x.invoice.open), c: c.currency })} data-release-invoice={x.invoice.label}>{fill(t.con.invoice, { n: x.invoice.label })}</a>}
                  {x.note && <div className="text-2xs text-fg-2">{x.note}</div>}
                  {x.state === 'requested' && c.can.approve && !x.requestedByMe && <div className="mt-1 flex gap-1">
                    <Button size="sm" variant="secondary" onClick={() => void act(() => api('POST', `/contracts/releases/${x.id}/decision`, { body: { approve: true } }), x.method === 'release' ? L.approvedToast : L.bookedToast)} data-release-approve={x.number}>{L.approve}</Button>
                    <Button size="sm" variant="ghost" onClick={() => { setRefuse(x.id); setNote(''); }} data-release-refuse={x.number}>{L.refuse}</Button></div>}
                  {x.state === 'requested' && c.can.approve && x.requestedByMe && <div className="text-2xs text-fg-3" data-release-not-yours>{L.notYours}</div>}
                </td>
              </tr>))}</tbody>
          </table></div>)}
      </Panel>
      {ask && <FormDialog open onOpenChange={(o) => { if (!o) setAsk(null); }} title={`${L.ask} · ${L.kinds[ask]}`} submitLabel={L.send} canSubmit={decRe.test(clean(amount)) && Number(clean(amount)) > 0 && !over && ev.trim().length >= 3 && !!date}
        onSubmit={async () => { if (await act(() => api('POST', `/contracts/${c.id}/releases`, { body: { kind: ask, method, amount: clean(amount), date, condition: cond, evidence: ev.trim() } }), L.askedToast)) setAsk(null); }}>
        <div data-release-method-select><SelectField label={L.method} value={method} onChange={(v) => setMethod(v as RelMethod)} options={methods(ask).map((m) => ({ value: m, label: L.methods[m] }))} />
          <p className="mt-1 text-2xs text-fg-2" data-release-method-hint={method}>{L.methodHints[method]}</p></div>
        <TextField label={fill(L.amount, { c: c.currency })} value={amount} onChange={setAmount} inputMode="numeric" dir="ltr" hint={fill(L.upTo, { a: fmt.dec(String(left(ask))) })} error={over ? L.over : undefined} />
        <TextField label={L.date} type="date" value={date} onChange={setDate} />
        <SelectField label={L.condition} value={cond} onChange={(v) => setCond(v as RelCond)} options={(['provisional-acceptance', 'final-acceptance', 'clearance', 'other'] as const).map((k) => ({ value: k, label: L.conds[k] }))} />
        <TextField label={method === 'offset' ? L.debt : method === 'forfeit' ? L.forfeitWhy : L.evidence} value={ev} onChange={setEv} maxLength={300} />
      </FormDialog>}
      {refuse && <FormDialog open onOpenChange={(o) => { if (!o) setRefuse(null); }} title={L.refuse} submitLabel={L.refuse} canSubmit={note.trim().length >= 3}
        onSubmit={async () => { if (await act(() => api('POST', `/contracts/releases/${refuse}/decision`, { body: { approve: false, note: note.trim() } }))) setRefuse(null); }}>
        <TextField label={L.why} value={note} onChange={setNote} maxLength={500} />
      </FormDialog>}
    </div>
  );
}

/* C-09: the clearances of a subcontract: recorded by who keeps the contract (date, letter, branch), approved or refused
   (with its reason) by someone else; the final installment is held in finance until one is approved; a year after the
   contract's end without one, a reminder */
function ClearancesPanel({ c }: { c: Contract }) {
  const { t, fmt, lang } = useT();
  const K = t.con.clr;
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [date, setDate] = useState(today()); const [ref, setRef] = useState(''); const [branch, setBranch] = useState('');
  const [refuse, setRefuse] = useState<string | null>(null); const [note, setNote] = useState('');
  /* one letter, several contracts: the other subcontracts of the same subcontractor it also covers */
  const [also, setAlso] = useState<string[]>([]);
  const others = useResource((signal) => (open ? api<{ items: { id: string; code: string; title: string }[] }>('GET', `/contracts/${c.id}/clearance-scope`, { signal }) : Promise.resolve({ items: [] })), [open ? 'open' : 'closed'], []);
  const act = async (fn: () => Promise<unknown>, ok?: string) => { try { await fn(); invalidate('contracts'); if (ok) toast(ok); return true; } catch (z) { const m = errorText(t, z); if (m) toast(m, 'danger'); return false; } };
  const list = c.clearances ?? [];
  const covering = c.clearancesCovering ?? [];
  return (
    <div className="mt-4" data-clearances>
      <Panel flush title={K.title} actions={c.can.manage ? <Button size="sm" variant="ghost" onClick={() => { setDate(today()); setRef(''); setBranch(''); setAlso([]); setOpen(true); }} data-add-clearance><Plus className="size-4" />{K.record}</Button> : undefined}>
        <p className={cn('px-4 pt-3 text-xs', c.cleared ? 'text-success' : 'text-fg-2')} data-cleared={c.cleared ? 'yes' : 'no'}>{c.cleared ? K.cleared : K.notCleared}</p>
        {c.clearanceOverdue && <p className="px-4 pt-1 text-xs font-medium text-danger" data-clearance-overdue>{K.overdue}</p>}
        {covering.length > 0 && <ul className="px-4 pt-2 text-xs" data-clearances-covering>{covering.map((x) => (
          <li key={x.id} className="flex flex-wrap items-center gap-2 py-0.5" data-clearance-covering={x.contractCode}>
            <span>{fill(K.coveredBy, { l: x.letterRef, c: x.contractCode })}</span><span className="num text-fg-2">{fmt.date(x.date)}</span>
            <Badge tone={x.state === 'approved' ? 'success' : x.state === 'rejected' ? 'danger' : 'warning'}>{K.states[x.state]}</Badge>
            <a className="text-accent hover:underline" href={`#/contracts/${x.contractId}`}>{t.con.open}</a></li>))}</ul>}
        {list.length === 0 ? (covering.length ? null : <p className="p-4 text-sm text-fg-2">{K.none}</p>) : (
          <div className="overflow-x-auto"><table className="mt-2 w-full text-sm">
            <thead className="text-2xs text-fg-2"><tr className="[&>th]:px-3 [&>th]:py-2 [&>th]:text-start [&>th]:font-medium"><th>#</th><th>{K.date}</th><th>{K.letter}</th><th>{K.state}</th></tr></thead>
            <tbody>{list.map((x) => (
              <tr key={x.id} className="border-t border-line align-top [&>td]:px-3 [&>td]:py-2" data-clearance={x.number}>
                <td className="num">{fmt.num(x.number)}</td><td className="num">{fmt.date(x.date)}</td>
                <td>{x.letterRef}{x.branch && <div className="text-2xs text-fg-2">{x.branch}</div>}{!!x.alsoCovers?.length && <div className="text-2xs text-fg-2" data-clearance-also={x.alsoCovers.join(',')}>{fill(K.alsoCovers, { c: x.alsoCovers.join(lang === 'fa' ? '، ' : ', ') })}</div>}</td>
                <td><span data-clearance-state={x.state}><Badge tone={x.state === 'approved' ? 'success' : x.state === 'rejected' ? 'danger' : 'warning'}>{K.states[x.state]}</Badge></span>
                  {x.decisionNote && <div className="text-2xs text-fg-2">{x.decisionNote}</div>}
                  {x.state === 'recorded' && c.can.approve && !x.recordedByMe && <div className="mt-1 flex gap-1">
                    <Button size="sm" variant="secondary" onClick={() => void act(() => api('POST', `/contracts/clearances/${x.id}/decision`, { body: { approve: true } }), K.approvedToast)} data-clearance-approve={x.number}>{K.approve}</Button>
                    <Button size="sm" variant="ghost" onClick={() => { setRefuse(x.id); setNote(''); }} data-clearance-refuse={x.number}>{K.refuse}</Button></div>}
                  {x.state === 'recorded' && c.can.approve && x.recordedByMe && <div className="text-2xs text-fg-3" data-clearance-not-yours>{K.notYours}</div>}
                </td>
              </tr>))}</tbody>
          </table></div>)}
      </Panel>
      {open && <FormDialog open onOpenChange={(o) => { if (!o) setOpen(false); }} title={K.record} submitLabel={t.common.save} canSubmit={ref.trim().length > 0 && !!date}
        onSubmit={async () => { if (await act(() => api('POST', `/contracts/${c.id}/clearances`, { body: { date, letterRef: ref.trim(), branch: branch.trim() || null, ...(also.length ? { alsoCovers: also } : {}) } }))) setOpen(false); }}>
        <TextField label={K.date} type="date" value={date} onChange={setDate} />
        <TextField label={K.letter} value={ref} onChange={setRef} maxLength={80} />
        <TextField label={K.branch} value={branch} onChange={setBranch} maxLength={120} optional />
        {(others.data?.items ?? []).length > 0 && <fieldset className="space-y-1" data-clearance-scope>
          <legend className="text-xs font-medium">{K.alsoLabel}</legend>
          {(others.data?.items ?? []).map((o) => (
            <label key={o.id} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={also.includes(o.id)} onChange={(e) => setAlso((a) => (e.target.checked ? [...a, o.id] : a.filter((x) => x !== o.id)))} data-clearance-scope-option={o.code} />
              <span className="num">{o.code}</span><span className="truncate text-fg-2">{o.title}</span></label>))}
          <p className="text-2xs text-fg-2">{K.alsoHint}</p></fieldset>}
      </FormDialog>}
      {refuse && <FormDialog open onOpenChange={(o) => { if (!o) setRefuse(null); }} title={K.refuse} submitLabel={K.refuse} canSubmit={note.trim().length >= 3}
        onSubmit={async () => { if (await act(() => api('POST', `/contracts/clearances/${refuse}/decision`, { body: { approve: false, note: note.trim() } }))) setRefuse(null); }}>
        <TextField label={K.why} value={note} onChange={setNote} maxLength={500} />
      </FormDialog>}
    </div>
  );
}

function DisputesPanel({ c }: { c: Contract }) {
  const { t, fmt } = useT();
  const C = t.con;
  const toast = useToast();
  const [open, setOpen] = useState<{ id: string; state: 'resolved' | 'withdrawn' } | null>(null);
  const [res, setRes] = useState('');
  return (
    <div className="mt-4" data-disputes>
      <Panel flush title={C.client.disputes}>
        <table className="w-full text-sm">
          <thead className="text-2xs text-fg-2"><tr className="[&>th]:px-3 [&>th]:py-2 [&>th]:text-start [&>th]:font-medium"><th>#</th><th>{C.code}</th><th className="!text-end">{C.client.ours}</th><th className="!text-end">{C.client.theirs}</th><th className="!text-end">{fill(C.client.amount, { c: c.currency })}</th><th>{C.site.reason}</th><th>{C.state}</th><th /></tr></thead>
          <tbody>{(c.disputes ?? []).map((d) => (
            <tr key={d.id} className="border-t border-line [&>td]:px-3 [&>td]:py-2" data-dispute={d.itemCode}>
              <td className="num">{c.certificates.find((k) => k.id === d.certificateId)?.number ?? ''}</td><td className="num">{d.itemCode}</td>
              <td className="num text-end">{fmt.dec(d.claimed)}</td><td className="num text-end">{fmt.dec(d.certified)}</td><td className="num text-end">{d.amount === null ? '•••' : fmt.dec(d.amount)}</td>
              <td className="max-w-[16rem] truncate" title={d.reason}>{d.reason}</td>
              <td><span data-dispute-state={d.state}><Badge tone={d.state === 'open' ? 'warning' : 'neutral'}>{C.client.states[d.state]}</Badge></span>{d.reclaimedIn && <span className="ms-2 text-2xs text-fg-2" data-reclaimed={d.reclaimedIn}>{fill(C.client.reclaimed, { n: fmt.num(d.reclaimedIn) })}</span>}</td>
              <td className="text-end">{d.state === 'open' && c.can.approve && <><Button size="sm" variant="ghost" onClick={() => { setOpen({ id: d.id, state: 'withdrawn' }); setRes(''); }} data-dispute-withdraw={d.itemCode}>{C.client.withdraw}</Button><Button size="sm" variant="ghost" onClick={() => { setOpen({ id: d.id, state: 'resolved' }); setRes(''); }}>{C.client.resolve}</Button></>}</td>
            </tr>))}</tbody>
        </table>
      </Panel>
      {open && <FormDialog open onOpenChange={(o) => { if (!o) setOpen(null); }} title={open.state === 'withdrawn' ? C.client.withdraw : C.client.resolve} submitLabel={t.common.save} canSubmit={res.trim().length >= 3}
        onSubmit={async () => { try { await api('POST', `/contracts/disputes/${open.id}/settle`, { body: { state: open.state, resolution: res.trim() } }); invalidate('contracts'); setOpen(null); } catch (z) { const m = errorText(t, z); if (m) toast(m, 'danger'); } }}>
        <TextField label={C.client.resolution} value={res} onChange={setRes} maxLength={1000} />
      </FormDialog>}
    </div>
  );
}

function CertificateDialog({ c, certId, onClose }: { c: Contract; certId: string; onClose: () => void }) {
  const { t, fmt } = useT();
  const C = t.con;
  const toast = useToast();
  const x = certId === 'new' ? null : c.certificates.find((k) => k.id === certId) ?? null;
  const editable = certId === 'new' || x?.state === 'draft';
  const [periodEnd, setPeriod] = useState(x?.periodEnd ?? today());
  const [finalInst, setFinalInst] = useState(!!x?.finalInstallment);
  const [done, setDone] = useState<Record<string, string>>(() => Object.fromEntries(c.items.map((i) => [i.code, x?.lines.find((l) => l.code === i.code)?.done ?? i.doneToDate])));
  const [note, setNote] = useState('');
  const [clientOn, setClientOn] = useState(false);
  /* F-11b: a subcontractor's claim (C) per line, and the reason to certify beyond the site */
  const sub = c.direction === 'subcontract';
  const [claimed, setClaimed] = useState<Record<string, string>>(() => Object.fromEntries(c.items.map((i) => [i.code, x?.lines.find((l) => l.code === i.code)?.claimed ?? ''])));
  const [why, setWhy] = useState<Record<string, string>>(() => Object.fromEntries(c.items.map((i) => [i.code, x?.lines.find((l) => l.code === i.code)?.reason ?? ''])));
  /* F-11b-0: the site column (B): what each linked line's rule bills from the site up to the period's end */
  const siteQ = useResource((signal) => (c.projectId && editable ? api<{ lines: SiteLine[] }>('GET', `/contracts/${c.id}/site?asOf=${periodEnd}`, { signal }).catch(() => null) : Promise.resolve(null)), [c.id, periodEnd, editable], ['contracts', 'quality']);
  /* F-11b: a submitted or approved certificate shows its site column as frozen at submission, never the live one */
  const site = editable ? siteQ.data ?? null : x?.siteSnapshot ?? null;
  const siteOf = (code: string) => site?.lines.find((l) => l.code === code) ?? null;
  const prev = [...c.certificates].filter((k) => k.state === 'approved' && (!x || k.number < x.number)).pop();
  const frozen = useResource((signal) => (x && x.state === 'approved' ? api<{ result: CertificateResult | null }>('GET', `/contracts/certificates/${x.id}/preview`, { signal }) : Promise.resolve(null)), [x?.id, x?.state]);
  const prevResult = useResource((signal) => (prev ? api<{ result: CertificateResult | null }>('GET', `/contracts/certificates/${prev.id}/preview`, { signal }) : Promise.resolve(null)), [prev?.id]);
  /* the same engine as the server: what this certificate will book */
  const live = useMemo(() => {
    if (c.pricesHidden) return null;
    const pr = prevResult.data?.result ?? null;
    return certificate({
      items: c.items.map((i) => ({ code: i.code, unit: i.unit, quantity: i.quantity, unitPrice: i.unitPrice ?? '0', lumpSum: i.lumpSum })),
      lines: c.items.map((i) => ({ code: i.code, done: clean(done[i.code] ?? '0') || '0' })),
      previousLines: pr ? Object.fromEntries(pr.lines.map((l) => [l.code, l.amount])) : {}, previousDeductions: pr ? Object.fromEntries(pr.deductions.map((d) => [d.code, d.cumulative])) : {},
      /* R-3: the advance recovered never beyond what was paid (the server caps at the period's end) */
      rules: c.rules.map((r) => (r.kind === 'advance' ? { ...r, cap: advanceCap(r.cap, c.advancePaid ?? null) } : r)), ceiling: c.ceiling, decimals: c.decimals, quantityAllowancePct: c.allowancePct,
    });
  }, [c, done, prevResult.data]);
  const result = x?.state === 'approved' ? frozen.data?.result ?? null : live && 'result' in live ? live.result : null;
  const issue = x?.state !== 'approved' && live && 'issue' in live ? live : null;
  const lines = c.items.map((i) => ({ code: i.code, done: clean(done[i.code] ?? '0') || '0', claimed: sub && clean(claimed[i.code] ?? '') ? clean(claimed[i.code]!) : null, reason: why[i.code]?.trim() || null }));
  const overSite = (code: string) => { const sl = siteOf(code); return !!sl?.quantity && Number(clean(done[code] ?? '0') || 0) > Number(sl.quantity); };
  const reasonsOk = c.items.every((i) => !overSite(i.code) || !!why[i.code]?.trim());
  const linesOk = lines.every((l) => decRe.test(l.done) && (!l.claimed || decRe.test(l.claimed))) && reasonsOk;
  const run = async (f: () => Promise<unknown>, ok: string) => { try { await f(); invalidate('contracts'); toast(ok); onClose(); } catch (z) { const m = errorText(t, z); if (m) toast(m, 'danger'); } };
  const title = x ? fill(C.certN, { n: fmt.num(x.number) }) : C.newCert;
  const footer = (
    <div className="flex flex-wrap items-center justify-end gap-2 border-t border-line pt-3">
      {x?.state === 'draft' && c.can.prepare && <Button variant="secondary" disabled={!!issue || !linesOk} onClick={() => void run(async () => { await api('PUT', `/contracts/certificates/${x.id}`, { body: { periodEnd, lines, ...(sub ? { finalInstallment: finalInst } : {}), expectedVersion: x.version } }); const fresh = await api<Contract>('GET', `/contracts/${c.id}`); const v = fresh.certificates.find((k) => k.id === x.id)!.version; await api('POST', `/contracts/certificates/${x.id}/submit`, { body: { expectedVersion: v } }); }, C.submitted)} data-submit-cert><Send className="size-4" />{C.submit}</Button>}
      {x?.state === 'submitted' && c.can.approve && !x.preparedByMe && <>
        <input aria-label={C.decisionNote} placeholder={C.decisionNote} className="h-8 w-56 rounded-md border border-line-input bg-surface px-2 text-sm" value={note} onChange={(z) => setNote(z.target.value)} />
        <Button variant="ghost" disabled={note.trim().length < 3} onClick={() => void run(() => api('POST', `/contracts/certificates/${x.id}/decision`, { body: { approve: false, note: note.trim(), expectedVersion: x.version } }), C.returned)} data-return-cert><Undo2 className="size-4" />{C.sendBack}</Button>
        <Button disabled={!!issue} onClick={() => void run(() => api('POST', `/contracts/certificates/${x.id}/decision`, { body: { approve: true, note: note.trim() || null, expectedVersion: x.version } }), C.approved)} data-approve-cert><CheckCircle2 className="size-4" />{C.approve}</Button>
      </>}
      {x?.state === 'submitted' && x.preparedByMe && <span className="text-xs text-fg-2" data-not-yours>{C.notYoursCert}</span>}
      {x?.state === 'approved' && c.direction === 'client' && !x.clientLines && c.can.approve && <Button variant="secondary" onClick={() => setClientOn(true)} data-client-figure>{C.client.record}</Button>}
      {x?.clientLines && <span className="text-xs text-fg-2" data-client-recorded>{fill(C.client.recorded, { r: x.clientRef ?? '' })}</span>}
    </div>
  );
  if (clientOn && x) return <ClientDialog x={x} onClose={() => { setClientOn(false); onClose(); }} />;
  return (
    <FormDialog open wide onOpenChange={(o) => { if (!o) onClose(); }} title={title} description={x?.decisionNote ? fill(C.sentBackBecause, { n: x.decisionNote }) : C.certHelp}
      submitLabel={certId === 'new' ? C.createCert : x?.state === 'draft' ? t.common.save : t.common.close} canSubmit={certId === 'new' || x?.state === 'draft' ? linesOk && !issue : true}
      onSubmit={async () => {
        if (certId === 'new') { await api('POST', `/contracts/${c.id}/certificates`, { body: { periodEnd, lines, ...(sub ? { finalInstallment: finalInst } : {}) } }); invalidate('contracts'); toast(C.created); onClose(); return; }
        if (x?.state === 'draft') { await api('PUT', `/contracts/certificates/${x.id}`, { body: { periodEnd, lines, ...(sub ? { finalInstallment: finalInst } : {}), expectedVersion: x.version } }); invalidate('contracts'); toast(t.common.saved); }
        onClose();
      }}>
      <label className="grid gap-1 text-sm">{C.period}<input type="date" className="h-8 rounded-lg border border-line-input bg-surface px-2 text-sm" value={periodEnd} onChange={(z) => setPeriod(z.target.value)} disabled={!editable} aria-label={C.period} dir="ltr" /></label>
      {/* C-09: a subcontractor's final installment waits for the contract's clearance before it is paid */}
      {sub && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={finalInst} onChange={(z) => setFinalInst(z.target.checked)} disabled={!editable} data-final-installment />{C.clr.finalInstallment}<span className="text-2xs text-fg-2">{C.clr.finalHint}</span></label>}
      <div className="grid gap-4 md:grid-cols-[1fr_17rem]">
        <div className="overflow-x-auto">
          <table className="w-full text-sm" data-cert-lines>
            <thead className="text-2xs text-fg-2"><tr className="[&>th]:px-2 [&>th]:py-1 [&>th]:text-start [&>th]:font-medium"><th>{C.code}</th><th>{C.description}</th><th className="!text-end">{C.contractQty}</th>{sub && <th className="!text-end" data-claim-col>{C.site.claimed}</th>}{site && site.lines.length > 0 && <th className="!text-end" data-site-col title={x?.siteSnapshot ? fill(C.site.frozen, { d: fmt.date(x.siteSnapshot.at.slice(0, 10)) }) : undefined}>{C.site.column}{x?.siteSnapshot && <Lock className="ms-1 inline size-3" aria-hidden data-site-frozen />}</th>}<th className="!text-end">{C.doneToDate}</th>{!c.pricesHidden && <th className="!text-end">{C.thisCert}</th>}</tr></thead>
            <tbody>{c.items.map((i) => {
              const line = result?.lines.find((l) => l.code === i.code);
              const over = !!issue && issue.code === i.code;
              return (
                <Fragment key={i.code}><tr className={cn('border-t border-line [&>td]:px-2 [&>td]:py-1', over && 'bg-[var(--warning-soft)]')} data-cert-line={i.code}>
                  <td className="num">{i.code}</td><td className="max-w-[14rem] truncate">{i.description}</td>
                  <td className="num text-end text-fg-2">{i.lumpSum ? '100٪' : fmt.dec(i.quantity)}</td>
                  {sub && <td className="text-end">{editable ? <input aria-label={`${C.site.claimed} ${i.code}`} className="num h-8 w-20 rounded-md border border-line-input bg-surface px-2 text-end text-sm" value={claimed[i.code] ?? ''} onChange={(z) => setClaimed({ ...claimed, [i.code]: z.target.value })} dir="ltr" data-claim={i.code} /> : <span className="num">{x?.lines.find((l) => l.code === i.code)?.claimed ? fmt.dec(x!.lines.find((l) => l.code === i.code)!.claimed!) : '—'}</span>}</td>}
                  {site && site.lines.length > 0 && ((sl) => <td className="num text-end" data-site-qty={i.code}>{sl?.quantity !== null && sl?.quantity !== undefined ? <>{editable ? <button type="button" className="text-accent-text hover:underline" title={C.site.use} onClick={() => setDone({ ...done, [i.code]: sl.quantity! })} data-use-site={i.code}>{fmt.dec(sl.quantity)}</button> : fmt.dec(sl.quantity)}{sl.waitingAcceptance > 0 && <span className="block whitespace-nowrap text-2xs text-warning">{fill(C.site.waiting, { n: fmt.num(sl.waitingAcceptance) })}</span>}</> : sl?.issues.length ? <span className="text-2xs text-warning">{sl.issues.map((x) => (C.site.issues as Record<string, string>)[x] ?? x).join('، ')}</span> : <span className="text-fg-3">—</span>}</td>)(siteOf(i.code))}
                  <td className="text-end">{editable ? <input aria-label={`${C.doneToDate} ${i.code}`} className={cn('num h-8 w-24 rounded-md border bg-surface px-2 text-end text-sm', over ? 'border-warning' : 'border-line-input')} value={done[i.code] ?? ''} onChange={(z) => setDone({ ...done, [i.code]: z.target.value })} dir="ltr" /> : <span className="num">{fmt.dec(x?.lines.find((l) => l.code === i.code)?.done ?? '0')}</span>}</td>
                  {!c.pricesHidden && <td className="num text-end">{line ? fmt.dec(line.current) : '—'}</td>}
                </tr>
                {((sl) => { const cl = sub ? clean(claimed[i.code] ?? '') : ''; const cmp = cl && sl?.quantity ? compareClaim({ contract: i.quantity, site: sl.quantity, claimed: cl, /* places are units only for complete units */ parts: sl.rule === 'unit-complete' ? sl.partsDone?.map((p) => ({ code: p.code, places: p.places * Number(sl.factor ?? 1) })) : undefined, waitingAcceptance: sl.waitingAcceptance * Number(sl.factor ?? 1) }) : null; const over = overSite(i.code);
                  return (cmp && cmp.gap !== '0') || over ? (
                    <tr className="[&>td]:px-2 [&>td]:pb-2" data-claim-row={i.code}><td colSpan={8} className="text-2xs">
                      {cmp && cmp.gap !== '0' && <p className="text-fg-2" data-claim-proposal={i.code}>{fill(C.site.proposal, { p: fmt.dec(cmp.proposed), g: fmt.dec(cmp.gap) })} {cmp.reasons.map((r: ClaimReason) => r.kind === 'part-missing' ? fill(C.site.partMissing, { n: fmt.num(r.count), p: r.part }) : r.kind === 'waiting-acceptance' ? fill(C.site.waiting, { n: fmt.num(r.count) }) : fill(C.site.overContract, { n: fmt.dec(r.count) })).join('، ')}{editable && <button type="button" className="ms-2 text-accent-text hover:underline" onClick={() => setDone({ ...done, [i.code]: cmp.proposed })} data-use-proposal={i.code}>{C.site.useProposal}</button>}</p>}
                      {over && <label className="mt-1 flex items-center gap-2 text-warning">{C.site.overSite}<input aria-label={`${C.site.reason} ${i.code}`} disabled={!editable} className="h-7 flex-1 rounded-md border border-warning bg-surface px-2 text-xs text-fg" value={why[i.code] ?? ''} onChange={(z) => setWhy({ ...why, [i.code]: z.target.value })} data-over-site-reason={i.code} /></label>}
                    </td></tr>) : null; })(siteOf(i.code))}
                </Fragment>
              );
            })}</tbody>
          </table>
        </div>
        <aside className="rounded-xl border border-line bg-surface-2/50 p-3 text-sm" data-ladder>
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-[0.06em] text-fg-2">{C.ladder}</h3>
          {issue ? <p className="text-sm text-warning" data-cert-issue={issue.issue}>{(C.issues as Record<string, string>)[issue.issue] ?? issue.issue}{issue.code ? ` (${issue.code})` : ''}</p>
            : !result ? <p className="text-fg-2">{c.pricesHidden ? C.pricesHidden : '…'}</p> : (
            <dl className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-1">
              <dt className="text-fg-2">{C.grossToDate}</dt><dd className="num text-end" data-gross-to-date>{fmt.dec(result.gross.cumulative)}</dd>
              <dt className="text-fg-2">{C.previous}</dt><dd className="num text-end"><span dir="ltr">−{fmt.dec(result.gross.previous)}</span></dd>
              <dt className="font-medium">{C.thisCert}</dt><dd className="num text-end font-medium" data-gross-current>{fmt.dec(result.gross.current)}</dd>
              {result.deductions.map((d) => (<div key={d.code} className="contents" data-ded={d.code}><dt className="text-fg-2">{d.kind === 'vat' ? '+' : '−'} {C.ruleKinds[d.kind]} <span className="num text-2xs">({fmt.dec(d.cumulative)})</span></dt><dd className="num text-end">{fmt.dec(d.current)}</dd></div>))}
              <dt className="mt-1 border-t border-line pt-1 font-semibold">{c.direction === 'client' ? C.netReceivable : C.netPayable}</dt><dd className="num mt-1 border-t border-line pt-1 text-end font-semibold" data-net>{fmt.dec(result.net)}</dd>
            </dl>)}
          {!c.booksConnected && <p className="mt-2 text-2xs text-fg-2">{C.noBooksHelp}</p>}
        </aside>
      </div>
      {footer}
    </FormDialog>
  );
}
