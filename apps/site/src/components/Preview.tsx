import { DirectionProvider } from '@radix-ui/react-direction';
import { Home, Inbox, Landmark, ListTodo, Search } from 'lucide-react';
import { Badge, Code, KpiTile, NavItem, Panel, PaxMonogram, Progress, type Tone } from '@pax/ui';
import type { Lang } from '../i18n/ui';
import { UI } from '../i18n/ui';

/* Home-page product preview: a static composition of real @pax/ui components with synthetic data.
   It is labelled "Design preview" and is inert (not focusable): it illustrates the interface, it is not the product. */

const TONE: Record<string, Tone> = { pending: 'info', posted: 'accent', approved: 'success', draft: 'neutral' };

export function Preview({ lang }: { lang: Lang }) {
  const t = UI[lang];
  const p = t.preview;
  const dir = lang === 'fa' ? 'rtl' : 'ltr';
  return (
    <DirectionProvider dir={dir}>
      <div dir={dir} className="flex min-h-[380px] overflow-hidden rounded-lg border border-line bg-canvas text-start" style={{ fontSize: 14 }}>
        <div className="hidden w-52 shrink-0 flex-col gap-1 border-e border-line bg-sidebar p-2 md:flex">
          <div className="flex h-8 items-center gap-2 px-1.5"><PaxMonogram size={20} /><span className="truncate text-sm font-semibold">{p.company}</span></div>
          <div className="mb-2 flex h-8 items-center gap-2 rounded-md border border-line bg-surface px-2 text-sm text-fg-2"><Search className="size-4" />{p.nav.search}</div>
          <NavItem icon={<Home />} label={t.home} />
          <NavItem icon={<ListTodo />} label={p.nav.tasks} count="4" />
          <NavItem icon={<Inbox />} label={p.nav.approvals} count="6" countTone="accent" />
          <NavItem icon={<Landmark />} label={p.tableTitle} active />
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-3 p-4">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {p.kpis.map(([label, value, sub]) => <KpiTile key={label} label={label} value={value} sub={sub} />)}
          </div>
          <Panel title={p.tableTitle} meta="48" flush>
            <table className="w-full text-start" style={{ fontSize: 13 }}>
              <thead>
                <tr className="h-8 border-b border-line text-xs text-fg-2">
                  {p.cols.map((c, i) => <th key={c} className={`px-3 font-medium ${i === 2 ? 'text-end' : 'text-start'} ${i === 1 ? 'hidden sm:table-cell' : ''}`}>{c}</th>)}
                </tr>
              </thead>
              <tbody>
                {p.rows.map(([num, party, amount, st]) => (
                  <tr key={num} className="h-9 border-b border-line last:border-0">
                    <td className="px-3"><Code className="font-medium">{num}</Code></td>
                    <td className="hidden truncate px-3 sm:table-cell">{party}</td>
                    <td className="num px-3 text-end">{amount}</td>
                    <td className="px-3"><Badge tone={TONE[st]}>{p.status[st as keyof typeof p.status]}</Badge></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Panel>
          <div className="flex items-center gap-3 rounded-lg border border-line bg-surface px-3 py-2 text-sm">
            <span className="font-medium">{p.projectTitle}</span>
            <span className="text-xs text-fg-2">{p.progress}</span>
            <Progress value={62.4} marker={66} className="w-40" tone="warning" />
            <span className="num text-xs">{p.pct}</span>
          </div>
        </div>
      </div>
    </DirectionProvider>
  );
}
