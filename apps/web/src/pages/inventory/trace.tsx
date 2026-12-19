/* AUD-RD #20 (MAT-1, docs/research/rnd/WORK-FRONTS-WF4.md §16): material traceability on the inventory pages. A piece of an
   item kept by heat shows its heat (maker + heat number), the certificates that cover it, where it was cut from and what
   was cut from it, and its quality state apart from its physical state; QA releases, holds or rejects it, a second person
   verifies a mark carried over by a cut. A cut keeps every millimetre (the balance is shown live; the server decides).
   Certificates of a legal entity with the heats they cover; revoking one shows first what it touches, then holds it. */
import { useMemo, useState } from 'react';
import { Ban, CheckCircle2, FileBadge2, Scissors, ShieldAlert, ShieldCheck, ShieldX } from 'lucide-react';
import { Badge, Button, EmptyState, Panel, type Tone } from '@pax/ui';
import { API_BASE, api } from '@/lib/api';
import { ACCEPT, uploadFile } from '@/lib/files';
import { PrintDocument, PrintSection, PrintSignatures } from '@/lib/print';
import { invalidate, useResource } from '@/lib/data';
import { fill, useT } from '@/lib/i18n';
import { navigate } from '@/lib/router';
import { FormDialog, TextField, errorText, useToast } from '@/lib/ui';

export type QualityState = 'pending' | 'released' | 'hold' | 'rejected';
export const QUALITY_TONE: Record<QualityState, Tone> = { pending: 'warning', released: 'success', hold: 'danger', rejected: 'neutral' };
export interface TraceFields { quality: QualityState; heat: { maker: string | null; heatNo: string; certificates: number } | null; heatId: string | null; parentId: string | null; mark: string | null; markVerified: boolean | null }
export interface TraceDetail {
  unit: TraceFields & { id: string; serial: string; left: number; status: string };
  item: { unit: string; heatTraced?: boolean };
  parent: { id: string; serial: string } | null;
  children: { id: string; serial: string; nominal: number; left: number; status: string; quality: QualityState; markVerified: boolean | null }[];
  quality: { from: string | null; to: string; cause: string; reason: string | null; at: string; by: string | null }[];
  certificates: { id: string; issuer: string; number: string; revision: string; type: string | null; state: string; revokedReason: string | null }[];
  can: { cut: boolean; quality: boolean };
}

const MM: Record<string, number> = { mm: 1, cm: 10, m: 1000 };
const toMm = (qty: number, unit: string): number | null => { const f = MM[unit.trim().toLowerCase()]; if (!f) return null; const v = qty * f; return Math.abs(v - Math.round(v)) < 1e-6 ? Math.round(v) : null; };
const digits = (v: string) => v.replace(/[,٬\s]/g, '').replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)));
const intOf = (v: string) => (/^\d{1,9}$/.test(digits(v)) ? Number(digits(v)) : NaN);
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

export function QualityBadge({ q }: { q: QualityState }) {
  const { t } = useT();
  return <span data-quality={q}><Badge tone={QUALITY_TONE[q]}>{t.inv.tr.states[q]}</Badge></span>;
}

/* the release checklist a person sees before releasing: the same facts the server checks */
function blockers(d: TraceDetail): string[] {
  const out: string[] = [];
  if (d.unit.quality === 'rejected') out.push('rejected');
  if (!d.unit.heat) out.push('heat-unknown');
  else if (!d.unit.heat.maker) out.push('maker-unknown');
  if (d.unit.heat && d.unit.heat.certificates <= 0) out.push('certificate-missing');
  if (d.unit.markVerified === false) out.push('mark-unverified');
  return out;
}

