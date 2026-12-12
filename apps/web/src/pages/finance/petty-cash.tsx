/* Petty cash, step F-4a (ADR-067): the custodian's own funds and expense claims (written, submitted, corrected when
   returned); accounting reviews each line (accepted, or rejected with its reason) and approves (one voucher of the
   accepted lines) or returns the claim. A custodian sees only their funds, never the books. */
import { useState } from 'react';
import { Plus, Send, Trash2, Wallet } from 'lucide-react';
import { Badge, Button, EmptyState, Panel, cn, type Tone } from '@pax/ui';
import { api } from '@/lib/api';
import { invalidate, useResource } from '@/lib/data';
import { useT } from '@/lib/i18n';
import { navigate } from '@/lib/router';
import { FormDialog, TextField, errorText, useToast } from '@/lib/ui';
import { Shell } from '@/shell/shell';
import { Loaded, PageHeader } from '../common';

interface Fund { id: string; entity: string; code: string; name: string; mine: boolean; ceiling: string | null; balance: string; needsTopUp: boolean; can: { claim: boolean; review: boolean } }
interface Line { date: string; description: string; amount: string; account: string; details?: (string | null)[]; receipt?: string | null; decision?: 'accepted' | 'rejected' | null; reason?: string | null }
interface Claim { id: string; number: number; state: 'draft' | 'submitted' | 'returned' | 'approved'; lines: Line[]; total: string; accepted: string | null; note: string | null; voucherId: string | null; version: number }
const TONE: Record<Claim['state'], Tone> = { draft: 'neutral', submitted: 'info', returned: 'warning', approved: 'success' };
const field = 'h-8 rounded-lg border border-line-input bg-surface px-2 text-sm';
const today = () => new Date().toISOString().slice(0, 10);
const clean = (v: string) => v.replace(/[,٬\s]/g, '').replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)));

export function PettyCashPage() {
  const { t, fmt } = useT();
  const P = t.petty;
  const r = useResource((signal) => api<{ items: Fund[] }>('GET', '/finance/petty/funds', { signal }), [], ['finance']);
  const [sel, setSel] = useState<string | null>(null);
  return (
    <Shell crumbs={[{ label: P.title }]}>
      <PageHeader title={P.title} sub={P.sub} />
      <Loaded r={r}>{(d) => {
        if (!d.items.length) return <Panel><EmptyState title={P.noFund} /></Panel>;
        const f = d.items.find((x) => x.id === sel) ?? d.items[0]!;
        return (
          <div className="flex flex-col gap-4">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3" data-funds>{d.items.map((x) => (
              <button key={x.id} type="button" onClick={() => setSel(x.id)} className={cn('rounded-2xl border p-3 text-start', x.id === f.id ? 'border-accent bg-accent-soft' : 'border-line bg-surface')} data-fund={x.code}>
                <p className="text-xs text-fg-2">{x.entity} · {x.code}</p><p className="font-semibold">{x.name}</p>
                <p className="num mt-1 text-lg font-bold" data-fund-balance>{fmt.num(Number(x.balance))}</p>
                <p className="text-2xs text-fg-3">{x.ceiling ? `${P.ceiling} ${fmt.num(Number(x.ceiling))}` : ''}</p>
                {x.needsTopUp && <span data-needs-topup><Badge tone="warning">{P.needsTopUp}</Badge></span>}
              </button>))}</div>
            <Claims fund={f} />
          </div>
        );
      }}</Loaded>
    </Shell>
  );
}

