/* Project costs into the books, step F-5a (ADR-070): the costs of the company's projects with their state against the
   rules and what is booked (to do first), booking and correcting through a date (one draft voucher per cost, a
   correction for the difference only), and the rules that say which accounts a cost goes to. */
import { useState } from 'react';
import { HardHat, Plus } from 'lucide-react';
import { Badge, Button, EmptyState, Panel, Segmented } from '@pax/ui';
import { api } from '@/lib/api';
import { invalidate, useResource } from '@/lib/data';
import { fill, useT } from '@/lib/i18n';
import { navigate } from '@/lib/router';
import { FormDialog, SelectField, TextField, errorText, useToast } from '@/lib/ui';
import { Loaded } from '../common';

type State = 'ready' | 'booked' | 'changed' | 'removed' | 'no-rule' | 'currency' | 'invalid';
interface Item { id: string; projectCode: string; projectName: string; date: string; amount: string; currency: string; costCode: string | null; description: string; vendor: string | null; reference: string | null; advance: boolean; state: State; booked: string | null; vouchers: string[] }
interface Rule { id: string; projectId: string | null; projectCode: string | null; costCode: string | null; debitAccount: string; advanceAccount: string | null; creditAccount: string; projectDetail: boolean }
interface Review { enabled: boolean; currency?: string; items: Item[]; removed: { id: string; booked: string; vouchers: string[] }[]; rules: Rule[]; projects: { id: string; code: string; name: string }[]; counts: Partial<Record<State, number>>; can: { write: boolean; rules: boolean } }
const field = 'h-8 rounded-lg border border-line-input bg-surface px-2 text-sm';
const today = () => new Date().toISOString().slice(0, 10);
const TODO: State[] = ['ready', 'changed', 'no-rule', 'currency', 'invalid'];
const tone = (s: State) => (s === 'booked' ? 'success' : s === 'ready' ? 'info' : s === 'changed' || s === 'removed' ? 'warning' : 'danger') as 'success' | 'info' | 'warning' | 'danger';

