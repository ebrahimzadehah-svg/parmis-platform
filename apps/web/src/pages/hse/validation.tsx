/* Specialist validation register (ADR-047 phase 6; docs/architecture/SPECIALIST_VALIDATION_PLAN.md). What PAX ships as
   rules the company relies on, each with its state for this company: not reviewed, validated, validated with remarks,
   rejected, or out of date (reviewed in an earlier version). A review names the specialist, their qualification and
   organisation, the version reviewed, the verdict and remarks, and its evidence; it is never changed. Nothing is shown
   as validated without one, and nothing automated records one. */
import { useState } from 'react';
import { ExternalLink, FileCheck2, ShieldCheck, X } from 'lucide-react';
import { Badge, Button, Checkbox, Dialog, DialogClose, KpiTile, Panel, SheetContent, cn, type Tone } from '@pax/ui';
import { api } from '@/lib/api';
import { invalidate, useResource } from '@/lib/data';
import type { FileMeta } from '@/lib/files';
import { fill, useT } from '@/lib/i18n';
import { Alert, FormDialog, SelectField, TextField } from '@/lib/ui';
import { Shell } from '@/shell/shell';
import { useHseNav } from '@/lib/hse-nav';
import { Loaded, PageHeader } from '../common';
import { FileChips, FilesInput } from '../forms/files';
import { todayIso } from './hse';

type Text = { fa: string; en: string; fr: string };
type Group = 'regulatory' | 'kpi' | 'classification' | 'procedure' | 'scenario';
type Status = 'not-reviewed' | 'validated' | 'validated-with-remarks' | 'rejected' | 'out-of-date';
type Verdict = 'confirmed' | 'confirmed-with-remarks' | 'rejected';
interface Review { id: string; version: string; reviewerName: string; qualification: string; organisation: string | null; jurisdiction: string | null; verdict: Verdict; remarks: string | null; reviewedOn: string; recordedBy: string; recordedAt: string | null }
interface Item { group: Group; id: string; version: string; title: Text; reference: string; url: string | null; shipped: string; status: Status; latest: Review | null; reviews: number }
const GROUPS: Group[] = ['regulatory', 'kpi', 'classification', 'procedure', 'scenario'];
export const VALIDATION_TONE: Record<Status, Tone> = { 'not-reviewed': 'neutral', validated: 'success', 'validated-with-remarks': 'info', rejected: 'danger', 'out-of-date': 'warning' };

export function ValidationPage() {
  const { t, lang, fmt } = useT();
  const v = t.hse.validation;
  const r = useResource((signal) => api<{ items: Item[]; summary: Record<Group, { total: number; validated: number; remarks: number; rejected: number; outOfDate: number }>; specialists: Record<Group, Text>; can: { record: boolean } }>('GET', '/hse/validation', { signal }), [], ['hse']);
  const [open, setOpen] = useState<Item | null>(null);
  const moduleNav = useHseNav();
  return (
    <Shell crumbs={[{ label: t.hse.overview.title, path: '/hse' }, { label: v.title }]} moduleNav={moduleNav}>
      <PageHeader title={v.title} sub={v.sub} />
      <Loaded r={r}>{(d) => {
        const all = d.items.length;
        const done = d.items.filter((i) => i.status === 'validated' || i.status === 'validated-with-remarks').length;
        return (
          <div className="flex flex-col gap-4">
            <Alert tone="info">{v.principle}</Alert>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              <KpiTile label={v.validated} value={fmt.num(done)} sub={`${fill(v.groupCount, { a: fmt.num(done), n: fmt.num(all) })}${fmt.sep}${v.validatedSub}`} tone={done < all ? 'warning' : 'success'} />
              <KpiTile label={v.rejected} value={fmt.num(d.items.filter((i) => i.status === 'rejected').length)} tone={d.items.some((i) => i.status === 'rejected') ? 'danger' : undefined} />
              <KpiTile label={v.outOfDate} value={fmt.num(d.items.filter((i) => i.status === 'out-of-date').length)} sub={v.outOfDateSub} />
              <KpiTile label={v.notReviewed} value={fmt.num(d.items.filter((i) => i.status === 'not-reviewed').length)} />
            </div>
            {GROUPS.map((g) => (
              <Panel key={g} title={v.groups[g]} icon={<ShieldCheck className="size-4" />} flush
                actions={<span className="text-2xs text-fg-2">{fill(v.groupCount, { a: fmt.num(d.summary[g].validated + d.summary[g].remarks), n: fmt.num(d.summary[g].total) })}</span>}>
                <p className="border-b border-line px-3 py-2 text-xs text-fg-2">{fill(v.whoReviews, { s: d.specialists[g][lang] })}</p>
                <ul className="divide-y divide-line">{d.items.filter((i) => i.group === g).map((i) => (
                  <li key={i.id}>
                    <button type="button" onClick={() => setOpen(i)} className="flex w-full flex-wrap items-center gap-2 px-3 py-2 text-start text-sm hover:bg-surface-2/60">
                      <span className="min-w-0 flex-1"><span className="font-medium">{i.title[lang]}</span><span className="ms-2 text-2xs text-fg-2" dir="ltr">{i.reference}</span></span>
                      <span className="num text-2xs text-fg-3" dir="ltr">{i.version}</span>
                      {i.latest && i.status !== 'out-of-date' && <span className="text-2xs text-fg-2">{i.latest.reviewerName}{fmt.sep}{fmt.date(i.latest.reviewedOn)}</span>}
                      <Badge tone={VALIDATION_TONE[i.status]}>{v.status[i.status]}</Badge>
                    </button>
                  </li>))}</ul>
              </Panel>
            ))}
            {open && <ItemSheet group={open.group} id={open.id} onClose={() => setOpen(null)} />}
          </div>
        );
      }}</Loaded>
    </Shell>
  );
}

