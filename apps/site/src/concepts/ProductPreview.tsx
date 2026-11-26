import { DirectionProvider } from '@radix-ui/react-direction';
import { Bell, Building2, ChevronRight, Home, Inbox, ListTodo, Search } from 'lucide-react';
import { ApprovalTimeline, Avatar, Badge, Code, HBars, KpiTile, Kbd, NavItem, Panel, PaxMonogram, Progress, type Tone } from '@pax/ui';
import { Glyph } from './Glyph';
import type { CLang } from './content';

/* Concept product preview: static composition of real @pax/ui components with synthetic data (no client JS).
   Inert and labelled "Concept preview" by the caller. Screens: company overview, finance vouchers, procurement,
   approval record. Amounts in EUR (fictional), Persian digits and Solar Hijri dates in Persian. */

export type Screen = 'overview' | 'finance' | 'procurement' | 'approvals';

const S = {
  en: {
    company: 'Demo Holding', search: 'Search', home: 'Home', tasks: 'My tasks', approvals: 'Approvals', notifications: 'Notifications', modules: 'Modules',
    projects: 'Projects (optional)', noProject: 'No project · company-wide', companyWide: 'Company-wide',
    mods: { finance: 'Finance', procurement: 'Procurement', hr: 'HR', 'hse-quality': 'HSEQ' } as Record<string, string>,
    crumbs: { overview: ['Home', 'Overview'], finance: ['Finance', 'Vouchers'], procurement: ['Procurement', 'Requests & orders'], approvals: ['Approvals', 'PR-0412'] },
    greeting: 'Good morning, Lena', date: 'Wednesday 26 November',
    kpis: [
      ['Cash position', '€4.82M', '+3.1% vs last month', 'success'], ['Pending approvals', '6', '2 due today', 'warning'],
      ['Open purchase orders', '23', '€612,400 committed', ''], ['HSE observations (month)', '14', '3 open actions', ''],
    ] as [string, string, string, string][],
    waiting: 'Waiting for your approval', approve: 'Approve', review: 'Review',
    queue: [
      ['PR-0412', 'Laptops for new hires', 'procurement', '€18,400', 'Step 2 of 3'],
      ['INV-2291', 'Supplier invoice, office services', 'finance', '€42,900', 'Review'],
      ['LV-0087', 'Leave request, 5 days', 'hr', '', 'Waiting'],
      ['NCR-031', 'Non-conformity close-out', 'hse-quality', '', 'Waiting'],
    ],
    activity: 'Activity', acts: [
      ['Voucher V-1184 created from November payroll', 'hr', '09:12'],
      ['PO-0388 approved · commitment €12,750 recorded', 'procurement', '08:47'],
      ['Goods received for PO-0371', 'procurement', 'Yesterday'],
      ['Inspection IN-219 completed', 'hse-quality', 'Yesterday'],
    ],
    cash: 'Cash in and out', cashIn: 'In', cashOut: 'Out', months: ['Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov'],
    vouchers: 'Vouchers', vCount: '1,184', views: ['All', 'Draft', 'In approval', 'Posted'],
    cols: ['No.', 'Date', 'Description', 'Source', 'Amount', 'Status'],
    rows: [
      ['V-1184', '26 Nov', 'November payroll accrual', 'hr', true, '€284,310', 'posted'],
      ['V-1183', '26 Nov', 'Supplier invoice INV-2291', 'finance', false, '€42,900', 'approval'],
      ['V-1182', '25 Nov', 'Commitment for PO-0388', 'procurement', true, '€12,750', 'posted'],
      ['V-1181', '25 Nov', 'Customer invoice CI-0207', 'contracts', true, '€212,500', 'posted'],
      ['V-1180', '24 Nov', 'Petty cash replenishment', 'finance', false, '€1,800', 'draft'],
      ['V-1179', '24 Nov', 'Subcontract statement SC-0087', 'subcontracts', true, '€64,200', 'approval'],
    ] as [string, string, string, string, boolean, string, string][],
    total: 'Total (6)', totalV: '€618,460', auto: 'Auto',
    status: { posted: 'Posted', approval: 'In approval', draft: 'Draft' } as Record<string, string>,
    srcMod: { hr: 'HR', finance: 'Finance', procurement: 'Procurement', contracts: 'Contracts', subcontracts: 'Subcontracts' } as Record<string, string>,
    aging: 'Payables by age', agingRows: [['Current', 412], ['1–30 days', 236], ['31–60 days', 88], ['61–90 days', 31], ['90+ days', 12]] as [string, number][],
    agingFmt: (v: number) => `€${v}k`,
    procTitle: 'Requests & orders', procCount: '64', stages: ['Request', 'Approval', 'Order', 'Received', 'Invoiced'],
    pcols: ['No.', 'Item', 'Supplier', 'Amount', 'Stage'],
    prows: [
      ['PR-0412', 'Laptops (12)', '—', '€18,400', 2, 'In approval', 'info'],
      ['PO-0388', 'Safety equipment', 'Sample Safety Co.', '€12,750', 3, 'Ordered · committed', 'accent'],
      ['PO-0371', 'Spare parts', 'Sample Parts Co.', '€8,930', 4, 'Received', 'success'],
      ['PO-0365', 'Office furniture', 'Sample Interiors', '€21,600', 5, 'Invoiced', 'purple'],
    ] as [string, string, string, string, number, string, Tone][],
    commit: 'Commitments this month', commitV: '€146,200', commitSub: 'Recorded in Finance on PO approval',
    pr: { kind: 'Purchase request', title: 'Laptops for new hires', amount: '€18,400', fields: [['Requested by', 'Sara M.'], ['Cost centre', 'IT'], ['Needed by', '10 Dec'], ['Project', 'None (company-level)']] },
    steps: [
      { title: 'Submitted', actor: 'Sara M. · Requester', when: '24 Nov', state: 'done' },
      { title: 'Department manager', actor: 'Omid R.', when: '25 Nov', state: 'done', comment: 'Within the IT budget.' },
      { title: 'Finance review', actor: 'You', when: 'Waiting for you', state: 'current' },
      { title: 'Approval authority', actor: 'CFO · above €15,000', when: 'Next', state: 'upcoming' },
    ],
    sod: 'Separation of duties: a requester cannot approve their own request.', returnL: 'Return', approval: 'Approval',
  },
  fa: {
    company: 'هلدینگ نمونه', search: 'جست‌وجو', home: 'خانه', tasks: 'کارهای من', approvals: 'تأییدها', notifications: 'اعلان‌ها', modules: 'ماژول‌ها',
    projects: 'پروژه‌ها (اختیاری)', noProject: 'بدون پروژه · سطح شرکت', companyWide: 'سطح شرکت',
    mods: { finance: 'مالی', procurement: 'خرید', hr: 'منابع انسانی', 'hse-quality': 'HSE و کیفیت' } as Record<string, string>,
    crumbs: { overview: ['خانه', 'نمای کلی'], finance: ['مالی', 'اسناد'], procurement: ['خرید', 'درخواست‌ها و سفارش‌ها'], approvals: ['تأییدها', 'PR-0412'] },
    greeting: 'صبح بخیر، لنا', date: 'چهارشنبه ۵ آذر',
    kpis: [
      ['موجودی نقد', '۴٫۸۲ میلیون €', '۳٫۱٪+ نسبت به ماه قبل', 'success'], ['تأییدهای در انتظار', '۶', '۲ مورد مهلتش امروز است', 'warning'],
      ['سفارش‌های باز', '۲۳', '۶۱۲٬۴۰۰ € تعهد', ''], ['مشاهدات HSE (ماه)', '۱۴', '۳ اقدام باز', ''],
    ] as [string, string, string, string][],
    waiting: 'در انتظار تأیید شما', approve: 'تأیید', review: 'بررسی',
    queue: [
      ['PR-0412', 'لپ‌تاپ برای کارکنان جدید', 'procurement', '۱۸٬۴۰۰ €', 'گام ۲ از ۳'],
      ['INV-2291', 'فاکتور خرید، خدمات اداری', 'finance', '۴۲٬۹۰۰ €', 'بررسی'],
      ['LV-0087', 'درخواست مرخصی، ۵ روز', 'hr', '', 'در انتظار'],
      ['NCR-031', 'بستن عدم‌انطباق', 'hse-quality', '', 'در انتظار'],
    ],
    activity: 'فعالیت‌ها', acts: [
      ['سند V-1184 از حقوق آبان ساخته شد', 'hr', '۰۹:۱۲'],
      ['سفارش PO-0388 تأیید شد · تعهد ۱۲٬۷۵۰ € ثبت شد', 'procurement', '۰۸:۴۷'],
      ['رسید کالای سفارش PO-0371', 'procurement', 'دیروز'],
      ['بازدید IN-219 انجام شد', 'hse-quality', 'دیروز'],
    ],
    cash: 'ورود و خروج نقد', cashIn: 'ورود', cashOut: 'خروج', months: ['خرداد', 'تیر', 'مرداد', 'شهریور', 'مهر', 'آبان'],
    vouchers: 'اسناد حسابداری', vCount: '۱٬۱۸۴', views: ['همه', 'پیش‌نویس', 'در تأیید', 'ثبت‌شده'],
    cols: ['شماره', 'تاریخ', 'شرح', 'منبع', 'مبلغ', 'وضعیت'],
    rows: [
      ['V-1184', '۵ آذر', 'سند تعهدی حقوق آبان', 'hr', true, '۲۸۴٬۳۱۰ €', 'posted'],
      ['V-1183', '۵ آذر', 'فاکتور خرید INV-2291', 'finance', false, '۴۲٬۹۰۰ €', 'approval'],
      ['V-1182', '۴ آذر', 'تعهد سفارش PO-0388', 'procurement', true, '۱۲٬۷۵۰ €', 'posted'],
      ['V-1181', '۴ آذر', 'فاکتور فروش CI-0207', 'contracts', true, '۲۱۲٬۵۰۰ €', 'posted'],
      ['V-1180', '۳ آذر', 'شارژ تنخواه', 'finance', false, '۱٬۸۰۰ €', 'draft'],
      ['V-1179', '۳ آذر', 'صورت‌وضعیت پیمانکار SC-0087', 'subcontracts', true, '۶۴٬۲۰۰ €', 'approval'],
    ] as [string, string, string, string, boolean, string, string][],
    total: 'جمع (۶)', totalV: '۶۱۸٬۴۶۰ €', auto: 'خودکار',
    status: { posted: 'ثبت‌شده', approval: 'در تأیید', draft: 'پیش‌نویس' } as Record<string, string>,
    srcMod: { hr: 'منابع انسانی', finance: 'مالی', procurement: 'خرید', contracts: 'قرارداد', subcontracts: 'پیمانکاران' } as Record<string, string>,
    aging: 'پرداختنی‌ها بر اساس سن', agingRows: [['جاری', 412], ['۱ تا ۳۰ روز', 236], ['۳۱ تا ۶۰ روز', 88], ['۶۱ تا ۹۰ روز', 31], ['بیش از ۹۰ روز', 12]] as [string, number][],
    agingFmt: (v: number) => `${v.toLocaleString('fa-IR')} هزار €`,
    procTitle: 'درخواست‌ها و سفارش‌ها', procCount: '۶۴', stages: ['درخواست', 'تأیید', 'سفارش', 'رسید', 'فاکتور'],
    pcols: ['شماره', 'قلم', 'تأمین‌کننده', 'مبلغ', 'مرحله'],
    prows: [
      ['PR-0412', 'لپ‌تاپ (۱۲ عدد)', '—', '۱۸٬۴۰۰ €', 2, 'در تأیید', 'info'],
      ['PO-0388', 'تجهیزات ایمنی', 'تأمین‌کننده‌ی نمونه ۱', '۱۲٬۷۵۰ €', 3, 'سفارش · تعهد ثبت شد', 'accent'],
      ['PO-0371', 'قطعات یدکی', 'تأمین‌کننده‌ی نمونه ۲', '۸٬۹۳۰ €', 4, 'رسید شد', 'success'],
      ['PO-0365', 'مبلمان اداری', 'تأمین‌کننده‌ی نمونه ۳', '۲۱٬۶۰۰ €', 5, 'فاکتور شد', 'purple'],
    ] as [string, string, string, string, number, string, Tone][],
    commit: 'تعهدهای این ماه', commitV: '۱۴۶٬۲۰۰ €', commitSub: 'با تأیید سفارش در مالی ثبت می‌شود',
    pr: { kind: 'درخواست خرید', title: 'لپ‌تاپ برای کارکنان جدید', amount: '۱۸٬۴۰۰ €', fields: [['درخواست‌کننده', 'سارا م.'], ['مرکز هزینه', 'فناوری اطلاعات'], ['تاریخ نیاز', '۱۹ آذر'], ['پروژه', 'ندارد (سطح شرکت)']] },
    steps: [
      { title: 'ارسال', actor: 'سارا م. · درخواست‌کننده', when: '۳ آذر', state: 'done' },
      { title: 'مدیر واحد', actor: 'امید ر.', when: '۴ آذر', state: 'done', comment: 'در محدوده‌ی بودجه‌ی فناوری اطلاعات.' },
      { title: 'بررسی مالی', actor: 'شما', when: 'در انتظار شما', state: 'current' },
      { title: 'سقف اختیار', actor: 'مدیر مالی · بالای ۱۵٬۰۰۰ €', when: 'بعدی', state: 'upcoming' },
    ],
    sod: 'تفکیک وظایف: درخواست‌کننده نمی‌تواند درخواست خودش را تأیید کند.', returnL: 'برگشت', approval: 'تأیید',
  },
};

