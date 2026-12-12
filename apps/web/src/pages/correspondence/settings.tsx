/* The secretariat's settings (COR-1, ADR-093), per legal entity: the letterhead (drawn by PAX from the entity's
   identity, the company's own header and footer, or a whole page; PDF keeps it vector), the default layout of the page
   and the number box, the mail sender, the stamps and the signatories with their pictures (shrunk, transparency kept),
   and the numbering patterns of the three registers with a live sample. Pictures are shown only to whoever manages
   the settings. */
import { useEffect, useState } from 'react';
import { Eye, Hash, Image as ImageIcon, Plus, Save, Settings2, Stamp, UserCheck } from 'lucide-react';
import { Badge, Button, EmptyState, Panel, Segmented, cn } from '@pax/ui';
import { cleanLayout, defaultSeries, patternIssues, patternSample, type LetterLayout } from '@pax/domain';
import { api } from '@/lib/api';
import { uploadFile } from '@/lib/files';
import { invalidate, useResource } from '@/lib/data';
import { fill, useT } from '@/lib/i18n';
import { FormDialog, SelectField, TextField, errorText, useToast } from '@/lib/ui';
import { Shell } from '@/shell/shell';
import { Loaded } from '../common';
import { PdfPages } from './pdf-view';
import { usePeopleList } from './letters';
import { fetchBytes, shrinkPicture, type Places, type Settings } from './model';

export function CorrespondenceSettingsPage() {
  const { t } = useT();
  const C = t.cor; const S = C.settings;
  const places = useResource((signal) => api<Places>('GET', '/correspondence/places', { signal }), [], ['correspondence']);
  const [le, setLe] = useState('');
  useEffect(() => { if (!le && places.data?.entities[0]) setLe(places.data.entities[0].id); }, [places.data, le]);
  const s = useResource((signal) => (le ? api<Settings>('GET', `/correspondence/settings/${le}`, { signal }) : Promise.resolve(null)), [le], ['correspondence']);
  return (
    <Shell crumbs={[{ label: C.title, path: '/correspondence' }, { label: S.title }]}>
      <section className="mx-auto w-full max-w-5xl px-4 pb-10 pt-5">
        <header className="mb-4 flex flex-wrap items-center gap-3">
          <span className="grid size-10 place-items-center rounded-xl bg-accent text-white"><Settings2 className="size-5" /></span>
          <div className="flex-1"><h1 className="text-2xl font-bold">{S.title}</h1><p className="text-sm text-fg-2">{S.sub}</p></div>
          {(places.data?.entities.length ?? 0) > 1 && <select aria-label={C.entity} value={le} onChange={(e) => setLe(e.target.value)} className="h-10 rounded-lg border border-line-input bg-surface px-2 text-sm">{places.data!.entities.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}</select>}
        </header>
        <Loaded r={s}>{(d) => !d ? <EmptyState title={S.noEntity} /> : !d.canManage ? <EmptyState title={S.noRight} hint={S.noRightHelp} /> : <SettingsBody key={d.legalEntityId} s={d} />}</Loaded>
      </section>
    </Shell>
  );
}

