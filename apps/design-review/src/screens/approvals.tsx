/* Approval workspace (company context): role workspace pattern (Dynamics, Fiori, Maximo). Tiles filter a tabbed list;
   the list sits on the start side, the selected request on the end side with summary, amounts, attachments, the
   workflow as a stepper with the approver's authority limit, the activity thread and the decisions. J/K move, A
   approves, R rejects. Bulk approval only for low-risk items, after a confirmation that lists the totals. */
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle, ArrowLeft, Ban, CalendarClock, Check, CheckCheck, ChevronRight, CircleDot, Clock, CornerUpLeft, FileText, Forward, Hourglass,
  Inbox, Paperclip, Scale, Search, Send, ShieldAlert, Undo2, UserRoundCheck, X,
} from 'lucide-react';
import {
  Button, Checkbox, cn, Dialog, DialogContent, Kbd, Popover, PopoverContent, PopoverTrigger, Tooltip,
} from '@pax/ui';
import { Shell } from '../shell/shell';
import { useL, useFmt, tri } from '../lib/i18n';
import { APPROVALS, PEOPLE, person, project, type Approval, type ApprovalKind } from '../data/core';
import { addDays, approvalDetail, KIND_LABEL, TODAY, type Comment, type StageDef } from '../data/work';
import { Av, Pill } from '../ui/kit';

const ME = 'u1';
const MY_LIMIT = 500_000;
type Tile = 'today' | 'overdue' | 'week' | 'delegated';
type Status = 'pending' | 'approved' | 'rejected' | 'returned' | 'delegated';
type KindTab = 'all' | ApprovalKind;

/* one extra request that Negar submitted herself and that reached her by delegation: shows separation of duties */
const OWN: Approval = { id: 'a9', kind: 'payment', ref: 'EXP-2026-0077', title: tri('هزینه‌ی سفر بازدید کارگاه', 'Expense claim — site visit travel', 'Note de frais — visite de chantier'), project: 'p1', amount: 1_840, requester: ME, age: 1, due: 3, stage: 1, stages: 1 };
const ALL: Approval[] = [...APPROVALS, OWN];

const KIND_ICON: Record<ApprovalKind, typeof FileText> = { payment: Scale, po: Inbox, change: CornerUpLeft, document: FileText, timesheet: Clock, leave: CalendarClock };

interface Row extends Approval { d: ReturnType<typeof approvalDetail>; flow: StageDef[] }

function build(a: Approval): Row {
  const d = approvalDetail(a);
  if (a.id === 'a9') {
    d.delegated = true;
    d.attachments = [{ name: 'train-ticket.pdf', size: '180 KB' }, { name: 'hotel-receipt.pdf', size: '240 KB' }];
    d.summary = tri('سفر دو روزه برای جلسه‌ی پیشرفت با کارفرما در کارگاه؛ رسیدها پیوست است.', 'Two-day trip for the client progress meeting on site; receipts attached.', 'Déplacement de deux jours pour la réunion client sur site ; justificatifs joints.');
  }
  /* the current stage is mine (it is in my queue); keep the others as defined */
  const cur = a.stage - 1;
  const original = d.stages[cur]?.approver ?? 'u3';
  const flow = d.stages.map((s, i) => (i === cur ? { ...s, approver: ME, limit: s.limit ?? (a.amount !== null ? MY_LIMIT : undefined) } : s.approver === ME ? { ...s, approver: original === ME ? 'u2' : original } : s));
  return { ...a, d, flow };
}