/* the traceability of one piece: heat, certificates, lineage, quality and the actions on it */
export function UnitTrace({ d }: { d: TraceDetail }) {
  const { t, fmt } = useT();
  const T = t.inv.tr;
  const toast = useToast();
  const [cut, setCut] = useState(false);
  const [decide, setDecide] = useState<QualityState | null>(null);
  const traced = !!d.item.heatTraced || !!d.unit.heatId;
  const block = blockers(d);
  const leftMm = toMm(d.unit.left, d.item.unit);
  const verify = async () => { try { await api('POST', `/inventory/units/${d.unit.id}/mark-verified`); invalidate('inventory'); toast(T.markVerifiedDone); } catch (e) { toast(errorText(t, e), 'danger'); } };
  return (
    <>
      <div className="mt-4 grid gap-4 lg:grid-cols-2" data-unit-trace>
        {traced && (
          <Panel title={T.title} actions={<QualityBadge q={d.unit.quality} />}>
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
              <dt className="text-fg-2">{T.heat}</dt><dd data-heat>{d.unit.heat ? <bdi dir="ltr">{d.unit.heat.heatNo}</bdi> : <span className="text-danger">{T.heatUnknown}</span>}</dd>
              <dt className="text-fg-2">{T.maker}</dt><dd>{d.unit.heat?.maker ?? <span className="text-danger">{T.makerUnknown}</span>}</dd>
              <dt className="text-fg-2">{T.mark}</dt><dd><bdi dir="ltr">{d.unit.mark ?? '—'}</bdi>{d.unit.markVerified === false && <span className="ms-2 text-warning" data-mark-unverified>{T.markUnverified}</span>}{d.unit.markVerified === true && <span className="ms-2 text-success">{T.markVerified}</span>}</dd>
              {d.parent && (<><dt className="text-fg-2">{T.cutFrom}</dt><dd><a className="hover:underline" href={`#/inventory/u/${d.parent.id}`} data-parent><bdi dir="ltr">{d.parent.serial}</bdi></a></dd></>)}
            </dl>
            {d.unit.quality !== 'released' && d.unit.quality !== 'rejected' && block.length > 0 && (
              <ul className="mt-3 grid gap-1 text-xs" data-release-blockers>{block.map((b) => <li key={b} className="flex items-center gap-1.5 text-warning" data-blocker={b}><ShieldAlert className="size-3.5" />{(T.blockers as Record<string, string>)[b] ?? b}</li>)}</ul>
            )}
            {(d.can.quality || d.can.cut) && (
              <div className="mt-3 flex flex-wrap gap-2">
                {d.can.quality && d.unit.quality !== 'released' && d.unit.quality !== 'rejected' && <Button size="sm" disabled={block.length > 0} onClick={() => setDecide('released')} data-release-piece><ShieldCheck className="size-3.5" />{T.release}</Button>}
                {d.can.quality && d.unit.quality !== 'hold' && d.unit.quality !== 'rejected' && <Button size="sm" variant="secondary" onClick={() => setDecide('hold')} data-hold-piece><ShieldAlert className="size-3.5" />{T.hold}</Button>}
                {d.can.quality && d.unit.quality !== 'rejected' && <Button size="sm" variant="ghost" onClick={() => setDecide('rejected')} data-reject-piece><ShieldX className="size-3.5" />{T.reject}</Button>}
                {d.can.quality && d.unit.markVerified === false && <Button size="sm" variant="ghost" onClick={verify} data-verify-mark><CheckCircle2 className="size-3.5" />{T.verifyMark}</Button>}
                {d.can.cut && d.unit.status === 'active' && leftMm !== null && d.unit.quality !== 'rejected' && <Button size="sm" variant="ghost" onClick={() => setCut(true)} data-cut-piece><Scissors className="size-3.5" />{T.cut}</Button>}
              </div>
            )}
          </Panel>
        )}
        {traced && (
          <Panel flush title={T.certificates}>
            {d.certificates.length === 0 ? <EmptyState icon={<FileBadge2 className="size-5" />} title={T.noCertificate} /> : (
              <ul className="divide-y divide-line text-sm" data-unit-certificates>{d.certificates.map((c) => (
                <li key={c.id} className="flex items-center justify-between gap-2 px-4 py-2" data-unit-certificate={c.number}>
                  <span><bdi dir="ltr">{c.number}</bdi> · {T.rev} <bdi dir="ltr">{c.revision}</bdi> · {c.issuer}{c.type ? ` · ${c.type}` : ''}</span>
                  <Badge tone={c.state === 'active' ? 'success' : 'danger'}>{(T.certStates as Record<string, string>)[c.state] ?? c.state}</Badge>
                </li>))}</ul>)}
          </Panel>
        )}
        {(d.children.length > 0 || (traced && d.unit.status === 'cut')) && (
          <Panel flush title={T.children}>
            <ul className="divide-y divide-line text-sm" data-unit-children>{d.children.map((c) => (
              <li key={c.id} className="flex cursor-pointer items-center justify-between gap-2 px-4 py-2 hover:bg-surface-2" onClick={() => navigate(`/inventory/u/${c.id}`)} data-child={c.serial}>
                <a className="hover:underline" href={`#/inventory/u/${c.id}`} onClick={(z) => z.stopPropagation()}><bdi dir="ltr">{c.serial}</bdi></a>
                <span className="flex items-center gap-2"><span className="num">{fmt.qty(c.nominal)} {d.item.unit}</span>{traced && <QualityBadge q={c.quality} />}</span>
              </li>))}</ul>
          </Panel>
        )}
        {traced && d.quality.length > 0 && (
          <Panel flush title={T.history}>
            <ul className="divide-y divide-line text-sm" data-quality-history>{d.quality.map((q, i) => (
              <li key={i} className="px-4 py-2">
                <span className="flex items-center justify-between gap-2"><span>{(T.causes as Record<string, string>)[q.cause] ?? q.cause}</span><span className="text-2xs text-fg-2">{fmt.date(q.at.slice(0, 10))}</span></span>
                <span className="block text-xs text-fg-2">{q.from ? `${(T.states as Record<string, string>)[q.from] ?? q.from} → ` : ''}{(T.states as Record<string, string>)[q.to] ?? q.to}{q.reason ? ` · ${q.reason}` : ''}</span>
              </li>))}</ul>
          </Panel>
        )}
      </div>
      {cut && leftMm !== null && <CutDialog unitId={d.unit.id} serial={d.unit.serial} leftMm={leftMm} unit={d.item.unit} traced={traced} onClose={() => setCut(false)} />}
      {decide && <QualityDialog unitId={d.unit.id} to={decide} onClose={() => setDecide(null)} />}
    </>
  );
}