function Claims({ fund }: { fund: Fund }) {
  const { t, fmt } = useT();
  const P = t.petty;
  const toast = useToast();
  const r = useResource((signal) => api<{ fund: { available: string }; can: { claim: boolean; review: boolean }; items: Claim[] }>('GET', `/finance/petty/funds/${fund.id}/claims`, { signal }), [fund.id], ['finance']);
  const [edit, setEdit] = useState<Claim | 'new' | null>(null);
  const [review, setReview] = useState<Claim | null>(null);
  const submit = async (c: Claim) => { try { await api('POST', `/finance/petty/claims/${c.id}/submit`, { body: { expectedVersion: c.version } }); invalidate('finance'); toast(P.submitted); } catch (x) { const m = errorText(t, x); if (m) toast(m, 'danger'); } };
  return (
    <Panel flush title={`${P.claims} · ${fund.code}`} icon={<Wallet className="size-4" />} actions={r.data?.can.claim ? <Button size="sm" variant="secondary" onClick={() => setEdit('new')} data-new-claim><Plus className="size-3.5" />{P.newClaim}</Button> : undefined}>
      <Loaded r={r}>{(d) => (
        <>
          <p className="border-b border-line px-4 py-1.5 text-xs text-fg-2">{P.available}: <b className="num" data-available>{fmt.num(Number(d.fund.available))}</b></p>
          {d.items.length === 0 ? <EmptyState title={P.noClaims} /> : (
            <table className="w-full text-sm" data-claims>
              <thead className="bg-surface-2 text-2xs text-fg-2"><tr className="[&>th]:px-3 [&>th]:py-1.5 [&>th]:text-start [&>th]:font-medium"><th>#</th><th>{P.lines}</th><th>{P.total}</th><th>{P.accepted}</th><th>{P.state}</th><th /></tr></thead>
              <tbody className="divide-y divide-line">{d.items.map((c) => (
                <tr key={c.id} className="[&>td]:px-3 [&>td]:py-1.5 align-top" data-claim-row={c.number}>
                  <td className="num">{fmt.num(c.number)}</td>
                  <td className="text-xs">{c.lines.map((l, i) => <div key={i} className={cn(l.decision === 'rejected' && 'text-danger line-through')}>{l.description}{fmt.sep}{fmt.num(Number(l.amount))}{l.decision === 'rejected' && l.reason ? <span className="no-underline"> ({l.reason})</span> : null}</div>)}{c.note && <p className="mt-1 text-warning" data-claim-note>{c.note}</p>}</td>
                  <td className="num">{fmt.num(Number(c.total))}</td><td className="num">{c.accepted === null ? '—' : fmt.num(Number(c.accepted))}</td>
                  <td><Badge tone={TONE[c.state]}>{P.states[c.state]}</Badge></td>
                  <td className="whitespace-nowrap text-end">
                    {d.can.claim && (c.state === 'draft' || c.state === 'returned') && <><Button size="sm" variant="ghost" onClick={() => setEdit(c)}>{P.edit}</Button><Button size="sm" variant="secondary" onClick={() => void submit(c)} data-submit-claim><Send className="size-3.5" />{P.submit}</Button></>}
                    {d.can.review && c.state === 'submitted' && <Button size="sm" variant="secondary" onClick={() => setReview(c)} data-review-claim>{P.review}</Button>}
                    {c.voucherId && <button type="button" className="ms-1 text-xs text-accent-text hover:underline" onClick={() => navigate(`/finance/voucher/${c.voucherId}`)}>{P.voucher}</button>}
                  </td>
                </tr>))}</tbody>
            </table>
          )}
        </>
      )}</Loaded>
      {edit && <ClaimDialog fund={fund} c={edit === 'new' ? null : edit} onClose={() => setEdit(null)} />}
      {review && <ReviewDialog c={review} onClose={() => setReview(null)} />}
    </Panel>
  );
}

function ClaimDialog({ fund, c, onClose }: { fund: Fund; c: Claim | null; onClose: () => void }) {
  const { t, fmt } = useT();
  const P = t.petty;
  const blank = (): Line => ({ date: today(), description: '', amount: '', account: '511108', details: [null], receipt: '' });
  const [lines, setLines] = useState<Line[]>(c ? c.lines.map((l) => ({ ...l, receipt: l.receipt ?? '', details: l.details ?? [null] })) : [blank()]);
  const set = (i: number, p: Partial<Line>) => setLines(lines.map((l, j) => (j === i ? { ...l, ...p } : l)));
  const total = lines.reduce((a, l) => a + (Number(clean(l.amount)) || 0), 0);
  const ok = lines.length > 0 && lines.every((l) => l.description.trim() && Number(clean(l.amount)) > 0 && /^\d{2,20}$/.test(l.account) && /^\d{4}-\d{2}-\d{2}$/.test(l.date));
  return (
    <FormDialog open wide onOpenChange={(o) => { if (!o) onClose(); }} title={c ? `${P.edit} · #${c.number}` : P.newClaim} description={P.claimHelp} submitLabel={t.common.save} canSubmit={ok}
      onSubmit={async () => { await api('POST', `/finance/petty/funds/${fund.id}/claims`, { body: { id: c?.id ?? null, expectedVersion: c?.version ?? null, lines: lines.map((l) => ({ date: l.date, description: l.description.trim(), amount: clean(l.amount), account: l.account, details: [(l.details?.[0] ?? '')?.trim() || null], receipt: (l.receipt ?? '').trim() || null })) } }); invalidate('finance'); onClose(); }}>
      <table className="w-full text-sm" data-claim-lines>
        <thead className="text-2xs text-fg-2"><tr className="[&>th]:px-1 [&>th]:py-1 [&>th]:text-start [&>th]:font-medium"><th>{P.date}</th><th>{P.description}</th><th>{P.amount}</th><th>{P.account}</th><th>{P.project}</th><th>{P.receipt}</th><th /></tr></thead>
        <tbody>{lines.map((l, i) => (
          <tr key={i} className="[&>td]:px-1 [&>td]:py-0.5">
            <td><input type="date" aria-label={`${P.date} ${i + 1}`} className={field} value={l.date} onChange={(x) => set(i, { date: x.target.value })} dir="ltr" /></td>
            <td><input aria-label={`${P.description} ${i + 1}`} className={cn(field, 'w-full')} value={l.description} onChange={(x) => set(i, { description: x.target.value })} /></td>
            <td><input aria-label={`${P.amount} ${i + 1}`} className={cn(field, 'num w-28')} value={l.amount} onChange={(x) => set(i, { amount: x.target.value })} dir="ltr" /></td>
            <td><input aria-label={`${P.account} ${i + 1}`} className={cn(field, 'num w-24')} value={l.account} onChange={(x) => set(i, { account: x.target.value })} dir="ltr" /></td>
            <td><input aria-label={`${P.project} ${i + 1}`} className={cn(field, 'w-20')} value={l.details?.[0] ?? ''} onChange={(x) => set(i, { details: [x.target.value] })} dir="ltr" /></td>
            <td><input aria-label={`${P.receipt} ${i + 1}`} className={cn(field, 'w-20')} value={l.receipt ?? ''} onChange={(x) => set(i, { receipt: x.target.value })} dir="ltr" /></td>
            <td>{lines.length > 1 && <Button size="sm" variant="ghost" aria-label={P.removeLine} onClick={() => setLines(lines.filter((_, j) => j !== i))}><Trash2 className="size-3.5" /></Button>}</td>
          </tr>))}</tbody>
      </table>
      <div className="flex items-center justify-between">
        <Button size="sm" variant="ghost" onClick={() => setLines([...lines, blank()])}><Plus className="size-3.5" />{P.addLine}</Button>
        <span className={cn('text-sm', total > Number(fund.balance) && 'text-danger')}>{P.total}: <b className="num" data-claim-total>{fmt.num(total)}</b></span>
      </div>
    </FormDialog>
  );
}