function SettingsBody({ s }: { s: Settings }) {
  const { t } = useT();
  const C = t.cor; const S = C.settings;
  const toast = useToast();
  const rtl = s.country === 'IR';
  const [lh, setLh] = useState(s.letterhead);
  const [layout, setLayout] = useState<LetterLayout>(cleanLayout(s.layout, rtl ? 'rtl' : 'ltr'));
  const [fromName, setFromName] = useState(s.mailFromName ?? ''); const [replyTo, setReplyTo] = useState(s.mailReplyTo ?? '');
  const [replyDays, setReplyDays] = useState(String(s.replyDays)); const [workingDays, setWorkingDays] = useState(s.workingDays);
  const [files, setFiles] = useState(s.letterheadFiles);
  const [preview, setPreview] = useState<Blob | null | 'loading'>(null);
  const [busy, setBusy] = useState(false);
  const upload = async (slot: 'headerFileId' | 'footerFileId' | 'pageFileId', f: File) => {
    setBusy(true);
    try { const small = /^image\//.test(f.type) ? await shrinkPicture(f, 'page') : f; const m = await uploadFile(small); setFiles((x) => [...x, { id: m.id, name: m.name, mime: m.mime }]); setLh((x) => ({ ...x, [slot]: m.id })); }
    catch (e) { const m = errorText(t, e); if (m) toast(m, 'danger'); } finally { setBusy(false); }
  };
  const L = (f: (l: LetterLayout) => LetterLayout) => setLayout((l) => cleanLayout(f(l), rtl ? 'rtl' : 'ltr'));
  const num = (v: string, d: number) => { const n = Number(v.replace(/[۰-۹]/g, (x) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(x)))); return Number.isFinite(n) ? n : d; };
  const body = () => ({ letterhead: lh, layout, mailFromName: fromName.trim() || null, mailReplyTo: replyTo.trim() || null, replyDays: Math.max(1, Math.round(num(replyDays, 7))), workingDays });
  const save = async () => { try { await api('PUT', `/correspondence/settings/${s.legalEntityId}`, { body: body() }); invalidate('correspondence'); toast(t.common.saved); } catch (e) { const m = errorText(t, e); if (m) toast(m, 'danger'); } };
  const showPreview = async () => {
    setPreview('loading');
    try {
      await api('PUT', `/correspondence/settings/${s.legalEntityId}`, { body: body() });
      setPreview(await fetchBytes('/correspondence/letters/preview', { legalEntityId: s.legalEntityId, direction: 'out', kind: 'letter', lang: rtl ? 'fa' : 'fr', subject: S.sampleSubject, body: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: S.sampleBody }] }] }, layout, parties: [{ role: 'to', name: S.sampleTo }] }));
    } catch (e) { setPreview(null); const m = errorText(t, e); if (m) toast(m, 'danger'); }
  };
  const fileName = (id?: string | null) => files.find((f) => f.id === id)?.name ?? null;
  const slot = (key: 'headerFileId' | 'footerFileId' | 'pageFileId', label: string) => (
    <div className="flex flex-wrap items-center gap-2" data-lh-slot={key}>
      <span className="w-32 text-sm">{label}</span>
      <label className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-lg bg-surface-2 px-3 text-sm hover:bg-surface-3"><ImageIcon className="size-4" />{fileName(lh[key]) ?? S.choose}
        <input type="file" accept=".pdf,.png,.jpg,.jpeg" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; if (f) void upload(key, f); e.target.value = ''; }} /></label>
      {lh[key] && <button type="button" className="text-2xs text-fg-2 hover:text-danger" onClick={() => setLh((x) => ({ ...x, [key]: null }))}>{t.common.remove}</button>}
    </div>
  );
  return (
    <div className="flex flex-col gap-4">
      <Panel title={S.letterhead} icon={<ImageIcon className="size-4" />}>
        <div className="flex flex-col gap-3">
          <Segmented ariaLabel={S.letterhead} value={lh.mode} onChange={(v) => setLh((x) => ({ ...x, mode: v as typeof x.mode }))} options={[{ value: 'generated', label: S.modes.generated }, { value: 'image', label: S.modes.image }, { value: 'page', label: S.modes.page }]} />
          <p className="text-xs text-fg-2">{S.modeHelp[lh.mode]}</p>
          {lh.mode === 'generated' && <TextField label={S.address} value={lh.address ?? ''} onChange={(v) => setLh((x) => ({ ...x, address: v }))} optional hint={S.addressHint} />}
          {lh.mode === 'image' && <>{slot('headerFileId', S.header)}{slot('footerFileId', S.footer)}</>}
          {lh.mode === 'page' && slot('pageFileId', S.page)}
          {lh.mode !== 'generated' && <p className="text-2xs text-fg-2">{S.vectorHint}</p>}
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={lh.firstPageOnly} onChange={(e) => setLh((x) => ({ ...x, firstPageOnly: e.target.checked }))} className="size-4" />{S.firstPageOnly}</label>
          {busy && <p className="text-2xs text-fg-2" role="status">{C.uploading}</p>}
        </div>
      </Panel>
      <Panel title={S.layout}>
        <div className="grid gap-3 sm:grid-cols-3">
          <TextField label={S.marginTop} value={String(layout.margin.top)} onChange={(v) => L((l) => ({ ...l, margin: { ...l.margin, top: num(v, l.margin.top) } }))} dir="ltr" />
          <TextField label={S.marginBottom} value={String(layout.margin.bottom)} onChange={(v) => L((l) => ({ ...l, margin: { ...l.margin, bottom: num(v, l.margin.bottom) } }))} dir="ltr" />
          <TextField label={S.marginSide} value={String(layout.margin.side)} onChange={(v) => L((l) => ({ ...l, margin: { ...l.margin, side: num(v, l.margin.side) } }))} dir="ltr" />
          <SelectField label={S.metaSide} value={layout.meta.side} onChange={(v) => L((l) => ({ ...l, meta: { ...l.meta, side: v as 'left' | 'right' } }))} options={[{ value: 'left', label: C.sides.left }, { value: 'right', label: C.sides.right }]} />
          <TextField label={S.metaX} value={String(layout.meta.x)} onChange={(v) => L((l) => ({ ...l, meta: { ...l.meta, x: num(v, l.meta.x) } }))} dir="ltr" />
          <TextField label={S.metaY} value={String(layout.meta.y)} onChange={(v) => L((l) => ({ ...l, meta: { ...l.meta, y: num(v, l.meta.y) } }))} dir="ltr" />
          <SelectField label={C.tb.font} value={layout.font} onChange={(v) => L((l) => ({ ...l, font: v as LetterLayout['font'] }))} options={[{ value: 'vazirmatn', label: C.tb.fonts.vazirmatn }, { value: 'naskh', label: C.tb.fonts.naskh }]} />
          <TextField label={C.tb.size} value={String(layout.size)} onChange={(v) => L((l) => ({ ...l, size: num(v, l.size) }))} dir="ltr" />
          <TextField label={C.tb.lineHeight} value={String(layout.lineHeight)} onChange={(v) => L((l) => ({ ...l, lineHeight: num(v, l.lineHeight) }))} dir="ltr" />
        </div>
        <p className="mt-2 text-2xs text-fg-2">{S.mmHint}</p>
      </Panel>
      <Panel title={S.mail}>
        <div className="grid gap-3 sm:grid-cols-2">
          <TextField label={S.fromName} value={fromName} onChange={setFromName} optional />
          <TextField label={S.replyTo} value={replyTo} onChange={setReplyTo} dir="ltr" optional hint={S.replyToHint} />
          <TextField label={S.replyDays} value={replyDays} onChange={setReplyDays} inputMode="numeric" dir="ltr" />
          <label className="flex items-center gap-2 self-end pb-2 text-sm"><input type="checkbox" checked={workingDays} onChange={(e) => setWorkingDays(e.target.checked)} className="size-4" />{S.workingDays}</label>
        </div>
      </Panel>
      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="secondary" size="lg" onClick={() => void showPreview()} data-lh-preview><Eye className="size-4" />{S.preview}</Button>
        <Button size="lg" onClick={() => void save()} data-save-settings><Save className="size-4" />{t.common.save}</Button>
      </div>
      <Stamps s={s} />
      <Signatories s={s} />
      <Numbering s={s} />
      {preview && <FormDialog open wide onOpenChange={(o) => { if (!o) setPreview(null); }} title={S.preview} submitLabel={t.common.close} onSubmit={async () => setPreview(null)}>
        <PdfPages blob={preview === 'loading' ? null : preview} label={S.preview} width={620} />
      </FormDialog>}
    </div>
  );
}