function QualityDialog({ unitId, to, onClose }: { unitId: string; to: QualityState; onClose: () => void }) {
  const { t } = useT();
  const T = t.inv.tr;
  const toast = useToast();
  const [reason, setReason] = useState('');
  const needs = to !== 'released';
  return (
    <FormDialog open onOpenChange={(o) => { if (!o) onClose(); }} title={(T.decideTitle as Record<string, string>)[to] ?? to} submitLabel={(T.decideVerb as Record<string, string>)[to] ?? to} canSubmit={!needs || reason.trim().length >= 3}
      onSubmit={async () => { await api('POST', `/inventory/units/${unitId}/quality`, { body: { to, reason: reason.trim() || null } }); invalidate('inventory'); toast(T.decided); }}>
      <p className="text-sm text-fg-2">{(T.decideHelp as Record<string, string>)[to]}</p>
      <TextField label={T.reason} value={reason} onChange={setReason} maxLength={500} optional={!needs} />
    </FormDialog>
  );
}

interface Piece { serial: string; mm: string; verified: boolean }
/* a cut: the pieces, the remnant, the kerf and the scrap in whole mm, adding up exactly to what is left */
function CutDialog({ unitId, serial, leftMm, unit, traced, onClose }: { unitId: string; serial: string; leftMm: number; unit: string; traced: boolean; onClose: () => void }) {
  const { t, fmt } = useT();
  const T = t.inv.tr;
  const toast = useToast();
  const [pieces, setPieces] = useState<Piece[]>([{ serial: `${serial}-A`, mm: '', verified: !traced }]);
  const [rem, setRem] = useState<Piece>({ serial: `${serial}-R`, mm: '', verified: !traced });
  const [kerf, setKerf] = useState('0'); const [scrap, setScrap] = useState('0'); const [on, setOn] = useState(today());
  const nums = [...pieces.map((p) => intOf(p.mm)), rem.mm.trim() ? intOf(rem.mm) : 0, intOf(kerf), intOf(scrap)];
  const total = nums.reduce((s, x) => s + (Number.isNaN(x) ? 0 : x), 0);
  const valid = nums.every((x) => !Number.isNaN(x)) && pieces.every((p) => p.serial.trim() && intOf(p.mm) > 0) && (!rem.mm.trim() || !!rem.serial.trim());
  const diff = total - leftMm;
  const upd = (i: number, patch: Partial<Piece>) => setPieces((ps) => ps.map((p, j) => (j === i ? { ...p, ...patch } : p)));
  return (
    <FormDialog wide open onOpenChange={(o) => { if (!o) onClose(); }} title={fill(T.cutTitle, { s: serial })} submitLabel={T.cut} canSubmit={valid && diff === 0}
      onSubmit={async () => {
        const res = await api<{ scrapDocumentId: string | null }>('POST', `/inventory/units/${unitId}/cut`, { body: { children: pieces.map((p) => ({ serial: p.serial.trim(), mm: intOf(p.mm), markVerified: p.verified })), remnant: rem.mm.trim() ? { serial: rem.serial.trim(), mm: intOf(rem.mm), markVerified: rem.verified } : null, kerfMm: intOf(kerf), scrapMm: intOf(scrap), cutOn: on } });
        invalidate('inventory'); toast(res.scrapDocumentId ? T.cutDoneScrap : T.cutDone);
      }}>
      <p className="text-sm text-fg-2">{fill(T.cutHelp, { mm: fmt.num(leftMm), u: unit })}</p>
      {pieces.map((p, i) => (
        <div key={i} className="grid grid-cols-[1fr_7rem_auto] items-end gap-2" data-cut-child={i + 1}>
          <TextField label={`${T.piece} ${i + 1}`} value={p.serial} onChange={(v) => upd(i, { serial: v })} dir="ltr" maxLength={60} />
          <TextField label={T.mm} value={p.mm} onChange={(v) => upd(i, { mm: v })} inputMode="numeric" dir="ltr" />
          {traced && <label className="flex items-center gap-1.5 pb-2 text-xs"><input type="checkbox" checked={p.verified} onChange={(e) => upd(i, { verified: e.target.checked })} data-cut-marked />{T.markTransferred}</label>}
        </div>))}
      <div><Button size="sm" variant="ghost" type="button" onClick={() => setPieces((ps) => [...ps, { serial: `${serial}-${String.fromCharCode(65 + ps.length)}`, mm: '', verified: !traced }])} data-cut-add>{T.addPiece}</Button></div>
      <div className="grid grid-cols-[1fr_7rem_auto] items-end gap-2" data-cut-remnant>
        <TextField label={T.remnant} value={rem.serial} onChange={(v) => setRem({ ...rem, serial: v })} dir="ltr" maxLength={60} optional />
        <TextField label={T.mm} value={rem.mm} onChange={(v) => setRem({ ...rem, mm: v })} inputMode="numeric" dir="ltr" optional />
        {traced && <label className="flex items-center gap-1.5 pb-2 text-xs"><input type="checkbox" checked={rem.verified} onChange={(e) => setRem({ ...rem, verified: e.target.checked })} />{T.markTransferred}</label>}
      </div>
      <div className="grid grid-cols-3 gap-2">
        <TextField label={T.kerf} value={kerf} onChange={setKerf} inputMode="numeric" dir="ltr" />
        <TextField label={T.scrap} value={scrap} onChange={setScrap} inputMode="numeric" dir="ltr" />
        <TextField label={T.cutOn} value={on} onChange={setOn} type="date" dir="ltr" />
      </div>
      <p className={`text-sm font-medium ${diff === 0 && valid ? 'text-success' : 'text-danger'}`} data-cut-balance={diff}>
        {fill(T.balance, { t: fmt.num(total), l: fmt.num(leftMm) })}{diff !== 0 ? ` · ${fill(T.balanceOff, { d: `${diff > 0 ? '+' : ''}${fmt.num(diff)}` })}` : ''}
      </p>
      {traced && <p className="text-2xs text-fg-2">{T.markHelp}</p>}
      {(intOf(kerf) > 0 || intOf(scrap) > 0) && <p className="text-2xs text-fg-2">{T.lossHelp}</p>}
    </FormDialog>
  );
}