function ItemSheet({ group, id, onClose }: { group: Group; id: string; onClose: () => void }) {
  const { t, lang, fmt } = useT();
  const v = t.hse.validation;
  const r = useResource((signal) => api<{ item: Item; status: Status; reviews: (Review & { current: boolean; files: FileMeta[] })[]; specialist: Text; can: { record: boolean }; names: Record<string, string | null> }>('GET', `/hse/validation/${group}/${encodeURIComponent(id)}`, { signal }), [group, id], ['hse']);
  const [recording, setRecording] = useState(false);
  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }}>
      <SheetContent title={v.item} width={620}>
        <div className="flex items-center justify-between border-b border-line px-4 py-2"><span className="text-sm font-medium">{v.item}</span>
          <DialogClose aria-label={t.shell.close} className="rounded-md p-1 text-fg-2 hover:bg-surface-2 hover:text-fg"><X className="size-4" /></DialogClose></div>
        <div className="flex-1 overflow-y-auto scroll-thin"><Loaded r={r}>{(d) => (
          <div className="flex flex-col gap-4 p-4">
            <div>
              <p className="text-2xs text-fg-2">{v.groups[d.item.group]} · <span dir="ltr">{d.item.version}</span></p>
              <h2 className="text-lg font-semibold">{d.item.title[lang]}</h2>
              <p className="mt-1 text-xs text-fg-2">{d.item.url ? <a className="inline-flex items-center gap-1 text-accent hover:underline" href={d.item.url} target="_blank" rel="noreferrer noopener">{d.item.reference}<ExternalLink className="size-3" /></a> : d.item.reference}</p>
              <div className="mt-2 flex flex-wrap items-center gap-2"><Badge tone={VALIDATION_TONE[d.status]}>{v.status[d.status]}</Badge><span className="text-2xs text-fg-2">{v.shipped}: {(v.shippedStates as Record<string, string>)[d.item.shipped] ?? d.item.shipped}</span></div>
            </div>
            <p className="text-xs text-fg-2">{fill(v.whoReviews, { s: d.specialist[lang] })}</p>
            {d.can.record && <Button onClick={() => setRecording(true)}><FileCheck2 className="size-4" />{v.record}</Button>}
            {d.reviews.length === 0 ? <p className="text-sm text-fg-2">{v.noReview}</p> : (
              <ol className="flex flex-col gap-2">{d.reviews.map((x) => (
                <li key={x.id} className={cn('rounded-lg border p-3 text-sm', x.current ? 'border-line' : 'border-dashed border-line opacity-75')}>
                  <div className="flex flex-wrap items-center gap-2"><Badge tone={x.verdict === 'confirmed' ? 'success' : x.verdict === 'rejected' ? 'danger' : 'info'}>{v.verdicts[x.verdict]}</Badge>
                    <span className="font-medium">{x.reviewerName}</span><span className="text-xs text-fg-2">{x.qualification}{x.organisation && ` · ${x.organisation}`}</span>
                    {!x.current && <Badge tone="warning">{fill(v.olderVersion, { v: x.version })}</Badge>}</div>
                  {x.remarks && <p className="mt-1 whitespace-pre-wrap text-xs">{x.remarks}</p>}
                  {x.files.length > 0 && <div className="mt-1"><FileChips ids={x.files.map((f) => f.id)} meta={Object.fromEntries(x.files.map((f) => [f.id, f]))} href={(fid) => `/api/v1/hse/validation/reviews/${x.id}/files/${fid}`} /></div>}
                  <p className="mt-1 text-2xs text-fg-3">{fill(v.recordedBy, { d: fmt.date(x.reviewedOn), p: d.names[x.recordedBy] ?? '—' })}</p>
                </li>))}</ol>
            )}
            {recording && <ReviewDialog item={d.item} onClose={() => setRecording(false)} />}
          </div>
        )}</Loaded></div>
      </SheetContent>
    </Dialog>
  );
}

