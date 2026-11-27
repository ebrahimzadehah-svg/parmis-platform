/* Record detail panel (benchmark: Attio, Linear, Notion side peek, Odoo chatter, Dynamics). One reusable PO panel:
   sticky header that condenses on scroll, "12 of 2,000" stepping (buttons and J/K), tabs Overview / Approvals /
   Related / Activity / Files, one chatter component. The record screen shows it beside a compact list, or as a full
   page. Synthetic data only; edits live in this browser tab. */
import { useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react';
import {
  AlertTriangle, ArrowDown, ArrowUp, AtSign, Ban, Check, CheckCircle2, ChevronDown, ChevronUp, CircleDashed, Clock, Copy, Download, FileImage,
  FileSpreadsheet, FileText, Files, History, Lock, Mail, Maximize2, MessageSquare, Minimize2, MoreHorizontal, PenTool, Printer, Search, Send,
  Sparkles, StickyNote, Truck, Upload, X, XCircle, Bot, Star, Link2,
} from 'lucide-react';
import {
  Button, cn, DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger, Tabs, TabsContent,
  TabsList, TabsTrigger, Tooltip,
} from '@pax/ui';
import { Shell, useShell } from '../shell/shell';
import { useL, useFmt } from '../lib/i18n';
import { usePrefs } from '../lib/prefs';
import { PEOPLE, person, project } from '../data/core';
import { Av, Concept, Pill, Progress, Seg } from '../ui/kit';
import {
  BUDGET_STATE, budgetState, budgetUse, category, daysBetween, isLate, logEntry, ME, OPEN_STATUSES, PO_STATUS, PRIORITY, poActivity, poApprovals,
  poDeliveries, poFiles, poLines, poRelated, PURCHASE_ORDERS, sessionEntries, supplier, TODAY, type Attachment, type DocState, type Entry,
  type EntryKind, type PO, type PoStatus, type Priority, type StepState, type Tone,
} from '../data/purchasing';

/* ---------------------------------------------------------------- small shared helpers (also used by the grid) */

export function StatusPill({ s }: { s: PoStatus }) {
  const { L } = useL();
  const m = PO_STATUS[s];
  const Icon = s === 'received' || s === 'closed' ? CheckCircle2 : s === 'cancelled' ? XCircle : s === 'partial' ? Truck : s === 'sent' ? Send : s === 'approved' ? Check : s === 'pending' ? Clock : CircleDashed;
  return <Pill tone={m.tone}><Icon className="size-3" aria-hidden />{L(m.label)}</Pill>;
}
export function PriorityPill({ p }: { p: Priority }) {
  const { L } = useL();
  const m = PRIORITY[p];
  const bars = p === 'urgent' ? 4 : p === 'high' ? 3 : p === 'normal' ? 2 : 1;
  return (
    <span className={cn('inline-flex items-center gap-1.5 text-xs', p === 'urgent' ? 'text-danger' : p === 'high' ? 'text-warning' : 'text-fg-2')}>
      <span className="inline-flex items-end gap-px" aria-hidden>{[1, 2, 3, 4].map((i) => <span key={i} className={cn('w-[3px] rounded-sm', i <= bars ? 'bg-current' : 'bg-line-strong')} style={{ height: 3 + i * 2 }} />)}</span>
      {L(m.label)}
    </span>
  );
}
export const isTyping = (t: EventTarget | null) => {
  const el = t as HTMLElement | null;
  return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable);
};
export function useDigits() {
  const { lang } = useL();
  return (s: string) => (lang === 'fa' ? s.replace(/[0-9]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[Number(d)]!) : s);
}

/* fixed-height virtual list: only the visible slice is rendered */
export function useVirtual(ref: RefObject<HTMLElement | null>, count: number, itemH: number, overscan = 8, offset = 0) {
  const [top, setTop] = useState(0);
  const [h, setH] = useState(600);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const onScroll = () => setTop(el.scrollTop);
    const ro = new ResizeObserver(() => setH(el.clientHeight));
    ro.observe(el);
    el.addEventListener('scroll', onScroll, { passive: true });
    setH(el.clientHeight);
    return () => { ro.disconnect(); el.removeEventListener('scroll', onScroll); };
  }, [ref]);
  const start = Math.max(0, Math.floor((top - offset) / itemH) - overscan);
  const end = Math.min(count, Math.ceil((top - offset + h) / itemH) + overscan);
  return { start, end, before: start * itemH, after: Math.max(0, (count - end) * itemH), viewH: h, top };
}

const DOC_TONE: Record<DocState, Tone> = { approved: 'success', open: 'info', matched: 'success', pending: 'warning', disputed: 'danger', paid: 'success', scheduled: 'info', posted: 'success' };
function useDocLabel() {
  const { t } = useL();
  return (s: DocState) => ({
    approved: t('تأییدشده', 'Approved', 'Approuvée'), open: t('باز', 'Open', 'Ouverte'), matched: t('تطبیق‌شده', 'Matched', 'Rapprochée'),
    pending: t('در انتظار تطبیق', 'Awaiting match', 'En attente de rapprochement'), disputed: t('مورد اختلاف', 'Disputed', 'Litige'),
    paid: t('پرداخت‌شده', 'Paid', 'Payée'), scheduled: t('زمان‌بندی‌شده', 'Scheduled', 'Planifiée'), posted: t('ثبت‌شده', 'Posted', 'Comptabilisée'),
  }[s]);
}

/* ---------------------------------------------------------------- the reusable panel */

type Tab = 'overview' | 'approvals' | 'related' | 'activity' | 'files';