/* ---------------------------------------------------------------- the certificates of a legal entity */
interface Cert { id: string; issuer: string; number: string; revision: string; type: string | null; issuedOn: string | null; sha256: string | null; state: string; revokedReason: string | null; heats: { id: string; maker: string | null; heatNo: string; grade: string | null }[]; files?: { id: string; name: string; size: number }[] }
interface Impact { certificate: { number: string; revision: string; state: string }; heats: { id: string; maker: string | null; heatNo: string; others: number }[]; units: { id: string; serial: string; item: string; status: string; quality: QualityState; left: number }[]; held?: string[] }

export function CertificatesPanel({ legalEntityId }: { legalEntityId: string }) {
  const { t } = useT();
  const T = t.inv.tr;
  const r = useResource((signal) => api<{ items: Cert[]; can: { save: boolean; revoke: boolean } }>('GET', `/inventory/certificates?legalEntityId=${legalEntityId}`, { signal }), [legalEntityId], ['inventory']);
  const [add, setAdd] = useState(false);
  const [revoke, setRevoke] = useState<Cert | null>(null);
  if (!r.data) return null;
  if (!r.data.items.length && !r.data.can.save) return null;
  return (
    <Panel flush title={T.certificatesOf} className="mt-4" actions={r.data.can.save ? <Button size="sm" variant="ghost" onClick={() => setAdd(true)} data-new-certificate><FileBadge2 className="size-3.5" />{T.newCertificate}</Button> : undefined}>
      {r.data.items.length === 0 ? <EmptyState icon={<FileBadge2 className="size-5" />} title={T.noCertificates} hint={T.noCertificatesHelp} /> : (
        <div className="overflow-x-auto"><table className="w-full min-w-[36rem] text-sm" data-certificates>
          <thead className="text-2xs text-fg-2"><tr className="[&>th]:px-3 [&>th]:py-2 [&>th]:text-start [&>th]:font-medium"><th>{T.number}</th><th>{T.issuer}</th><th>{T.heats}</th><th>{T.state}</th><th /></tr></thead>
          <tbody>{r.data.items.map((c) => (
            <tr key={c.id} className="border-t border-line [&>td]:px-3 [&>td]:py-2" data-certificate={c.number}>
              <td className="num whitespace-nowrap font-medium" dir="ltr">{c.number} <span className="text-2xs text-fg-2">rev {c.revision}</span>
                {(c.files ?? []).map((f) => <a key={f.id} className="block text-2xs font-normal text-accent hover:underline" href={`${API_BASE}/inventory/certificates/${c.id}/files/${f.id}`} data-cert-file={f.name}>{f.name}</a>)}</td>
              <td>{c.issuer}{c.type ? <span className="block text-2xs text-fg-2">{c.type}</span> : null}</td>
              <td className="text-xs">{c.heats.map((h) => <span key={h.id} className="me-2 inline-block"><bdi dir="ltr">{h.heatNo}</bdi>{h.maker ? <span className="text-fg-2"> · {h.maker}</span> : <span className="text-danger"> · ?</span>}</span>)}</td>
              <td><Badge tone={c.state === 'active' ? 'success' : 'danger'}>{(T.certStates as Record<string, string>)[c.state] ?? c.state}</Badge>{c.revokedReason ? <span className="block text-2xs text-fg-2">{c.revokedReason}</span> : null}</td>
              <td className="text-end">{r.data!.can.revoke && c.state === 'active' && <Button size="sm" variant="ghost" onClick={() => setRevoke(c)} data-revoke-certificate><Ban className="size-3.5" />{T.revoke}</Button>}</td>
            </tr>))}</tbody>
        </table></div>
      )}
      {add && <CertificateDialog legalEntityId={legalEntityId} onClose={() => setAdd(false)} />}
      {revoke && <RevokeDialog cert={revoke} onClose={() => setRevoke(null)} />}
    </Panel>
  );
}

