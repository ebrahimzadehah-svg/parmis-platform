/* Ask PAX showcase — CONCEPT (ADR-019). Opens the shell's Ask PAX panel on arrival and explains the assistant design:
   four entry points, the context it uses (always within the user's permissions), the propose → review → confirm
   pattern with a working example card, permission and audit rules. No AI provider is active and no paid API is
   called: the panel answers with scripted samples and the example below changes nothing. */
import { useEffect, useState, type ReactNode } from 'react';
import {
  ArrowLeft, Building2, Check, CheckCircle2, Command, Database, EyeOff, FileSearch, FolderKanban, History, Home, Keyboard, Layers, Lock, MousePointerClick,
  PanelRight, Pencil, PlugZap, Puzzle, RotateCcw, ScrollText, ShieldCheck, Sparkles, UserCheck, X,
} from 'lucide-react';
import { Button, cn } from '@pax/ui';
import { Shell, useShell } from '../shell/shell';
import { useFmt, useL } from '../lib/i18n';
import { usePrefs } from '../lib/prefs';
import { COMPANY, MODULE_NAMES, project } from '../data/core';
import { Av, Card, Concept, Page, PageTitle, Pill, Seg } from '../ui/kit';
import { useDigits } from './record';

export function AskScreen() {
  const { t, L } = useL();
  const f = useFmt();
  const { go } = usePrefs();
  const { setAsk, askOpen, setPalette } = useShell();
  const dg = useDigits();
  useEffect(() => { setAsk(true); return () => setAsk(false); }, [setAsk]);

  return (
    <Shell crumbs={[{ label: L(COMPANY.name), screen: 'home' }, { label: 'Ask PAX' }]}>
      <Page>
        <PageTitle eyebrow={<span className="inline-flex items-center gap-2">{t('طراحی دستیار', 'Assistant design', 'Conception de l’assistant')} · <span className="ltr">ADR-019</span> <Concept /></span>}
          title="Ask PAX"
          sub={t('دستیار کجا باز می‌شود، چه چیزی را می‌بیند و چگونه تغییر را پیشنهاد می‌کند تا شما تأیید کنید.', 'Where the assistant opens, what it can see, and how it proposes a change for you to confirm.', 'Où l’assistant s’ouvre, ce qu’il voit et comment il propose un changement que vous confirmez.')}
          actions={<Button variant={askOpen ? 'secondary' : 'primary'} size="sm" onClick={() => setAsk(!askOpen)}><PanelRight className="size-3.5" />{askOpen ? t('بستن پنل', 'Close panel', 'Fermer le panneau') : t('باز کردن پنل', 'Open panel', 'Ouvrir le panneau')}<kbd className="ltr text-[10px] opacity-70">⌘J</kbd></Button>} />

        {/* ADR-019: honest state of the provider */}
        <div className="concept-stripe mb-5 flex flex-wrap items-start gap-3 rounded-[var(--radius-card)] border border-dashed border-warning bg-warning-soft px-4 py-3">
          <PlugZap className="mt-0.5 size-5 shrink-0 text-warning" />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-warning">{t('هیچ ارائه‌دهنده‌ی هوش مصنوعی فعال نیست؛ هیچ API پولی فراخوانی نمی‌شود.', 'No AI provider is active; no paid API is called.', 'Aucun fournisseur d’IA n’est actif ; aucune API payante n’est appelée.')}</p>
            <p className="mt-0.5 text-xs text-fg-2">{t('طبق ADR-019 پاسخ‌های پنل نمونه‌های ازپیش‌نوشته‌اند و کارت پیش‌نویس پایین چیزی را تغییر نمی‌دهد. فعال‌سازی ارائه‌دهنده تصمیم جداگانه‌ی مالک است.', 'Per ADR-019 the panel answers with scripted samples and the draft card below changes nothing. Activating a provider is a separate owner decision.', 'Selon l’ADR-019, le panneau répond par des exemples écrits d’avance et la carte ci-dessous ne modifie rien. Activer un fournisseur est une décision distincte du propriétaire.')}</p>
          </div>
          <Concept>{t('مفهومی', 'Concept', 'Concept')}</Concept>
        </div>

        {/* 1. entry points */}
        <SectionTitle n={1} title={t('چهار راه ورود', 'Four entry points', 'Quatre points d’entrée')} sub={t('یک دستیار، همیشه در همان پنل کناری؛ جدا از جست‌وجو (پیدا کردن رکورد) و فرمان‌ها (اجرای کار شناخته‌شده).', 'One assistant, always in the same side panel; separate from search (find a record) and commands (run a known action).', 'Un assistant, toujours dans le même panneau ; distinct de la recherche et des commandes.')} />
        <div className="mb-8 grid gap-3 sm:grid-cols-2 2xl:grid-cols-4">
          <Entry icon={<Keyboard />} title={t('پنل کناری با ⌘J', 'Side panel with ⌘J', 'Panneau latéral ⌘J')} body={t('از هر صفحه؛ زمینه‌ی همان صفحه را با خود می‌برد.', 'From any page; it carries the context of that page.', 'Depuis toute page ; il emporte le contexte de la page.')}
            mock={<div className="flex items-center justify-center gap-1.5 py-3"><kbd className="ltr rounded-md border border-line-strong bg-surface px-2.5 py-1.5 text-sm font-semibold shadow-sm">⌘</kbd><span className="text-fg-3">+</span><kbd className="ltr rounded-md border border-line-strong bg-surface px-2.5 py-1.5 text-sm font-semibold shadow-sm">J</kbd></div>}
            action={<Button size="xs" variant="secondary" onClick={() => setAsk(true)}><MousePointerClick className="size-3" />{t('امتحان کنید', 'Try it', 'Essayer')}</Button>} />
          <Entry icon={<FileSearch />} title={t('دکمه‌ی پرسش روی رکوردها', 'Ask button on records', 'Bouton sur les enregistrements')} body={t('در سربرگ هر رکورد؛ رکورد انتخاب‌شده زمینه‌ی پرسش می‌شود.', 'In every record header; the selected record becomes the context.', 'Dans l’en-tête de chaque enregistrement ; il devient le contexte.')}
            mock={<div className="flex items-center gap-2 rounded-md border border-line bg-surface px-2 py-2"><span className="ltr whitespace-nowrap text-xs font-semibold">PO-2026-1932</span><Pill tone="warning">{t('در انتظار', 'Pending', 'En attente')}</Pill><span className="flex-1" /><span className="inline-flex items-center gap-1 rounded-md px-1.5 py-1 text-[11px] font-medium text-accent-text ring-1 ring-accent"><Sparkles className="size-3" />{t('بپرس', 'Ask', 'Demander')}</span></div>}
            action={<Button size="xs" variant="secondary" onClick={() => go('record')}><ArrowLeft className="size-3 ltr:rotate-180" />{t('روی یک سفارش ببینید', 'See it on an order', 'Voir sur une commande')}</Button>} />
          <Entry icon={<Home />} title={t('کادر پرسش در صفحه‌ی امروز', 'Prompt on Home', 'Invite sur l’accueil')} body={t('برای سؤال‌های روز: چه چیزی منتظر من است؟', 'For day questions: what is waiting for me?', 'Pour les questions du jour : qu’est-ce qui m’attend ?')}
            mock={<div className="flex items-center gap-2 rounded-lg border border-line bg-surface px-2.5 py-2 text-xs text-fg-3"><Sparkles className="size-3.5 text-accent" /><span className="flex-1 truncate">{t('از PAX درباره‌ی امروزتان بپرسید…', 'Ask PAX about your day…', 'Demandez à PAX votre journée…')}</span><span className="rounded bg-surface-2 px-1.5 py-0.5 text-[10px]">↵</span></div>}
            action={<Button size="xs" variant="secondary" onClick={() => go('home')}><ArrowLeft className="size-3 ltr:rotate-180" />{t('رفتن به امروز', 'Go to Home', 'Aller à l’accueil')}</Button>} />
          <Entry icon={<Command />} title={t('گزینه در ⌘K', 'Item in ⌘K', 'Entrée dans ⌘K')} body={t('وقتی فرمان پیدا نشد، همان متن را از PAX بپرسید.', 'When no command matches, ask PAX the same text.', 'Si aucune commande ne correspond, demandez à PAX.')}
            mock={<div className="rounded-md border border-line bg-surface p-1 text-xs"><div className="px-1.5 pb-1 text-[10px] text-fg-3">Ask PAX</div><div className="flex items-center justify-between rounded bg-surface-2 px-1.5 py-1"><span>{t('از PAX بپرس…', 'Ask PAX…', 'Demander à PAX…')}</span><kbd className="ltr text-[10px] text-fg-2">⌘J</kbd></div></div>}
            action={<Button size="xs" variant="secondary" onClick={() => setPalette(true)}><Command className="size-3" />{t('باز کردن ⌘K', 'Open ⌘K', 'Ouvrir ⌘K')}</Button>} />
        </div>

        {/* 2. context */}
        <SectionTitle n={2} title={t('زمینه‌ای که استفاده می‌کند', 'What context it uses', 'Le contexte utilisé')} sub={t('از بیرون به درون؛ و همه‌چیز پس از فیلتر دسترسی شما.', 'From outside in — and everything after your permission filter.', 'De l’extérieur vers l’intérieur — toujours après le filtre de vos droits.')} />
        <ContextDemo />

        {/* 3. propose, review, confirm */}
        <SectionTitle n={3} title={t('پیشنهاد ← بازبینی ← تأیید', 'Propose → review → confirm', 'Proposer → revoir → confirmer')} sub={t('PAX هرگز خودش چیزی را تغییر نمی‌دهد؛ پیش‌نویس می‌سازد و شما تصمیم می‌گیرید.', 'PAX never changes anything by itself; it drafts and you decide.', 'PAX ne modifie jamais rien seul ; il rédige et vous décidez.')} />
        <div className="mb-8 grid gap-4 lg:grid-cols-[minmax(0,320px)_minmax(0,1fr)]">
          <ol className="flex flex-col gap-2">
            {[
              { I: Sparkles, h: t('پیشنهاد', 'Propose', 'Proposer'), b: t('PAX پیش‌نویس تغییر را با منابعش می‌سازد؛ هیچ داده‌ای نوشته نمی‌شود.', 'PAX drafts the change with its sources; nothing is written.', 'PAX rédige le changement avec ses sources ; rien n’est écrit.') },
              { I: FileSearch, h: t('بازبینی', 'Review', 'Revoir'), b: t('تفاوت فیلدها، اثر روی بقیه و منابع را می‌بینید و می‌توانید ویرایش کنید.', 'You see the field diff, the knock-on effects and the sources, and can edit.', 'Vous voyez l’écart des champs, les effets et les sources, et pouvez modifier.') },
              { I: UserCheck, h: t('تأیید', 'Confirm', 'Confirmer'), b: t('تغییر با نام شما و طبق دسترسی شما ثبت می‌شود و در گزارش ممیزی می‌ماند.', 'The change is saved under your name, within your permissions, and audited.', 'Le changement est enregistré sous votre nom, dans vos droits, et audité.') },
            ].map((s, i) => (
              <li key={i} className="flex gap-3 rounded-[var(--radius-card)] border border-line bg-surface p-3">
                <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-accent-soft text-accent-text"><s.I className="size-4" /></span>
                <div><div className="text-sm font-semibold"><span className="num me-1 text-fg-3">{f.num(i + 1)}.</span>{s.h}</div><p className="mt-0.5 text-xs text-fg-2">{s.b}</p></div>
              </li>
            ))}
          </ol>
          <DraftCard />
        </div>

        {/* 4. permissions and audit */}
        <SectionTitle n={4} title={t('دسترسی و ممیزی', 'Permissions and audit', 'Droits et audit')} />
        <div className="mb-6 grid gap-4 lg:grid-cols-2">
          <Card title={t('قواعد دسترسی', 'Permission rules', 'Règles d’accès')} meta={<span className="ltr">AI_ACTION_POLICY</span>}>
            <ul className="flex flex-col gap-2.5 text-sm">
              {[
                { I: Lock, x: t('فقط با دسترسی کاربر کار می‌کند؛ هیچ نقش یا کلید جداگانه‌ای ندارد.', 'Runs only with the user’s own permissions; it has no role or key of its own.', 'Agit uniquement avec les droits de l’utilisateur ; aucun rôle propre.') },
                { I: X, x: t('نمی‌تواند تأیید کند، پرداخت کند، پیام بفرستد یا حذف کند؛ فقط پیش‌نویس.', 'Cannot approve, pay, send or delete — drafts only.', 'Ne peut ni approuver, ni payer, ni envoyer, ni supprimer — brouillons seulement.') },
                { I: Database, x: t('هر پاسخ منابعش را نشان می‌دهد؛ چیزی که منبع ندارد، ادعا نمی‌شود.', 'Every answer shows its sources; nothing is claimed without one.', 'Chaque réponse cite ses sources ; rien sans source.') },
                { I: Building2, x: t('مدیر شرکت می‌تواند دستیار را برای کل شرکت یا هر ماژول خاموش کند.', 'A company admin can turn the assistant off for the company or per module.', 'Un administrateur peut le désactiver pour l’entreprise ou par module.') },
                { I: ShieldCheck, x: t('داده‌های شرکت برای آموزش مدل استفاده نمی‌شود.', 'Company data is not used to train models.', 'Les données ne servent pas à entraîner des modèles.') },
              ].map((r, i) => <li key={i} className="flex gap-2.5"><r.I className="mt-0.5 size-4 shrink-0 text-fg-2" /><span>{r.x}</span></li>)}
            </ul>
          </Card>
          <Card title={t('نمونه‌ی گزارش ممیزی', 'Audit log sample', 'Exemple de journal d’audit')} meta={t('داده‌ی نمونه', 'sample data', 'données d’exemple')} flush>
            <div className="thin-scroll overflow-x-auto">
              <table className="w-full min-w-[460px] text-sm">
                <thead><tr className="border-b border-line text-xs text-fg-2"><th scope="col" className="px-4 py-2 text-start font-medium">{t('زمان', 'Time', 'Heure')}</th><th scope="col" className="px-2 py-2 text-start font-medium">{t('کاربر', 'User', 'Utilisateur')}</th><th scope="col" className="px-2 py-2 text-start font-medium">{t('رویداد', 'Event', 'Événement')}</th><th scope="col" className="px-4 py-2 text-start font-medium">{t('از راه', 'Via', 'Via')}</th></tr></thead>
                <tbody>
                  {[
                    { at: '09:12', who: 'u1', ev: t('پیش‌نویس: جابه‌جایی A-2310 به‌اندازه‌ی ۳ روز', 'Draft: shift A-2310 by 3 days', 'Brouillon : décaler A-2310 de 3 jours'), via: 'ask', tone: 'neutral' as const },
                    { at: '09:14', who: 'u1', ev: t('تأیید شد → برنامه نسخه‌ی ۱۵', 'Confirmed → schedule v15', 'Confirmé → planning v15'), via: 'ask', tone: 'success' as const },
                    { at: '10:02', who: 'u3', ev: t('پیش‌نویس گزارش ماهانه رد شد', 'Monthly report draft discarded', 'Brouillon de rapport rejeté'), via: 'ask', tone: 'neutral' as const },
                    { at: '10:40', who: 'u6', ev: t('تأیید PO-2026-1932', 'Approved PO-2026-1932', 'Approbation PO-2026-1932'), via: 'ui', tone: 'success' as const },
                  ].map((r, i) => (
                    <tr key={i} className="border-b border-line last:border-0">
                      <td className="num px-4 py-2 text-fg-2">{dg(r.at)}</td>
                      <td className="px-2 py-2"><span className="inline-flex items-center gap-1.5"><Av id={r.who} size={18} /></span></td>
                      <td className="px-2 py-2">{r.ev}</td>
                      <td className="px-4 py-2">{r.via === 'ask' ? <Pill tone="accent"><Sparkles className="size-3" />Ask PAX</Pill> : <Pill>{t('رابط کاربری', 'Interface', 'Interface')}</Pill>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="border-t border-line px-4 py-2 text-[11px] text-fg-2"><History className="me-1 inline size-3" />{t('هر پیشنهاد و هر تأیید جدا ثبت می‌شود و نشان «از راه Ask PAX» دارد.', 'Every proposal and every confirmation is logged separately and marked “via Ask PAX”.', 'Chaque proposition et confirmation est journalisée séparément, marquée « via Ask PAX ».')}</p>
          </Card>
        </div>
      </Page>
    </Shell>
  );
}

function SectionTitle({ n, title, sub }: { n: number; title: ReactNode; sub?: ReactNode }) {
  const f = useFmt();
  return (
    <div className="mb-3 flex items-baseline gap-2.5">
      <span className="num flex size-6 shrink-0 items-center justify-center rounded-full bg-surface-3 text-xs font-semibold text-fg-2">{f.num(n)}</span>
      <div><h2 className="text-base font-semibold tracking-tight">{title}</h2>{sub && <p className="mt-0.5 text-sm text-fg-2">{sub}</p>}</div>
    </div>
  );
}

function Entry({ icon, title, body, mock, action }: { icon: ReactNode; title: ReactNode; body: ReactNode; mock: ReactNode; action: ReactNode }) {
  return (
    <div className="flex flex-col gap-3 rounded-[var(--radius-card)] border border-line bg-surface p-4">
      <div className="flex items-center gap-2"><span className="flex size-7 items-center justify-center rounded-md bg-accent-soft text-accent-text [&_svg]:size-4">{icon}</span><h3 className="text-sm font-semibold">{title}</h3></div>
      <div className="rounded-lg bg-surface-2 p-2">{mock}</div>
      <p className="flex-1 text-xs text-fg-2">{body}</p>
      <div>{action}</div>
    </div>
  );
}

function ContextDemo() {
  const { t, L } = useL();
  const [role, setRole] = useState<'pm' | 'site'>('pm');
  const p = project('p1');
  const layers = [
    { I: Building2, k: t('شرکت', 'Company', 'Entreprise'), v: L(COMPANY.name) },
    { I: FolderKanban, k: t('فضای کار', 'Workspace', 'Espace de travail'), v: <><span className="ltr">{p.code}</span>{" "}{L(p.name)}</> },
    { I: Puzzle, k: t('ماژول', 'Module', 'Module'), v: L(MODULE_NAMES['project-controls']) },
    { I: MousePointerClick, k: t('رکورد انتخاب‌شده', 'Selected record', 'Enregistrement sélectionné'), v: <><span className="ltr">A-2310</span>{" "}{t('نصب مبدل‌های حرارتی', 'Install heat exchangers', 'Pose des échangeurs')}</> },
  ];
  const sources = [
    { x: t('برنامه‌ی زمانی و مسیر بحرانی', 'Schedule and critical path', 'Planning et chemin critique'), pm: true, site: true },
    { x: t('گزارش‌های روزانه‌ی کارگاه', 'Site daily reports', 'Rapports journaliers'), pm: true, site: true },
    { x: t('سفارش‌های خرید و تاریخ تحویل', 'Purchase orders and delivery dates', 'Commandes et dates de livraison'), pm: true, site: true },
    { x: t('مبالغ قرارداد و بودجه‌ی CBS', 'Contract values and CBS budget', 'Montants de contrat et budget CBS'), pm: true, site: false },
    { x: t('حقوق و هزینه‌ی نفرات', 'Payroll and people cost', 'Paie et coût du personnel'), pm: false, site: false },
  ];
  return (
    <div className="mb-8 grid gap-4 lg:grid-cols-2">
      <div className="rounded-[var(--radius-card)] border border-line bg-surface p-4">
        <div className="flex flex-col gap-0">
          {layers.map((l, i) => (
            <div key={i} className="rounded-lg border border-line bg-surface-2 p-2.5" style={{ marginInlineStart: i * 18 }}>
              <div className="flex items-center gap-2 text-sm"><l.I className="size-4 text-fg-2" /><span className="text-xs text-fg-2">{l.k}</span><span className="min-w-0 flex-1 truncate font-medium">{l.v}</span></div>
            </div>
          )).reduce<ReactNode[]>((acc, el, i) => (i ? [...acc, <div key={`s${i}`} className="h-1.5" />, el] : [el]), [])}
          <div className="mt-3 flex items-center gap-2 rounded-lg border border-dashed border-accent bg-accent-soft px-3 py-2 text-sm text-accent-text"><Lock className="size-4" />{t('فقط داده‌ای که شما اجازه‌ی دیدنش را دارید', 'Only data you are authorised to see', 'Uniquement les données autorisées pour vous')}</div>
        </div>
        <p className="mt-3 text-xs text-fg-2"><Layers className="me-1 inline size-3.5" />{t('پنل همیشه این زمینه را بالای گفت‌وگو نشان می‌دهد تا معلوم باشد پاسخ از کجا می‌آید.', 'The panel always shows this context above the conversation, so you know where an answer comes from.', 'Le panneau affiche toujours ce contexte au-dessus de la conversation.')}</p>
      </div>
      <div className="rounded-[var(--radius-card)] border border-line bg-surface p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold">{t('چه چیزی در دسترس PAX است؟', 'What can PAX read?', 'Que peut lire PAX ?')}</h3>
          <Seg label={t('نقش', 'Role', 'Rôle')} value={role} onChange={setRole} items={[{ v: 'pm', l: t('مدیر پروژه', 'Project manager', 'Chef de projet') }, { v: 'site', l: t('مهندس کارگاه', 'Site engineer', 'Ingénieur chantier') }]} />
        </div>
        <ul className="divide-y divide-line">
          {sources.map((s) => { const ok = role === 'pm' ? s.pm : s.site; return (
            <li key={s.x} className="flex items-center gap-2.5 py-2 text-sm">
              {ok ? <CheckCircle2 className="size-4 text-success" /> : <EyeOff className="size-4 text-fg-3" />}
              <span className={cn('flex-1', !ok && 'text-fg-3')}>{s.x}</span>
              <span className={cn('text-xs', ok ? 'text-success' : 'text-fg-3')}>{ok ? t('قابل استفاده', 'Usable', 'Utilisable') : t('بدون دسترسی؛ استفاده نمی‌شود', 'No permission — not used', 'Sans droit — non utilisé')}</span>
            </li>
          ); })}
        </ul>
        <p className="mt-3 text-xs text-fg-2">{t('اگر پاسخ به داده‌ای نیاز داشته باشد که نمی‌بینید، PAX همین را می‌گوید و حدس نمی‌زند.', 'If an answer needs data you cannot see, PAX says so instead of guessing.', 'Si une réponse exige des données invisibles pour vous, PAX le dit au lieu de deviner.')}</p>
      </div>
    </div>
  );
}

function DraftCard() {
  const { t } = useL();
  const f = useFmt();
  const [state, setState] = useState<'pending' | 'confirmed' | 'discarded'>('pending');
  const [days, setDays] = useState(3);
  const add = (iso: string, n: number) => { const d = new Date(`${iso}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
  const float = 4 - days;
  const rows: { k: string; from: ReactNode; to: ReactNode; changed: boolean; warn?: boolean }[] = [
    { k: t('شروع A-2310', 'A-2310 start', 'Début A-2310'), from: f.date('2026-12-02'), to: f.date(add('2026-12-02', days)), changed: days !== 0 },
    { k: t('پایان A-2310', 'A-2310 finish', 'Fin A-2310'), from: f.date('2026-12-19'), to: f.date(add('2026-12-19', days)), changed: days !== 0 },
    { k: t('شناوری کل', 'Total float', 'Marge totale'), from: t('۴ روز', '4 d', '4 j'), to: float >= 0 ? `${f.num(float)} ${t('روز', 'd', 'j')}` : t('منفی؛ روی مسیر بحرانی', 'negative — critical', 'négative — critique'), changed: days !== 0, warn: float <= 0 },
    { k: t('شروع پسین A-2320', 'Successor A-2320 start', 'Début du successeur A-2320'), from: f.date('2026-12-20'), to: f.date(add('2026-12-20', Math.max(0, days - 0))), changed: days !== 0 },
    { k: t('پایان پروژه', 'Project finish', 'Fin du projet'), from: f.date('2027-05-30'), to: f.date(add('2027-05-30', Math.max(0, days - 4))), changed: days > 4, warn: days > 4 },
  ];
  return (
    <div className={cn('overflow-hidden rounded-[var(--radius-card)] border bg-surface shadow-float', state === 'confirmed' ? 'border-success' : state === 'discarded' ? 'border-line' : 'border-accent')}>
      <div className="flex flex-wrap items-center gap-2 border-b border-line bg-accent-soft px-4 py-2.5">
        <Sparkles className="size-4 text-accent-text" />
        <span className="text-sm font-semibold text-accent-text">{t(`پیش‌نویس تغییر: جابه‌جایی A-2310 به‌اندازه‌ی +${f.num(days)} روز`, `Draft change: shift A-2310 +${days} days`, `Brouillon : décaler A-2310 de +${days} jours`)}</span>
        <span className="flex-1" />
        <Pill tone={state === 'confirmed' ? 'success' : state === 'discarded' ? 'neutral' : 'accent'}>{state === 'confirmed' ? t('تأیید شد', 'Confirmed', 'Confirmé') : state === 'discarded' ? t('رد شد', 'Discarded', 'Rejeté') : t('منتظر بازبینی شما', 'Awaiting your review', 'En attente de revue')}</Pill>
      </div>
      <div className="px-4 py-3">
        <p className="text-xs text-fg-2">{t('از پرسش شما: «تأخیر تحویل مبدل‌ها را چطور جذب کنیم؟» · برنامه‌ی', 'From your question: “How do we absorb the late heat-exchanger delivery?” · Schedule', 'Depuis votre question : « Comment absorber la livraison tardive des échangeurs ? » · Planning')} <span className="ltr">RF-2041 v14</span></p>
        <div className="thin-scroll mt-3 overflow-x-auto">
          <table className="w-full min-w-[420px] text-sm">
            <thead><tr className="border-b border-line text-xs text-fg-2"><th scope="col" className="py-1.5 text-start font-medium">{t('فیلد', 'Field', 'Champ')}</th><th scope="col" className="py-1.5 text-start font-medium">{t('فعلی', 'Current', 'Actuel')}</th><th scope="col" className="py-1.5 text-start font-medium">{t('پیشنهادی', 'Proposed', 'Proposé')}</th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.k} className="border-b border-line last:border-0">
                  <td className="py-2 text-fg-2">{r.k}</td>
                  <td className={cn('num py-2', r.changed && 'text-fg-3 line-through decoration-danger/60')}>{r.from}</td>
                  <td className={cn('num py-2', r.changed ? (r.warn ? 'font-medium text-danger' : 'font-medium text-success') : 'text-fg-2')}>
                    <span className={cn('rounded px-1 py-0.5', r.changed && (r.warn ? 'bg-danger-soft' : 'bg-success-soft'))}>{r.to}</span>{!r.changed && <span className="ms-1 text-xs">({t('بدون تغییر', 'unchanged', 'inchangé')})</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-1.5 text-[11px]">
          <span className="text-fg-2">{t('منابع:', 'Sources:', 'Sources :')}</span>
          {['RF-2041 · A-2310', 'Schedule v14', 'PO-2026-1932', t('پیام تأمین‌کننده ۳ آذر', 'Supplier message 24 Nov', 'Message fournisseur 24 nov.')].map((s) => <span key={s} className="ltr inline-flex items-center gap-1 rounded bg-surface-2 px-1.5 py-0.5 text-fg-2"><Database className="size-3" />{s}</span>)}
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-3 text-[11px] text-fg-2">
          <span className="inline-flex items-center gap-1 text-success"><ShieldCheck className="size-3.5" />{t('شما اجازه‌ی ویرایش برنامه‌ی RF-2041 را دارید', 'You may edit the RF-2041 schedule', 'Vous pouvez modifier le planning RF-2041')}</span>
          <span className="inline-flex items-center gap-1"><ScrollText className="size-3.5" />{t('پیشنهاد و تصمیم در ممیزی ثبت می‌شود', 'Proposal and decision are audited', 'Proposition et décision auditées')}</span>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2 border-t border-line bg-surface-2 px-4 py-2.5">
        {state === 'pending' ? (
          <>
            <Button size="sm" variant="primary" onClick={() => setState('confirmed')}><Check className="size-3.5" />{t('تأیید', 'Confirm', 'Confirmer')}</Button>
            <Button size="sm" variant="secondary" onClick={() => setState('discarded')}><X className="size-3.5" />{t('رد', 'Discard', 'Rejeter')}</Button>
            <span className="ms-auto inline-flex items-center gap-1.5 text-xs text-fg-2"><Pencil className="size-3" />{t('ویرایش پیش از تأیید:', 'Edit before confirming:', 'Modifier avant de confirmer :')}
              <button type="button" onClick={() => setDays((d) => Math.max(1, d - 1))} className="flex size-6 items-center justify-center rounded border border-line bg-surface hover:border-line-strong" aria-label={t('یک روز کمتر', 'One day less', 'Un jour de moins')}>−</button>
              <span className="num w-10 text-center font-medium text-fg">+{f.num(days)} {t('روز', 'd', 'j')}</span>
              <button type="button" onClick={() => setDays((d) => Math.min(8, d + 1))} className="flex size-6 items-center justify-center rounded border border-line bg-surface hover:border-line-strong" aria-label={t('یک روز بیشتر', 'One day more', 'Un jour de plus')}>+</button>
            </span>
          </>
        ) : (
          <>
            <p className={cn('flex-1 text-xs', state === 'confirmed' ? 'text-success' : 'text-fg-2')}>
              {state === 'confirmed'
                ? <><CheckCircle2 className="me-1 inline size-3.5" />{t('با نام شما (نگار رحیمی) ثبت می‌شد → برنامه نسخه‌ی ۱۵ و رویداد ممیزی «از راه Ask PAX». در این پیش‌نمایش چیزی ذخیره نشد.', 'Would be saved under your name (Negar Rahimi) → schedule v15 and an audit event “via Ask PAX”. Nothing was saved in this preview.', 'Serait enregistré sous votre nom (Negar Rahimi) → planning v15 et un événement d’audit « via Ask PAX ». Rien n’a été enregistré.')}</>
                : t('پیش‌نویس رد شد؛ برنامه دست‌نخورده ماند و رد کردن هم در ممیزی ثبت می‌شود.', 'Draft discarded; the schedule is untouched, and the discard is audited too.', 'Brouillon rejeté ; planning intact, le rejet est aussi audité.')}
            </p>
            <Button size="sm" variant="ghost" onClick={() => { setState('pending'); setDays(3); }}><RotateCcw className="size-3.5" />{t('دوباره', 'Reset', 'Réinitialiser')}</Button>
          </>
        )}
      </div>
    </div>
  );
}