export function RecordPanel({ po, index, total, onStep, onClose, layout = 'peek', onLayout, onChange }: {
  po: PO; index: number; total: number; onStep: (d: 1 | -1) => void; onClose?: () => void;
  layout?: 'peek' | 'full'; onLayout?: (l: 'peek' | 'full') => void; onChange: (id: string, patch: Partial<PO>) => void;
}) {
  const { t, L } = useL();
  const f = useFmt();
  const { setAsk } = useShell();
  const [tab, setTab] = useState<Tab>('overview');
  const [condensed, setCondensed] = useState(false);
  const [, bump] = useState(0);
  const scroller = useRef<HTMLDivElement>(null);
  const sup = supplier(po.supplier);
  const late = isLate(po);
  const bs = budgetState(po);

  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || isTyping(e.target)) return;
      if (e.key === 'j' || e.key === 'J') { e.preventDefault(); onStep(1); }
      if (e.key === 'k' || e.key === 'K') { e.preventDefault(); onStep(-1); }
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [onStep]);
  useEffect(() => { scroller.current?.scrollTo({ top: 0 }); setCondensed(false); }, [po.id]);

  const setStatus = (to: PoStatus) => {
    logEntry(po.id, { kind: 'change', who: ME, field: { fa: 'وضعیت', en: 'Status', fr: 'Statut' }, from: po.status, to });
    onChange(po.id, { status: to });
    bump((n) => n + 1);
  };
  const activity = [...poActivity(po), ...sessionEntries(po.id)];
  const files = poFiles(po);
  const rel = poRelated(po);
  const relCount = 1 + rel.quotes.length + rel.receipts.length + rel.invoices.length + rel.payments.length;
  const steps = poApprovals(po);
  const full = layout === 'full';

  return (
    <div className="flex h-full min-h-0 flex-col bg-surface">
      {/* sticky header: condenses when the body scrolls */}
      <header className="shrink-0 border-b border-line bg-surface">
        <div className="flex h-11 items-center gap-1 border-b border-line px-3">
          <div className="flex items-center gap-0.5">
            <Tooltip content={t('قبلی', 'Previous', 'Précédent')} shortcut="K">
              <Button variant="ghost" size="icon-sm" onClick={() => onStep(-1)} disabled={index <= 0} aria-label={t('رکورد قبلی', 'Previous record', 'Enregistrement précédent')}><ChevronUp className="size-4" /></Button>
            </Tooltip>
            <Tooltip content={t('بعدی', 'Next', 'Suivant')} shortcut="J">
              <Button variant="ghost" size="icon-sm" onClick={() => onStep(1)} disabled={index >= total - 1} aria-label={t('رکورد بعدی', 'Next record', 'Enregistrement suivant')}><ChevronDown className="size-4" /></Button>
            </Tooltip>
          </div>
          <span className="num text-xs text-fg-2">{t(`${f.num(index + 1)} از ${f.num(total)}`, `${f.num(index + 1)} of ${f.num(total)}`, `${f.num(index + 1)} sur ${f.num(total)}`)}</span>
          <span className="ms-1 hidden items-center gap-1 text-[11px] text-fg-3 sm:inline-flex"><kbd className="rounded border border-line px-1 font-sans">J</kbd><kbd className="rounded border border-line px-1 font-sans">K</kbd></span>
          <span className="flex-1" />
          <button type="button" onClick={() => setAsk(true)} className="inline-flex h-7 items-center gap-1.5 rounded-md px-2 text-xs font-medium text-accent-text hover:bg-accent-soft"><Sparkles className="size-3.5" /><span className="hidden sm:inline">{t('از PAX درباره‌ی این رکورد بپرس', 'Ask PAX about this record', 'Demander à PAX sur cet enregistrement')}</span></button>
          {onLayout && (
            <Tooltip content={full ? t('نمای کناری', 'Side peek', 'Aperçu latéral') : t('تمام‌صفحه', 'Open as full page', 'Ouvrir en pleine page')}>
              <Button variant="ghost" size="icon-sm" onClick={() => onLayout(full ? 'peek' : 'full')} aria-label={full ? t('نمای کناری', 'Side peek', 'Aperçu latéral') : t('تمام‌صفحه', 'Open as full page', 'Ouvrir en pleine page')}>
                {full ? <Minimize2 className="size-4" /> : <Maximize2 className="size-4" />}
              </Button>
            </Tooltip>
          )}
          {onClose && <Button variant="ghost" size="icon-sm" onClick={onClose} aria-label={t('بستن', 'Close', 'Fermer')}><X className="size-4" /></Button>}
        </div>
        <div className={cn('flex flex-wrap items-center gap-x-3 gap-y-2 px-4 transition-[padding]', condensed ? 'py-2' : 'py-3.5')}>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className={cn('ltr font-semibold tracking-tight text-fg', condensed ? 'text-sm' : 'text-lg')}>{po.no}</h2>
              <StatusPill s={po.status} />
              {late && <Pill tone="danger"><AlertTriangle className="size-3" />{t('تأخیر در تحویل', 'Delivery late', 'Livraison en retard')}</Pill>}
              {bs === 'over' && <Pill tone="danger"><AlertTriangle className="size-3" />{L(BUDGET_STATE.over.label)}</Pill>}
            </div>
            {!condensed && <p className="mt-1 truncate text-sm text-fg-2">{L(sup.name)} · {L(category(po.category).label)} · <span className="ltr">{po.project ? project(po.project).code : t('سطح شرکت', 'Company level', 'Niveau entreprise')}</span></p>}
          </div>
          <div className="text-end">
            <div className={cn('num font-semibold tracking-tight text-fg', condensed ? 'text-sm' : 'text-xl')}>{f.money(po.amount, po.currency)}</div>
            {!condensed && <div className="text-xs text-fg-2">{t('مبلغ کل سفارش', 'Order total', 'Total commande')}</div>}
          </div>
          <div className="flex w-full items-center gap-1.5 sm:w-auto">
            {po.status === 'draft'
              ? <Button variant="primary" size="sm" onClick={() => setStatus('pending')}><Send className="size-3.5" />{t('ارسال برای تأیید', 'Submit for approval', 'Soumettre')}</Button>
              : <Button variant="primary" size="sm" onClick={() => setStatus('approved')} disabled={po.status !== 'pending'}><Check className="size-3.5" />{t('تأیید', 'Approve', 'Approuver')}</Button>}
            <Button variant="secondary" size="sm" onClick={() => setStatus('sent')} disabled={po.status !== 'approved'}><Mail className="size-3.5" />{t('ارسال به تأمین‌کننده', 'Send to supplier', 'Envoyer au fournisseur')}</Button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild><Button variant="secondary" size="icon-sm" aria-label={t('اقدامات بیشتر', 'More actions', 'Plus d’actions')}><MoreHorizontal className="size-4" /></Button></DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                <DropdownMenuItem><Copy className="size-4" />{t('ساخت نسخه‌ی مشابه', 'Duplicate', 'Dupliquer')}</DropdownMenuItem>
                <DropdownMenuItem><Printer className="size-4" />{t('چاپ / PDF', 'Print / PDF', 'Imprimer / PDF')}</DropdownMenuItem>
                <DropdownMenuItem onSelect={() => navigator.clipboard?.writeText(`${location.origin}${location.pathname}#/a/record/${po.id}`).catch(() => {})}><Link2 className="size-4" />{t('کپی پیوند', 'Copy link', 'Copier le lien')}</DropdownMenuItem>
                <DropdownMenuItem onSelect={() => setAsk(true)}><Sparkles className="size-4" />{t('از PAX بپرس', 'Ask PAX', 'Demander à PAX')}</DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem danger disabled={!OPEN_STATUSES.includes(po.status)} onSelect={() => setStatus('cancelled')}><Ban className="size-4" />{t('لغو سفارش', 'Cancel order', 'Annuler la commande')}</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
      </header>

      <Tabs value={tab} onValueChange={(v) => setTab(v as Tab)} className="flex min-h-0 flex-1 flex-col">
        <TabsList className="thin-scroll shrink-0 overflow-x-auto px-4">
          <TabsTrigger value="overview">{t('نمای کلی', 'Overview', 'Aperçu')}</TabsTrigger>
          <TabsTrigger value="approvals" count={steps.length}>{t('تأییدها', 'Approvals', 'Approbations')}</TabsTrigger>
          <TabsTrigger value="related" count={relCount}>{t('مرتبط', 'Related', 'Liés')}</TabsTrigger>
          <TabsTrigger value="activity" count={activity.length}>{t('فعالیت', 'Activity', 'Activité')}</TabsTrigger>
          <TabsTrigger value="files" count={files.length}>{t('پیوست‌ها', 'Files', 'Fichiers')}</TabsTrigger>
        </TabsList>
        <div ref={scroller} onScroll={(e) => setCondensed(e.currentTarget.scrollTop > 48)} className="thin-scroll min-h-0 flex-1 overflow-y-auto">
          <TabsContent value="overview" className="outline-none"><Overview po={po} full={full} onChange={onChange} /></TabsContent>
          <TabsContent value="approvals" className="outline-none"><Approvals po={po} steps={steps} onApprove={() => setStatus('approved')} onReject={() => setStatus('cancelled')} /></TabsContent>
          <TabsContent value="related" className="outline-none"><Related po={po} rel={rel} /></TabsContent>
          <TabsContent value="activity" className="outline-none"><Chatter po={po} entries={activity} onPosted={() => bump((n) => n + 1)} /></TabsContent>
          <TabsContent value="files" className="outline-none"><FilesTab po={po} files={files} /></TabsContent>
        </div>
      </Tabs>
    </div>
  );
}