export function ApprovalsScreen() {
  const { t, L } = useL();
  const f = useFmt();
  const rows = useMemo(() => ALL.map(build), []);
  const [status, setStatus] = useState<Record<string, Status>>({});
  const [tile, setTile] = useState<Tile | null>(null);
  const [kind, setKind] = useState<KindTab>('all');
  const [q, setQ] = useState('');
  const [sel, setSel] = useState<string>('a3');
  const [checked, setChecked] = useState<Set<string>>(new Set());
  const [bulk, setBulk] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [toast, setToast] = useState<{ text: string; undo?: () => void } | null>(null);
  const [rejecting, setRejecting] = useState<null | 'reject' | 'return'>(null);
  const [threads, setThreads] = useState<Record<string, Comment[]>>({});

  const pending = rows.filter((r) => (status[r.id] ?? 'pending') === 'pending');
  const tileMatch = (r: Row, k: Tile) => (k === 'today' ? r.due === 0 : k === 'overdue' ? r.due < 0 : k === 'week' ? r.due >= 0 && r.due <= 7 : !!r.d.delegated);
  const afterTile = pending.filter((r) => !tile || tileMatch(r, tile));
  const ql = q.trim().toLowerCase();
  const list = afterTile
    .filter((r) => kind === 'all' || r.kind === kind)
    .filter((r) => !ql || [r.ref, r.title.fa, r.title.en, r.title.fr, r.project ? project(r.project).code : '', person(r.requester).name].some((s) => s.toLowerCase().includes(ql)))
    .sort((a, b) => a.due - b.due);
  const current = list.find((r) => r.id === sel) ?? list[0] ?? null;
  const doneToday = Object.values(status).filter((s) => s !== 'pending').length;

  useEffect(() => { if (!toast) return; const h = setTimeout(() => setToast(null), 5000); return () => clearTimeout(h); }, [toast]);

  const decide = (r: Row, s: Status, text: string) => {
    const idx = list.findIndex((x) => x.id === r.id);
    const next = list[idx + 1] ?? list[idx - 1];
    setStatus((m) => ({ ...m, [r.id]: s }));
    setChecked((c) => { const n = new Set(c); n.delete(r.id); return n; });
    if (next) setSel(next.id);
    setRejecting(null);
    setToast({ text, undo: () => { setStatus((m) => ({ ...m, [r.id]: 'pending' })); setSel(r.id); } });
  };
  const approve = (r: Row) => {
    if (r.requester === ME) return;
    decide(r, 'approved', t(`${r.ref} تأیید شد`, `${r.ref} approved`, `${r.ref} approuvé`));
  };

  /* keyboard: J/K move, A approve, R reject, Esc closes the reason box */
  const ref = useRef({ list, current, approve, setRejecting });
  ref.current = { list, current, approve, setRejecting };
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (el.closest('input, textarea, [contenteditable], [role="dialog"]') || e.metaKey || e.ctrlKey || e.altKey) return;
      const { list: l, current: c } = ref.current;
      const i = c ? l.findIndex((x) => x.id === c.id) : -1;
      const k = e.key.toLowerCase();
      if (k === 'j' && l[i + 1]) { setSel(l[i + 1]!.id); e.preventDefault(); }
      else if (k === 'k' && i > 0) { setSel(l[i - 1]!.id); e.preventDefault(); }
      else if (k === 'a' && c) { ref.current.approve(c); e.preventDefault(); }
      else if (k === 'r' && c) { ref.current.setRejecting('reject'); e.preventDefault(); }
      else if (k === 'escape') ref.current.setRejecting(null);
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, []);
  useEffect(() => { document.getElementById(`ap-${current?.id}`)?.scrollIntoView({ block: 'nearest' }); }, [current?.id]);

  const tiles: { k: Tile; l: string; I: typeof Clock; tone: string }[] = [
    { k: 'today', l: t('سررسید امروز', 'Due today', 'Pour aujourd’hui'), I: Hourglass, tone: 'text-warning bg-warning-soft' },
    { k: 'overdue', l: t('گذشته از سررسید', 'Overdue', 'En retard'), I: AlertTriangle, tone: 'text-danger bg-danger-soft' },
    { k: 'week', l: t('این هفته', 'This week', 'Cette semaine'), I: CalendarClock, tone: 'text-info bg-info-soft' },
    { k: 'delegated', l: t('واگذارشده به من', 'Delegated to me', 'Délégués à moi'), I: UserRoundCheck, tone: 'text-purple bg-purple-soft' },
  ];
  const kinds: KindTab[] = ['all', 'payment', 'po', 'change', 'document', 'timesheet', 'leave'];
  const kindLabel = (k: KindTab) => (k === 'all' ? t('همه', 'All', 'Tout') : k === 'po' ? t('سفارش‌های خرید', 'Purchase orders', 'Commandes') : k === 'payment' ? t('پرداخت‌ها', 'Payments', 'Paiements') : k === 'change' ? t('تغییرها', 'Changes', 'Modifications') : k === 'document' ? t('مدارک', 'Documents', 'Documents') : k === 'timesheet' ? t('کارکردها', 'Timesheets', 'Temps') : t('مرخصی', 'Leave', 'Congés'));
  const selectable = list.filter((r) => r.d.lowRisk && r.requester !== ME);
  const checkedRows = list.filter((r) => checked.has(r.id));

  return (
    <Shell full crumbs={[{ label: t('امروز من', 'My day', 'Ma journée'), screen: 'home' }, { label: t('تأییدها', 'Approvals', 'Approbations') }]}>
      <div className="shrink-0 border-b border-line bg-surface px-[var(--page-pad)] pt-4">
        <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-[length:var(--h1)] font-semibold tracking-tight text-fg">{t('میز تأیید', 'Approval workspace', 'Espace d’approbation')}</h1>
            <p className="mt-0.5 text-sm text-fg-2">{t(`${f.num(pending.length)} درخواست منتظر شما · ${f.num(doneToday)} مورد امروز انجام شد`, `${f.num(pending.length)} requests waiting for you · ${f.num(doneToday)} handled today`, `${f.num(pending.length)} demandes en attente · ${f.num(doneToday)} traitées aujourd’hui`)}</p>
          </div>
          <div className="hidden items-center gap-1.5 text-[11px] text-fg-2 lg:flex">
            <Kbd>J</Kbd><Kbd>K</Kbd>{t('جابه‌جایی', 'move', 'naviguer')}<span className="mx-1 text-fg-3">·</span><Kbd>A</Kbd>{t('تأیید', 'approve', 'approuver')}<span className="mx-1 text-fg-3">·</span><Kbd>R</Kbd>{t('رد', 'reject', 'rejeter')}
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
          {tiles.map((x) => {
            const n = pending.filter((r) => tileMatch(r, x.k)).length;
            const on = tile === x.k;
            return (
              <button key={x.k} type="button" aria-pressed={on} onClick={() => setTile(on ? null : x.k)}
                className={cn('flex items-center gap-3 rounded-[var(--radius-card)] border px-3 py-2.5 text-start transition-colors', on ? 'border-accent bg-accent-soft' : 'border-line bg-surface hover:border-line-strong')}>
                <span className={cn('flex size-9 shrink-0 items-center justify-center rounded-lg', x.tone)}><x.I className="size-4" /></span>
                <span className="min-w-0 flex-1"><span className="num block text-xl font-semibold leading-tight text-fg">{f.num(n)}</span><span className="block truncate text-xs text-fg-2">{x.l}</span></span>
                {on && <X className="size-3.5 text-fg-2" aria-label={t('حذف صافی', 'Clear filter', 'Retirer le filtre')} />}
              </button>
            );
          })}
        </div>
        <div role="tablist" aria-label={t('نوع درخواست', 'Request type', 'Type de demande')} className="thin-scroll -mb-px mt-3 flex gap-4 overflow-x-auto">
          {kinds.map((k) => {
            const n = afterTile.filter((r) => k === 'all' || r.kind === k).length;
            return (
              <button key={k} type="button" role="tab" aria-selected={kind === k} onClick={() => setKind(k)}
                className={cn('inline-flex h-9 shrink-0 items-center gap-1.5 border-b-2 text-sm font-medium', kind === k ? 'border-fg text-fg' : 'border-transparent text-fg-2 hover:text-fg')}>
                {kindLabel(k)}<span className="num rounded bg-surface-2 px-1 text-[10px] text-fg-2">{f.num(n)}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex min-h-0 flex-1">
        {/* ---------------- list */}
        <section aria-label={t('فهرست درخواست‌ها', 'Request list', 'Liste des demandes')} className="flex min-h-0 w-full flex-col border-e border-line bg-surface md:w-[420px] md:shrink-0 xl:w-[480px]">
          <div className="flex shrink-0 items-center gap-2 border-b border-line px-3 py-2">
            <Tooltip content={t('انتخاب همه‌ی کم‌ریسک‌ها', 'Select all low-risk', 'Tout sélectionner (faible risque)')}>
              <span><Checkbox aria-label={t('انتخاب همه‌ی کم‌ریسک‌ها', 'Select all low-risk', 'Tout sélectionner')} disabled={!selectable.length}
                checked={selectable.length > 0 && selectable.every((r) => checked.has(r.id)) ? true : checkedRows.length ? 'indeterminate' : false}
                onCheckedChange={(v) => setChecked(v ? new Set(selectable.map((r) => r.id)) : new Set())} /></span>
            </Tooltip>
            <label className="relative flex flex-1 items-center">
              <Search className="pointer-events-none absolute start-2 size-3.5 text-fg-3" />
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('جست‌وجوی شماره، پروژه، درخواست‌کننده', 'Search ref, project, requester', 'Réf., projet, demandeur')} className="h-8 w-full rounded-md border border-line bg-surface ps-7 pe-2 text-sm outline-none focus:border-accent" />
            </label>
          </div>
          {checkedRows.length > 0 && (
            <div className="flex shrink-0 items-center gap-2 border-b border-line bg-accent-soft px-3 py-2 text-sm">
              <span className="num font-medium text-accent-text">{t(`${f.num(checkedRows.length)} انتخاب‌شده`, `${f.num(checkedRows.length)} selected`, `${f.num(checkedRows.length)} sélectionnés`)}</span>
              <span className="num text-xs text-fg-2">{f.money(checkedRows.reduce((s, r) => s + (r.amount ?? 0), 0))}</span>
              <Button size="xs" variant="primary" className="ms-auto" onClick={() => setBulk(true)}><CheckCheck className="size-3" />{t('تأیید گروهی', 'Bulk approve', 'Approuver en lot')}</Button>
              <Button size="xs" variant="ghost" onClick={() => setChecked(new Set())}>{t('لغو', 'Clear', 'Effacer')}</Button>
            </div>
          )}
          <ul className="thin-scroll min-h-0 flex-1 divide-y divide-line overflow-y-auto">
            {list.map((r) => {
              const active = current?.id === r.id;
              const I = KIND_ICON[r.kind];
              const can = r.d.lowRisk && r.requester !== ME;
              return (
                <li key={r.id} id={`ap-${r.id}`} className={cn('relative flex gap-2.5 px-3 py-2.5', active ? 'bg-accent-soft/60' : 'hover:bg-surface-2')}>
                  {active && <span className="absolute inset-y-0 start-0 w-0.5 bg-accent" aria-hidden />}
                  <span className="pt-0.5">
                    {can
                      ? <Checkbox checked={checked.has(r.id)} onCheckedChange={(v) => setChecked((c) => { const n = new Set(c); if (v) n.add(r.id); else n.delete(r.id); return n; })} aria-label={r.ref} />
                      : <Tooltip content={r.requester === ME ? t('درخواست خود شما', 'Your own request', 'Votre propre demande') : t('بررسی تک‌به‌تک لازم است', 'Needs individual review', 'Revue individuelle requise')}><span className="flex size-4 items-center justify-center text-fg-3"><ShieldAlert className="size-3.5" /></span></Tooltip>}
                  </span>
                  <button type="button" onClick={() => { setSel(r.id); setMobileOpen(true); setRejecting(null); }} className="min-w-0 flex-1 text-start" aria-current={active || undefined}>
                    <div className="flex items-center gap-1.5">
                      <I className="size-3.5 shrink-0 text-fg-2" />
                      <span className="ltr shrink-0 text-[11px] font-medium text-fg-2">{r.ref}</span>
                      {r.project && <span className="ltr shrink-0 text-[11px] text-fg-3">{project(r.project).code}</span>}
                      <span className="ms-auto shrink-0"><DuePill due={r.due} /></span>
                    </div>
                    <div className="mt-0.5 truncate text-sm font-medium text-fg">{L(r.title)}</div>
                    <div className="mt-1 flex items-center gap-2 text-[11px] text-fg-2">
                      <Av id={r.requester} size={16} /><span className="truncate">{person(r.requester).name}</span>
                      <span className="num shrink-0">· {t(`${f.num(r.age)} روز`, `${f.num(r.age)} d old`, `${f.num(r.age)} j`)}</span>
                      <span className="num shrink-0">· {t('مرحله', 'Stage', 'Étape')} {f.num(r.stage)}/{f.num(r.stages)}</span>
                      {r.d.delegated && <Pill tone="purple" className="shrink-0">{t('واگذارشده', 'Delegated', 'Délégué')}</Pill>}
                      {r.amount !== null && <span className="num ms-auto shrink-0 text-xs font-semibold text-fg">{f.money(r.amount)}</span>}
                    </div>
                  </button>
                </li>
              );
            })}
            {list.length === 0 && (
              <li className="flex flex-col items-center gap-2 px-6 py-14 text-center">
                <span className="flex size-10 items-center justify-center rounded-full bg-success-soft text-success"><Check className="size-5" /></span>
                <p className="text-sm font-semibold text-fg">{t('چیزی اینجا منتظر نیست', 'Nothing waiting here', 'Rien en attente ici')}</p>
                {(tile || kind !== 'all' || q) && <Button size="sm" variant="ghost" onClick={() => { setTile(null); setKind('all'); setQ(''); }}>{t('پاک کردن صافی‌ها', 'Clear filters', 'Effacer les filtres')}</Button>}
              </li>
            )}
          </ul>
        </section>

        {/* ---------------- detail */}
        <section aria-label={t('جزئیات درخواست', 'Request detail', 'Détail de la demande')}
          className={cn('min-h-0 flex-1 flex-col bg-canvas', mobileOpen ? 'fixed inset-0 z-40 flex md:static md:z-auto' : 'hidden md:flex')}>
          {current ? (
            <Detail key={current.id} r={current} index={list.indexOf(current)} total={list.length}
              thread={[...current.d.thread, ...(threads[current.id] ?? [])]}
              onComment={(text) => setThreads((m) => ({ ...m, [current.id]: [...(m[current.id] ?? []), { who: ME, when: TODAY, kind: 'comment', text: { fa: text, en: text, fr: text } }] }))}
              rejecting={rejecting} setRejecting={setRejecting}
              onApprove={() => approve(current)}
              onReject={(reason) => decide(current, 'rejected', t(`${current.ref} رد شد: ${reason}`, `${current.ref} rejected: ${reason}`, `${current.ref} rejeté : ${reason}`))}
              onReturn={(reason) => decide(current, 'returned', t(`${current.ref} برای اصلاح برگشت: ${reason}`, `${current.ref} returned for correction: ${reason}`, `${current.ref} renvoyé pour correction : ${reason}`))}
              onDelegate={(who) => decide(current, 'delegated', t(`${current.ref} به ${person(who).name} واگذار شد`, `${current.ref} delegated to ${person(who).name}`, `${current.ref} délégué à ${person(who).name}`))}
              onStep={(d) => { const n = list[list.indexOf(current) + d]; if (n) setSel(n.id); }}
              onBack={() => setMobileOpen(false)} />
          ) : (
            <div className="flex flex-1 flex-col items-center justify-center gap-2 p-10 text-center text-sm text-fg-2"><CheckCheck className="size-8 text-success" />{t('همه‌ی درخواست‌های این نما رسیدگی شد.', 'Every request in this view is handled.', 'Toutes les demandes de cette vue sont traitées.')}</div>
          )}
        </section>
      </div>

      <BulkDialog open={bulk} rows={checkedRows} onClose={() => setBulk(false)} onConfirm={() => {
        const ids = checkedRows.map((r) => r.id);
        setStatus((m) => ({ ...m, ...Object.fromEntries(ids.map((id) => [id, 'approved' as Status])) }));
        setChecked(new Set()); setBulk(false);
        setToast({ text: t(`${f.num(ids.length)} درخواست تأیید شد`, `${f.num(ids.length)} requests approved`, `${f.num(ids.length)} demandes approuvées`), undo: () => setStatus((m) => ({ ...m, ...Object.fromEntries(ids.map((id) => [id, 'pending' as Status])) })) });
      }} />

      {toast && (
        <div role="status" className="fixed inset-x-0 bottom-20 z-50 mx-auto flex w-fit max-w-[calc(100vw-32px)] items-center gap-3 rounded-lg bg-fg px-3 py-2 text-sm text-surface shadow-float md:bottom-6">
          <Check className="size-4 shrink-0" /><span className="truncate">{toast.text}</span>
          {toast.undo && <button type="button" onClick={() => { toast.undo!(); setToast(null); }} className="inline-flex shrink-0 items-center gap-1 font-medium underline-offset-2 hover:underline"><Undo2 className="size-3.5" />{t('برگرداندن', 'Undo', 'Annuler')}</button>}
        </div>
      )}
    </Shell>
  );
}

function DuePill({ due }: { due: number }) {
  const { t } = useL();
  const f = useFmt();
  if (due < 0) return <Pill tone="danger"><AlertTriangle className="size-3" /><span className="num">{t(`${f.num(-due)} روز گذشته`, `${f.num(-due)} d overdue`, `${f.num(-due)} j de retard`)}</span></Pill>;
  if (due === 0) return <Pill tone="warning"><Hourglass className="size-3" />{t('امروز', 'Today', 'Aujourd’hui')}</Pill>;
  return <Pill tone="neutral"><Clock className="size-3" /><span className="num">{t(`${f.num(due)} روز`, `in ${f.num(due)} d`, `dans ${f.num(due)} j`)}</span></Pill>;
}

/* ------------------------------------------------------------------ detail */

function Detail({ r, index, total, thread, onComment, rejecting, setRejecting, onApprove, onReject, onReturn, onDelegate, onStep, onBack }: {
  r: Row; index: number; total: number; thread: Comment[]; onComment: (s: string) => void;
  rejecting: null | 'reject' | 'return'; setRejecting: (v: null | 'reject' | 'return') => void;
  onApprove: () => void; onReject: (reason: string) => void; onReturn: (reason: string) => void; onDelegate: (who: string) => void; onStep: (d: -1 | 1) => void; onBack: () => void;
}) {
  const { t, L } = useL();
  const f = useFmt();
  const [reason, setReason] = useState('');
  const [note, setNote] = useState('');
  const own = r.requester === ME;
  const cur = r.stage - 1;
  const myStage = r.flow[cur];
  const limit = myStage?.limit;
  const over = limit !== undefined && r.amount !== null && r.amount > limit;
  const nextStage = r.flow[cur + 1];
  const p = r.project ? project(r.project) : null;
  const I = KIND_ICON[r.kind];
  const amountRows: { l: string; v: number; strong?: boolean }[] = r.amount === null ? [] : r.id === 'a9'
    ? [{ l: t('مبلغ درخواستی', 'Amount claimed', 'Montant demandé'), v: r.amount, strong: true }]
    : r.kind === 'payment'
    ? [{ l: t('مبلغ ناخالص', 'Gross amount', 'Montant brut'), v: r.amount / 0.95 }, { l: t('کسر حسن انجام کار ۵٪', 'Retention 5%', 'Retenue 5 %'), v: -r.amount / 0.95 * 0.05 }, { l: t('قابل پرداخت', 'Payable', 'À payer'), v: r.amount, strong: true }]
    : r.kind === 'po'
      ? [{ l: t('مبلغ سفارش', 'Order value', 'Montant commande'), v: r.amount, strong: true }, { l: t('مانده‌ی بودجه‌ی خط CBS', 'Remaining CBS budget', 'Budget CBS restant'), v: r.amount * 2.6 }]
      : [{ l: t('اثر هزینه‌ای', 'Cost impact', 'Impact coût'), v: r.amount, strong: true }, { l: t('از ذخیره‌ی اقتضائی', 'From contingency', 'Sur provisions'), v: r.amount * 0.7 }];

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <header className="flex shrink-0 items-center gap-2 border-b border-line bg-surface px-4 py-2">
        <button type="button" onClick={onBack} className="rounded-md p-1 text-fg-2 hover:bg-surface-2 md:hidden" aria-label={t('بازگشت', 'Back', 'Retour')}><ArrowLeft className="size-4 rtl:-scale-x-100" /></button>
        <I className="size-4 text-fg-2" />
        <span className="text-xs text-fg-2">{L(KIND_LABEL[r.kind])}</span>
        <span className="ltr text-xs font-medium text-fg">{r.ref}</span>
        <span className="num ms-auto text-xs text-fg-2">{f.num(index + 1)} / {f.num(total)}</span>
        <Tooltip content={t('قبلی', 'Previous', 'Précédent')} shortcut="K"><Button size="icon-xs" variant="ghost" disabled={index <= 0} onClick={() => onStep(-1)} aria-label={t('قبلی', 'Previous', 'Précédent')}><ChevronRight className="size-4 -rotate-90" /></Button></Tooltip>
        <Tooltip content={t('بعدی', 'Next', 'Suivant')} shortcut="J"><Button size="icon-xs" variant="ghost" disabled={index >= total - 1} onClick={() => onStep(1)} aria-label={t('بعدی', 'Next', 'Suivant')}><ChevronRight className="size-4 rotate-90" /></Button></Tooltip>
      </header>

      <div className="thin-scroll min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto flex max-w-[880px] flex-col gap-4 p-4 md:p-5">
          <div>
            <h2 className="text-lg font-semibold tracking-tight text-fg">{L(r.title)}</h2>
            <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-fg-2">
              <span className="inline-flex items-center gap-1.5"><Av id={r.requester} size={18} />{person(r.requester).name} · {L(person(r.requester).role)}</span>
              {p && <span><span className="ltr">{p.code}</span> · {L(p.name)}</span>}
              <span className="num">{t('ارسال', 'Submitted', 'Soumis')} {f.date(addDays(TODAY, -r.age))}</span>
              <DuePill due={r.due} />
            </div>
          </div>

          {own && (
            <div role="alert" className="flex items-start gap-2.5 rounded-lg border border-danger/40 bg-danger-soft px-3 py-2.5 text-sm">
              <Ban className="mt-0.5 size-4 shrink-0 text-danger" />
              <div><div className="font-semibold text-danger">{t('تفکیک وظایف', 'Separation of duties', 'Séparation des tâches')}</div>
                <p className="text-fg">{t('این درخواست را خود شما ثبت کرده‌اید، پس نمی‌توانید آن را تأیید کنید. آن را به تأییدکننده‌ی دیگری واگذار کنید.', 'You submitted this request, so you cannot approve it. Delegate it to another approver.', 'Vous avez soumis cette demande : vous ne pouvez pas l’approuver. Déléguez-la à un autre approbateur.')}</p></div>
            </div>
          )}

          {/* workflow */}
          <section className="rounded-[var(--radius-card)] border border-line bg-surface p-4">
            <h3 className="mb-3 text-xs font-semibold text-fg-2">{t('گردش تأیید', 'Approval flow', 'Circuit d’approbation')}</h3>
            <ol className="flex items-start">
              <Step state="done" label={t('ثبت', 'Submitted', 'Soumis')} who={r.requester} first />
              {r.flow.map((s, i) => <Step key={i} state={i < cur ? 'done' : i === cur ? 'current' : 'next'} label={L(s.name)} who={s.approver} me={s.approver === ME} />)}
              <Step state="next" label={t('پایان', 'Completed', 'Terminé')} last />
            </ol>
            {limit !== undefined && r.amount !== null && (
              <p className={cn('mt-3 flex items-start gap-1.5 rounded-md px-2.5 py-1.5 text-xs', over ? 'bg-warning-soft text-fg' : 'bg-surface-2 text-fg-2')}>
                <Scale className={cn('mt-0.5 size-3.5 shrink-0', over ? 'text-warning' : 'text-fg-2')} />
                <span><span className="num font-medium">{t(`سقف تأیید شما ${f.money(limit)}`, `Your approval limit ${f.money(limit)}`, `Votre plafond d’approbation ${f.money(limit)}`)}</span>
                  {' · '}{over
                    ? t(`این مبلغ بالاتر از سقف شماست؛ پس از تأیید شما به ${nextStage ? person(nextStage.approver).name : 'مدیرعامل'} می‌رود.`, `This amount exceeds your limit; after your approval it goes to ${nextStage ? person(nextStage.approver).name : 'the managing director'}.`, `Montant au-dessus de votre plafond ; après votre accord il passe à ${nextStage ? person(nextStage.approver).name : 'la direction'}.`)
                    : t('در حد اختیار شما.', 'Within your authority.', 'Dans votre délégation.')}</span>
              </p>
            )}
          </section>

          <div className="grid gap-4 lg:grid-cols-5">
            <section className="rounded-[var(--radius-card)] border border-line bg-surface p-4 lg:col-span-3">
              <h3 className="mb-2 text-xs font-semibold text-fg-2">{t('خلاصه', 'Summary', 'Résumé')}</h3>
              <p className="text-sm leading-relaxed text-fg">{L(r.d.summary)}</p>
              {amountRows.length > 0 && (
                <dl className="mt-3 divide-y divide-line rounded-lg border border-line">
                  {amountRows.map((a) => <div key={a.l} className="flex items-center justify-between px-3 py-1.5 text-sm"><dt className="text-fg-2">{a.l}</dt><dd className={cn('num', a.strong ? 'font-semibold text-fg' : 'text-fg')}>{f.money(a.v)}</dd></div>)}
                </dl>
              )}
              {own ? null : r.d.lowRisk ? <Pill tone="success" className="mt-3">{t('کم‌ریسک: تأیید گروهی مجاز است', 'Low risk: bulk approval allowed', 'Faible risque : lot autorisé')}</Pill> : <Pill tone="warning" className="mt-3"><ShieldAlert className="size-3" />{t('بررسی تک‌به‌تک', 'Individual review', 'Revue individuelle')}</Pill>}
            </section>
            <section className="rounded-[var(--radius-card)] border border-line bg-surface p-4 lg:col-span-2">
              <h3 className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-fg-2"><Paperclip className="size-3.5" />{t('پیوست‌ها', 'Attachments', 'Pièces jointes')} <span className="num">{f.num(r.d.attachments.length)}</span></h3>
              {r.d.attachments.length === 0 ? <p className="text-xs text-fg-3">{t('بدون پیوست', 'No attachments', 'Aucune pièce jointe')}</p> : (
                <ul className="flex flex-col gap-1.5">
                  {r.d.attachments.map((a) => (
                    <li key={a.name}><button type="button" className="flex w-full items-center gap-2 rounded-md border border-line px-2 py-1.5 text-start hover:bg-surface-2">
                      <FileText className="size-4 shrink-0 text-fg-2" /><span className="ltr min-w-0 flex-1 truncate text-xs text-fg">{a.name}</span><span className="ltr shrink-0 text-[10px] text-fg-3">{a.size}</span>
                    </button></li>
                  ))}
                </ul>
              )}
            </section>
          </div>

          {/* activity */}
          <section className="rounded-[var(--radius-card)] border border-line bg-surface p-4">
            <h3 className="mb-3 text-xs font-semibold text-fg-2">{t('گفت‌وگو و سابقه', 'Comments and activity', 'Commentaires et activité')}</h3>
            <ol className="flex flex-col gap-3">
              {thread.map((c, i) => (
                <li key={i} className="flex gap-2.5">
                  {c.kind === 'event' ? <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-surface-2 text-fg-2"><CircleDot className="size-3" /></span> : <Av id={c.who} size={24} />}
                  <div className="min-w-0 flex-1 text-sm">
                    <span className="font-medium text-fg">{person(c.who).name}</span>{' '}
                    {c.kind === 'event' ? <span className="text-fg-2">{L(c.text)}</span> : null}
                    <span className="num ms-2 text-[11px] text-fg-3">{f.dateShort(c.when)}</span>
                    {c.kind === 'comment' && <p className="mt-0.5 rounded-lg bg-surface-2 px-3 py-2 text-fg">{L(c.text)}</p>}
                  </div>
                </li>
              ))}
            </ol>
            <form className="mt-3 flex items-center gap-2" onSubmit={(e) => { e.preventDefault(); if (note.trim()) { onComment(note.trim()); setNote(''); } }}>
              <Av id={ME} size={24} />
              <input value={note} onChange={(e) => setNote(e.target.value)} placeholder={t('نظر بنویسید؛ با @ کسی را خبر کنید', 'Write a comment; @ to mention', 'Écrire un commentaire ; @ pour mentionner')} className="h-8 min-w-0 flex-1 rounded-md border border-line bg-surface px-2.5 text-sm outline-none focus:border-accent" />
              <Button size="icon-sm" variant="ghost" type="submit" aria-label={t('ارسال', 'Send', 'Envoyer')}><Send className="size-4 rtl:-scale-x-100" /></Button>
            </form>
          </section>
        </div>
      </div>

      {/* decision bar */}
      <footer className="shrink-0 border-t border-line bg-surface px-4 py-3">
        {rejecting ? (
          <form className="flex flex-col gap-2" onSubmit={(e) => { e.preventDefault(); if (reason.trim().length >= 5) (rejecting === 'reject' ? onReject : onReturn)(reason.trim()); }}>
            <label className="text-xs font-medium text-fg-2">{rejecting === 'reject' ? t('دلیل رد (الزامی؛ برای درخواست‌کننده فرستاده می‌شود)', 'Reason for rejection (required; sent to the requester)', 'Motif du rejet (obligatoire ; envoyé au demandeur)') : t('چه چیزی باید اصلاح شود؟ (الزامی)', 'What needs correcting? (required)', 'Que faut-il corriger ? (obligatoire)')}</label>
            <textarea autoFocus rows={2} value={reason} onChange={(e) => setReason(e.target.value)} className="rounded-md border border-line bg-surface px-2.5 py-2 text-sm outline-none focus:border-accent" />
            <div className="flex justify-end gap-2">
              <Button size="sm" variant="ghost" onClick={() => { setRejecting(null); setReason(''); }}>{t('انصراف', 'Cancel', 'Annuler')} <Kbd>Esc</Kbd></Button>
              <Button size="sm" variant={rejecting === 'reject' ? 'danger' : 'primary'} type="submit" disabled={reason.trim().length < 5}>{rejecting === 'reject' ? t('رد درخواست', 'Reject request', 'Rejeter') : t('برگرداندن برای اصلاح', 'Return for correction', 'Renvoyer pour correction')}</Button>
            </div>
          </form>
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            <Tooltip content={own ? t('تفکیک وظایف: درخواست خود شما', 'Separation of duties: your own request', 'Séparation des tâches') : t('تأیید', 'Approve', 'Approuver')} shortcut={own ? undefined : 'A'}>
              <span><Button variant="primary" onClick={onApprove} disabled={own}><Check className="size-4" />{over ? t('تأیید و ارسال به مرحله‌ی بعد', 'Approve and escalate', 'Approuver et transmettre') : t('تأیید', 'Approve', 'Approuver')}</Button></span>
            </Tooltip>
            <Tooltip content={t('رد', 'Reject', 'Rejeter')} shortcut="R"><Button variant="danger" onClick={() => setRejecting('reject')}><X className="size-4" />{t('رد', 'Reject', 'Rejeter')}</Button></Tooltip>
            <Button onClick={() => setRejecting('return')}><CornerUpLeft className="size-4" />{t('برگشت برای اصلاح', 'Return for correction', 'Renvoyer')}</Button>
            <Popover>
              <PopoverTrigger asChild><Button variant="ghost"><Forward className="size-4 rtl:-scale-x-100" />{t('واگذاری', 'Delegate', 'Déléguer')}</Button></PopoverTrigger>
              <PopoverContent align="start" className="w-64 p-1">
                <div className="px-2 py-1.5 text-[11px] font-medium text-fg-2">{t('واگذاری به تأییدکننده‌ای با همین اختیار', 'Delegate to an approver with the same authority', 'Déléguer à un approbateur de même niveau')}</div>
                {PEOPLE.filter((x) => x.id !== ME && x.id !== r.requester).slice(0, 5).map((x) => (
                  <button key={x.id} type="button" onClick={() => onDelegate(x.id)} className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-start text-sm hover:bg-surface-2"><Av id={x.id} size={20} /><span className="flex-1 truncate">{x.name}</span><span className="truncate text-[11px] text-fg-2">{L(x.role)}</span></button>
                ))}
              </PopoverContent>
            </Popover>
            <span className="ms-auto hidden items-center gap-1 text-[11px] text-fg-3 xl:flex"><Kbd>J</Kbd><Kbd>K</Kbd><Kbd>A</Kbd><Kbd>R</Kbd></span>
          </div>
        )}
      </footer>
    </div>
  );
}

function Step({ state, label, who, me, first, last }: { state: 'done' | 'current' | 'next'; label: string; who?: string; me?: boolean; first?: boolean; last?: boolean }) {
  const { t } = useL();
  return (
    <li className="relative flex min-w-0 flex-1 flex-col items-center text-center">
      {!first && <span aria-hidden className={cn('absolute top-3 h-0.5 w-1/2 end-1/2', state === 'next' ? 'bg-line' : 'bg-success')} />}
      {!last && <span aria-hidden className={cn('absolute top-3 h-0.5 w-1/2 start-1/2', state === 'done' ? 'bg-success' : 'bg-line')} />}
      <span className={cn('relative z-10 flex size-6 items-center justify-center rounded-full border-2 bg-surface',
        state === 'done' ? 'border-success bg-success text-white' : state === 'current' ? 'border-accent text-accent' : 'border-line text-fg-3')}>
        {state === 'done' ? <Check className="size-3.5" /> : state === 'current' ? <span className="size-2 rounded-full bg-accent" /> : <span className="size-1.5 rounded-full bg-line-strong" />}
      </span>
      <span className={cn('mt-1.5 line-clamp-2 px-1 text-[11px] leading-tight', state === 'current' ? 'font-semibold text-fg' : 'text-fg-2')}>{label}</span>
      {who && <span className="mt-1 flex items-center gap-1 text-[10px] text-fg-3"><Av id={who} size={16} /><span className="hidden truncate sm:inline">{me ? t('شما', 'You', 'Vous') : person(who).name.split(' ')[0]}</span></span>}
      <span className="sr-only">{state === 'done' ? t('انجام شد', 'done', 'fait') : state === 'current' ? t('مرحله‌ی جاری', 'current', 'en cours') : t('بعدی', 'next', 'suivant')}</span>
    </li>
  );
}

function BulkDialog({ open, rows, onClose, onConfirm }: { open: boolean; rows: Row[]; onClose: () => void; onConfirm: () => void }) {
  const { t, L } = useL();
  const f = useFmt();
  const total = rows.reduce((s, r) => s + (r.amount ?? 0), 0);
  const byKind = Object.entries(rows.reduce<Record<string, { n: number; v: number }>>((m, r) => { const k = r.kind; m[k] = { n: (m[k]?.n ?? 0) + 1, v: (m[k]?.v ?? 0) + (r.amount ?? 0) }; return m; }, {}));
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent title={t('تأیید گروهی', 'Bulk approve', 'Approbation en lot')} description={t('فقط درخواست‌های کم‌ریسک در تأیید گروهی شرکت می‌کنند.', 'Only low-risk requests can be approved in bulk.', 'Seules les demandes à faible risque sont approuvables en lot.')} closeLabel={t('بستن', 'Close', 'Fermer')}>
        <div className="flex flex-col gap-3 p-4">
          <ul className="max-h-56 divide-y divide-line overflow-y-auto rounded-lg border border-line">
            {rows.map((r) => (
              <li key={r.id} className="flex items-center gap-2 px-3 py-2 text-sm"><span className="ltr shrink-0 text-xs text-fg-2">{r.ref}</span><span className="min-w-0 flex-1 truncate text-fg">{L(r.title)}</span><span className="num shrink-0 font-medium">{r.amount !== null ? f.money(r.amount) : '—'}</span></li>
            ))}
          </ul>
          <dl className="grid grid-cols-2 gap-2 text-sm">
            {byKind.map(([k, v]) => <div key={k} className="flex justify-between rounded-md bg-surface-2 px-2.5 py-1.5"><dt className="text-fg-2">{L(KIND_LABEL[k as ApprovalKind])} <span className="num">×{f.num(v.n)}</span></dt><dd className="num">{v.v ? f.money(v.v) : '—'}</dd></div>)}
          </dl>
          <div className="flex items-center justify-between border-t border-line pt-3">
            <span className="text-sm text-fg-2">{t('جمع', 'Total', 'Total')} <span className="num ms-1 text-base font-semibold text-fg">{f.money(total)}</span> <span className="num text-xs">· {t(`${f.num(rows.length)} درخواست`, `${f.num(rows.length)} requests`, `${f.num(rows.length)} demandes`)}</span></span>
            <div className="flex gap-2"><Button size="sm" variant="ghost" onClick={onClose}>{t('انصراف', 'Cancel', 'Annuler')}</Button><Button size="sm" variant="primary" onClick={onConfirm}><CheckCheck className="size-3.5" />{t(`تأیید ${f.num(rows.length)} مورد`, `Approve ${f.num(rows.length)}`, `Approuver ${f.num(rows.length)}`)}</Button></div>
          </div>
          <p className="text-[11px] text-fg-3">{t('هر تأیید جداگانه با نام شما در سابقه‌ی هر درخواست ثبت می‌شود.', 'Each approval is recorded separately under your name in each request’s history.', 'Chaque approbation est tracée séparément à votre nom.')}</p>
        </div>
      </DialogContent>
    </Dialog>
  );
}

