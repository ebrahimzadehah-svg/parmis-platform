/* Correspondence and secretariat (COR-1, ADR-094): the kartable and register, one letter, and the secretariat's
   dialogs (registering an incoming letter, referring, dispatching, voiding). The server decides every right and keeps
   the PDF; the page shows what it answers. */
import { useEffect, useMemo, useState } from 'react';
import { AlarmClock, ArrowDownLeft, ArrowUpRight, CheckCircle2, Download, FileText, Forward, Inbox, Lock, Mail, PenLine, Plus, Repeat2, Reply, Search, Send, Settings2, Undo2, XCircle } from 'lucide-react';
import { Badge, Button, CaseHero, EmptyState, HeroFact, KpiTile, Panel, Segmented, StageRail, cn, type RailState, type Tone } from '@pax/ui';
import { api } from '@/lib/api';
import { uploadFile, sizeText } from '@/lib/files';
import { invalidate, useResource } from '@/lib/data';
import { fill, useT } from '@/lib/i18n';
import { navigate } from '@/lib/router';
import { useReady } from '@/lib/session';
import { FormDialog, SelectField, TextField, errorText, useToast } from '@/lib/ui';
import { Shell } from '@/shell/shell';
import { Loaded } from '../common';
import { PdfPages } from './pdf-view';
import { fetchBytes, saveBlob, shrinkPicture, shrinkScannedPdf, type Letter, type LetterSummary, type Places } from './model';

const today = () => new Date().toISOString().slice(0, 10);
const STATE_TONE: Record<string, Tone> = { draft: 'neutral', 'in-review': 'warning', 'awaiting-signature': 'warning', issued: 'accent', sent: 'info', registered: 'info', closed: 'success', voided: 'danger' };
const DIR_ICON = { out: ArrowUpRight, in: ArrowDownLeft, internal: Repeat2 };
const BOXES = ['action', 'sign', 'drafts', 'dispatch', 'awaiting-us', 'awaiting-them', 'overdue'] as const;
type People = { items: { userId: string; displayName: string | null }[] };
export const usePeopleList = () => useResource((signal) => api<People>('GET', '/company-core/people', { signal }), [], ['members']);

/* a separator that never stands next to Persian digits looking like a zero (۰): the Persian comma in Persian */
export const sepOf = (lang: string) => (lang === 'fa' ? '، ' : ' · ');
export function CourtChip({ l }: { l: Pick<LetterSummary, 'reply' | 'dueOn'> }) {
  const { t, fmt, lang } = useT();
  const sep = sepOf(lang);
  const C = t.cor;
  const r = l.reply;
  if (r.status === 'none') return null;
  if (r.status === 'answered') return <span data-court="answered"><Badge tone="success"><CheckCircle2 className="size-3" />{C.court.answered}</Badge></span>;
  const who = r.court === 'us' ? C.court.us : C.court.them;
  const when = r.daysLeft === null ? '' : r.overdue ? fill(C.court.late, { n: fmt.num(-r.daysLeft) }) : fill(C.court.left, { n: fmt.num(r.daysLeft) });
  return <span data-court={r.court} data-overdue={r.overdue || undefined}><Badge tone={r.overdue ? 'danger' : r.daysLeft !== null && r.daysLeft <= 2 ? 'warning' : 'info'}>{r.overdue && <AlarmClock className="size-3" aria-hidden />}{r.status === 'partial' ? `${C.court.partial}${sep}` : ''}{who}{when ? `${sep}${when}` : ''}</Badge></span>;
}