export function ProjectCostsView({ e }: { e: { id: string; book: { standard: 'ir' | 'fr'; decimals: number } | null } }) {
  const { t, fmt } = useT();
  const K = t.projectCosts;
  const toast = useToast();
  const [through, setThrough] = useState(today());
  const [filter, setFilter] = useState<'attention' | 'all'>('attention');
  const [adding, setAdding] = useState(false);
  const [failed, setFailed] = useState<{ id: string; reason: string }[]>([]);
  const r = useResource((signal) => api<Review>('GET', `/finance/entities/${e.id}/project-costs?through=${through}`, { signal }), [e.id, through], ['finance']);
  const book = async () => {
    try {
      const x = await api<{ booked: number; corrected: number; unchanged: number; failed: { id: string; reason: string }[] }>('POST', `/finance/entities/${e.id}/project-costs/book`, { body: { through } });
      invalidate('finance'); setFailed(x.failed);
      toast(fill(K.toast, { b: fmt.num(x.booked), c: fmt.num(x.corrected) }), x.failed.length ? 'danger' : undefined);
    } catch (z) { const m = errorText(t, z); if (m) toast(m, 'danger'); }
  };
  const removeRule = async (id: string) => {
    try { await api('DELETE', `/finance/entities/${e.id}/project-costs/rules/${id}`); invalidate('finance'); }
    catch (z) { const m = errorText(t, z); if (m) toast(m, 'danger'); }
  };
  const vouchers = (ids: string[]) => ids.map((v, i) => <button key={v} type="button" className="me-2 text-accent-text hover:underline" onClick={() => navigate(`/finance/voucher/${v}`)} data-cost-voucher>{fill(K.voucherN, { n: fmt.num(i + 1) })}</button>);
  return (
    <div className="grid gap-4">
      <Panel flush title={K.title} icon={<HardHat className="size-4" />} actions={r.data?.enabled && r.data.can.write ? <div className="flex items-center gap-2">
        <input type="date" aria-label={K.through} className={field} value={through} onChange={(x) => x.target.value && setThrough(x.target.value)} dir="ltr" />
        <Button size="sm" variant="secondary" onClick={() => void book()} data-book-costs>{K.book}</Button>
      </div> : undefined}>
        <Loaded r={r}>{(d) => !d.enabled ? <EmptyState title={K.notEnabled} /> : (<>
          <p className="border-b border-line bg-info-soft px-4 py-1.5 text-xs text-info">{K.hint}</p>
          <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-2" data-cost-counts>
            <Segmented ariaLabel={K.state} value={filter} onChange={(v) => setFilter(v as typeof filter)} options={[{ value: 'attention', label: K.attention }, { value: 'all', label: K.all }]} />
            {(Object.keys(K.states) as State[]).filter((s) => d.counts[s]).map((s) => <span key={s} data-count={s}><Badge tone={tone(s)}>{K.states[s]}{fmt.sep}{fmt.num(d.counts[s] ?? 0)}</Badge></span>)}
          </div>
          {failed.length > 0 && <div className="border-b border-line bg-danger-soft px-4 py-2 text-xs text-danger" data-cost-failed><b>{K.failedTitle}</b><ul className="mt-1 list-disc ps-5">{failed.map((f) => { const it = d.items.find((x) => x.id === f.id); return <li key={f.id}>{it ? `${it.projectCode} · ${it.description}` : f.id.slice(0, 8)} — {(K.reasons as Record<string, string>)[f.reason] ?? f.reason}</li>; })}</ul></div>}
          {(() => {
            const rows = d.items.filter((x) => filter === 'all' || TODO.includes(x.state));
            return rows.length === 0 && d.removed.length === 0 ? <EmptyState title={K.none} /> : (
              <table className="w-full text-sm" data-project-costs>
                <thead className="bg-surface-2 text-2xs text-fg-2"><tr className="[&>th]:px-3 [&>th]:py-1.5 [&>th]:text-start [&>th]:font-medium"><th>{K.project}</th><th>{K.date}</th><th>{K.description}</th><th>{K.costCode}</th><th>{K.amount}</th><th>{K.state}</th><th>{K.vouchers}</th></tr></thead>
                <tbody className="divide-y divide-line">
                  {rows.map((x) => (
                    <tr key={x.id} className="[&>td]:px-3 [&>td]:py-1.5" data-cost-row={x.description} data-state={x.state}>
                      <td><span className="num">{x.projectCode}</span><div className="text-2xs text-fg-3">{x.projectName}</div></td>
                      <td className="num">{fmt.date(x.date)}</td>
                      <td>{x.description}{x.advance && <> <Badge tone="info">{K.advance}</Badge></>}<div className="text-2xs text-fg-3">{[x.vendor, x.reference].filter(Boolean).join(' · ')}</div></td>
                      <td className="num text-xs">{x.costCode ?? '—'}</td>
                      <td className="num">{fmt.num(Number(x.amount))} <span className="text-2xs text-fg-3">{x.currency}</span>{x.state === 'changed' && x.booked && <div className="text-2xs text-warning">{fill(K.bookedAmount, { a: fmt.num(Number(x.booked)) })}</div>}</td>
                      <td><Badge tone={tone(x.state)}>{K.states[x.state]}</Badge></td>
                      <td className="text-xs">{vouchers(x.vouchers)}</td>
                    </tr>
                  ))}
                  {d.removed.map((x) => (
                    <tr key={x.id} className="[&>td]:px-3 [&>td]:py-1.5" data-cost-removed data-state="removed">
                      <td colSpan={4} className="text-fg-2">{K.removedTitle}</td>
                      <td className="num">{fmt.num(Number(x.booked))}</td>
                      <td><Badge tone="warning">{K.states.removed}</Badge></td>
                      <td className="text-xs">{vouchers(x.vouchers)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            );
          })()}
        </>)}</Loaded>
      </Panel>
      {r.data?.enabled && (
        <Panel flush title={K.rules} actions={r.data.can.rules ? <Button size="sm" variant="secondary" onClick={() => setAdding(true)} data-new-cost-rule><Plus className="size-3.5" />{K.addRule}</Button> : undefined}>
          <p className="border-b border-line px-4 py-1.5 text-xs text-fg-2">{K.rulesHelp}</p>
          {r.data.rules.length === 0 ? <EmptyState title={K.noRules} /> : (
            <table className="w-full text-sm" data-cost-rules>
              <thead className="bg-surface-2 text-2xs text-fg-2"><tr className="[&>th]:px-3 [&>th]:py-1.5 [&>th]:text-start [&>th]:font-medium"><th>{K.project}</th><th>{K.costCode}</th><th>{K.debitAccount}</th><th>{K.advanceAccount}</th><th>{K.creditAccount}</th><th>{K.projectDetail}</th><th /></tr></thead>
              <tbody className="divide-y divide-line">{r.data.rules.map((x) => (
                <tr key={x.id} className="[&>td]:px-3 [&>td]:py-1.5" data-cost-rule={`${x.projectCode ?? '*'}|${x.costCode ?? '*'}`}>
                  <td>{x.projectCode ?? K.anyProject}</td><td>{x.costCode ?? K.anyCode}</td><td className="num">{x.debitAccount}</td><td className="num">{x.advanceAccount ?? '—'}</td><td className="num">{x.creditAccount}</td><td>{x.projectDetail ? K.yes : K.no}</td>
                  <td className="text-end">{r.data!.can.rules && <Button size="sm" variant="ghost" onClick={() => void removeRule(x.id)} data-remove-cost-rule>{K.remove}</Button>}</td>
                </tr>
              ))}</tbody>
            </table>
          )}
        </Panel>
      )}
      {adding && e.book && r.data && <RuleDialog le={e.id} std={e.book.standard} projects={r.data.projects} onClose={() => setAdding(false)} />}
    </div>
  );
}

function RuleDialog({ le, std, projects, onClose }: { le: string; std: 'ir' | 'fr'; projects: { id: string; code: string; name: string }[]; onClose: () => void }) {
  const { t } = useT();
  const K = t.projectCosts;
  const [project, setProject] = useState(''); const [code, setCode] = useState('');
  const [debit, setDebit] = useState(std === 'ir' ? '511110' : '604000'); const [advance, setAdvance] = useState(std === 'ir' ? '111502' : ''); const [credit, setCredit] = useState(std === 'ir' ? '211101' : '401000');
  const [detail, setDetail] = useState('yes');
  const acct = (v: string) => /^\d{2,20}$/.test(v);
  const ok = acct(debit) && acct(credit) && (advance === '' || acct(advance)) && code.trim().length <= 40;
  return (
    <FormDialog open onOpenChange={(o) => { if (!o) onClose(); }} title={K.addRule} description={K.rulesHelp} submitLabel={t.common.save} canSubmit={ok}
      onSubmit={async () => { await api('POST', `/finance/entities/${le}/project-costs/rules`, { body: { projectId: project || null, costCode: code.trim() || null, debitAccount: debit, advanceAccount: advance || null, creditAccount: credit, projectDetail: detail === 'yes' } }); invalidate('finance'); onClose(); }}>
      <div className="grid gap-3 sm:grid-cols-2">
        <SelectField label={K.project} value={project} onChange={setProject} options={[{ value: '', label: K.anyProject }, ...projects.map((p) => ({ value: p.id, label: `${p.code} · ${p.name}` }))]} />
        <TextField label={K.costCode} value={code} onChange={setCode} dir="ltr" />
        <TextField label={K.debitAccount} value={debit} onChange={setDebit} inputMode="numeric" dir="ltr" />
        <TextField label={K.advanceAccount} value={advance} onChange={setAdvance} inputMode="numeric" dir="ltr" />
        <TextField label={K.creditAccount} value={credit} onChange={setCredit} inputMode="numeric" dir="ltr" />
        <SelectField label={K.projectDetail} value={detail} onChange={setDetail} options={[{ value: 'yes', label: K.yes }, { value: 'no', label: K.no }]} />
      </div>
      <p className="text-xs text-fg-2">{K.codeHelp}</p>
    </FormDialog>
  );
}