const STATUS_TONE: Record<string, Tone> = { posted: 'accent', approval: 'info', draft: 'neutral' };

function Sidebar({ s, screen }: { s: (typeof S)['en']; screen: Screen }) {
  const active = screen === 'overview' ? 'home' : screen === 'approvals' ? 'approvals' : screen;
  return (
    <div className="hidden w-52 shrink-0 flex-col gap-0.5 border-e border-line bg-sidebar p-2 md:flex">
      <div className="mb-1 flex h-8 items-center gap-2 px-1.5"><PaxMonogram size={20} /><span className="truncate text-sm font-semibold">{s.company}</span></div>
      <div className="mb-2 flex h-8 items-center gap-2 rounded-md border border-line bg-surface px-2 text-sm text-fg-2"><Search className="size-4" /><span className="flex-1">{s.search}</span><Kbd>⌘K</Kbd></div>
      <NavItem icon={<Home />} label={s.home} active={active === 'home'} />
      <NavItem icon={<ListTodo />} label={s.tasks} count="4" />
      <NavItem icon={<Inbox />} label={s.approvals} count="6" countTone="accent" active={active === 'approvals'} />
      <NavItem icon={<Bell />} label={s.notifications} count="3" />
      <p className="mt-3 px-2 text-2xs font-medium text-fg-2s">{s.modules}</p>
      {(['finance', 'procurement', 'hr', 'hse-quality'] as const).map((m) => (
        <NavItem key={m} icon={<Glyph slug={m} />} label={s.mods[m]} active={active === m} />
      ))}
      <p className="mt-3 px-2 text-2xs font-medium text-fg-2s">{s.projects}</p>
      <div className="flex h-8 items-center gap-2 px-2 text-sm text-fg-2s"><Building2 className="size-4" /><span className="truncate">{s.noProject}</span></div>
    </div>
  );
}