/* ---------------------------------------------------------------- kartable and register */
export function CorrespondencePage() {
  const { t, fmt, lang } = useT();
  const C = t.cor;
  const [box, setBox] = useState<'all' | (typeof BOXES)[number]>('all');
  const [dir, setDir] = useState<'all' | 'out' | 'in' | 'internal'>('all');
  const [q, setQ] = useState(''); const [needle, setNeedle] = useState('');
  useEffect(() => { const h = setTimeout(() => setNeedle(q.trim()), 300); return () => clearTimeout(h); }, [q]);
  const qs = new URLSearchParams({ box, ...(dir !== 'all' ? { direction: dir } : {}), ...(needle ? { q: needle } : {}) }).toString();
  const r = useResource((signal) => api<{ items: LetterSummary[]; counts: Record<string, number> }>('GET', `/correspondence/letters?${qs}`, { signal }), [qs], ['correspondence']);
  const places = useResource((signal) => api<Places>('GET', '/correspondence/places', { signal }), [], ['correspondence']);
  const [incoming, setIncoming] = useState(false);
  const canWrite = (places.data?.entities.length ?? 0) > 0;
  const exportCsv = () => {
    const cell = (v: unknown) => { let x = String(v ?? ''); if (/^[=+\-@\t\r]/.test(x)) x = `'${x}`; return `"${x.replace(/"/g, '""')}"`; };
    const rows = (r.data?.items ?? []).map((l) => [l.number, l.numberOn ?? l.createdAt.slice(0, 10), C.dirs[l.direction], C.kinds[l.kind as keyof typeof C.kinds] ?? l.kind, l.subject ?? C.hidden, l.direction === 'in' ? l.from.map((p) => p.organization ?? p.name).join('، ') : l.to.map((p) => p.organization ?? p.name).join('، '), l.senderRef, C.states[l.state], l.dueOn]);
    const blob = new Blob(['﻿' + [[C.cols.number, C.cols.date, C.cols.direction, C.cols.kind, C.cols.subject, C.cols.party, C.cols.senderRef, C.cols.state, C.cols.due], ...rows].map((x) => x.map(cell).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' });
    saveBlob(blob, `register-${today()}.csv`);
  };
  return (
    <Shell crumbs={[{ label: C.title }]}>
      <section className="mx-auto w-full max-w-6xl px-4 pb-10">
        <header className="relative mb-4 mt-5 flex flex-wrap items-center gap-3 rounded-2xl border border-line bg-surface px-5 pb-4 pt-5">
          <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-accent text-white shadow-sm"><Mail className="size-5" /></span>
          <div className="min-w-[min(100%,14rem)] flex-1"><h1 className="text-2xl font-bold tracking-[-0.02em] text-fg">{C.title}</h1><p className="mt-1 text-sm text-fg-2">{C.sub}</p></div>
          <div className="flex flex-wrap gap-2">
            {canWrite && <Button size="lg" onClick={() => navigate('/correspondence/new')} data-new-letter><PenLine className="size-4" />{C.newLetter}</Button>}
            {canWrite && <Button size="lg" variant="secondary" onClick={() => setIncoming(true)} data-register><Inbox className="size-4" />{C.registerIncoming}</Button>}
            <Button size="lg" variant="ghost" onClick={() => navigate('/correspondence/settings')} data-settings aria-label={C.settings.title}><Settings2 className="size-4" /><span className="max-sm:hidden">{C.settings.title}</span></Button>
          </div>
        </header>
        <div className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-4 sm:gap-3 lg:grid-cols-7" data-boxes>
          {BOXES.map((b) => <div key={b} data-box={b} data-active={box === b || undefined} className={cn('flex rounded-xl [&>*]:w-full', box === b && 'ring-2 ring-accent')}><KpiTile label={C.boxes[b]} value={fmt.num(r.data?.counts[b] ?? 0)} tone={b === 'overdue' && (r.data?.counts[b] ?? 0) > 0 ? 'danger' : undefined} onClick={() => setBox(box === b ? 'all' : b)} /></div>)}
        </div>
        <Panel flush>
          <div className="flex flex-wrap items-center gap-2 border-b border-line px-3 py-2">
            <Segmented ariaLabel={C.cols.direction} value={dir} onChange={(v) => setDir(v as typeof dir)} options={[{ value: 'all', label: C.allDirs }, { value: 'out', label: C.dirs.out }, { value: 'in', label: C.dirs.in }, { value: 'internal', label: C.dirs.internal }]} />
            {box !== 'all' && <Button size="sm" variant="subtle" onClick={() => setBox('all')} data-box-clear>{C.boxes[box]} ✕</Button>}
            <label className="relative min-w-[200px] flex-1">
              <Search className="pointer-events-none absolute start-2 top-1/2 size-3.5 -translate-y-1/2 text-fg-3" />
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={C.search} aria-label={C.search} className="h-9 w-full rounded-lg border border-line-input bg-surface ps-7 pe-2 text-sm" data-search />
            </label>
            <Button size="sm" variant="secondary" disabled={!r.data?.items.length} onClick={exportCsv} data-export><Download className="size-4" />{C.export}</Button>
          </div>
          <Loaded r={r}>{(d) => d.items.length === 0 ? (
            <EmptyState icon={<Mail className="size-5" />} title={needle || box !== 'all' || dir !== 'all' ? C.noneFiltered : C.none} hint={canWrite ? C.noneHelp : undefined}>
              {canWrite && !needle && box === 'all' && <Button onClick={() => navigate('/correspondence/new')}><Plus className="size-4" />{C.newLetter}</Button>}
            </EmptyState>
          ) : (
            <>
            <ul className="divide-y divide-line sm:hidden" data-register-cards>{d.items.map((l) => {
              const Icon = DIR_ICON[l.direction];
              const party = l.direction === 'in' ? l.from[0] : l.to[0];
              return (
                <li key={l.id}><a href={`#/correspondence/${l.id}`} className="flex flex-col gap-1 px-3 py-3 active:bg-surface-2" data-letter-card={l.number ?? l.id}>
                  <span className="flex items-center gap-1.5 text-xs"><Icon className="size-3.5 text-fg-2" aria-label={C.dirs[l.direction]} /><bdi dir="ltr" className="num font-medium">{l.number ?? C.states.draft}</bdi><span className="num ms-auto text-fg-2">{fmt.date(l.numberOn ?? l.createdAt.slice(0, 10))}</span></span>
                  <span className="flex items-center gap-1.5 text-sm">{l.classification !== 'normal' && <Lock className="size-3 shrink-0 text-danger" aria-label={C.classes[l.classification]} />}<span className="line-clamp-2"><bdi>{l.subject ?? C.hidden}</bdi></span></span>
                  <span className="flex flex-wrap items-center gap-1.5 text-2xs text-fg-2">{party ? (party.organization ?? party.name) : ''}<Badge tone={STATE_TONE[l.state] ?? 'neutral'}>{C.states[l.state]}</Badge><CourtChip l={l} /></span>
                </a></li>
              );
            })}</ul>
            <div className="hidden overflow-x-auto scroll-thin sm:block">
              <table className="w-full min-w-[820px] text-sm" data-register-table>
                <thead className="bg-surface-2 text-2xs text-fg-2"><tr className="[&>th]:px-3 [&>th]:py-2 [&>th]:text-start [&>th]:font-medium"><th>{C.cols.number}</th><th>{C.cols.date}</th><th>{C.cols.subject}</th><th>{C.cols.party}</th><th>{C.cols.court}</th><th>{C.cols.state}</th></tr></thead>
                <tbody className="divide-y divide-line">{d.items.map((l) => {
                  const Icon = DIR_ICON[l.direction];
                  const party = l.direction === 'in' ? l.from[0] : l.to[0];
                  return (
                    <tr key={l.id} className="cursor-pointer hover:bg-surface-2/60 [&>td]:px-3 [&>td]:py-2" onClick={() => navigate(`/correspondence/${l.id}`)} data-letter-row={l.number ?? l.id}>
                      <td className="whitespace-nowrap"><span className="inline-flex items-center gap-1.5"><Icon className={cn('size-3.5', l.direction === 'out' ? 'text-accent-text' : l.direction === 'in' ? 'text-success' : 'text-fg-2')} aria-label={C.dirs[l.direction]} />
                        <a href={`#/correspondence/${l.id}`} onClick={(e) => e.stopPropagation()} className="num text-xs font-medium hover:underline"><bdi dir="ltr">{l.number ?? C.states.draft}</bdi></a></span></td>
                      <td className="num whitespace-nowrap text-xs">{fmt.date(l.numberOn ?? l.createdAt.slice(0, 10))}</td>
                      <td className="max-w-[360px]"><span className="flex items-center gap-1.5">{l.classification !== 'normal' && <Lock className="size-3 shrink-0 text-danger" aria-label={C.classes[l.classification]} />}<span className="truncate"><bdi>{l.subject ?? C.hidden}</bdi></span></span>
                        <span className="block text-2xs text-fg-2">{C.kinds[l.kind as keyof typeof C.kinds] ?? l.kind}{l.senderRef ? <>{sepOf(lang)}<bdi dir="ltr">{l.senderRef}</bdi></> : null}</span></td>
                      <td className="max-w-[200px] truncate text-xs">{party ? (party.organization ?? party.name) : '—'}</td>
                      <td><CourtChip l={l} />{l.referralDue && <span className="ms-1 text-2xs text-fg-2">{C.referralDue} {fmt.date(l.referralDue)}</span>}</td>
                      <td><Badge tone={STATE_TONE[l.state] ?? 'neutral'}>{C.states[l.state]}</Badge></td>
                    </tr>
                  );
                })}</tbody>
              </table>
            </div>
            </>
          )}</Loaded>
        </Panel>
      </section>
      {incoming && places.data && <IncomingDialog places={places.data} onClose={() => setIncoming(false)} />}
    </Shell>
  );
}

/* ---------------------------------------------------------------- uploads with shrinking */
export function useUploads(mode: 'scan' | 'attachment') {
  const { t, lang } = useT();
  const C = t.cor;
  const toast = useToast();
  const [files, setFiles] = useState<{ id: string; name: string; size: number; note?: string }[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const add = async (list: FileList | File[], title: string) => {
    const arr = [...list];
    try {
      const pics = arr.filter((f) => /^image\//.test(f.type));
      const others = arr.filter((f) => !/^image\//.test(f.type));
      if (pics.length) {
        setBusy(C.shrinking);
        const before = pics.reduce((s, f) => s + f.size, 0);
        const small = await Promise.all(pics.map((f) => shrinkPicture(f, 'page')));
        const ids = [];
        for (const f of small) ids.push((await uploadFile(f)).id);
        const pdf = await api<{ id: string; name: string; size: number }>('POST', '/correspondence/scans', { body: { fileIds: ids, title: title || (mode === 'scan' ? C.scan : C.attachment) } });
        setFiles((x) => [...x, { id: pdf.id, name: pdf.name, size: pdf.size, note: fill(C.shrunk, { a: sizeText(before, lang), b: sizeText(pdf.size, lang) }) }]);
      }
      for (const f of others) {
        let up: File[] | null = null;
        if (f.type === 'application/pdf' && f.size > 600_000) {
          setBusy(C.checkingPdf);
          const pages = await shrinkScannedPdf(f);
          if (pages && window.confirm(fill(C.shrinkOffer, { a: sizeText(f.size, lang), b: sizeText(pages.reduce((s, p) => s + p.size, 0), lang) }))) up = pages;
        }
        setBusy(C.uploading);
        if (up) {
          const ids = []; for (const p of up) ids.push((await uploadFile(p)).id);
          const pdf = await api<{ id: string; name: string; size: number }>('POST', '/correspondence/scans', { body: { fileIds: ids, title: f.name.replace(/\.pdf$/i, '') } });
          setFiles((x) => [...x, { id: pdf.id, name: pdf.name, size: pdf.size, note: fill(C.shrunk, { a: sizeText(f.size, lang), b: sizeText(pdf.size, lang) }) }]);
        } else {
          const m = await uploadFile(f);
          setFiles((x) => [...x, { id: m.id, name: m.name, size: m.size, note: f.type !== 'application/pdf' && mode === 'scan' ? C.notPdf : undefined }]);
        }
      }
    } catch (e) { const m = errorText(t, e); if (m) toast(m, 'danger'); } finally { setBusy(null); }
  };
  return { files, setFiles, busy, add };
}
export function UploadBox({ u, label, help, title, camera, testid }: { u: ReturnType<typeof useUploads>; label: string; help?: string; title: string; camera?: boolean; testid: string }) {
  const { t, lang } = useT();
  const C = t.cor;
  const [over, setOver] = useState(false);
  return (
    <div className="flex flex-col gap-1.5" data-upload={testid}>
      <span className="text-sm font-medium">{label}</span>
      <div onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); void u.add(e.dataTransfer.files, title); }}
        className={cn('flex flex-wrap items-center gap-2 rounded-xl border border-dashed border-line-input p-3', over && 'border-accent bg-accent/5')}>
        <label className="inline-flex h-11 cursor-pointer items-center gap-2 rounded-lg bg-surface-2 px-3 text-sm hover:bg-surface-3">
          <FileText className="size-4" />{C.addFiles}
          <input type="file" multiple className="sr-only" accept=".pdf,.png,.jpg,.jpeg,.webp,.doc,.docx,.xls,.xlsx,.dwg,.zip" onChange={(e) => { if (e.target.files) void u.add(e.target.files, title); e.target.value = ''; }} data-file-input={testid} />
        </label>
        {camera && <label className="inline-flex h-11 cursor-pointer items-center gap-2 rounded-lg bg-surface-2 px-3 text-sm hover:bg-surface-3 sm:hidden">
          {C.takePhoto}<input type="file" accept="image/*" capture="environment" multiple className="sr-only" onChange={(e) => { if (e.target.files) void u.add(e.target.files, title); e.target.value = ''; }} />
        </label>}
        <span className="text-2xs text-fg-2">{help ?? C.dropHelp}</span>
      </div>
      {u.busy && <p className="text-2xs text-fg-2" role="status">{u.busy}</p>}
      {u.files.length > 0 && <ul className="flex flex-col gap-1" data-files={testid}>{u.files.map((f) => (
        <li key={f.id} className="flex items-center gap-2 rounded-lg bg-surface-2 px-2 py-1 text-xs"><FileText className="size-3.5 text-fg-2" /><span className="min-w-0 flex-1 truncate">{f.name}</span>
          <span className="num text-fg-2">{sizeText(f.size, lang)}</span>{f.note && <span className="text-2xs text-success" data-shrunk>{f.note}</span>}
          <button type="button" className="text-fg-2 hover:text-danger" aria-label={`${t.common.remove} ${f.name}`} onClick={() => u.setFiles((x) => x.filter((y) => y.id !== f.id))}><XCircle className="size-4" /></button></li>))}</ul>}
    </div>
  );
}

/* ---------------------------------------------------------------- registering an incoming letter */
function IncomingDialog({ places, onClose }: { places: Places; onClose: () => void }) {
  const { t } = useT();
  const C = t.cor;
  const toast = useToast();
  const people = usePeopleList();
  const companyWide = places.entities.filter((e) => e.companyWide);
  const [projectId, setProject] = useState(places.projects[0]?.id ?? '');
  const [le, setLe] = useState(places.projects[0]?.legalEntityId ?? companyWide[0]?.id ?? '');
  const [subject, setSubject] = useState(''); const [kind, setKind] = useState('letter');
  const [senderName, setSenderName] = useState(''); const [senderOrg, setSenderOrg] = useState('');
  const [senderRef, setSenderRef] = useState(''); const [senderDate, setSenderDate] = useState(''); const [receivedOn, setReceivedOn] = useState(today()); const [via, setVia] = useState('hand');
  const [cls, setCls] = useState('normal'); const [reply, setReply] = useState(false); const [dueOn, setDueOn] = useState('');
  const [referTo, setReferTo] = useState(''); const [instruction, setInstruction] = useState('action'); const [refNote, setRefNote] = useState(''); const [refDue, setRefDue] = useState('');
  const scan = useUploads('scan'); const att = useUploads('attachment');
  const entity = projectId ? places.projects.find((p) => p.id === projectId)?.legalEntityId : le;
  const ok = !!entity && !!subject.trim() && !!senderName.trim() && scan.files.length > 0 && !scan.busy && !att.busy;
  return (
    <FormDialog open wide onOpenChange={(o) => { if (!o) onClose(); }} title={C.incomingTitle} description={C.incomingHelp} submitLabel={C.registerIncoming} canSubmit={ok}
      onSubmit={async () => {
        const res = await api<{ id: string; number: string }>('POST', '/correspondence/incoming', { body: {
          legalEntityId: entity, projectId: projectId || null, kind, subject: subject.trim(), senderRef: senderRef.trim() || null, senderDate: senderDate || null, receivedOn, receivedVia: via,
          classification: cls, replyRequired: reply, dueOn: reply && dueOn ? dueOn : null, from: { role: 'from', name: senderName.trim(), organization: senderOrg.trim() || null },
          scan: scan.files.map((f) => f.id), attachments: att.files.map((f) => f.id), referrals: referTo ? [{ toUserId: referTo, instruction, note: refNote.trim() || null, dueOn: refDue || null }] : [],
        } });
        invalidate('correspondence'); toast(fill(C.registered, { n: res.number })); onClose(); navigate(`/correspondence/${res.id}`);
      }}>
      <div className="grid gap-3 sm:grid-cols-2">
        <SelectField label={C.project} value={projectId} onChange={setProject} options={[...places.projects.map((p) => ({ value: p.id, label: `${p.code} · ${p.name}` })), ...(companyWide.length ? [{ value: '', label: C.companyWide }] : [])]} />
        {!projectId && <SelectField label={C.entity} value={le} onChange={setLe} options={companyWide.map((e) => ({ value: e.id, label: e.name }))} />}
        <TextField label={C.senderName} value={senderName} onChange={setSenderName} />
        <TextField label={C.senderOrg} value={senderOrg} onChange={setSenderOrg} optional />
        <TextField label={C.senderRef} value={senderRef} onChange={setSenderRef} dir="ltr" optional />
        <TextField label={C.senderDate} value={senderDate} onChange={setSenderDate} type="date" optional />
        <TextField label={C.receivedOn} value={receivedOn} onChange={setReceivedOn} type="date" />
        <SelectField label={C.receivedVia} value={via} onChange={setVia} options={(['hand', 'post', 'registered', 'courier', 'email', 'fax', 'portal'] as const).map((m) => ({ value: m, label: C.methods[m] }))} />
      </div>
      <TextField label={C.subject} value={subject} onChange={setSubject} />
      <div className="grid gap-3 sm:grid-cols-2">
        <SelectField label={C.kind} value={kind} onChange={setKind} options={Object.entries(C.kinds).map(([k, v]) => ({ value: k, label: v }))} />
        <SelectField label={C.classification} value={cls} onChange={setCls} options={(['normal', 'confidential', 'secret'] as const).map((k) => ({ value: k, label: C.classes[k] }))} />
      </div>
      <UploadBox u={scan} label={C.scan} help={C.scanHelp} title={subject || C.scan} camera testid="scan" />
      <UploadBox u={att} label={C.attachments} title={subject || C.attachment} testid="attachments" />
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={reply} onChange={(e) => setReply(e.target.checked)} className="size-4" data-reply-required />{C.replyRequired}</label>
      {reply && <TextField label={C.dueOn} value={dueOn} onChange={setDueOn} type="date" optional hint={C.dueHelp} />}
      <div className="grid gap-3 rounded-xl border border-line p-3 sm:grid-cols-2">
        <SelectField label={C.referTo} value={referTo} onChange={setReferTo} optional options={[{ value: '', label: '—' }, ...(people.data?.items ?? []).map((p) => ({ value: p.userId, label: p.displayName ?? p.userId.slice(0, 8) }))]} />
        <SelectField label={C.instruction} value={instruction} onChange={setInstruction} options={(['action', 'reply', 'review', 'info'] as const).map((k) => ({ value: k, label: C.instr[k] }))} />
        {referTo && <TextField label={C.note} value={refNote} onChange={setRefNote} optional />}
        {referTo && <TextField label={C.dueOn} value={refDue} onChange={setRefDue} type="date" optional />}
      </div>
    </FormDialog>
  );
}

/* ---------------------------------------------------------------- one letter */
export function LetterPage({ id }: { id: string }) {
  const { t, fmt, lang } = useT();
  const C = t.cor;
  const toast = useToast();
  const { ready } = useReady();
  const r = useResource((signal) => api<Letter>('GET', `/correspondence/letters/${id}`, { signal }), [id], ['correspondence']);
  const [pdf, setPdf] = useState<Blob | null>(null);
  const [dialog, setDialog] = useState<null | 'refer' | 'dispatch' | 'void' | 'return' | 'sign'>(null);
  const stamp = r.data ? `${r.data.state}|${r.data.version}` : '';
  useEffect(() => {
    if (!r.data || r.data.sight !== 'full') return;
    let dead = false; setPdf(null);
    fetchBytes(`/correspondence/letters/${id}/pdf`).then((b) => { if (!dead) setPdf(b); }, () => undefined);
    return () => { dead = true; };
  }, [id, stamp]);
  const act = async (f: () => Promise<unknown>, ok: string) => { try { await f(); invalidate('correspondence'); toast(ok); } catch (z) { const m = errorText(t, z); if (m) toast(m, 'danger'); } };
  const download = async (bundle: boolean) => { try { const l = r.data!; saveBlob(await fetchBytes(`/correspondence/letters/${id}/pdf${bundle ? '?bundle=1' : ''}`), `${l.number ?? 'draft'}${bundle ? '-bundle' : ''}.pdf`); } catch (z) { const m = errorText(t, z); if (m) toast(m, 'danger'); } };
  return (
    <Shell crumbs={[{ label: C.title, path: '/correspondence' }, { label: r.data?.number ?? C.states.draft }]}>
      <section className="mx-auto w-full max-w-6xl px-4 pb-10 pt-5">
        <Loaded r={r}>{(l) => {
          const v = { expectedVersion: l.version };
          const stages = l.direction === 'in'
            ? [{ key: 'reg', label: C.states.registered, state: 'done' as RailState }, { key: 'ref', label: C.referralsTitle, state: (l.referrals?.length ? (l.referrals.every((x) => x.state === 'done') ? 'done' : 'current') : 'todo') as RailState }, { key: 'closed', label: C.states.closed, state: (l.state === 'closed' ? 'done' : 'todo') as RailState }]
            : (() => {
              const order = ['draft', 'in-review', 'awaiting-signature', 'issued', 'sent', 'closed'];
              const at = order.indexOf(l.state);
              return order.filter((s) => s !== 'in-review' || l.steps?.some((x) => x.role === 'review')).map((s) => ({ key: s, label: C.states[s as keyof typeof C.states], state: (l.state === 'voided' ? 'skipped' : order.indexOf(s) < at ? 'done' : order.indexOf(s) === at ? 'current' : 'todo') as RailState }));
            })();
          const R = l.rights;
          return (<>
            <CaseHero reference={l.number ?? C.states.draft} title={l.subject ?? C.hidden} kicker={`${C.dirs[l.direction]} · ${C.kinds[l.kind as keyof typeof C.kinds] ?? l.kind}`} tone={l.direction === 'in' ? 'success' : 'accent'}
              chips={<><span data-state={l.state}><Badge tone={STATE_TONE[l.state] ?? 'neutral'}>{C.states[l.state]}</Badge></span>{l.classification !== 'normal' && <Badge tone="danger"><Lock className="size-3" />{C.classes[l.classification]}</Badge>}
                {l.urgency !== 'normal' && <Badge tone="warning">{C.urgencies[l.urgency]}</Badge>}<CourtChip l={l} /></>}
              actions={l.sight === 'full' ? <>
                {R.sign && <Button size="lg" onClick={() => setDialog('sign')} data-sign><PenLine className="size-4" />{C.actions.sign}</Button>}
                {R.review && <Button size="lg" onClick={() => void act(() => api('POST', `/correspondence/letters/${id}/review`, { body: { approve: true, ...v } }), C.done.approved)} data-approve><CheckCircle2 className="size-4" />{C.actions.approve}</Button>}
                {(R.review || R.sign) && <Button variant="secondary" onClick={() => setDialog('return')} data-return><Undo2 className="size-4" />{C.actions.return}</Button>}
                {R.submit && <Button size="lg" onClick={() => void act(() => api('POST', `/correspondence/letters/${id}/submit`, { body: v }), C.done.submitted)} data-submit><Send className="size-4" />{C.actions.submit}</Button>}
                {R.edit && <Button variant="secondary" onClick={() => navigate(l.direction === 'in' ? `/correspondence/${id}` : `/correspondence/${id}/edit`)} data-edit disabled={l.direction === 'in'}><PenLine className="size-4" />{C.actions.edit}</Button>}
                {R.dispatch && <Button size="lg" onClick={() => setDialog('dispatch')} data-dispatch><Send className="size-4" />{C.actions.dispatch}</Button>}
                {R.reply && <Button variant="secondary" onClick={() => navigate(`/correspondence/new?reply=${id}`)} data-reply><Reply className="size-4" />{C.actions.reply}</Button>}
                {R.refer && <Button variant="secondary" onClick={() => setDialog('refer')} data-refer><Forward className="size-4" />{C.actions.refer}</Button>}
                <Button variant="ghost" onClick={() => void download(false)} data-download><Download className="size-4" />{C.actions.pdf}</Button>
                {(l.files?.some((f) => f.role === 'attachment' && f.kind === 'pdf')) && <Button variant="ghost" onClick={() => void download(true)} data-download-bundle><Download className="size-4" />{C.actions.bundle}</Button>}
                {R.close && <Button variant="ghost" onClick={() => void act(() => api('POST', `/correspondence/letters/${id}/close`, { body: v }), C.done.closed)} data-close>{C.actions.close}</Button>}
                {R.discard && <Button variant="ghost" onClick={() => { if (window.confirm(C.discardConfirm)) void act(() => api('POST', `/correspondence/letters/${id}/discard`, { body: v }).then(() => navigate('/correspondence')), C.done.discarded); }} data-discard>{C.actions.discard}</Button>}
                {R.void && <Button variant="ghost" onClick={() => setDialog('void')} data-void><XCircle className="size-4" />{C.actions.void}</Button>}
              </> : undefined}
              facts={<>
                <HeroFact label={C.cols.date}><span className="num">{l.numberOn ? fmt.date(l.numberOn) : '—'}</span></HeroFact>
                <HeroFact label={l.direction === 'in' ? C.fromLabel : C.toLabel}>{(l.direction === 'in' ? l.from : l.to).map((p) => p.organization ?? p.name).join('، ') || '—'}</HeroFact>
                {l.dueOn && <HeroFact label={C.dueOn}><span className="num">{fmt.date(l.dueOn)}</span></HeroFact>}
                {l.signer && <HeroFact label={C.signer}>{l.signer.name ?? '—'}</HeroFact>}
              </>} />
            {l.sight === 'header' ? <Panel><p className="flex items-center gap-2 text-sm text-fg-2" data-header-only><Lock className="size-4" />{C.headerOnly}</p></Panel> : (<>
              <div className="mb-4"><StageRail stages={stages} label={C.stagesLabel} /></div>
              {l.voidReason && <p className="mb-3 rounded-lg bg-danger/10 px-3 py-2 text-sm text-danger" data-void-reason>{C.voidedBecause} {l.voidReason}</p>}
              {l.steps?.some((s) => s.state === 'returned') && l.state === 'draft' && <p className="mb-3 rounded-lg bg-warning/10 px-3 py-2 text-sm" data-returned-note>{C.returnedNote} {l.steps.find((s) => s.state === 'returned')?.note}</p>}
              <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
                <Panel title={l.direction === 'in' ? C.scan : C.letterPdf} flush><div className="p-3"><PdfPages blob={pdf} label={l.subject ?? C.title} /></div>
                  {l.pdfSha256 && <p className="border-t border-line px-3 py-2 text-2xs text-fg-2" data-sha>{C.sha} <code dir="ltr" className="break-all">{l.pdfSha256}</code></p>}</Panel>
                <div className="flex flex-col gap-4">
                  <Panel title={C.parties}>
                    <dl className="flex flex-col gap-2 text-sm">
                      {l.from.length > 0 && <div><dt className="text-2xs text-fg-2">{C.fromLabel}</dt><dd>{l.from.map((p) => <div key={p.name}>{p.name}{p.organization && <span className="text-fg-2"> · {p.organization}</span>}</div>)}</dd></div>}
                      {l.to.length > 0 && <div><dt className="text-2xs text-fg-2">{C.toLabel}</dt><dd>{l.to.map((p, i) => <div key={i} className="flex items-center gap-1">{p.title ? `${p.title} ` : ''}{p.name}{p.organization && <span className="text-fg-2"> · {p.organization}</span>}{p.answerRequired && l.replyRequired && <Badge tone={p.answered ? 'success' : 'neutral'}>{p.answered ? C.court.answered : C.court.waiting}</Badge>}</div>)}</dd></div>}
                      {l.cc.length > 0 && <div><dt className="text-2xs text-fg-2">{C.ccLabel}</dt><dd>{l.cc.map((p, i) => <div key={i}>{p.name}{p.organization && <span className="text-fg-2"> · {p.organization}</span>}</div>)}</dd></div>}
                      {l.senderRef && <div><dt className="text-2xs text-fg-2">{C.senderRef}</dt><dd><bdi dir="ltr">{l.senderRef}</bdi>{l.senderDate && <span className="text-fg-2">{sepOf(lang)}{fmt.date(l.senderDate)}</span>}</dd></div>}
                    </dl>
                  </Panel>
                  {((l.links?.length ?? 0) > 0 || (l.backlinks?.length ?? 0) > 0) && <Panel title={C.thread}><ul className="flex flex-col gap-1.5 text-sm" data-thread>
                    {l.links?.map((k, i) => <li key={`l${i}`}><span className="text-2xs text-fg-2">{C.linkKinds[k.kind as keyof typeof C.linkKinds]}</span> {k.letterId ? <a className="text-accent hover:underline" href={`#/correspondence/${k.letterId}`}><bdi dir="ltr">{k.number ?? '—'}</bdi></a> : k.label} <span className="text-fg-2">{k.subject ?? ''}</span></li>)}
                    {l.backlinks?.map((k) => <li key={k.letterId}><span className="text-2xs text-fg-2">{C.backKinds[k.kind as keyof typeof C.backKinds]}</span> <a className="text-accent hover:underline" href={`#/correspondence/${k.letterId}`}><bdi dir="ltr">{k.number ?? C.states.draft}</bdi></a> <span className="text-fg-2">{k.subject ?? C.hidden}</span></li>)}
                  </ul></Panel>}
                  {(l.referrals?.length ?? 0) > 0 && <Panel title={C.referralsTitle}><ul className="flex flex-col gap-2 text-sm" data-referrals>{l.referrals!.map((x) => (
                    <li key={x.id} className="rounded-lg border border-line p-2" data-referral={x.state}>
                      <div className="flex flex-wrap items-center gap-1"><span>{x.from.name}</span><span className="text-fg-3">←</span><span className="font-medium">{x.to.name}</span><Badge tone="neutral">{C.instr[x.instruction as keyof typeof C.instr]}</Badge>{x.dueOn && <span className={cn('num text-2xs', x.overdue ? 'text-danger' : 'text-fg-2')}>{fmt.date(x.dueOn)}</span>}<Badge tone={x.state === 'done' ? 'success' : x.overdue ? 'danger' : 'info'}>{x.state === 'done' ? C.refDone : C.refOpen}</Badge></div>
                      {x.note && <p className="mt-1 text-xs text-fg-2">{x.note}</p>}{x.doneNote && <p className="mt-1 text-xs text-success">{x.doneNote}</p>}
                      {x.state === 'open' && x.to.id === ready.user.id && <RefDone id={x.id} />}
                    </li>))}</ul></Panel>}
                  {(l.files?.length ?? 0) > 0 && <Panel title={C.files}><ul className="flex flex-col gap-1 text-sm" data-letter-files>{l.files!.map((f) => (
                    <li key={f.id} className="flex items-center gap-2"><FileText className="size-3.5 text-fg-2" /><button type="button" className="min-w-0 flex-1 truncate text-start text-accent hover:underline" onClick={() => void fetchBytes(`/correspondence/letters/${id}/files/${f.id}`).then((b) => saveBlob(b, f.name), (z) => toast(errorText(t, z) ?? '', 'danger'))}>{f.name}</button><span className="text-2xs text-fg-2">{C.roles[f.role as keyof typeof C.roles] ?? f.role}{sepOf(lang)}{sizeText(f.size, lang)}</span></li>))}</ul></Panel>}
                  {(l.dispatches?.length ?? 0) > 0 && <Panel title={C.dispatches}><ul className="flex flex-col gap-1.5 text-sm" data-dispatches>{l.dispatches!.map((d) => (
                    <li key={d.id}><Badge tone="info">{C.methods[d.method as keyof typeof C.methods]}</Badge> <span className="num">{fmt.date(d.sentOn)}</span> {d.recipients && <span className="text-fg-2">{d.recipients}</span>}{d.tracking && <span className="text-fg-2"> · {C.tracking} <bdi dir="ltr">{d.tracking}</bdi></span>}
                      {d.delivered === false && <span className="block text-2xs text-warning" data-mail-logged>{C.mailLogged}</span>}</li>))}</ul></Panel>}
                  {(l.steps?.length ?? 0) > 0 && <Panel title={C.stepsTitle}><ol className="flex flex-col gap-1 text-sm">{l.steps!.map((s) => <li key={s.step} className="flex items-center gap-2"><span className="num text-fg-2">{fmt.num(s.step)}.</span><span className="flex-1">{s.name}</span><Badge tone="neutral">{C.stepRoles[s.role]}</Badge><Badge tone={s.state === 'done' ? 'success' : s.state === 'returned' ? 'warning' : 'neutral'}>{C.stepStates[s.state]}</Badge></li>)}</ol></Panel>}
                </div>
              </div>
            </>)}
            {dialog === 'sign' && <FormDialog open onOpenChange={(o) => { if (!o) setDialog(null); }} title={C.actions.sign} description={C.signHelp} submitLabel={C.actions.sign}
              onSubmit={async () => { const res = await api<{ number: string }>('POST', `/correspondence/letters/${id}/sign`, { body: v }); invalidate('correspondence'); setDialog(null); toast(fill(C.done.signed, { n: res.number })); }}>
              <p className="text-sm">{C.signConfirm}</p>
            </FormDialog>}
            {dialog === 'return' && <NoteDialog title={C.actions.return} label={C.returnWhy} onClose={() => setDialog(null)} onSubmit={async (note) => { await api('POST', `/correspondence/letters/${id}/review`, { body: { approve: false, note, ...v } }); invalidate('correspondence'); toast(C.done.returned); }} />}
            {dialog === 'void' && <NoteDialog title={C.actions.void} label={C.voidWhy} min={5} onClose={() => setDialog(null)} onSubmit={async (reason) => { await api('POST', `/correspondence/letters/${id}/void`, { body: { reason, ...v } }); invalidate('correspondence'); toast(C.done.voided); }} />}
            {dialog === 'refer' && <ReferDialog id={id} onClose={() => setDialog(null)} />}
            {dialog === 'dispatch' && <DispatchDialog l={l} onClose={() => setDialog(null)} />}
          </>);
        }}</Loaded>
      </section>
    </Shell>
  );
}

function RefDone({ id }: { id: string }) {
  const { t } = useT();
  const C = t.cor;
  const toast = useToast();
  const [open, setOpen] = useState(false);
  return <>
    <Button size="sm" variant="subtle" className="mt-1" onClick={() => setOpen(true)} data-referral-done>{C.actions.done}</Button>
    {open && <NoteDialog title={C.actions.done} label={C.doneNote} optional onClose={() => setOpen(false)} onSubmit={async (note) => { await api('POST', `/correspondence/referrals/${id}/done`, { body: { note: note || null } }); invalidate('correspondence'); toast(C.refDone); }} />}
  </>;
}

function NoteDialog({ title, label, onClose, onSubmit, min = 1, optional }: { title: string; label: string; onClose: () => void; onSubmit: (note: string) => Promise<void>; min?: number; optional?: boolean }) {
  const [note, setNote] = useState('');
  return (
    <FormDialog open onOpenChange={(o) => { if (!o) onClose(); }} title={title} submitLabel={title} canSubmit={optional || note.trim().length >= min} onSubmit={async () => { await onSubmit(note.trim()); onClose(); }}>
      <TextField label={label} value={note} onChange={setNote} optional={optional} autoFocus />
    </FormDialog>
  );
}

function ReferDialog({ id, onClose }: { id: string; onClose: () => void }) {
  const { t } = useT();
  const C = t.cor;
  const toast = useToast();
  const people = usePeopleList();
  const [to, setTo] = useState(''); const [instruction, setInstruction] = useState('action'); const [note, setNote] = useState(''); const [due, setDue] = useState('');
  return (
    <FormDialog open onOpenChange={(o) => { if (!o) onClose(); }} title={C.actions.refer} description={C.referHelp} submitLabel={C.actions.refer} canSubmit={!!to}
      onSubmit={async () => { await api('POST', `/correspondence/letters/${id}/referrals`, { body: { toUserId: to, instruction, note: note.trim() || null, dueOn: due || null } }); invalidate('correspondence'); toast(C.done.referred); onClose(); }}>
      <SelectField label={C.referTo} value={to} onChange={setTo} options={[{ value: '', label: '—' }, ...(people.data?.items ?? []).map((p) => ({ value: p.userId, label: p.displayName ?? p.userId.slice(0, 8) }))]} />
      <SelectField label={C.instruction} value={instruction} onChange={setInstruction} options={(['action', 'reply', 'review', 'info'] as const).map((k) => ({ value: k, label: C.instr[k] }))} />
      <TextField label={C.note} value={note} onChange={setNote} optional />
      <TextField label={C.dueOn} value={due} onChange={setDue} type="date" optional />
    </FormDialog>
  );
}

function DispatchDialog({ l, onClose }: { l: Letter; onClose: () => void }) {
  const { t } = useT();
  const C = t.cor;
  const toast = useToast();
  const [method, setMethod] = useState<'email' | 'hand' | 'post' | 'registered' | 'courier' | 'fax' | 'portal'>(l.to.some((p) => p.email) ? 'email' : 'hand');
  const [sentOn, setSentOn] = useState(today()); const [tracking, setTracking] = useState(''); const [recipients, setRecipients] = useState(l.to.map((p) => p.organization ?? p.name).join('، '));
  const [to, setTo] = useState(l.to.map((p) => p.email).filter(Boolean).join(', ')); const [cc, setCc] = useState(l.cc.map((p) => p.email).filter(Boolean).join(', '));
  const [subject, setSubject] = useState(fill(C.emailSubjectDefault, { n: l.number ?? '', s: l.subject ?? '' }));
  const [text, setText] = useState(fill(C.emailTextDefault, { n: l.number ?? '' }));
  const [withAtt, setWithAtt] = useState(false);
  const list = (s: string) => s.split(/[,;\s]+/).map((x) => x.trim()).filter(Boolean);
  const emailOk = method !== 'email' || (list(to).length > 0 && list([to, cc].join(',')).every((x) => /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/.test(x)));
  const hasAtt = useMemo(() => l.files?.some((f) => f.role === 'attachment'), [l.files]);
  return (
    <FormDialog open wide onOpenChange={(o) => { if (!o) onClose(); }} title={C.actions.dispatch} description={method === 'email' ? C.emailHelp : C.dispatchHelp} submitLabel={method === 'email' ? C.sendEmail : C.actions.dispatch} canSubmit={emailOk}
      onSubmit={async () => {
        const res = await api<{ delivered: boolean | null }>('POST', `/correspondence/letters/${l.id}/dispatch`, { body: {
          method, sentOn, expectedVersion: l.version, tracking: tracking.trim() || null, recipients: method === 'email' ? null : recipients.trim() || null,
          ...(method === 'email' ? { email: { to: list(to), cc: list(cc), subject: subject.trim(), text, withAttachments: withAtt } } : {}),
        } });
        invalidate('correspondence'); toast(method === 'email' ? (res.delivered ? C.mailSent : C.mailLogged) : C.done.dispatched, res.delivered === false ? 'warning' as never : undefined); onClose();
      }}>
      <div className="grid gap-3 sm:grid-cols-2">
        <SelectField label={C.method} value={method} onChange={(v) => setMethod(v as typeof method)} options={(['email', 'hand', 'post', 'registered', 'courier', 'fax', 'portal'] as const).map((m) => ({ value: m, label: C.methods[m] }))} />
        <TextField label={C.sentOn} value={sentOn} onChange={setSentOn} type="date" />
      </div>
      {method === 'email' ? (<>
        <TextField label={C.emailTo} value={to} onChange={setTo} dir="ltr" hint={C.emailListHint} />
        <TextField label={C.emailCc} value={cc} onChange={setCc} dir="ltr" optional />
        <TextField label={C.emailSubject} value={subject} onChange={setSubject} />
        <label className="flex flex-col gap-1 text-sm"><span className="font-medium">{C.emailText}</span><textarea value={text} onChange={(e) => setText(e.target.value)} rows={5} className="rounded-lg border border-line-input bg-surface p-2 text-sm" data-email-text /></label>
        <p className="flex items-center gap-2 rounded-lg bg-surface-2 px-3 py-2 text-xs" data-email-pdf><FileText className="size-4 text-accent" />{fill(C.emailPdfAttached, { n: l.number ?? '' })}</p>
        {hasAtt && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={withAtt} onChange={(e) => setWithAtt(e.target.checked)} className="size-4" />{C.withAttachments}</label>}
      </>) : (<>
        <TextField label={C.recipients} value={recipients} onChange={setRecipients} optional />
        {(method === 'registered' || method === 'post' || method === 'courier') && <TextField label={C.tracking} value={tracking} onChange={setTracking} dir="ltr" optional />}
      </>)}
    </FormDialog>
  );
}

