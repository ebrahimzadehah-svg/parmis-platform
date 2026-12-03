/* The shared layout of every printed PAX document (AUD-002): one letterhead, one page frame, one signature block.
   - Letterhead: the company's logo, the legal name and registration number of the record's legal entity, the document's
     title, and its reference, revision, status and dates. A value that is not set prints nothing (never a placeholder).
   - Page frame: A4 with margins owned by the document, so the browser prints no URL, title or date of its own. The
     margins repeat on every page through the header and footer groups of an outer table; inner table headers repeat;
     rows, figures and the signature block are not split.
   - Signatures follow the route actually taken: a skipped stage prints no box; a stage decided by the fallback says so;
     the boxes are spread over balanced rows. Nothing is signed that was not decided.
   One document prints at a time: the page's other content is hidden while printing. */
import type { ReactNode } from 'react';
import { cn } from '@pax/ui';
import { api } from '@/lib/api';
import { useResource } from '@/lib/data';
import { fill, useT } from '@/lib/i18n';
import { CompanyLogo } from '@/lib/logo';
import { useReady } from '@/lib/session';

export interface Letterhead {
  company: { name: string; legalName: string | null };
  entities: { id: string; name: string; nameLatin: string | null; registrationNo: string | null; country: string }[];
}

export function useLetterhead() {
  const { ready } = useReady();
  return useResource((signal) => api<Letterhead>('GET', '/company-core/letterhead', { signal, quiet: true }).catch(() => null), [ready.company.tenantId], ['letterhead', 'structure']);
}

/* columns of the signature grid: rows as even as possible, at most four boxes in a row */
export function signatureColumns(n: number): number {
  if (n <= 1) return 1;
  if (n <= 4) return n;
  const rows = Math.ceil(n / 4);
  return Math.ceil(n / rows);
}

export interface PrintMeta { label: string; value: ReactNode; ltr?: boolean }