function TopBar({ s, screen }: { s: (typeof S)['en']; screen: Screen }) {
  const [a, b] = s.crumbs[screen];
  return (
    <div className="flex h-11 shrink-0 items-center gap-1.5 border-b border-line bg-surface px-3 text-sm">
      <span className="text-fg-2">{a}</span><ChevronRight className="flip-rtl size-3.5 text-fg-3" /><span className="font-medium">{b}</span>
      <span className="ms-auto inline-flex h-6 items-center gap-1.5 rounded-md border border-line px-2 text-xs text-fg-2"><Building2 className="size-3.5" />{s.companyWide}</span>
    </div>
  );
}

function CashBars({ s }: { s: (typeof S)['en'] }) {
  const inV = [62, 70, 58, 74, 81, 77];
  const outV = [55, 61, 60, 63, 69, 64];
  return (
    <div dir="ltr">
      <svg viewBox="0 0 300 120" className="h-auto w-full" aria-hidden>
        {[0, 1, 2, 3].map((i) => <line key={i} x1="0" x2="300" y1={10 + i * 30} y2={10 + i * 30} stroke="var(--line)" />)}
        {inV.map((v, i) => (
          <g key={i}>
            <rect x={14 + i * 48} y={100 - v} width="14" height={v} rx="2" fill="var(--chart-1)" />
            <rect x={30 + i * 48} y={100 - outV[i]} width="14" height={outV[i]} rx="2" fill="var(--chart-2)" opacity=".8" />
            <text x={29 + i * 48} y="116" textAnchor="middle" fontSize="9" fill="var(--fg-2)">{s.months[i]}</text>
          </g>
        ))}
      </svg>
      <div className="flex gap-3 text-xs text-fg-2" dir="auto">
        <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2.5 rounded-[2px] bg-chart-1" />{s.cashIn}</span>
        <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2.5 rounded-[2px] bg-chart-2" />{s.cashOut}</span>
      </div>
    </div>
  );
}