/* a certificate with the heats it covers, one per line: maker; heat number; grade (a line without a maker stays in quarantine) */
function CertificateDialog({ legalEntityId, onClose }: { legalEntityId: string; onClose: () => void }) {
  const { t } = useT();
  const T = t.inv.tr;
  const toast = useToast();
  const [issuer, setIssuer] = useState(''); const [number, setNumber] = useState(''); const [rev, setRev] = useState('0'); const [type, setType] = useState(''); const [issued, setIssued] = useState(''); const [text, setText] = useState('');
  const [file, setFile] = useState<{ id: string; name: string } | null>(null); const [busy, setBusy] = useState(false);
  const heats = useMemo(() => text.split('\n').map((l) => l.split(/[;\t]/).map((x) => x.trim())).filter((p) => p.some(Boolean)).map(([maker, heatNo, grade]) => ({ maker: maker || null, heatNo: heatNo ?? '', grade: grade || null })), [text]);
  const ok = !!issuer.trim() && !!number.trim() && heats.length > 0 && heats.every((h) => h.heatNo) && !busy;
  return (
    <FormDialog wide open onOpenChange={(o) => { if (!o) onClose(); }} title={T.newCertificate} submitLabel={T.save} canSubmit={ok}
      onSubmit={async () => {
        const res = await api<{ created: boolean; linked: number }>('POST', '/inventory/certificates', { body: { legalEntityId, issuer: issuer.trim(), number: number.trim(), revision: rev.trim() || null, type: type.trim() || null, issuedOn: issued || null, fileId: file?.id ?? null, heats } });
        invalidate('inventory'); toast(fill(res.created ? T.certSaved : T.certLinked, { n: res.linked }));
      }}>
      <div className="grid grid-cols-2 gap-2">
        <TextField label={T.issuer} value={issuer} onChange={setIssuer} maxLength={120} />
        <TextField label={T.number} value={number} onChange={setNumber} dir="ltr" maxLength={80} />
        <TextField label={T.rev} value={rev} onChange={setRev} dir="ltr" maxLength={20} />
        <TextField label={T.type} value={type} onChange={setType} maxLength={40} optional hint={T.typeHint} />
        <TextField label={T.issuedOn} value={issued} onChange={setIssued} type="date" dir="ltr" optional />
      </div>
      <label className="grid gap-1 text-sm font-medium">{T.heatsCovered}
        <textarea className="min-h-24 w-full rounded-lg border border-line-input bg-surface p-2 font-mono text-xs" dir="ltr" value={text} onChange={(e) => setText(e.target.value)} placeholder="Acme Steel; H-123; P265GH" data-cert-heats />
        <span className="text-2xs font-normal text-fg-2">{fill(T.heatsHelp, { n: heats.length })}</span>
      </label>
      {/* the certificate's file: the documents service keeps its fingerprint (SHA-256) and checks it at every read */}
      <label className="grid gap-1 text-sm font-medium">{T.certFile}
        <input type="file" accept={ACCEPT} className="text-xs" data-cert-file-input onChange={async (e) => {
          const f = e.target.files?.[0]; if (!f) return;
          setBusy(true);
          try { const m = await uploadFile(f); setFile({ id: m.id, name: m.name }); } catch (err) { toast(errorText(t, err), 'danger'); setFile(null); } finally { setBusy(false); }
        }} />
        <span className="text-2xs font-normal text-fg-2" data-cert-file-name={file?.name ?? ''}>{busy ? T.uploading : file ? file.name : T.certFileHelp}</span>
      </label>
    </FormDialog>
  );
}