/* ---------------------------------------------------------------- overview */

function Section({ title, meta, children, className }: { title: ReactNode; meta?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cn('border-b border-line px-4 py-4 last:border-b-0', className)}>
      <div className="mb-3 flex items-baseline justify-between gap-2"><h3 className="text-[13px] font-semibold text-fg">{title}</h3>{meta && <span className="text-xs text-fg-2">{meta}</span>}</div>
      {children}
    </section>
  );
}

function Field({ label, children, req, ro }: { label: ReactNode; children: ReactNode; req?: boolean; ro?: boolean }) {
  const { t } = useL();
  return (
    <div className="min-w-0">
      <dt className="flex items-center gap-1 text-xs text-fg-2">
        {label}
        {req && <span className="text-danger" title={t('الزامی', 'Required', 'Obligatoire')} aria-label={t('الزامی', 'Required', 'Obligatoire')}>*</span>}
        {ro && <Lock className="size-3 text-fg-3" aria-label={t('فقط خواندنی', 'Read-only', 'Lecture seule')} />}
      </dt>
      <dd className="mt-0.5 min-w-0 truncate text-sm text-fg">{children}</dd>
    </div>
  );
}

function Overview({ po, full, onChange }: { po: PO; full: boolean; onChange: (id: string, patch: Partial<PO>) => void }) {
  const { t, L } = useL();
  const f = useFmt();
  const sup = supplier(po.supplier);
  const lines = useMemo(() => poLines(po), [po]);
  const dels = useMemo(() => poDeliveries(po), [po]);
  const rel = useMemo(() => poRelated(po), [po]);
  const terms = [t('۳۰٪ پیش‌پرداخت، ۷۰٪ پس از تحویل', '30% advance, 70% on delivery', '30 % d’avance, 70 % à la livraison'), t('۳۰ روز پس از فاکتور', 'Net 30', '30 jours net'), t('۶۰ روز پس از فاکتور', 'Net 60', '60 jours net')][po.seed % 3];
  const inco = ['DAP site', 'CIF Bandar Abbas', 'FCA Hamburg', 'EXW'][po.seed % 4];
  const late = isLate(po);
  const priorities: Priority[] = ['urgent', 'high', 'normal', 'low'];

  const fields = (
    <Section title={t('مشخصات', 'Details', 'Détails')} meta={<span className="inline-flex items-center gap-2"><span><span className="text-danger">*</span> {t('الزامی', 'required', 'obligatoire')}</span><span className="inline-flex items-center gap-0.5"><Lock className="size-3" />{t('فقط خواندنی', 'read-only', 'lecture seule')}</span></span>}>
      <dl className="grid grid-cols-1 gap-x-6 gap-y-3.5 sm:grid-cols-2">
        <Field label={t('تأمین‌کننده', 'Supplier', 'Fournisseur')} req><span className="inline-flex items-center gap-1.5">{L(sup.name)}<span className="inline-flex items-center gap-0.5 text-xs text-fg-2"><Star className="size-3 fill-current text-warning" /><span className="num">{f.num1(sup.rating)}</span></span><span className="ltr rounded bg-surface-2 px-1 text-[10px] text-fg-2">{sup.country}</span></span></Field>
        <Field label={t('پروژه', 'Project', 'Projet')}>{po.project ? <span><span className="ltr text-fg-2">{project(po.project).code}</span>{" "}{L(project(po.project).name)}</span> : t('سطح شرکت (بدون پروژه)', 'Company level (no project)', 'Niveau entreprise (sans projet)')}</Field>
        <Field label={t('کد CBS', 'CBS code', 'Code CBS')} req><span className="ltr num">{po.cbs}</span></Field>
        <Field label={t('گروه کالا', 'Category', 'Catégorie')} req>{L(category(po.category).label)}</Field>
        <Field label={t('خریدار', 'Buyer', 'Acheteur')} req><span className="inline-flex items-center gap-1.5"><Av id={po.buyer} size={18} />{person(po.buyer).name}</span></Field>
        <Field label={t('اولویت', 'Priority', 'Priorité')}>
          <select value={po.priority} onChange={(e) => { logEntry(po.id, { kind: 'change', who: ME, field: { fa: 'اولویت', en: 'Priority', fr: 'Priorité' }, from: po.priority, to: e.target.value }); onChange(po.id, { priority: e.target.value as Priority }); }}
            className="-ms-1 h-7 rounded-md border border-transparent bg-transparent px-1 text-sm hover:border-line focus:border-line-strong" aria-label={t('اولویت', 'Priority', 'Priorité')}>
            {priorities.map((p) => <option key={p} value={p}>{L(PRIORITY[p].label)}</option>)}
          </select>
        </Field>
        <Field label={t('تاریخ سفارش', 'Order date', 'Date de commande')} ro><span className="num">{f.date(po.orderDate)}</span></Field>
        <Field label={t('تاریخ نیاز', 'Need date', 'Date de besoin')} req><span className={cn('num inline-flex items-center gap-1', late && 'text-danger')}>{late && <AlertTriangle className="size-3.5" />}{f.date(po.needDate)}{late && <span className="text-xs">({t(`${f.num(daysBetween(po.needDate, TODAY))} روز تأخیر`, `${f.num(daysBetween(po.needDate, TODAY))} d late`, `${f.num(daysBetween(po.needDate, TODAY))} j de retard`)})</span>}</span></Field>
        <Field label={t('ارز', 'Currency', 'Devise')} ro={po.status !== 'draft'}><span className="ltr">{po.currency}</span></Field>
        <Field label={t('شرایط پرداخت', 'Payment terms', 'Conditions de paiement')}>{terms}</Field>
        <Field label="Incoterms"><span className="ltr">{inco}</span></Field>
        <Field label={t('محل تحویل', 'Deliver to', 'Livrer à')}>{po.project ? t(`کارگاه ${project(po.project).code}`, `${project(po.project).code} site store`, `Magasin chantier ${project(po.project).code}`) : t('انبار مرکزی', 'Central warehouse', 'Entrepôt central')}</Field>
        <Field label={t('درخواست خرید', 'Requisition', 'Demande d’achat')} ro><span className="ltr text-accent-text">{rel.requisition.no}</span></Field>
        <Field label={t('ایجادکننده', 'Created by', 'Créé par')} ro>{person(po.buyer).name} · <span className="num">{f.date(po.orderDate)}</span></Field>
      </dl>
    </Section>
  );

  const lineTable = (
    <Section title={t('اقلام سفارش', 'Order lines', 'Lignes de commande')} meta={t(`${f.num(lines.length)} قلم`, `${f.num(lines.length)} lines`, `${f.num(lines.length)} lignes`)}>
      <div className="thin-scroll -mx-4 overflow-x-auto px-4">
        <table className="w-full min-w-[520px] text-sm">
          <thead>
            <tr className="border-b border-line text-xs text-fg-2">
              <th scope="col" className="w-8 py-1.5 text-start font-medium">#</th>
              <th scope="col" className="py-1.5 text-start font-medium">{t('شرح کالا', 'Item', 'Article')}</th>
              <th scope="col" className="py-1.5 text-end font-medium">{t('مقدار', 'Qty', 'Qté')}</th>
              <th scope="col" className="py-1.5 ps-2 text-start font-medium">{t('واحد', 'Unit', 'Unité')}</th>
              <th scope="col" className="py-1.5 text-end font-medium">{t('قیمت واحد', 'Unit price', 'Prix unitaire')}</th>
              <th scope="col" className="py-1.5 text-end font-medium">{t('جمع', 'Total', 'Total')}</th>
            </tr>
          </thead>
          <tbody>
            {lines.map((l) => (
              <tr key={l.n} className="border-b border-line">
                <td className="num py-2 text-fg-2">{f.num(l.n)}</td>
                <td className="py-2">{L(l.item)}</td>
                <td className="num py-2 text-end">{f.num(l.qty)}</td>
                <td className="py-2 ps-2 text-fg-2">{L(l.unit)}</td>
                <td className="num py-2 text-end">{f.money(l.price, po.currency)}</td>
                <td className="num py-2 text-end font-medium">{f.money(l.total, po.currency)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr><td colSpan={5} className="pt-2 text-end text-xs text-fg-2">{t('جمع کل (بدون مالیات)', 'Total (excl. tax)', 'Total (HT)')}</td><td className="num pt-2 text-end font-semibold">{f.money(po.amount, po.currency)}</td></tr>
          </tfoot>
        </table>
      </div>
    </Section>
  );

  const delState = (s: string) => s === 'delivered' ? { tone: 'success' as Tone, l: t('تحویل شد', 'Delivered', 'Livrée'), I: CheckCircle2 } : s === 'transit' ? { tone: 'accent' as Tone, l: t('در راه', 'In transit', 'En transit'), I: Truck } : s === 'late' ? { tone: 'danger' as Tone, l: t('تأخیر', 'Late', 'En retard'), I: AlertTriangle } : { tone: 'neutral' as Tone, l: t('برنامه‌ریزی‌شده', 'Planned', 'Prévue'), I: CircleDashed };
  const delivery = (
    <Section title={t('برنامه‌ی تحویل', 'Delivery schedule', 'Planning de livraison')} meta={<span className="num">{t(`دریافت ${f.pct(po.received)}`, `${f.pct(po.received)} received`, `${f.pct(po.received)} reçu`)}</span>}>
      <Progress value={po.received} tone={late ? 'danger' : 'accent'} />
      <ol className="mt-3 flex flex-col gap-2">
        {dels.map((d) => { const s = delState(d.state); return (
          <li key={d.n} className="flex items-center gap-3 text-sm">
            <span className="num flex size-6 shrink-0 items-center justify-center rounded-full bg-surface-2 text-xs text-fg-2">{f.num(d.n)}</span>
            <span className="flex-1">{t('ارسال', 'Shipment', 'Livraison')} {f.num(d.n)} · <span className="num">{f.pct(d.share)}</span></span>
            <span className="num text-xs text-fg-2">{f.date(d.date)}</span>
            <Pill tone={s.tone}><s.I className="size-3" />{s.l}</Pill>
          </li>
        ); })}
      </ol>
    </Section>
  );

  const use = budgetUse(po);
  const scale = Math.max(po.cbsBudget, po.committedOther + po.amount);
  const remaining = po.cbsBudget - po.committedOther - po.amount;
  const bs = budgetState(po);
  const budget = (
    <Section title={t('کنترل بودجه (CBS)', 'Budget check (CBS)', 'Contrôle budgétaire (CBS)')} meta={<span className="ltr num">{po.cbs}</span>}>
      <div className="relative flex h-3 w-full overflow-hidden rounded-full bg-surface-3" role="img" aria-label={t(`مصرف بودجه ${f.pct(use)}`, `Budget use ${f.pct(use)}`, `Utilisation du budget ${f.pct(use)}`)}>
        <span className="h-full bg-fg-3" style={{ width: `${(po.committedOther / scale) * 100}%` }} />
        <span className={cn('h-full', bs === 'over' ? 'bg-danger' : bs === 'tight' ? 'bg-warning' : 'bg-accent')} style={{ width: `${(po.amount / scale) * 100}%` }} />
        {bs === 'over' && <span className="absolute inset-y-0 w-0.5 bg-fg" style={{ insetInlineStart: `${(po.cbsBudget / scale) * 100}%` }} />}
      </div>
      <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-sm sm:grid-cols-4">
        <div><dt className="text-xs text-fg-2">{t('بودجه‌ی خط', 'Line budget', 'Budget de ligne')}</dt><dd className="num">{f.compactMoney(po.cbsBudget, po.currency)}</dd></div>
        <div><dt className="flex items-center gap-1 text-xs text-fg-2"><span className="size-2 rounded-full bg-fg-3" />{t('تعهدات دیگر', 'Other commitments', 'Autres engagements')}</dt><dd className="num">{f.compactMoney(po.committedOther, po.currency)}</dd></div>
        <div><dt className="flex items-center gap-1 text-xs text-fg-2"><span className={cn('size-2 rounded-full', bs === 'over' ? 'bg-danger' : bs === 'tight' ? 'bg-warning' : 'bg-accent')} />{t('این سفارش', 'This order', 'Cette commande')}</dt><dd className="num">{f.compactMoney(po.amount, po.currency)}</dd></div>
        <div><dt className="text-xs text-fg-2">{t('مانده', 'Remaining', 'Reste')}</dt><dd className={cn('num font-medium', remaining < 0 ? 'text-danger' : 'text-success')}>{f.compactMoney(remaining, po.currency)}</dd></div>
      </dl>
      <p className={cn('mt-3 flex items-start gap-2 rounded-md px-3 py-2 text-xs', bs === 'over' ? 'bg-danger-soft text-danger' : bs === 'tight' ? 'bg-warning-soft text-warning' : 'bg-success-soft text-success')}>
        {bs === 'ok' ? <CheckCircle2 className="mt-px size-3.5 shrink-0" /> : <AlertTriangle className="mt-px size-3.5 shrink-0" />}
        {bs === 'over' ? t('این سفارش از بودجه‌ی خط CBS بیشتر است؛ تأیید مدیر مالی به گردش کار اضافه شد.', 'This order exceeds the CBS line budget; finance manager approval was added to the workflow.', 'Cette commande dépasse le budget de la ligne CBS ; l’approbation finance a été ajoutée.')
          : bs === 'tight' ? t('پس از این سفارش کمتر از ۱۰٪ بودجه‌ی خط می‌ماند.', 'Less than 10% of the line budget remains after this order.', 'Il reste moins de 10 % du budget de ligne après cette commande.')
            : t('در بودجه؛ کنترل خودکار هنگام ارسال برای تأیید انجام شد.', 'Within budget; the automatic check ran on submission.', 'Dans le budget ; contrôle automatique effectué à la soumission.')}
      </p>
    </Section>
  );

  if (full) {
    return (
      <div className="grid lg:grid-cols-[minmax(0,1fr)_380px]">
        <div className="min-w-0 lg:border-e lg:border-line">{fields}{lineTable}</div>
        <div className="min-w-0">{budget}{delivery}</div>
      </div>
    );
  }
  return <div>{fields}{budget}{lineTable}{delivery}</div>;
}

/* ---------------------------------------------------------------- approvals */

function Approvals({ po, steps, onApprove, onReject }: { po: PO; steps: ReturnType<typeof poApprovals>; onApprove: () => void; onReject: () => void }) {
  const { t, L } = useL();
  const f = useFmt();
  const dg = useDigits();
  const meta: Record<StepState, { I: typeof Check; cls: string; l: string }> = {
    done: { I: Check, cls: 'bg-success text-white', l: t('انجام شد', 'Done', 'Fait') },
    current: { I: Clock, cls: 'bg-warning text-white', l: t('منتظر اقدام', 'Waiting for action', 'En attente') },
    waiting: { I: CircleDashed, cls: 'bg-surface-2 text-fg-3 border border-line', l: t('بعدی', 'Up next', 'À venir') },
    rejected: { I: X, cls: 'bg-danger text-white', l: t('رد شد', 'Rejected', 'Rejeté') },
    skipped: { I: ArrowDown, cls: 'bg-surface-2 text-fg-3 border border-line', l: t('لازم نشد', 'Not needed', 'Non requis') },
  };
  const cur = steps.find((s) => s.state === 'current');
  const doneN = steps.filter((s) => s.state === 'done').length;
  return (
    <div className="px-4 py-4">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line bg-surface-2 px-3 py-2.5">
        <div className="text-sm"><span className="font-medium">{t('گردش کار سفارش خرید', 'Purchase order workflow', 'Workflow commande')}</span><span className="num ms-2 text-fg-2">{t(`${f.num(doneN)} از ${f.num(steps.length)} مرحله`, `${f.num(doneN)} of ${f.num(steps.length)} steps`, `${f.num(doneN)} sur ${f.num(steps.length)} étapes`)}</span></div>
        {cur && cur.who === ME && po.status === 'pending' && (
          <div className="flex gap-1.5"><Button size="xs" variant="primary" onClick={onApprove}><Check className="size-3" />{t('تأیید', 'Approve', 'Approuver')}</Button><Button size="xs" variant="danger" onClick={onReject}>{t('رد', 'Reject', 'Rejeter')}</Button></div>
        )}
      </div>
      <ol className="relative">
        {steps.map((s, i) => { const m = meta[s.state]; return (
          <li key={i} className="relative flex gap-3 pb-5 last:pb-0">
            {i < steps.length - 1 && <span className={cn('absolute start-[13px] top-7 bottom-0 w-0.5', s.state === 'done' ? 'bg-success' : 'bg-line')} aria-hidden />}
            <span className={cn('relative z-[1] flex size-7 shrink-0 items-center justify-center rounded-full', m.cls)}><m.I className="size-3.5" /></span>
            <div className="min-w-0 flex-1 pt-0.5">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <span className="text-sm font-medium">{L(s.role)}</span>
                <span className={cn('text-xs', s.state === 'current' ? 'font-medium text-warning' : s.state === 'rejected' ? 'text-danger' : 'text-fg-2')}>{m.l}</span>
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-fg-2">
                {s.who ? <span className="inline-flex items-center gap-1.5"><Av id={s.who} size={18} /><span className="text-fg">{person(s.who).name}</span>{s.who === ME && <span>({t('شما', 'you', 'vous')})</span>}</span> : <span className="inline-flex items-center gap-1"><Bot className="size-3.5" />{t('سیستم', 'System', 'Système')}</span>}
                {s.at && <span className="num">{f.date(s.at)} · {dg(s.at.slice(11, 16))}</span>}
                {s.state === 'current' && <span className="num">{t(`${f.num(Math.max(1, daysBetween(po.orderDate, TODAY)))} روز در انتظار`, `waiting ${f.num(Math.max(1, daysBetween(po.orderDate, TODAY)))} d`, `en attente depuis ${f.num(Math.max(1, daysBetween(po.orderDate, TODAY)))} j`)}</span>}
              </div>
              {s.rule && <div className="mt-1 text-xs text-fg-3">{t('قاعده:', 'Rule:', 'Règle :')} {L(s.rule)}</div>}
              {s.note && <div className="mt-1.5 rounded-md bg-surface-2 px-2.5 py-1.5 text-xs text-fg-2">{L(s.note)}</div>}
            </div>
          </li>
        ); })}
      </ol>
    </div>
  );
}

/* ---------------------------------------------------------------- related */

function Related({ po, rel }: { po: PO; rel: ReturnType<typeof poRelated> }) {
  const { t, L } = useL();
  const f = useFmt();
  const docLabel = useDocLabel();
  const low = Math.min(...rel.quotes.map((q) => q.amount));
  const fast = Math.min(...rel.quotes.map((q) => q.weeks));
  const Doc = ({ d }: { d: (typeof rel.receipts)[number] }) => (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2 text-sm">
      <span className="ltr font-medium text-accent-text">{d.no}</span>
      <span className="num text-xs text-fg-2">{f.date(d.date)}</span>
      {d.note && <span className="text-xs text-fg-2">{L(d.note)}</span>}
      <span className="flex-1" />
      {d.amount !== null && <span className="num">{f.money(d.amount, po.currency)}</span>}
      <Pill tone={DOC_TONE[d.state]}>{d.state === 'disputed' ? <AlertTriangle className="size-3" /> : <Check className="size-3" />}{docLabel(d.state)}</Pill>
    </li>
  );
  const Empty = ({ children }: { children: ReactNode }) => <p className="py-2 text-xs text-fg-3">{children}</p>;
  return (
    <div>
      <Section title={t('درخواست خرید', 'Purchase requisition', 'Demande d’achat')}><ul className="divide-y divide-line"><Doc d={rel.requisition} /></ul></Section>
      <Section title={t('مقایسه‌ی پیشنهادها', 'Quotation comparison', 'Comparaison des offres')} meta={t('۳ پیشنهاد', '3 quotations', '3 offres')}>
        <div className="thin-scroll -mx-4 overflow-x-auto px-4">
          <table className="w-full min-w-[460px] text-sm">
            <thead><tr className="border-b border-line text-xs text-fg-2">
              <th scope="col" className="py-1.5 text-start font-medium">{t('تأمین‌کننده', 'Supplier', 'Fournisseur')}</th>
              <th scope="col" className="py-1.5 text-end font-medium">{t('مبلغ', 'Amount', 'Montant')}</th>
              <th scope="col" className="py-1.5 text-end font-medium">{t('تحویل (هفته)', 'Delivery (wk)', 'Délai (sem.)')}</th>
              <th scope="col" className="py-1.5 text-end font-medium">{t('امتیاز فنی', 'Tech. score', 'Note tech.')}</th>
              <th scope="col" className="py-1.5 text-end font-medium"><span className="sr-only">{t('انتخاب', 'Chosen', 'Retenue')}</span></th>
            </tr></thead>
            <tbody>
              {rel.quotes.map((q) => (
                <tr key={q.supplier} className={cn('border-b border-line', q.chosen && 'bg-accent-soft')}>
                  <td className="py-2 ps-1">{L(supplier(q.supplier).name)}</td>
                  <td className="num py-2 text-end">{f.money(q.amount, po.currency)}{q.amount === low && <span className="ms-1.5 text-[10px] font-medium text-success">{t('کمترین', 'lowest', 'le plus bas')}</span>}</td>
                  <td className="num py-2 text-end">{f.num(q.weeks)}{q.weeks === fast && <span className="ms-1.5 text-[10px] font-medium text-success">{t('سریع‌ترین', 'fastest', 'le plus rapide')}</span>}</td>
                  <td className="py-2 text-end"><span className="inline-flex items-center gap-2"><span className="block h-1.5 w-12 overflow-hidden rounded-full bg-surface-3"><span className="block h-full bg-accent" style={{ width: `${q.score}%` }} /></span><span className="num">{f.num(q.score)}</span></span></td>
                  <td className="py-2 pe-1 text-end">{q.chosen && <Pill tone="accent"><Check className="size-3" />{t('انتخاب‌شده', 'Chosen', 'Retenue')}</Pill>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>
      <Section title={t('رسیدهای کالا', 'Goods receipts', 'Réceptions')} meta={<span className="num">{f.num(rel.receipts.length)}</span>}>
        {rel.receipts.length ? <ul className="divide-y divide-line">{rel.receipts.map((d) => <Doc key={d.no} d={d} />)}</ul> : <Empty>{t('هنوز کالایی دریافت نشده است.', 'Nothing received yet.', 'Rien reçu pour l’instant.')}</Empty>}
      </Section>
      <Section title={t('فاکتورهای تأمین‌کننده', 'Supplier invoices', 'Factures fournisseur')} meta={<span className="num">{t(`${f.pct(po.invoiced)} فاکتورشده`, `${f.pct(po.invoiced)} invoiced`, `${f.pct(po.invoiced)} facturé`)}</span>}>
        {rel.invoices.length ? <ul className="divide-y divide-line">{rel.invoices.map((d) => <Doc key={d.no} d={d} />)}</ul> : <Empty>{t('فاکتوری ثبت نشده است.', 'No invoice yet.', 'Aucune facture.')}</Empty>}
      </Section>
      <Section title={t('پرداخت‌ها', 'Payments', 'Paiements')} meta={<span className="num">{f.num(rel.payments.length)}</span>}>
        {rel.payments.length ? <ul className="divide-y divide-line">{rel.payments.map((d) => <Doc key={d.no} d={d} />)}</ul> : <Empty>{t('پرداختی انجام نشده است؛ پرداخت پس از تطبیق سه‌طرفه زمان‌بندی می‌شود.', 'No payment yet; payments are scheduled after the 3-way match.', 'Aucun paiement ; planifié après rapprochement à 3 voies.')}</Empty>}
      </Section>
    </div>
  );
}

/* ---------------------------------------------------------------- activity: one chatter component */

function Mentions({ text }: { text: string }) {
  const parts = text.split(/(@[A-Z][a-z]+ [A-Z][a-z]+)/g);
  return <>{parts.map((p, i) => (p.startsWith('@') && PEOPLE.some((x) => `@${x.name}` === p) ? <span key={i} className="ltr rounded bg-accent-soft px-1 font-medium text-accent-text">{p}</span> : <span key={i}>{p}</span>))}</>;
}

function Chatter({ po, entries, onPosted }: { po: PO; entries: Entry[]; onPosted: () => void }) {
  const { t, L } = useL();
  const f = useFmt();
  const dg = useDigits();
  const [filter, setFilter] = useState<'all' | 'note' | 'message' | 'change'>('all');
  const [mode, setMode] = useState<'note' | 'message'>('note');
  const [text, setText] = useState('');
  const [mention, setMention] = useState<{ q: string; i: number } | null>(null);
  const ta = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { setText(''); setMention(null); }, [po.id]);

  const matches = mention ? PEOPLE.filter((p) => p.name.toLowerCase().includes(mention.q.toLowerCase())).slice(0, 6) : [];
  const onInput = (v: string, caret: number) => {
    setText(v);
    const m = /@([^\s@]*)$/.exec(v.slice(0, caret));
    setMention(m ? { q: m[1] ?? '', i: 0 } : null);
  };
  const insert = (name: string) => {
    const el = ta.current;
    const caret = el?.selectionStart ?? text.length;
    const before = text.slice(0, caret).replace(/@([^\s@]*)$/, `@${name} `);
    const next = before + text.slice(caret);
    setText(next); setMention(null);
    requestAnimationFrame(() => { el?.focus(); el?.setSelectionRange(before.length, before.length); });
  };
  const post = () => {
    if (!text.trim()) return;
    logEntry(po.id, { kind: mode, who: ME, text: { fa: text, en: text, fr: text } });
    setText(''); setMention(null); onPosted();
  };
  const kindOf = (k: EntryKind) => (k === 'system' ? 'change' : k);
  const shown = entries.filter((e) => filter === 'all' || kindOf(e.kind) === filter).sort((a, b) => (a.at < b.at ? 1 : -1));
  const val = (v: string | undefined) => {
    if (!v) return '—';
    if (v in PO_STATUS) return L(PO_STATUS[v as PoStatus].label);
    if (v in PRIORITY) return L(PRIORITY[v as Priority].label);
    if (/^u\d+$/.test(v)) return person(v).name;
    if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return f.date(v);
    return v;
  };
  const count = (k: 'note' | 'message' | 'change') => entries.filter((e) => kindOf(e.kind) === k).length;

  return (
    <div className="px-4 py-4">
      {/* composer */}
      <div className={cn('rounded-lg border bg-surface', mode === 'message' ? 'border-info' : 'border-line')}>
        <div className="flex items-center justify-between gap-2 border-b border-line px-2 py-1.5">
          <Seg label={t('نوع پیام', 'Message type', 'Type de message')} value={mode} onChange={setMode} items={[
            { v: 'note', l: t('یادداشت داخلی', 'Internal note', 'Note interne'), icon: <StickyNote /> },
            { v: 'message', l: t('پیام به تأمین‌کننده', 'Message to supplier', 'Message au fournisseur'), icon: <Mail /> },
          ]} />
          <span className="hidden text-[11px] text-fg-3 sm:inline"><AtSign className="me-0.5 inline size-3" />{t('برای نام بردن @ بزنید', 'Type @ to mention', 'Tapez @ pour mentionner')}</span>
        </div>
        <div className="relative">
          <textarea ref={ta} value={text} rows={3} onChange={(e) => onInput(e.target.value, e.target.selectionStart)}
            onKeyDown={(e) => {
              if (mention && matches.length) {
                if (e.key === 'ArrowDown') { e.preventDefault(); setMention({ ...mention, i: (mention.i + 1) % matches.length }); return; }
                if (e.key === 'ArrowUp') { e.preventDefault(); setMention({ ...mention, i: (mention.i - 1 + matches.length) % matches.length }); return; }
                if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); insert(matches[mention.i]!.name); return; }
                if (e.key === 'Escape') { e.preventDefault(); setMention(null); return; }
              }
              if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); post(); }
            }}
            placeholder={mode === 'note' ? t('یادداشتی برای همکاران بنویسید…', 'Write a note for your team…', 'Écrivez une note pour l’équipe…') : t(`پیامی به ${L(supplier(po.supplier).name)} بنویسید…`, `Write to ${L(supplier(po.supplier).name)}…`, `Écrire à ${L(supplier(po.supplier).name)}…`)}
            className="block w-full resize-none bg-transparent px-3 py-2 text-sm outline-none placeholder:text-fg-3" aria-label={t('متن', 'Text', 'Texte')} />
          {mention && matches.length > 0 && (
            <ul role="listbox" className="absolute start-2 top-full z-20 mt-1 w-64 rounded-lg border border-line bg-surface p-1 shadow-float">
              {matches.map((p, i) => (
                <li key={p.id} role="option" aria-selected={i === mention.i}>
                  <button type="button" onMouseDown={(e) => { e.preventDefault(); insert(p.name); }} className={cn('flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-start text-sm', i === mention.i ? 'bg-surface-2' : 'hover:bg-surface-2')}>
                    <Av id={p.id} size={20} /><span className="flex-1 truncate">{p.name}</span><span className="truncate text-[11px] text-fg-2">{L(p.role)}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="flex items-center justify-between gap-2 border-t border-line px-2 py-1.5">
          <span className={cn('text-[11px]', mode === 'message' ? 'text-info' : 'text-fg-3')}>
            {mode === 'message' ? <><Mail className="me-1 inline size-3" />{t('تأمین‌کننده این پیام را با ایمیل می‌بیند', 'The supplier receives this by email', 'Le fournisseur le reçoit par e-mail')}</> : <><Lock className="me-1 inline size-3" />{t('فقط همکاران شما می‌بینند', 'Only your colleagues see this', 'Visible uniquement par vos collègues')}</>}
          </span>
          <Button size="xs" variant="primary" onClick={post} disabled={!text.trim()}>{mode === 'message' ? <Send className="size-3" /> : <MessageSquare className="size-3" />}{mode === 'message' ? t('ارسال', 'Send', 'Envoyer') : t('ثبت', 'Post', 'Publier')}<kbd className="ltr hidden text-[10px] opacity-70 sm:inline">⌘↵</kbd></Button>
        </div>
      </div>

      <div className="mt-4 mb-2 flex flex-wrap items-center justify-between gap-2">
        <Seg label={t('فیلتر فعالیت', 'Filter activity', 'Filtrer l’activité')} value={filter} onChange={setFilter} items={[
          { v: 'all', l: t('همه', 'All', 'Tout') },
          { v: 'note', l: <>{t('یادداشت‌ها', 'Notes', 'Notes')} <span className="num text-fg-3">{f.num(count('note'))}</span></> },
          { v: 'message', l: <>{t('پیام‌ها', 'Messages', 'Messages')} <span className="num text-fg-3">{f.num(count('message'))}</span></> },
          { v: 'change', l: <>{t('تغییرات', 'Changes', 'Modifications')} <span className="num text-fg-3">{f.num(count('change'))}</span></> },
        ]} />
      </div>
      <ol className="flex flex-col">
        {shown.map((e) => {
          const who = e.who ? person(e.who).name : e.incoming ? L(supplier(po.supplier).name) : t('سیستم', 'System', 'Système');
          const when = <span className="num text-[11px] text-fg-3">{f.date(e.at)} · {dg(e.at.slice(11, 16))}</span>;
          if (e.kind === 'change' || e.kind === 'system') {
            return (
              <li key={e.id} className="flex items-start gap-2.5 py-2 text-[13px]">
                <span className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full bg-surface-2 text-fg-2"><History className="size-3.5" /></span>
                <div className="min-w-0 flex-1 text-fg-2">
                  <span className="font-medium text-fg">{who}</span>{' '}
                  {e.kind === 'change' ? <>{t('تغییر داد', 'changed', 'a modifié')} <span className="font-medium text-fg">{e.field && L(e.field)}</span>: <span className="line-through decoration-fg-3">{val(e.from)}</span> → <span className="text-fg">{val(e.to)}</span></> : e.text && L(e.text)}
                  <div>{when}</div>
                </div>
              </li>
            );
          }
          const msg = e.kind === 'message';
          return (
            <li key={e.id} className="flex items-start gap-2.5 py-2.5">
              {e.who ? <Av id={e.who} size={24} /> : <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-info-soft text-info"><Mail className="size-3.5" /></span>}
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-x-2 text-[13px]">
                  <span className="font-medium">{who}</span>
                  {msg ? <Pill tone="info"><Mail className="size-3" />{e.incoming ? t('از تأمین‌کننده', 'From supplier', 'Du fournisseur') : t('به تأمین‌کننده', 'To supplier', 'Au fournisseur')}</Pill> : <Pill tone="warning"><StickyNote className="size-3" />{t('داخلی', 'Internal', 'Interne')}</Pill>}
                  {when}
                </div>
                <div className={cn('mt-1 rounded-lg px-3 py-2 text-sm', msg ? 'border border-line bg-surface' : 'bg-warning-soft text-fg')}>{e.text && <Mentions text={L(e.text)} />}</div>
              </div>
            </li>
          );
        })}
        {!shown.length && <li className="py-6 text-center text-sm text-fg-3">{t('موردی نیست.', 'Nothing here.', 'Rien ici.')}</li>}
      </ol>
    </div>
  );
}

/* ---------------------------------------------------------------- files */

const fileIcon = (k: Attachment['kind']) => (k === 'pdf' ? FileText : k === 'sheet' ? FileSpreadsheet : k === 'image' ? FileImage : k === 'drawing' ? PenTool : Mail);
const kindOfName = (n: string): Attachment['kind'] => {
  const x = n.split('.').pop()?.toLowerCase() ?? '';
  return x === 'pdf' ? 'pdf' : ['xls', 'xlsx', 'csv'].includes(x) ? 'sheet' : ['png', 'jpg', 'jpeg', 'gif', 'webp', 'heic'].includes(x) ? 'image' : ['dwg', 'dxf'].includes(x) ? 'drawing' : x === 'eml' || x === 'msg' ? 'mail' : 'pdf';
};

function FilesTab({ po, files }: { po: PO; files: Attachment[] }) {
  const { t } = useL();
  const f = useFmt();
  const [added, setAdded] = useState<Record<string, Attachment[]>>({});
  const [over, setOver] = useState(false);
  const [q, setQ] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const add = (list: FileList | null) => {
    if (!list?.length) return;
    const items = Array.from(list).map((x) => ({ name: x.name, kind: kindOfName(x.name), size: x.size, who: ME, at: TODAY }));
    setAdded((a) => ({ ...a, [po.id]: [...items, ...(a[po.id] ?? [])] }));
  };
  const all = [...(added[po.id] ?? []), ...files].filter((x) => !q || x.name.toLowerCase().includes(q.toLowerCase()));
  const size = (b: number) => (b < 1_000_000 ? `${f.num(Math.max(1, Math.round(b / 1000)))} KB` : `${f.num1(b / 1_000_000)} MB`);
  const kindLabel = (k: Attachment['kind']) => ({ pdf: 'PDF', sheet: t('صفحه‌گسترده', 'Spreadsheet', 'Tableur'), image: t('تصویر', 'Image', 'Image'), drawing: t('نقشه', 'Drawing', 'Plan'), mail: t('ایمیل', 'Email', 'E-mail') }[k]);
  return (
    <div className="px-4 py-4">
      <div onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); add(e.dataTransfer.files); }}
        className={cn('flex flex-col items-center justify-center gap-1.5 rounded-lg border-2 border-dashed px-4 py-6 text-center transition-colors', over ? 'border-accent bg-accent-soft' : 'border-line')}>
        <Upload className="size-5 text-fg-2" />
        <p className="text-sm">{t('فایل را اینجا رها کنید یا', 'Drop files here or', 'Déposez des fichiers ici ou')} <button type="button" onClick={() => input.current?.click()} className="font-medium text-accent-text hover:underline">{t('انتخاب کنید', 'browse', 'parcourez')}</button></p>
        <p className="text-[11px] text-fg-3">{t('در این پیش‌نمایش چیزی بارگذاری نمی‌شود؛ فایل فقط در همین برگه نشان داده می‌شود.', 'Nothing is uploaded in this preview; the file is only listed in this tab.', 'Rien n’est envoyé dans cet aperçu ; le fichier est seulement listé ici.')}</p>
        <input ref={input} type="file" multiple className="hidden" onChange={(e) => { add(e.target.files); e.target.value = ''; }} />
      </div>
      <div className="mt-4 mb-2 flex items-center gap-2">
        <label className="relative flex flex-1 items-center"><Search className="pointer-events-none absolute start-2 size-3.5 text-fg-3" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('جست‌وجوی فایل', 'Search files', 'Rechercher un fichier')} className="h-7 w-full rounded-md border border-line bg-surface ps-7 pe-2 text-xs outline-none focus:border-line-strong" /></label>
        <span className="num text-xs text-fg-2">{f.num(all.length)} <Files className="inline size-3.5" /></span>
      </div>
      <ul className="divide-y divide-line rounded-lg border border-line">
        {all.map((x, i) => { const I = fileIcon(x.kind); return (
          <li key={`${x.name}-${i}`} className="flex items-center gap-3 px-3 py-2.5">
            <span className={cn('flex size-8 shrink-0 items-center justify-center rounded-md', x.kind === 'pdf' ? 'bg-danger-soft text-danger' : x.kind === 'sheet' ? 'bg-success-soft text-success' : x.kind === 'image' ? 'bg-purple-soft text-purple' : x.kind === 'drawing' ? 'bg-info-soft text-info' : 'bg-surface-2 text-fg-2')}><I className="size-4" /></span>
            <div className="min-w-0 flex-1">
              <div className="ltr truncate text-start text-sm font-medium">{x.name}</div>
              <div className="flex flex-wrap items-center gap-x-2 text-[11px] text-fg-2"><span>{kindLabel(x.kind)}</span><span className="num">{size(x.size)}</span><span>{person(x.who).name}</span><span className="num">{f.date(x.at)}</span></div>
            </div>
            <Button variant="ghost" size="icon-sm" aria-label={t('دانلود (پیش‌نمایش)', 'Download (preview)', 'Télécharger (aperçu)')}><Download className="size-4" /></Button>
          </li>
        ); })}
      </ul>
    </div>
  );
}

/* ---------------------------------------------------------------- record screen: compact list + panel */

const LIST_H = 64;

export function RecordScreen() {
  const { t, L } = useL();
  const f = useFmt();
  const { sub } = usePrefs();
  const [rows, setRows] = useState<PO[]>(() => PURCHASE_ORDERS.map((p) => ({ ...p })));
  const [q, setQ] = useState('');
  const [scope, setScope] = useState<'all' | 'open'>('all');
  const [layout, setLayout] = useState<'peek' | 'full'>('peek');
  const list = useMemo(() => {
    const ql = q.trim().toLowerCase();
    return rows.filter((p) => (scope === 'all' || OPEN_STATUSES.includes(p.status))
      && (!ql || p.no.toLowerCase().includes(ql) || L(supplier(p.supplier).name).toLowerCase().includes(ql) || p.cbs.toLowerCase().includes(ql)));
  }, [rows, q, scope, L]);
  const [selId, setSelId] = useState<string>(() => (sub && PURCHASE_ORDERS.some((p) => p.id === sub) ? sub : PURCHASE_ORDERS[11]!.id));
  const idx = Math.max(0, list.findIndex((p) => p.id === selId));
  const po = list[idx] ?? rows.find((p) => p.id === selId) ?? rows[0]!;
  const scroller = useRef<HTMLDivElement>(null);
  const v = useVirtual(scroller, list.length, LIST_H);
  const step = (d: 1 | -1) => {
    const n = Math.min(list.length - 1, Math.max(0, idx + d));
    const next = list[n];
    if (!next) return;
    setSelId(next.id);
    const el = scroller.current;
    if (el) { const top = n * LIST_H; if (top < el.scrollTop) el.scrollTop = top; else if (top + LIST_H > el.scrollTop + el.clientHeight) el.scrollTop = top + LIST_H - el.clientHeight; }
  };
  useEffect(() => { const el = scroller.current; if (el) el.scrollTop = Math.max(0, idx * LIST_H - el.clientHeight / 2); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const onChange = (id: string, patch: Partial<PO>) => setRows((rs) => rs.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  useEffect(() => { if (list.length && !list.some((p) => p.id === selId)) setSelId(list[0]!.id); }, [list, selId]);

  return (
    <Shell full crumbs={[{ label: t('خرید', 'Procurement', 'Achats'), screen: 'grid' }, { label: t('سفارش‌های خرید', 'Purchase orders', 'Commandes'), screen: 'grid' }, { label: <span className="ltr">{po.no}</span> }]}
      actions={<div className="hidden items-center gap-2 md:flex"><Seg label={t('چیدمان', 'Layout', 'Disposition')} value={layout} onChange={setLayout} items={[{ v: 'peek', l: t('فهرست و پنل', 'List and panel', 'Liste et panneau') }, { v: 'full', l: t('تمام‌صفحه', 'Full page', 'Pleine page') }]} /></div>}>
      <div className="flex min-h-0 flex-1">
        {layout === 'peek' && (
          <aside className="hidden w-[340px] shrink-0 flex-col border-e border-line bg-surface md:flex" aria-label={t('سفارش‌ها', 'Orders', 'Commandes')}>
            <div className="flex flex-col gap-2 border-b border-line p-3">
              <div className="flex items-center justify-between"><h1 className="text-sm font-semibold">{t('سفارش‌های خرید', 'Purchase orders', 'Commandes d’achat')}</h1><span className="num text-xs text-fg-2">{f.num(list.length)}</span></div>
              <label className="relative flex items-center"><Search className="pointer-events-none absolute start-2 size-3.5 text-fg-3" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('شماره، تأمین‌کننده، CBS…', 'Number, supplier, CBS…', 'Numéro, fournisseur, CBS…')} className="h-8 w-full rounded-md border border-line bg-surface-2 ps-7 pe-2 text-xs outline-none focus:border-line-strong" /></label>
              <Seg label={t('دامنه', 'Scope', 'Portée')} value={scope} onChange={setScope} items={[{ v: 'all', l: t('همه', 'All', 'Toutes') }, { v: 'open', l: t('باز', 'Open', 'Ouvertes') }]} />
            </div>
            <div ref={scroller} className="thin-scroll min-h-0 flex-1 overflow-y-auto" role="listbox" aria-label={t('سفارش‌ها', 'Orders', 'Commandes')}>
              <div style={{ height: v.before }} />
              {list.slice(v.start, v.end).map((p) => (
                <button key={p.id} type="button" role="option" aria-selected={p.id === po.id} onClick={() => setSelId(p.id)} style={{ height: LIST_H }}
                  className={cn('flex w-full flex-col justify-center gap-1 border-b border-line px-3 text-start', p.id === po.id ? 'bg-accent-soft' : 'hover:bg-surface-2')}>
                  <span className="flex items-center gap-2"><span className="ltr text-[13px] font-medium">{p.no}</span><span className="flex-1" /><span className="num text-[13px]">{f.compactMoney(p.amount, p.currency)}</span></span>
                  <span className="flex items-center gap-2"><span className="min-w-0 flex-1 truncate text-xs text-fg-2">{L(supplier(p.supplier).name)}</span><StatusPill s={p.status} /></span>
                </button>
              ))}
              <div style={{ height: v.after }} />
            </div>
          </aside>
        )}
        <div className={cn('flex min-w-0 flex-1 flex-col', layout === 'full' && 'bg-canvas')}>
          <div className={cn('flex min-h-0 flex-1 flex-col', layout === 'full' && 'mx-auto w-full max-w-[1240px] border-x border-line')}>
            {list.length ? <RecordPanel po={po} index={idx} total={list.length} onStep={step} layout={layout} onLayout={setLayout} onChange={onChange} /> : <p className="p-8 text-center text-sm text-fg-2">{t('سفارشی پیدا نشد.', 'No order found.', 'Aucune commande trouvée.')}</p>}
          </div>
        </div>
      </div>
      <div className="hidden shrink-0 items-center gap-2 border-t border-line bg-surface px-3 py-1.5 text-[11px] text-fg-2 md:flex">
        <ArrowUp className="size-3" /><ArrowDown className="size-3" />{t('با J و K بین سفارش‌ها جابه‌جا شوید', 'Use J and K to move between orders', 'Utilisez J et K pour passer d’une commande à l’autre')}
        <span className="flex-1" /><Concept>{t('داده‌ی نمونه؛ تغییرات فقط در همین برگه', 'Sample data; changes stay in this tab', 'Données d’exemple ; modifications locales')}</Concept>
      </div>
    </Shell>
  );
}