export function PrintDocument({ id = 'pax-print', title, subtitle, entityId, meta, reference, orientation = 'portrait', onScreen = false, paper = true, children }: {
  id?: string; title: string; subtitle?: ReactNode;
  /* the legal entity the record belongs to; without one, the company's legal identity */
  entityId?: string | null;
  meta: PrintMeta[];
  /* repeated in the footer of every page */
  reference?: string | null;
  orientation?: 'portrait' | 'landscape';
  /* shown on screen as well (a print page), not only when printing */
  onScreen?: boolean;
  /* on screen: a white sheet (a print page) or the app's own surface (a report read on screen) */
  paper?: boolean;
  children: ReactNode;
}) {
  const { t, lang, fmt } = useT();
  const { ready } = useReady();
  const lh = useLetterhead().data;
  const entity = entityId ? lh?.entities.find((e) => e.id === entityId) : lh?.entities.length === 1 ? lh.entities[0] : undefined;
  const legal = entity?.name ?? lh?.company.legalName ?? lh?.company.name ?? ready.company.name;
  const latin = lang === 'fa' ? null : entity?.nameLatin ?? null;
  const shown = meta.filter((m) => m.value !== null && m.value !== undefined && m.value !== '');
  const css = `@media print {
    @page { size: A4 ${orientation}; margin: 0; }
    html, body { background: #fff !important; }
    body * { visibility: hidden !important; }
    #${id}, #${id} * { visibility: visible !important; }
    #${id} { display: block !important; position: absolute; inset: 0 auto auto 0; width: 100%; margin: 0; padding: 0; border: 0; color: #000; background: #fff; font-size: 11px; line-height: 1.45; }
    #${id} .pax-frame { width: 100%; border-collapse: collapse; }
    #${id} .pax-frame > thead > tr > td, #${id} .pax-frame > tfoot > tr > td { padding: 0 14mm; }
    #${id} .pax-frame > tbody > tr > td { padding: 0 14mm; vertical-align: top; }
    #${id} table thead { display: table-header-group; }
    #${id} tr, #${id} figure, #${id} .pax-keep { break-inside: avoid; }
    #${id} h2, #${id} h3 { break-after: avoid; }
    * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  }`;
  return (
    <div id={id} data-print-document className={onScreen ? cn('rounded-lg border border-line p-6 print:border-0 print:p-0', paper ? 'bg-white text-black' : 'bg-surface text-fg') : 'hidden print:block'} dir={lang === 'fa' ? 'rtl' : 'ltr'} lang={lang}>
      <style>{css}</style>
      <table className="pax-frame">
        <thead><tr><td><div className="hidden h-[12mm] print:block" /></td></tr></thead>
        <tfoot><tr><td>
          <div className="flex h-[12mm] items-end justify-between gap-4 border-t border-neutral-400 pb-[5mm] pt-1 text-[8.5px] text-neutral-700 print:flex" data-print-footer>
            <span>{legal}{reference ? <> · <span dir="ltr">{reference}</span></> : null}</span>
            <span>{t.print.controlled}</span>
            <span>{t.print.printed}: {fmt.dateTime(new Date().toISOString())}</span>
          </div>
        </td></tr></tfoot>
        <tbody><tr><td>
          <header className="pax-keep grid grid-cols-[1fr_auto_1fr] items-start gap-4 border-b-2 border-black pb-2" data-print-letterhead>
            <div className="flex min-w-0 items-center gap-3">
              <CompanyLogo className="max-h-14 max-w-32 object-contain" />
              <div className="min-w-0">
                <div className="text-[14px] font-bold leading-tight" data-print-legal>{legal}</div>
                {latin && latin !== legal && <div className="text-[10px]" dir="ltr">{latin}</div>}
                {entity?.registrationNo && <div className="text-[10px]">{t.print.regNo}: <span dir="ltr">{entity.registrationNo}</span></div>}
              </div>
            </div>
            <div className="max-w-[80mm] text-center">
              <h1 className="text-[17px] font-bold leading-tight">{title}</h1>
              {subtitle && <div className="mt-0.5 text-[11px]">{subtitle}</div>}
            </div>
            <dl className="grid grid-cols-[auto_auto] justify-end gap-x-2 text-[10.5px] leading-5" data-print-meta>
              {shown.map((m) => <div key={m.label} className="contents"><dt className="text-neutral-700">{m.label}</dt><dd className="font-semibold" dir={m.ltr ? 'ltr' : undefined}>{m.value}</dd></div>)}
            </dl>
          </header>
          <div className="pt-3">{children}</div>
        </td></tr></tbody>
      </table>
    </div>
  );
}

/* A titled group of fields: the label column and the values, for a clear hierarchy */
export function PrintSection({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <section className="mt-3 first:mt-0">
      {title && <h2 className="mb-1 border-b border-neutral-400 pb-0.5 text-[12px] font-bold">{title}</h2>}
      {children}
    </section>
  );
}

export interface SignatureBox { key: string; title: string; name: string; date: string; note?: string | null }

/* the signature block: one box per stage really taken, balanced rows, never split over two pages */
export function PrintSignatures({ boxes }: { boxes: SignatureBox[] }) {
  const { t } = useT();
  if (!boxes.length) return null;
  const cols = signatureColumns(boxes.length);
  return (
    <div className="pax-keep mt-4 grid gap-2" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }} data-print-signatures data-columns={cols}>
      {boxes.map((b) => (
        <div key={b.key} className="flex min-h-[26mm] flex-col justify-between border border-black p-2 text-[10.5px]" data-print-signature>
          <div className="font-semibold">{b.title}</div>
          {b.note && <div className="text-[9px] text-neutral-700">{b.note}</div>}
          <div>{t.forms.sheet.name}: {b.name || <span className="text-neutral-500">{t.print.notSigned}</span>}</div>
          <div className="flex justify-between gap-2"><span>{t.forms.sheet.date}: {b.date}</span><span>{t.forms.sheet.sign}:</span></div>
        </div>
      ))}
    </div>
  );
}

/* the note under a box whose stage was decided by the fallback (no holder of the role in the record's scope) */
export function useFallbackNote() {
  const { t } = useT();
  return () => fill(t.print.fallback, { r: t.print.admin });
}