/* revoking: what it touches first (the heats it alone covered, their pieces), then the reason; nothing is deleted */
function RevokeDialog({ cert, onClose }: { cert: Cert; onClose: () => void }) {
  const { t, fmt } = useT();
  const T = t.inv.tr;
  const toast = useToast();
  const imp = useResource((signal) => api<Impact>('GET', `/inventory/certificates/${cert.id}/impact`, { signal }), [cert.id], ['inventory']);
  const [reason, setReason] = useState('');
  const bare = imp.data?.heats.filter((h) => h.others === 0) ?? [];
  return (
    <FormDialog wide open onOpenChange={(o) => { if (!o) onClose(); }} title={fill(T.revokeTitle, { n: cert.number })} submitLabel={T.revoke} canSubmit={reason.trim().length >= 5 && !!imp.data}
      onSubmit={async () => {
        const res = await api<Impact>('POST', `/inventory/certificates/${cert.id}/revoke`, { body: { reason: reason.trim() } });
        invalidate('inventory'); toast(fill(T.revoked, { n: res.held?.length ?? 0 }));
      }}>
      <p className="text-sm text-fg-2">{T.revokeHelp}</p>
      {imp.data && (
        <div className="grid gap-2 text-sm" data-impact>
          <p data-impact-heats={bare.length}>{fill(T.impactHeats, { n: bare.length, m: imp.data.heats.length })}</p>
          {imp.data.units.length === 0 ? <p className="text-fg-2">{T.impactNone}</p> : (
            <ul className="max-h-48 divide-y divide-line overflow-y-auto rounded-lg border border-line" data-impact-units={imp.data.units.length}>{imp.data.units.map((u) => (
              <li key={u.id} className="flex items-center justify-between gap-2 px-3 py-1.5" data-impact-unit={u.serial}>
                <span><bdi dir="ltr">{u.serial}</bdi> · <bdi dir="ltr">{u.item}</bdi> · {(t.inv.unitStates as Record<string, string>)[u.status] ?? (T.physical as Record<string, string>)[u.status] ?? u.status} · <span className="num">{fmt.qty(u.left)}</span></span>
                <QualityBadge q={u.quality} />
              </li>))}</ul>)}
          {imp.data.units.some((u) => u.quality === 'released') && <p className="text-xs text-warning">{T.impactHold}</p>}
        </div>
      )}
      <TextField label={T.reason} value={reason} onChange={setReason} maxLength={500} />
    </FormDialog>
  );
}

