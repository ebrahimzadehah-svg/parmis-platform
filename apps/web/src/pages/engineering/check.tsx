/* The check of a printed revision, E-2h (ADR-089): what a QR code on a drawing opens. Signed in, a colleague who sees the
   project's documents or holds a copy of this one learns, now, whether this revision is still the one to build from:
   current and usable, current but not for construction (and why), superseded (and by which), not issued or cancelled.
   Also the QR stamp of a revision, to print and put on the drawing. */
import { useState } from 'react';
import { AlertTriangle, CheckCircle2, QrCode as QrIcon, XCircle } from 'lucide-react';
import { Button, cn } from '@pax/ui';
import { api } from '@/lib/api';
import { useResource } from '@/lib/data';
import { fill, useT } from '@/lib/i18n';
import { QrCode, checkUrl } from '@/lib/qr';
import { RowLink } from '@/lib/row-link';
import { FormDialog } from '@/lib/ui';
import { PrintDocument } from '@/lib/print';
import { Shell } from '@/shell/shell';
import { Loaded, PageHeader } from '../common';
import { codeLabel, type CodeDef } from './engineering';

type Verdict = { kind: 'current'; usable: true } | { kind: 'current'; usable: false; reason: string } | { kind: 'superseded'; current: string | null } | { kind: 'not-issued' } | { kind: 'cancelled' };
interface Check {
  document: { id: string; number: string; title: string; discipline: string }; project: { code: string; name: string } | null;
  revision: { id: string; code: string; purpose: string | null; issuedOn: string | null; clientCode: string | null };
  verdict: Verdict; current: { id: string; code: string; issuedOn: string | null } | null; codes: CodeDef[]; checkedAt: string; canOpen: boolean;
}

export function CheckPage({ id }: { id: string }) {
  const { t, fmt, lang } = useT();
  const E = t.eng; const C = E.check;
  const r = useResource((signal) => api<Check>('GET', `/engineering/check/${id}`, { signal }), [id], ['engineering']);
  return (
    <Shell crumbs={[{ label: C.title }]}>
      <PageHeader title={C.title} sub={C.sub} />
      <Loaded r={r}>{(d) => {
        const v = d.verdict;
        const tone = v.kind === 'current' && v.usable ? 'ok' : v.kind === 'current' ? 'warn' : 'stop';
        const title = v.kind === 'current' ? (v.usable ? C.verdicts.usable : C.verdicts.notUsable) : C.verdicts[v.kind];
        const Icon = tone === 'ok' ? CheckCircle2 : tone === 'warn' ? AlertTriangle : XCircle;
        return (
          <div className="grid max-w-xl gap-4" data-check={tone} data-check-kind={v.kind}>
            <section className={cn('rounded-2xl border p-5', tone === 'ok' ? 'border-success/40 bg-success-soft' : tone === 'warn' ? 'border-warning/40 bg-warning-soft' : 'border-danger/40 bg-danger-soft')}>
              <div className="flex items-start gap-3">
                <Icon className={cn('mt-0.5 size-7 shrink-0', tone === 'ok' ? 'text-success' : tone === 'warn' ? 'text-warning' : 'text-danger')} aria-hidden />
                <div className="min-w-0">
                  <p className="text-lg font-semibold" data-check-title>{title}</p>
                  {v.kind === 'current' && !v.usable && <p className="text-sm" data-check-reason>{(E.notUsable as Record<string, string>)[v.reason] ?? v.reason}</p>}
                  {v.kind === 'superseded' && d.current && <p className="text-sm" data-check-instead>{fill(C.useInstead, { r: d.current.code, d: d.current.issuedOn ? fmt.date(d.current.issuedOn) : '—' })}</p>}
                </div>
              </div>
            </section>
            <dl className="grid grid-cols-2 gap-x-6 gap-y-2 rounded-2xl border border-line bg-surface p-4 text-sm">
              <div className="col-span-2"><dt className="text-2xs text-fg-3">{E.cols.number}</dt><dd><bdi className="num" dir="ltr">{d.document.number}</bdi> — {d.document.title}</dd></div>
              <div><dt className="text-2xs text-fg-3">{E.cols.rev}</dt><dd className="num" dir="ltr">{d.revision.code}</dd></div>
              <div><dt className="text-2xs text-fg-3">{E.purpose}</dt><dd>{d.revision.purpose ? (E.purposes as Record<string, string>)[d.revision.purpose] : '—'}</dd></div>
              <div><dt className="text-2xs text-fg-3">{E.sentOn}</dt><dd className="num">{d.revision.issuedOn ? fmt.date(d.revision.issuedOn) : '—'}</dd></div>
              <div><dt className="text-2xs text-fg-3">{E.code}</dt><dd>{d.revision.clientCode ? codeLabel(d.codes, d.revision.clientCode, lang) : '—'}</dd></div>
              {d.project && <div className="col-span-2"><dt className="text-2xs text-fg-3">{E.project}</dt><dd>{d.project.code} — {d.project.name}</dd></div>}
            </dl>
            <p className="text-2xs text-fg-3" data-checked-at>{fill(C.checkedAt, { t: fmt.dateTime(d.checkedAt) })}</p>
            {d.canOpen && <RowLink to={`/eng/doc/${d.document.id}`} className="text-sm">{C.open}</RowLink>}
          </div>
        );
      }}</Loaded>
    </Shell>
  );
}

/* the QR stamp of one revision: on screen to show, and printed as a label to put on the drawing */
export function StampButton({ revision, document, entityId }: { revision: { id: string; code: string; purpose: string | null; issuedOn: string | null }; document: { number: string; title: string }; entityId?: string }) {
  const { t, fmt } = useT();
  const E = t.eng; const C = E.check;
  const [open, setOpen] = useState(false);
  const url = checkUrl(revision.id);
  return (
    <>
      <Button size="sm" variant="ghost" onClick={() => setOpen(true)} data-stamp={revision.code}><QrIcon className="size-3.5" />{C.stamp}</Button>
      {open && (
        <FormDialog open onOpenChange={(o) => !o && setOpen(false)} title={`${C.stamp} — ${document.number} ${fill(E.rev, { c: revision.code })}`} description={C.stampHelp} submitLabel={C.printStamp} onSubmit={async () => { window.print(); }}>
          <div className="flex flex-wrap items-center gap-4" data-stamp-dialog>
            <div className="rounded-lg border border-line bg-white p-1"><QrCode value={url} size={168} label={C.scan} /></div>
            <div className="grid gap-1 text-sm">
              <p className="font-medium"><bdi className="num" dir="ltr">{document.number}</bdi></p>
              <p className="text-fg-2">{document.title}</p>
              <p className="num" dir="ltr">{fill(E.rev, { c: revision.code })}{revision.purpose ? ` · ${revision.purpose}` : ''}</p>
              {revision.issuedOn && <p className="num text-xs text-fg-2">{fmt.date(revision.issuedOn)}</p>}
            </div>
          </div>
          <PrintDocument id="pax-stamp" title={C.controlled} subtitle={`${document.number} — ${document.title}`} entityId={entityId} reference={`${document.number} ${revision.code}`}
            meta={[{ label: E.cols.rev, value: revision.code, ltr: true }, { label: E.purpose, value: revision.purpose ? (E.purposes as Record<string, string>)[revision.purpose] : null }, { label: E.sentOn, value: revision.issuedOn ? fmt.date(revision.issuedOn) : null }]}>
            <div className="flex items-center gap-4"><QrCode value={url} size={150} label={C.scan} /><p className="text-[12px]">{C.scan}</p></div>
          </PrintDocument>
        </FormDialog>
      )}
    </>
  );
}