function Picture({ le, kind, owner, fileId }: { le: string; kind: 'stamp' | 'signatory'; owner: string; fileId: string | null }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!fileId) return;
    let dead = false;
    fetchBytes(`/correspondence/settings/${le}/files/${kind}/${owner}/${fileId}`).then((b) => new Promise<string>((ok) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.readAsDataURL(b); })).then((u) => { if (!dead) setUrl(u); }, () => undefined);
    return () => { dead = true; };
  }, [le, kind, owner, fileId]);
  return <span className="grid size-14 shrink-0 place-items-center overflow-hidden rounded-lg bg-white ring-1 ring-line">{url ? <img src={url} alt="" className="max-h-full max-w-full object-contain" /> : <ImageIcon className="size-5 text-neutral-300" />}</span>;
}

function Stamps({ s }: { s: Settings }) {
  const { t } = useT();
  const C = t.cor; const S = C.settings;
  const toast = useToast();
  const [edit, setEdit] = useState<{ id?: string; name: string; active: boolean; fileId?: string | null } | null>(null);
  return (
    <Panel title={S.stamps} icon={<Stamp className="size-4" />} actions={<Button size="sm" variant="secondary" onClick={() => setEdit({ name: '', active: true })} data-add-stamp><Plus className="size-4" />{S.addStamp}</Button>}>
      {s.stamps.length === 0 ? <p className="text-sm text-fg-2">{S.noStamps}</p> : <ul className="flex flex-col gap-2" data-stamps>{s.stamps.map((x) => (
        <li key={x.id} className="flex items-center gap-3"><Picture le={s.legalEntityId} kind="stamp" owner={x.id} fileId={x.fileId} /><span className="flex-1">{x.name}</span>{!x.active && <Badge tone="neutral">{S.inactive}</Badge>}
          <Button size="sm" variant="ghost" onClick={() => setEdit({ id: x.id, name: x.name, active: x.active })}>{t.common.edit}</Button></li>))}</ul>}
      {edit && <PictureDialog title={edit.id ? t.common.edit : S.addStamp} help={S.stampHelp} name={edit.name} active={edit.active} onClose={() => setEdit(null)}
        onSave={async (name, active, fileId) => { const b = { legalEntityId: s.legalEntityId, name, active, ...(fileId !== undefined ? { fileId } : {}) }; if (edit.id) await api('PUT', `/correspondence/stamps/${edit.id}`, { body: b }); else await api('POST', '/correspondence/stamps', { body: b }); invalidate('correspondence'); toast(t.common.saved); }} />}
    </Panel>
  );
}
function PictureDialog({ title, help, name: n0, active: a0, onClose, onSave, nameLabel }: { title: string; help: string; name: string; active: boolean; onClose: () => void; onSave: (name: string, active: boolean, fileId: string | undefined) => Promise<void>; nameLabel?: string }) {
  const { t } = useT();
  const C = t.cor; const S = C.settings;
  const [name, setName] = useState(n0); const [active, setActive] = useState(a0); const [fileId, setFileId] = useState<string | undefined>(undefined); const [busy, setBusy] = useState(false); const [fname, setFname] = useState('');
  return (
    <FormDialog open onOpenChange={(o) => { if (!o) onClose(); }} title={title} description={help} submitLabel={t.common.save} canSubmit={!!name.trim() && !busy} onSubmit={async () => { await onSave(name.trim(), active, fileId); onClose(); }}>
      <TextField label={nameLabel ?? t.common.name} value={name} onChange={setName} />
      <label className="inline-flex h-10 cursor-pointer items-center gap-2 self-start rounded-lg bg-surface-2 px-3 text-sm hover:bg-surface-3"><ImageIcon className="size-4" />{fname || S.choosePicture}
        <input type="file" accept=".png,.jpg,.jpeg" className="sr-only" data-picture-input onChange={async (e) => { const f = e.target.files?.[0]; e.target.value = ''; if (!f) return; setBusy(true); try { const small = await shrinkPicture(f, 'mark'); const m = await uploadFile(small); setFileId(m.id); setFname(m.name); } finally { setBusy(false); } }} /></label>
      <p className="text-2xs text-fg-2">{S.pngHint}</p>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} className="size-4" />{S.active}</label>
    </FormDialog>
  );
}

