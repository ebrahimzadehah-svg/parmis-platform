/* The legal rules of payroll as the library holds them (ADR-097 P-03; F-13-payroll.md §7.1 "Rules"): each rule with its
   value, date, official document and where it was read, its confidence and status; a draft (no official text found) is
   marked and counted. A company sets its own value only where the rule allows it, with its reason. The company's own
   pay elements. And who looked at salaries. */
import { useState } from 'react';
import { BookCheck, Eye, Plus } from 'lucide-react';
import { Badge, Button, Panel } from '@pax/ui';
import { api } from '@/lib/api';
import { invalidate, useResource } from '@/lib/data';
import { fill, useT } from '@/lib/i18n';
import { Field, FormDialog, SelectField, TextField, errorText, useToast } from '@/lib/ui';
import { Loaded, usePeople } from '../common';

type L3 = Record<string, string>;
interface Rule { key: string; lr: string | null; value?: string; brackets?: { from: string; rate: string }[]; unit: string; validFrom: string; validTo: string | null; status: 'source-read' | 'draft'; confidence: 'high' | 'medium' | 'low'; source: { document: string; via: string }; overridable: boolean; label: L3; note?: L3 | null }
interface Element { code: string; label: L3; kind: string; insurable: boolean; taxable: boolean; role: string; lr?: string | null }
interface Rules { key: string; versionNo: number; validity: string; hash: string; rules: Rule[]; elements: Element[]; overrides: { key: string; value: string; validFrom: string; reason: string }[]; canRules: boolean; settings: { penaltyDeduct: boolean } }