/* the A4 cut card of a cut piece: the parent and its heat, the pieces with their lengths and marks, the millimetre ledger,
   and the boxes signed by hand (who cut, who witnessed the mark transfer, quality control) */
export interface CutInfo { parentMm: number; kerfMm: number; scrapMm: number; cutOn: string | null; note: string | null; remnantId: string | null }
export function CutCard({ d, cut, item, warehouse }: { d: TraceDetail; cut: CutInfo; item: { code: string; name: string; unit: string }; warehouse: string }) {
  const { t, fmt } = useT();
  const T = t.inv.tr;
  const kids = d.children.filter((c) => !c.serial.includes('/L-'));
  const toMmOf = (q: number) => toMm(q, item.unit) ?? q;
  return (
    <PrintDocument id="pax-cut-card" title={T.cutCard} subtitle={`${item.code} · ${item.name}`} reference={d.unit.serial}
      meta={[{ label: T.cutFrom, value: d.unit.serial, ltr: true }, { label: T.heat, value: d.unit.heat ? `${d.unit.heat.heatNo}` : '—', ltr: true }, { label: T.maker, value: d.unit.heat?.maker ?? '—' }, { label: T.cutOn, value: cut.cutOn ? fmt.date(cut.cutOn) : '—' }, { label: T.warehouse, value: warehouse }]}>
      <PrintSection title={T.pieces}>
        <table className="w-full border-collapse text-[11px]" data-cut-card-pieces>
          <thead><tr className="[&>th]:border [&>th]:border-black [&>th]:px-2 [&>th]:py-1 [&>th]:text-start"><th>{T.piece}</th><th>{T.mm}</th><th>{T.mark}</th><th>{T.markTransferred}</th><th>{T.quality}</th></tr></thead>
          <tbody>{kids.map((c) => (
            <tr key={c.id} className="[&>td]:border [&>td]:border-black [&>td]:px-2 [&>td]:py-1"><td dir="ltr">{c.serial}{c.id === cut.remnantId ? ` (${T.remnant})` : ''}</td><td dir="ltr">{fmt.num(toMmOf(c.nominal))}</td><td dir="ltr">{d.unit.mark ?? '—'}</td><td>{c.markVerified === false ? T.markUnverified : T.markVerified}</td><td>{T.states[c.quality]}</td></tr>))}</tbody>
        </table>
      </PrintSection>
      <PrintSection title={T.ledger}>
        <p className="text-[11px]" dir="ltr" data-cut-card-ledger>{`${fmt.num(cut.parentMm)} = ${kids.map((c) => fmt.num(toMmOf(c.nominal))).join(' + ')}${cut.kerfMm ? ` + ${fmt.num(cut.kerfMm)} (${T.kerf})` : ''}${cut.scrapMm ? ` + ${fmt.num(cut.scrapMm)} (${T.scrap})` : ''}`}</p>
        {cut.note && <p className="text-[11px]">{cut.note}</p>}
      </PrintSection>
      <PrintSignatures boxes={[{ key: 'cut', title: T.signCut, name: '', date: '' }, { key: 'mark', title: T.signMark, name: '', date: '' }, { key: 'qc', title: T.signQc, name: '', date: '' }]} />
    </PrintDocument>
  );
}