function Signatories({ s }: { s: Settings }) {
  const { t, fmt } = useT();
  const C = t.cor; const S = C.settings;
  const toast = useToast();
  const people = usePeopleList();
  const [edit, setEdit] = useState<Partial<Settings['signatories'][number]> | null>(null);
  return (
    <Panel title={S.signatories} icon={<UserCheck className="size-4" />} actions={<Button size="sm" variant="secondary" onClick={() => setEdit({ active: true, mayBind: false })} data-add-signatory><Plus className="size-4" />{S.addSignatory}</Button>}>
      <p className="mb-2 text-2xs text-fg-2">{S.signatoryHelp}</p>
      {s.signatories.length === 0 ? <p className="text-sm text-fg-2">{S.noSignatories}</p> : <ul className="flex flex-col gap-2" data-signatories>{s.signatories.map((x) => (
        <li key={x.id} className="flex flex-wrap items-center gap-3" data-signatory={x.validNow ? 'valid' : 'invalid'}><Picture le={s.legalEntityId} kind="signatory" owner={x.id} fileId={x.fileId} />
          <span className="min-w-0 flex-1"><span className="block font-medium">{x.name}</span><span className="block text-2xs text-fg-2">{x.title}{x.validTo ? ` · ${S.until} ${fmt.date(x.validTo)}` : ''}</span></span>
          {x.mayBind && <Badge tone="accent">{S.mayBind}</Badge>}<Badge tone={x.validNow ? 'success' : 'danger'}>{x.validNow ? S.valid : S.invalid}</Badge>
          <Button size="sm" variant="ghost" onClick={() => setEdit(x)}>{t.common.edit}</Button></li>))}</ul>}
      {edit && <SignatoryDialog s={s} x={edit} people={people.data?.items ?? []} onClose={() => setEdit(null)} onSaved={() => { invalidate('correspondence'); toast(t.common.saved); }} />}
    </Panel>
  );
}
function SignatoryDialog({ s, x, people, onClose, onSaved }: { s: Settings; x: Partial<Settings['signatories'][number]>; people: { userId: string; displayName: string | null }[]; onClose: () => void; onSaved: () => void }) {
  const { t } = useT();
  const C = t.cor; const S = C.settings;
  const [userId, setUser] = useState(x.userId ?? ''); const [title, setTitle] = useState(x.title ?? ''); const [mayBind, setMayBind] = useState(!!x.mayBind);
  const [from, setFrom] = useState(x.validFrom ?? ''); const [to, setTo] = useState(x.validTo ?? ''); const [stampId, setStampId] = useState(x.stampId ?? ''); const [active, setActive] = useState(x.active ?? true);
  const [fileId, setFileId] = useState<string | undefined>(undefined); const [fname, setFname] = useState(''); const [busy, setBusy] = useState(false);
  return (
    <FormDialog open onOpenChange={(o) => { if (!o) onClose(); }} title={x.id ? t.common.edit : S.addSignatory} description={S.signatoryHelp} submitLabel={t.common.save} canSubmit={!!userId && !busy}
      onSubmit={async () => {
        const b = { legalEntityId: s.legalEntityId, userId, title: title.trim() || null, mayBind, validFrom: from || null, validTo: to || null, stampId: stampId || null, active, ...(fileId !== undefined ? { fileId } : {}) };
        if (x.id) await api('PUT', `/correspondence/signatories/${x.id}`, { body: b }); else await api('POST', '/correspondence/signatories', { body: b });
        onSaved(); onClose();
      }}>
      {x.id ? <p className="text-sm font-medium">{x.name}</p> : <SelectField label={S.person} value={userId} onChange={setUser} options={[{ value: '', label: '—' }, ...people.map((p) => ({ value: p.userId, label: p.displayName ?? p.userId.slice(0, 8) }))]} />}
      <TextField label={S.position} value={title} onChange={setTitle} optional />
      <div className="grid grid-cols-2 gap-2"><TextField label={S.validFrom} value={from} onChange={setFrom} type="date" optional /><TextField label={S.validTo} value={to} onChange={setTo} type="date" optional /></div>
      <SelectField label={S.stamp} value={stampId} onChange={setStampId} options={[{ value: '', label: '—' }, ...s.stamps.filter((st) => st.active).map((st) => ({ value: st.id, label: st.name }))]} />
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={mayBind} onChange={(e) => setMayBind(e.target.checked)} className="size-4" />{S.mayBindLong}</label>
      <label className="inline-flex h-10 cursor-pointer items-center gap-2 self-start rounded-lg bg-surface-2 px-3 text-sm hover:bg-surface-3"><ImageIcon className="size-4" />{fname || S.signaturePicture}
        <input type="file" accept=".png,.jpg,.jpeg" className="sr-only" data-signature-input onChange={async (e) => { const f = e.target.files?.[0]; e.target.value = ''; if (!f) return; setBusy(true); try { const m = await uploadFile(await shrinkPicture(f, 'mark')); setFileId(m.id); setFname(m.name); } finally { setBusy(false); } }} /></label>
      <p className="text-2xs text-fg-2">{S.pngHint}</p>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} className="size-4" />{S.active}</label>
    </FormDialog>
  );
}