function Overview({ s }: { s: (typeof S)['en'] }) {
  return (
    <div className="flex min-w-0 flex-col gap-3">
      <div className="flex items-baseline gap-2"><h3 className="text-lg font-semibold tracking-[-0.01em]">{s.greeting}</h3><span className="text-xs text-fg-2">{s.date}</span></div>
      <div className={`grid gap-2.5 xl:grid-cols-4 ${s.company === 'Demo Holding' ? 'grid-cols-2' : 'grid-cols-1 min-[400px]:grid-cols-2'}`}>
        {s.kpis.map(([l, v, sub, tone]) => <KpiTile key={l} label={l} value={v} sub={sub} tone={(tone || undefined) as Tone | undefined} />)}
      </div>
      <div className="grid gap-3 lg:grid-cols-[1.5fr_1fr]">
        <Panel title={s.waiting} meta={s.queue.length.toString()} flush>
          <ul>
            {s.queue.map(([code, title, m, amount, step]) => (
              <li key={code} className="flex min-h-11 items-center gap-2.5 border-b border-line px-3 py-1.5 last:border-0">
                <span className="flex size-7 shrink-0 items-center justify-center rounded-md border border-line text-accent-text"><Glyph slug={m} className="size-3.5" /></span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{title}</span>
                  <span className="flex items-center gap-2 text-xs text-fg-2"><Code>{code}</Code>{amount && <span className="num whitespace-nowrap">{amount}</span>}</span>
                </span>
                <Badge tone="info" className="hidden sm:inline-flex">{step}</Badge>
                <span className="inline-flex h-7 items-center rounded-md bg-accent px-2.5 text-xs font-medium text-on-accent">{code.startsWith('INV') ? s.review : s.approve}</span>
              </li>
            ))}
          </ul>
        </Panel>
        <div className="flex min-w-0 flex-col gap-3">
          <Panel title={s.cash}><CashBars s={s} /></Panel>
          <Panel title={s.activity} flush className="hidden lg:flex">
            <ul className="py-1">
              {s.acts.slice(0, 3).map(([text, m, when]) => (
                <li key={text} className="flex items-start gap-2 px-3 py-1.5 text-xs"><Glyph slug={m} className="mt-0.5 size-3.5 shrink-0 text-fg-2" /><span className="min-w-0 flex-1 text-fg">{text}</span><span className="shrink-0 text-fg-2">{when}</span></li>
              ))}
            </ul>
          </Panel>
        </div>
      </div>
    </div>
  );
}