export function RulesPanel() {
  const { t, fmt, lang } = useT();
  const P = t.payroll; const R = P.rules;
  const r = useResource((signal) => api<Rules>('GET', '/hr/payroll/rules', { signal }), [], ['payroll']);
  const [over, setOver] = useState<Rule | null>(null);
  const [adding, setAdding] = useState(false);
  return (
    <Loaded r={r}>{(d) => {
      const drafts = d.rules.filter((x) => x.status === 'draft').length;
      const statutory = new Set(['wage', 'seniority', 'housing', 'food', 'marriage', 'child', 'shift', 'overtime', 'holiday-work', 'night', 'sso-employee', 'income-tax', 'sso-employer', 'unemployment', 'hard-work', 'eidi-accrual', 'severance-accrual', 'eidi', 'severance', 'leave-buyout']);
      const value = (x: Rule) => (x.brackets ? x.brackets.map((b) => `${fmt.dec(b.from)} → ${fmt.pct(Number(b.rate))}`).join(' · ') : /^\d{5,}$/.test(x.value ?? '') ? fmt.dec(x.value!) : x.value);
      return (
        <div className="grid gap-4">
          <Panel title={fill(R.pack, { k: d.key, v: String(d.versionNo) })} icon={<BookCheck className="size-4" />} kind="quality" flush meta={drafts ? fill(R.draftCount, { n: fmt.num(drafts) }) : undefined}>
            <div className="overflow-x-auto scroll-thin">
              <table className="w-full min-w-[900px] text-sm" data-rules>
                <thead className="bg-surface-2 text-2xs text-fg-2"><tr className="[&>th]:px-3 [&>th]:py-2 [&>th]:text-start [&>th]:font-medium"><th>{R.rule}</th><th>{R.value}</th><th>{R.from}</th><th>{R.source}</th><th>{R.confidence}</th><th>{t.common.status}</th><th /></tr></thead>
                <tbody className="divide-y divide-line">{d.rules.map((x) => {
                  const own = d.overrides.filter((o) => o.key === x.key);
                  return (
                    <tr key={`${x.key}@${x.validFrom}`} data-rule={x.key} data-status={x.status} className="align-top">
                      <td className="px-3 py-2"><p className="font-semibold">{x.label[lang] ?? x.label.en}</p><p className="text-2xs text-fg-3" dir="ltr">{x.key}{x.lr ? ` · ${x.lr}` : ''}</p>{x.note && <p className="mt-0.5 text-2xs text-fg-2">{x.note[lang] ?? x.note.en}</p>}</td>
                      <td className="num px-3 py-2">{value(x)}<p className="text-2xs text-fg-3">{x.unit}</p>{own.map((o) => <p key={o.validFrom} className="text-2xs text-info" data-override={x.key}>{R.override}: {o.value} ({fmt.date(o.validFrom)}) · {o.reason}</p>)}</td>
                      <td className="px-3 py-2">{fmt.date(x.validFrom)}</td>
                      <td className="px-3 py-2 text-xs" dir="ltr">{x.source.document}<p className="text-fg-3">{R.via}: {x.source.via}</p></td>
                      <td className="px-3 py-2"><Badge tone={x.confidence === 'high' ? 'success' : x.confidence === 'medium' ? 'info' : 'warning'}>{R.conf[x.confidence]}</Badge></td>
                      <td className="px-3 py-2"><Badge tone={x.status === 'draft' ? 'warning' : 'success'}>{(P.slip.status as Record<string, string>)[x.status]}</Badge></td>
                      <td className="px-3 py-2 text-end">{x.overridable && d.canRules && <Button size="sm" variant="ghost" onClick={() => setOver(x)} data-override-rule={x.key}>{R.override}</Button>}</td>
                    </tr>);
                })}</tbody>
              </table>
            </div>
          </Panel>
          <Panel title={R.penaltyTitle} icon={<BookCheck className="size-4" />} kind="money">
            <PenaltySetting initial={d.settings.penaltyDeduct} disabled={!d.canRules} />
            <p className="mt-1 text-xs text-fg-2">{R.penaltyHint}</p>
          </Panel>
          <Panel title={R.elements} icon={<BookCheck className="size-4" />} kind="money" flush actions={d.canRules ? <Button size="sm" variant="secondary" onClick={() => setAdding(true)} data-new-element><Plus className="size-3.5" />{R.newElement}</Button> : undefined}>
            <table className="w-full text-sm" data-elements>
              <thead className="bg-surface-2 text-2xs text-fg-2"><tr className="[&>th]:px-3 [&>th]:py-2 [&>th]:text-start [&>th]:font-medium"><th>{R.label}</th><th>{R.kindLabel}</th><th>{R.insurable}</th><th>{R.taxable}</th><th /></tr></thead>
              <tbody className="divide-y divide-line">{d.elements.map((e) => (
                <tr key={e.code} data-element={e.code}><td className="px-3 py-1.5">{e.label[lang] ?? e.label.en}<span className="ms-1 text-2xs text-fg-3" dir="ltr">{e.code}</span></td><td className="px-3 py-1.5">{(R.kind as Record<string, string>)[e.kind] ?? e.kind}</td>
                  <td className="px-3 py-1.5">{e.insurable ? t.common.yes : t.common.no}</td><td className="px-3 py-1.5">{e.taxable ? t.common.yes : t.common.no}</td>
                  <td className="px-3 py-1.5"><Badge tone="neutral">{statutory.has(e.code) ? R.statutory : R.own}</Badge></td></tr>))}</tbody>
            </table>
          </Panel>
          {over && <OverrideDialog rule={over} onClose={() => setOver(null)} />}
          {adding && <ElementDialog onClose={() => setAdding(false)} />}
        </div>
      );
    }}</Loaded>
  );
}

function OverrideDialog({ rule, onClose }: { rule: Rule; onClose: () => void }) {
  const { t, lang } = useT();
  const R = t.payroll.rules;
  const [value, setValue] = useState(rule.value ?? '');
  const [from, setFrom] = useState(rule.validFrom);
  const [reason, setReason] = useState('');
  return (
    <FormDialog open onOpenChange={(o) => { if (!o) onClose(); }} title={`${R.overrideTitle}: ${rule.label[lang] ?? rule.label.en}`} description={R.overrideHint} submitLabel={t.common.save} canSubmit={/^\d+(\.\d+)?(\/\d+)?$/.test(value) && reason.trim().length >= 5}
      onSubmit={async () => { await api('POST', '/hr/payroll/rules/override', { body: { key: rule.key, value, validFrom: from, reason } }); invalidate('payroll'); }}>
      <TextField label={R.value} value={value} onChange={setValue} dir="ltr" required />
      <TextField label={R.from} value={from} onChange={setFrom} type="date" required />
      <TextField label={t.payroll.reason} value={reason} onChange={setReason} required hint={t.payroll.reasonHint} />
    </FormDialog>
  );
}