function ReviewDialog({ item, onClose }: { item: Item; onClose: () => void }) {
  const { t, lang } = useT();
  const v = t.hse.validation;
  const [name, setName] = useState('');
  const [qual, setQual] = useState('');
  const [org, setOrg] = useState('');
  const [verdict, setVerdict] = useState<Verdict>('confirmed');
  const [remarks, setRemarks] = useState('');
  const [on, setOn] = useState(todayIso());
  const [files, setFiles] = useState<string[]>([]);
  const [meta, setMeta] = useState<Record<string, FileMeta>>({});
  const [confirmed, setConfirmed] = useState(false);
  const ok = name.trim().length >= 3 && qual.trim().length >= 3 && !!on && on <= todayIso() && confirmed && (verdict === 'confirmed' || remarks.trim().length >= 10);
  return (
    <FormDialog open onOpenChange={(o) => { if (!o) onClose(); }} title={`${v.record}: ${item.title[lang]}`} description={fill(v.recordHelp, { v: item.version })} submitLabel={v.record} wide canSubmit={ok}
      onSubmit={async () => { await api('POST', `/hse/validation/${item.group}/${encodeURIComponent(item.id)}/reviews`, { body: { version: item.version, reviewerName: name.trim(), qualification: qual.trim(), organisation: org.trim() || null, verdict, remarks: remarks.trim() || null, reviewedOn: on, confirmed, fileIds: files } }); invalidate('hse'); }}>
      <div className="grid gap-3 sm:grid-cols-2">
        <TextField label={v.reviewer} value={name} onChange={setName} maxLength={200} autoFocus />
        <TextField label={v.qualification} hint={v.qualificationHelp} value={qual} onChange={setQual} maxLength={300} />
        <TextField label={v.organisation} value={org} onChange={setOrg} maxLength={200} optional />
        <TextField label={v.reviewedOn} type="date" dir="ltr" value={on} onChange={setOn} />
      </div>
      <SelectField label={v.verdict} value={verdict} onChange={(x) => setVerdict(x as Verdict)} options={(['confirmed', 'confirmed-with-remarks', 'rejected'] as const).map((k) => ({ value: k, label: v.verdicts[k] }))} />
      <label className="flex flex-col gap-1 text-sm"><span className="font-medium">{v.remarks}</span>
        <textarea rows={4} value={remarks} onChange={(e) => setRemarks(e.target.value)} maxLength={8000} dir="auto" className="w-full rounded-lg border border-line-input bg-surface p-2 text-sm outline-none focus:border-accent" />
        <span className="text-2xs text-fg-2">{verdict === 'confirmed' ? v.remarksOptional : v.remarksRequired}</span></label>
      <div className="flex flex-col gap-1 text-sm"><span className="font-medium">{v.evidence}</span><FilesInput value={files} onChange={setFiles} meta={meta} onMeta={(m) => setMeta((x) => ({ ...x, [m.id]: m }))} /></div>
      <label className="flex items-start gap-2 text-sm"><Checkbox checked={confirmed} onCheckedChange={(x) => setConfirmed(x === true)} className="mt-0.5" /><span>{v.confirm}</span></label>
    </FormDialog>
  );
}