function Finance({ s }: { s: (typeof S)['en'] }) {
  return (
    <div className="flex min-w-0 flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="flex size-7 items-center justify-center rounded-md border border-line text-accent-text"><Glyph slug="finance" /></span>
        <h3 className="text-lg font-semibold tracking-[-0.01em]">{s.vouchers}</h3><span className="num text-sm text-fg-2">{s.vCount}</span>
        <span className="ms-auto inline-flex h-7 items-center rounded-md bg-accent px-2.5 text-xs font-medium text-on-accent">+ {s.vouchers}</span>
      </div>
      <div className="flex gap-4 border-b border-line text-sm">
        {s.views.map((v, i) => <span key={v} className={`-mb-px pb-2 ${i === 0 ? 'border-b-2 border-fg font-medium' : 'text-fg-2'}`}>{v}</span>)}
      </div>
      <div className="grid gap-3 xl:grid-cols-[1fr_240px]">
        <Panel flush>
          <table className="w-full text-start text-[13px]">
            <thead>
              <tr className="h-8 border-b border-line bg-surface-2 text-xs text-fg-2">
                {s.cols.map((c, i) => <th key={c} className={`px-3 font-medium ${i === 4 ? 'text-end' : 'text-start'} ${i === 1 || i === 3 ? 'hidden sm:table-cell' : ''} ${i === 2 ? 'hidden md:table-cell' : ''}`}>{c}</th>)}
              </tr>
            </thead>
            <tbody>
              {s.rows.map(([no, date, desc, src, auto, amt, st]) => (
                <tr key={no} className="h-9 border-b border-line">
                  <td className="px-3"><Code className="font-medium">{no}</Code></td>
                  <td className="num hidden whitespace-nowrap px-3 text-fg-2 sm:table-cell">{date}</td>
                  <td className="hidden max-w-0 truncate px-3 md:table-cell md:w-[36%]">{desc}</td>
                  <td className="hidden px-3 sm:table-cell">
                    <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-xs"><Glyph slug={src} className="size-3.5 text-fg-2" />{s.srcMod[src]}{auto && <span className="rounded-sm bg-accent-soft px-1 text-2xs font-medium text-accent-text">{s.auto}</span>}</span>
                  </td>
                  <td className="num px-3 text-end font-medium">{amt}</td>
                  <td className="px-3"><Badge tone={STATUS_TONE[st]}>{s.status[st]}</Badge></td>
                </tr>
              ))}
              <tr className="h-9 bg-surface-2 text-sm font-semibold">
                <td className="whitespace-nowrap px-3">{s.total}</td>
                <td className="hidden sm:table-cell" /><td className="hidden md:table-cell" /><td className="hidden sm:table-cell" />
                <td className="num px-3 text-end">{s.totalV}</td><td />
              </tr>
            </tbody>
          </table>
        </Panel>
        <Panel title={s.aging} className="hidden xl:flex"><HBars rows={s.agingRows.map(([label, value], i) => ({ label, value, emphasis: i === 0 }))} valueFormat={s.agingFmt} /></Panel>
      </div>
    </div>
  );
}