function ReviewDialog({ c, onClose }: { c: Claim; onClose: () => void }) {
  const { t, fmt } = useT();
  const P = t.petty;
  const toast = useToast();
  const [dec, setDec] = useState(c.lines.map(() => ({ decision: 'accepted' as 'accepted' | 'rejected', reason: '' })));
  const [note, setNote] = useState('');
  const set = (i: number, p: Partial<(typeof dec)[number]>) => setDec(dec.map((d, j) => (j === i ? { ...d, ...p } : d)));
  const okApprove = dec.every((d) => d.decision === 'accepted' || d.reason.trim());
  const accepted = c.lines.reduce((a, l, i) => a + (dec[i]!.decision === 'accepted' ? Number(l.amount) : 0), 0);
  const send = async (action: 'approve' | 'return') => {
    try { await api('POST', `/finance/petty/claims/${c.id}/review`, { body: { decisions: action === 'approve' ? dec.map((d) => ({ decision: d.decision, reason: d.reason.trim() || null })) : [], action, note: note.trim() || null, expectedVersion: c.version } }); invalidate('finance'); toast(t.common.saved); onClose(); }
    catch (x) { const m = errorText(t, x); if (m) toast(m, 'danger'); }
  };
  return (
    <FormDialog open wide onOpenChange={(o) => { if (!o) onClose(); }} title={`${P.review} · #${c.number}`} description={P.reviewHelp} submitLabel={P.approve} canSubmit={okApprove} onSubmit={() => send('approve')}>
      <ul className="space-y-1.5 text-sm" data-review-lines>{c.lines.map((l, i) => (
        <li key={i} className="flex flex-wrap items-center gap-2">
          <span className="min-w-40 flex-1">{fmt.date(l.date)}{fmt.sep}{l.description}{fmt.sep}<b className="num">{fmt.num(Number(l.amount))}</b> <span className="text-xs text-fg-3">{l.account}{l.receipt ? ` · ${l.receipt}` : ''}</span></span>
          <select aria-label={`${P.decision} ${i + 1}`} className={field} value={dec[i]!.decision} onChange={(x) => set(i, { decision: x.target.value as 'accepted' | 'rejected' })}><option value="accepted">{P.accept}</option><option value="rejected">{P.reject}</option></select>
          {dec[i]!.decision === 'rejected' && <input aria-label={`${P.reason} ${i + 1}`} placeholder={P.reason} className={cn(field, 'w-48')} value={dec[i]!.reason} onChange={(x) => set(i, { reason: x.target.value })} />}
        </li>))}</ul>
      <p className="text-sm">{P.accepted}: <b className="num" data-review-accepted>{fmt.num(accepted)}</b></p>
      <TextField label={P.note} value={note} onChange={setNote} />
      <Button size="sm" variant="ghost" disabled={!note.trim()} onClick={() => void send('return')} data-return-claim>{P.returnIt}</Button>
    </FormDialog>
  );
}