function Numbering({ s }: { s: Settings }) {
  const { t } = useT();
  const C = t.cor; const S = C.settings;
  const toast = useToast();
  const rows = (['out', 'in', 'internal'] as const).map((d) => s.series.find((x) => x.direction === d && x.place === 'company')!).filter(Boolean);
  return (
    <Panel title={S.numbering} icon={<Hash className="size-4" />}>
      <p className="mb-3 text-2xs text-fg-2">{S.numberingHelp}</p>
      <div className="flex flex-col gap-3" data-numbering>{rows.map((r) => <SeriesRow key={r.direction} s={s} r={r} onSaved={() => { invalidate('correspondence'); toast(t.common.saved); }} />)}</div>
      {s.series.some((x) => x.place === 'project') && <p className="mt-3 text-2xs text-fg-2">{fill(S.projectSeries, { n: String(s.series.filter((x) => x.place === 'project').length) })}</p>}
    </Panel>
  );
}
function SeriesRow({ s, r, onSaved }: { s: Settings; r: Settings['series'][number]; onSaved: () => void }) {
  const { t, lang } = useT();
  const C = t.cor; const S = C.settings;
  const toast = useToast();
  const [pattern, setPattern] = useState(r.pattern); const [reset, setReset] = useState(r.reset);
  const issues = patternIssues(pattern, reset);
  const year = s.country === 'IR' ? 1405 : 2026;
  const sample = patternSample(pattern, 42, year, 9, { PRJ: 'P1', DIR: { out: 'OUT', in: 'IN', internal: 'INT' }[r.direction] });
  return (
    <div className="grid items-end gap-2 rounded-xl border border-line p-3 sm:grid-cols-[8rem_minmax(0,1fr)_10rem_auto]" data-series={r.direction}>
      <span className="text-sm font-medium">{C.dirs[r.direction]}</span>
      <TextField label={S.pattern} value={pattern} onChange={setPattern} dir="ltr" error={issues.length ? (S.issues as Record<string, string>)[issues[0]!] : undefined} hint={<span>{S.sample} <code dir="ltr" data-sample>{sample}</code></span>} />
      <SelectField label={S.reset} value={reset} onChange={(v) => setReset(v as typeof reset)} options={(['year', 'never', 'month'] as const).map((k) => ({ value: k, label: S.resets[k] }))} />
      <div className="flex gap-1">
        <Button size="sm" variant="ghost" onClick={() => { const d = defaultSeries('company'); setPattern(d.pattern); setReset(d.reset); }}>{S.standard}</Button>
        <Button size="sm" disabled={issues.length > 0 || (pattern === r.pattern && reset === r.reset && r.custom)} onClick={async () => { try { await api('PUT', '/correspondence/numbering', { body: { legalEntityId: s.legalEntityId, direction: r.direction, pattern, reset } }); onSaved(); } catch (e) { const m = errorText(t, e); if (m) toast(m, 'danger'); } }} data-save-series={r.direction}>{t.common.save}</Button>
      </div>
      <p className={cn('text-2xs text-fg-2 sm:col-span-4')}>{S.tokens} <code dir="ltr">{'{PRJ} {DIR} {YYYY} {YY} {MM} {SEQ:4}'}</code>{lang === 'fa' ? ' · ' : ' · '}{r.custom ? S.custom : S.default}</p>
    </div>
  );
}