function ElementDialog({ onClose }: { onClose: () => void }) {
  const { t } = useT();
  const R = t.payroll.rules;
  const [f, setF] = useState({ code: '', fa: '', en: '', fr: '', kind: 'earning', insurable: true, taxable: true });
  return (
    <FormDialog open onOpenChange={(o) => { if (!o) onClose(); }} title={R.newElement} submitLabel={t.common.save} canSubmit={/^[a-z][a-z0-9-]{1,39}$/.test(f.code) && !!f.fa && !!f.en && !!f.fr}
      onSubmit={async () => { await api('POST', '/hr/payroll/elements', { body: { code: f.code, label: { fa: f.fa, en: f.en, fr: f.fr }, kind: f.kind, insurable: f.kind === 'earning' && f.insurable, taxable: f.kind === 'earning' && f.taxable, role: f.kind === 'earning' ? 'payroll-other' : 'payroll-deduction', active: true } }); invalidate('payroll'); }}>
      <TextField label={R.code} value={f.code} onChange={(v) => setF({ ...f, code: v })} dir="ltr" required />
      <TextField label={`${R.label} (فارسی)`} value={f.fa} onChange={(v) => setF({ ...f, fa: v })} required />
      <TextField label={`${R.label} (English)`} value={f.en} onChange={(v) => setF({ ...f, en: v })} required />
      <TextField label={`${R.label} (Français)`} value={f.fr} onChange={(v) => setF({ ...f, fr: v })} required />
      <SelectField label={R.kindLabel} value={f.kind} onChange={(v) => setF({ ...f, kind: v })} options={[{ value: 'earning', label: R.kind.earning }, { value: 'deduction', label: R.kind.deduction }]} />
      {f.kind === 'earning' && <>
        <Field label={R.insurable}>{(id) => <input id={id} type="checkbox" checked={f.insurable} onChange={(e) => setF({ ...f, insurable: e.target.checked })} className="size-5" />}</Field>
        <Field label={R.taxable}>{(id) => <input id={id} type="checkbox" checked={f.taxable} onChange={(e) => setF({ ...f, taxable: e.target.checked })} className="size-5" />}</Field>
      </>}
    </FormDialog>
  );
}

export function AccessPanel() {
  const { t, fmt } = useT();
  const A = t.payroll.access;
  const name = usePeople();
  const r = useResource((signal) => api<{ items: { viewer: string; action: string; at: string }[] }>('GET', '/hr/payroll/access-log', { signal }), [], ['payroll']);
  return (
    <Loaded r={r}>{(d) => (
      <Panel title={A.title} icon={<Eye className="size-4" />} kind="system" flush>
        <table className="w-full text-sm" data-access-log>
          <thead className="bg-surface-2 text-2xs text-fg-2"><tr className="[&>th]:px-3 [&>th]:py-2 [&>th]:text-start [&>th]:font-medium"><th>{A.viewer}</th><th>{A.action}</th><th>{A.at}</th></tr></thead>
          <tbody className="divide-y divide-line">{d.items.map((x, i) => <tr key={i}><td className="px-3 py-1.5">{name(x.viewer) ?? '—'}</td><td className="px-3 py-1.5" dir="ltr">{x.action}</td><td className="px-3 py-1.5">{fmt.dateTime(x.at)}</td></tr>)}</tbody>
        </table>
      </Panel>
    )}</Loaded>
  );
}

/* F-077: shown as chosen at once, saved, and put back if the save fails */
function PenaltySetting({ initial, disabled }: { initial: boolean; disabled: boolean }) {
  const { t } = useT();
  const toast = useToast();
  const [on, setOn] = useState(initial);
  return (
    <label className="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" className="size-5" checked={on} disabled={disabled} data-penalty-deduct
      onChange={(e) => { const v = e.target.checked; setOn(v); void api('POST', '/hr/payroll/settings', { body: { penaltyDeduct: v } }).then(() => invalidate('payroll')).catch((err) => { setOn(!v); toast(errorText(t, err), 'danger'); }); }} />{t.payroll.rules.penaltyOn}</label>
  );
}