function Procurement({ s }: { s: (typeof S)['en'] }) {
  return (
    <div className="flex min-w-0 flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="flex size-7 items-center justify-center rounded-md border border-line text-accent-text"><Glyph slug="procurement" /></span>
        <h3 className="text-lg font-semibold tracking-[-0.01em]">{s.procTitle}</h3><span className="num text-sm text-fg-2">{s.procCount}</span>
      </div>
      <div className="grid gap-3 xl:grid-cols-[1fr_220px]">
        <Panel flush>
          <table className="w-full text-start text-[13px]">
            <thead>
              <tr className="h-8 border-b border-line bg-surface-2 text-xs text-fg-2">
                {s.pcols.map((c, i) => <th key={c} className={`px-3 font-medium ${i === 3 ? 'text-end' : 'text-start'} ${i === 2 ? 'hidden lg:table-cell' : ''} ${i === 3 ? 'hidden sm:table-cell' : ''}`}>{c}</th>)}
              </tr>
            </thead>
            <tbody>
              {s.prows.map(([no, item, sup, amt, stage, label, tone]) => (
                <tr key={no} className="h-12 border-b border-line last:border-0">
                  <td className="px-3"><Code className="font-medium">{no}</Code></td>
                  <td className="max-w-0 truncate px-3">{item}</td>
                  <td className="hidden truncate px-3 text-fg-2 lg:table-cell">{sup}</td>
                  <td className="num hidden px-3 text-end font-medium sm:table-cell">{amt}</td>
                  <td className="w-[38%] px-3">
                    <div className="flex items-center gap-2"><Progress value={(stage / 5) * 100} tone={tone} className="w-16 sm:w-24" /><Badge tone={tone} variant="plain" className="hidden sm:inline-flex">{label}</Badge></div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Panel>
        <div className="hidden flex-col gap-3 xl:flex">
          <KpiTile label={s.commit} value={s.commitV} sub={s.commitSub} />
          <Panel title={s.stages.join(' → ')}><div className="flex justify-between">{s.stages.map((st, i) => <span key={st} className="flex flex-col items-center gap-1 text-2xs text-fg-2"><span className={`size-2 rounded-full ${i < 3 ? 'bg-accent' : 'bg-surface-3'}`} />{i + 1}</span>)}</div></Panel>
        </div>
      </div>
    </div>
  );
}

function Approvals({ s }: { s: (typeof S)['en'] }) {
  return (
    <div className="grid min-w-0 gap-3 lg:grid-cols-[1fr_1.1fr]">
      <Panel flush>
        <div className="border-b border-line p-3">
          <p className="flex items-center gap-2 text-xs text-fg-2"><Glyph slug="procurement" className="size-3.5" />{s.pr.kind} · <Code>PR-0412</Code></p>
          <p className="mt-1 text-lg font-semibold tracking-[-0.01em]">{s.pr.title}</p>
          <p className="num mt-0.5 text-xl font-semibold">{s.pr.amount}</p>
          <div className="mt-3 flex gap-2">
            <span className="inline-flex h-8 items-center rounded-md bg-accent px-3 text-sm font-medium text-on-accent">{s.approve}</span>
            <span className="inline-flex h-8 items-center rounded-md border border-line px-3 text-sm font-medium">{s.returnL}</span>
          </div>
        </div>
        <dl className="grid grid-cols-2 gap-x-3 gap-y-2.5 p-3 text-sm">
          {s.pr.fields.map(([k, v]) => <div key={k}><dt className="text-xs text-fg-2">{k}</dt><dd className="mt-0.5 flex items-center gap-1.5">{k === s.pr.fields[0][0] && <Avatar name={v} size={18} />}{v}</dd></div>)}
        </dl>
      </Panel>
      <Panel title={s.approval} icon={<Inbox />}>
        <ApprovalTimeline steps={s.steps.map((st) => ({ title: st.title, actor: st.actor, when: st.when, state: st.state as 'done' | 'current' | 'upcoming', comment: st.comment }))} />
        <p className="mt-3 rounded-md bg-info-soft px-2.5 py-2 text-xs text-info">{s.sod}</p>
      </Panel>
    </div>
  );
}

export function ProductPreview({ lang, screen = 'overview', minimal = false }: { lang: CLang; screen?: Screen; minimal?: boolean }) {
  const s = S[lang];
  const dir = lang === 'fa' ? 'rtl' : 'ltr';
  return (
    <DirectionProvider dir={dir}>
      <div dir={dir} className="flex min-h-[420px] bg-canvas text-start text-fg" style={{ fontSize: 14, lineHeight: 1.45 }}>
        {!minimal && <Sidebar s={s} screen={screen} />}
        <div className="flex min-w-0 flex-1 flex-col">
          <TopBar s={s} screen={screen} />
          <div className="min-w-0 flex-1 p-3 sm:p-4">
            {screen === 'overview' && <Overview s={s} />}
            {screen === 'finance' && <Finance s={s} />}
            {screen === 'procurement' && <Procurement s={s} />}
            {screen === 'approvals' && <Approvals s={s} />}
          </div>
        </div>
      </div>
    </DirectionProvider>
  );
}
