import { useState, type ReactNode } from 'react';
import {
  Check, CircleCheck, Clock, Ellipsis, FileArchive, FileSpreadsheet, FileText, Link2, Maximize2, Minimize2, Paperclip, Printer, Send,
  Undo2, X, CornerDownLeft, ShieldCheck, History,
} from 'lucide-react';
import { PEOPLE, projectById } from '@/data/core';
import { STATEMENT, STATEMENT_AUDIT, STATEMENT_COMMENTS, STATEMENT_FILES, STATEMENT_LINES, STATEMENT_RELATED, STATEMENT_STEPS } from '@/data/statement';
import { useT } from '@/lib/i18n';
import { usePrefs } from '@/lib/prefs';
import { cn } from '@/lib/cn';
import { Avatar, Badge, Code, Progress } from '@/components/ui/primitives';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/controls';
import { Dialog, DialogContent, DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger, Tooltip } from '@/components/ui/overlays';
import { useShell } from '@/components/shell/context';
import { ProjectDot } from '@/components/shell/common';

/* Client Statement no. 4: one component, two presentations (side sheet over the list, or full page). */

export function StatementDetail({ mode, onClose, onToggleMode }: { mode: 'sheet' | 'page'; onClose?: () => void; onToggleMode: () => void }) {
  const { t, l, fmt } = useT();
  const { option } = usePrefs();
  const { toast } = useShell();
  const [decision, setDecision] = useState<null | 'approve' | 'return'>(null);
  const [comment, setComment] = useState('');
  const [comments, setComments] = useState(STATEMENT_COMMENTS);
  const s = STATEMENT;
  const p = projectById(s.projectId);
  const r = t.record;

  const fields: Array<[string, ReactNode]> = [
    [r.number, <Code className="font-medium">{s.number}</Code>],
    [r.project, <span className="flex items-center gap-1.5"><ProjectDot colour={p.colour} />{l(p.name)}</span>],
    [r.contract, <Code>{s.contract}</Code>],
    [r.client, l(s.client)],
    [r.period, <span className="num">{fmt.date(s.periodFrom)} – {fmt.date(s.periodTo)}</span>],
    [r.submitted, <span className="num">{fmt.date(s.submitted)}</span>],
    [r.due, <span className="num">{fmt.date(s.due)}</span>],
    [r.preparedBy, <span className="flex items-center gap-1.5"><Avatar name={l(PEOPLE[s.preparedBy].name)} seed={s.preparedBy} size={18} />{l(PEOPLE[s.preparedBy].name)}</span>],
  ];

  const amounts: Array<[string, number, 'plus' | 'minus' | 'total' | 'muted']> = [
    [r.grossToDate, s.grossToDate, 'muted'],
    [r.previous, -s.previous, 'muted'],
    [r.thisPeriod, s.thisPeriod, 'plus'],
    [r.retention, -s.retention, 'minus'],
    [r.advance, -s.advance, 'minus'],
    [r.net, s.net, 'total'],
  ];

  const header = (
    <header className={cn('flex shrink-0 flex-col gap-2 border-b border-line', mode === 'page' ? 'px-6 pb-3 pt-4' : 'px-4 pb-3 pt-3')}>
      <div className="flex items-center gap-2 text-xs text-fg-2">
        <span>{r.kind}</span><span aria-hidden>·</span><Code>{s.number}</Code>
        <div className="ms-auto flex items-center gap-0.5">
          <Tooltip content={mode === 'sheet' ? r.openFull : r.inPanel}>
            <Button variant="ghost" size="icon-sm" aria-label={mode === 'sheet' ? r.openFull : r.inPanel} onClick={onToggleMode}>
              {mode === 'sheet' ? <Maximize2 className="size-4" /> : <Minimize2 className="size-4" />}
            </Button>
          </Tooltip>
          {onClose && (
            <Tooltip content={t.shell.closePanel} shortcut="Esc">
              <Button variant="ghost" size="icon-sm" aria-label={t.shell.closePanel} onClick={onClose}><X className="size-4" /></Button>
            </Tooltip>
          )}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <h1 className={cn('font-semibold tracking-[-0.01em]', mode === 'page' ? 'text-xl' : 'text-lg')}>{r.title}</h1>
        <Badge tone="info" icon={<Clock strokeWidth={2} />}>{t.status.inFinanceReview}</Badge>
        <Badge tone="accent" icon={<span className="size-1.5 rounded-full bg-accent" />}>{r.waitingYou}</Badge>
        <div className="ms-auto flex items-center gap-1.5">
          <Button size="sm" variant="secondary" onClick={() => setDecision('return')}><Undo2 className="size-3.5" />{t.common.return}</Button>
          <Button size="sm" variant="primary" onClick={() => setDecision('approve')}><CircleCheck className="size-3.5" />{t.common.approve}</Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild><Button size="icon-sm" variant="secondary" aria-label={t.common.more}><Ellipsis className="size-4" /></Button></DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem><FileText />{r.exportPdf}</DropdownMenuItem>
              <DropdownMenuItem><Printer />{t.common.print}</DropdownMenuItem>
              <DropdownMenuItem><Link2 />{t.common.copyLink}</DropdownMenuItem>
              <DropdownMenuItem><History />{t.common.history}</DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem danger><X />{t.common.reject}</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
      <p className="flex items-center gap-1.5 text-xs text-fg-2"><ShieldCheck className="size-3.5 text-success" />{r.sod}</p>
    </header>
  );

  const keyFields = (
    <section>
      <h2 className="mb-2 text-xs font-medium text-fg-2">{r.fields}</h2>
      <dl className={cn('grid gap-x-6 gap-y-2 text-sm', mode === 'page' ? 'grid-cols-[auto_1fr_auto_1fr]' : 'grid-cols-[minmax(104px,auto)_1fr]')}>
        {fields.map(([k, v]) => (
          <div key={k} className="contents">
            <dt className="text-fg-2">{k}</dt>
            <dd className="min-w-0 truncate">{v}</dd>
          </div>
        ))}
      </dl>
    </section>
  );

  const amountBox = (
    <section>
      <h2 className="mb-2 text-xs font-medium text-fg-2">{r.amounts}</h2>
      <div className="overflow-hidden rounded-md border border-line">
        {amounts.map(([label, v, kind]) => (
          <div key={label} className={cn('flex h-8 items-center px-3 text-sm', kind === 'total' ? 'h-10 border-t border-line bg-surface-2 font-semibold' : 'border-t border-line first:border-t-0')}>
            <span className={cn(kind === 'muted' ? 'text-fg-2' : 'text-fg')}>{label}</span>
            <span className={cn('num ms-auto', kind === 'minus' && 'text-fg-2', kind === 'total' && 'text-base')}>
              {fmt.num(v)} <span className="text-2xs font-normal text-fg-2">{fmt.cur('IRR')}</span>
            </span>
          </div>
        ))}
      </div>
      <div className="mt-2 flex items-center gap-2 whitespace-nowrap text-xs text-fg-2">
        <Progress value={(s.grossToDate / p.contractValue) * 100} className="w-32 shrink-0" />
        {r.percentOfContract(fmt.pct((s.grossToDate / p.contractValue) * 100, 1))}
      </div>
    </section>
  );

  const lines = (
    <section>
      <h2 className="mb-2 text-xs font-medium text-fg-2">{r.lines}</h2>
      <div className="overflow-x-auto rounded-md border border-line">
        <table className="w-full min-w-[520px] text-sm" style={{ fontSize: 'var(--fs-table)' }}>
          <thead>
            <tr className="h-8 bg-surface-2 text-xs text-fg-2">
              <th className="ps-3 text-start font-medium">{r.item}</th>
              <th className="text-end font-medium">{r.contractAmt}</th>
              <th className="text-end font-medium">{r.prevAmt}</th>
              <th className="text-end font-medium">{r.currentAmt}</th>
              <th className="pe-3 text-end font-medium">{r.toDate}</th>
            </tr>
          </thead>
          <tbody>
            {STATEMENT_LINES.map((ln) => (
              <tr key={ln.code} className="h-row border-t border-line">
                <td className="ps-3"><span className="flex items-center gap-2"><Code className="text-fg-2">{ln.code}</Code><span className="truncate">{l(ln.name)}</span></span></td>
                <td className="num text-end text-fg-2">{ln.contract ? fmt.compact(ln.contract) : '—'}</td>
                <td className="num text-end text-fg-2">{fmt.compact(ln.prev)}</td>
                <td className="num text-end font-medium">{ln.current ? fmt.compact(ln.current) : '—'}</td>
                <td className="num pe-3 text-end">{fmt.compact(ln.prev + ln.current)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="h-row border-t border-line bg-surface-2 text-xs font-medium">
              <td className="ps-3">{t.common.total}</td>
              <td className="num text-end">{fmt.compact(STATEMENT_LINES.reduce((a, b) => a + b.contract, 0))}</td>
              <td className="num text-end">{fmt.compact(s.previous)}</td>
              <td className="num text-end">{fmt.compact(s.thisPeriod)}</td>
              <td className="num pe-3 text-end">{fmt.compact(s.grossToDate)}</td>
            </tr>
          </tfoot>
        </table>
      </div>
    </section>
  );

  const timeline = (
    <section>
      <h2 className="mb-2 text-xs font-medium text-fg-2">{r.timeline}</h2>
      <ol className="relative">
        {STATEMENT_STEPS.map((st, i) => (
          <li key={i} className="relative flex gap-3 pb-3 last:pb-0">
            {i < STATEMENT_STEPS.length - 1 && <span aria-hidden className={cn('absolute start-[9px] top-5 h-[calc(100%-16px)] w-px', st.state === 'done' ? 'bg-success' : 'bg-line')} />}
            <span className={cn('z-[1] mt-0.5 flex size-[19px] shrink-0 items-center justify-center rounded-full border',
              st.state === 'done' ? 'border-success bg-success-soft text-success' : st.state === 'current' ? 'border-info bg-info-soft text-info' : 'border-line bg-surface text-fg-3')}>
              {st.state === 'done' ? <Check className="size-3" strokeWidth={2.5} /> : st.state === 'current' ? <Clock className="size-3" /> : <span className="size-1 rounded-full bg-current" />}
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-x-2 text-sm">
                <span className="font-medium">{l(st.step)}</span>
                <span className="text-fg-2">{l(PEOPLE[st.actor].name)}</span>
                {st.decision && <Badge tone={st.state === 'done' ? 'success' : 'neutral'}>{l(st.decision)}</Badge>}
                {st.state === 'current' && <Badge tone="info">{r.waitingYou}</Badge>}
                <span className="ms-auto text-xs text-fg-2">{st.at ? `${fmt.date(st.at)} ${fmt.time(st.at)}` : st.state === 'current' ? r.stepCurrent : r.stepUpcoming}</span>
              </div>
              {st.comment && <p className="mt-1 rounded-md bg-surface-2 px-2.5 py-1.5 text-sm text-fg">{l(st.comment)}</p>}
            </div>
          </li>
        ))}
      </ol>
    </section>
  );

  const fileIcon = { pdf: FileText, xlsx: FileSpreadsheet, zip: FileArchive };
  const attachments = (
    <section>
      <h2 className="mb-2 flex items-center gap-2 text-xs font-medium text-fg-2">{r.attachments}<span className="num">{fmt.num(STATEMENT_FILES.length)}</span>
        <Button variant="ghost" size="xs" className="ms-auto"><Paperclip className="size-3" />{t.common.add}</Button>
      </h2>
      <ul className="divide-y divide-line rounded-md border border-line">
        {STATEMENT_FILES.map((f) => {
          const I = fileIcon[f.kind];
          return (
            <li key={f.name} className="flex h-row items-center gap-2 px-3 text-sm">
              <I className="size-4 text-fg-2" />
              <span dir="ltr" className="truncate">{f.name}</span>
              <span className="num ms-auto text-xs text-fg-2"><span dir="ltr">{f.size}</span></span>
            </li>
          );
        })}
      </ul>
    </section>
  );

  const commentsBox = (
    <section>
      <h2 className="mb-2 text-xs font-medium text-fg-2">{r.comments}</h2>
      <ul className="flex flex-col gap-3">
        {comments.map((c, i) => (
          <li key={i} className="flex gap-2.5">
            <Avatar name={l(PEOPLE[c.by].name)} seed={c.by} size={24} />
            <div className="min-w-0 flex-1">
              <p className="text-sm"><span className="font-medium">{l(PEOPLE[c.by].name)}</span> <span className="text-xs text-fg-2">{fmt.ago(c.at)}</span></p>
              <p className="text-sm text-fg">{l(c.text)}</p>
            </div>
          </li>
        ))}
      </ul>
      <form className="mt-3 flex items-end gap-2 rounded-md border border-line-input bg-surface p-2 focus-within:border-focus"
        onSubmit={(e) => { e.preventDefault(); if (!comment.trim()) return; setComments([...comments, { by: 'sara', at: '2026-11-26T09:30:00', text: { fa: comment, en: comment } }]); setComment(''); }}>
        <textarea aria-label={r.addComment} value={comment} onChange={(e) => setComment(e.target.value)} placeholder={r.addComment} rows={2} className="min-h-10 flex-1 resize-none bg-transparent text-sm outline-none" />
        <Button size="icon-sm" variant="primary" type="submit" aria-label={t.common.send}><Send className="size-3.5 flip-rtl" /></Button>
      </form>
    </section>
  );

  const audit = (
    <section>
      <h2 className="mb-2 text-xs font-medium text-fg-2">{r.audit}</h2>
      <ul className="flex flex-col">
        {STATEMENT_AUDIT.map((a, i) => (
          <li key={i} className="flex items-center gap-2 border-b border-line py-1.5 text-xs last:border-0">
            <span className="num w-28 shrink-0 text-fg-2">{fmt.date(a.at)} {fmt.time(a.at)}</span>
            <span className="w-24 shrink-0 truncate text-fg">{l(PEOPLE[a.by].name)}</span>
            <span className="min-w-0 truncate text-fg-2">{l(a.text)}</span>
          </li>
        ))}
      </ul>
    </section>
  );

  const related = (
    <section>
      <h2 className="mb-2 text-xs font-medium text-fg-2">{r.related}</h2>
      <ul className="divide-y divide-line rounded-md border border-line">
        {STATEMENT_RELATED.map((x) => (
          <li key={x.code} className="flex h-row items-center gap-2 px-3 text-sm hover:bg-surface-2">
            <Code className="w-28 shrink-0 text-xs text-fg-2">{x.code}</Code>
            <span className="truncate">{l(x.label)}</span>
            <Badge tone={x.status === 'approved' ? 'success' : x.status === 'posted' ? 'accent' : x.status === 'pending' ? 'info' : 'neutral'} className="ms-auto">{t.status[x.status]}</Badge>
          </li>
        ))}
      </ul>
    </section>
  );

  const decisionDialog = (
    <Dialog open={!!decision} onOpenChange={(o) => !o && setDecision(null)}>
      <DialogContent title={decision === 'approve' ? r.approveConfirm : r.returnTitle} description={decision === 'approve' ? r.approveBody : r.returnBody} closeLabel={t.common.close} className="w-[min(460px,calc(100vw-32px))]">
        <form className="flex flex-col gap-3 p-4" onSubmit={(e) => { e.preventDefault(); setDecision(null); toast(r.simulated); }}>
          <label className="flex flex-col gap-1 text-sm">
            <span className="text-fg-2">{r.commentLabel}{decision === 'approve' && <span className="text-fg-2"> ({t.common.optional})</span>}</span>
            <textarea required={decision === 'return'} rows={3} className="rounded-md border border-line-input bg-surface p-2 text-sm outline-none focus-visible:border-focus" />
          </label>
          <div className="flex items-center justify-end gap-2">
            <Button variant="ghost" onClick={() => setDecision(null)}>{t.common.cancel}</Button>
            <Button variant="primary" type="submit">{decision === 'approve' ? t.common.approve : t.common.return}<CornerDownLeft className="size-3.5 opacity-70" /></Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );

  if (mode === 'sheet') {
    return (
      <div className="flex min-h-0 flex-1 flex-col">
        {header}
        <Tabs defaultValue="overview" className="flex min-h-0 flex-1 flex-col">
          <TabsList className="shrink-0 px-4">
            <TabsTrigger value="overview">{r.tabs.overview}</TabsTrigger>
            <TabsTrigger value="timeline">{r.tabs.timeline}</TabsTrigger>
            <TabsTrigger value="activity" count={fmt.num(comments.length)}>{r.tabs.activity}</TabsTrigger>
            <TabsTrigger value="audit">{r.tabs.audit}</TabsTrigger>
            <TabsTrigger value="related">{r.tabs.related}</TabsTrigger>
          </TabsList>
          <div className="min-h-0 flex-1 overflow-auto scroll-thin">
            <TabsContent value="overview" className="flex flex-col gap-5 p-4 outline-none">{keyFields}{amountBox}{lines}{attachments}</TabsContent>
            <TabsContent value="timeline" className="p-4 outline-none">{timeline}</TabsContent>
            <TabsContent value="activity" className="p-4 outline-none">{commentsBox}</TabsContent>
            <TabsContent value="audit" className="p-4 outline-none">{audit}</TabsContent>
            <TabsContent value="related" className="p-4 outline-none">{related}</TabsContent>
          </div>
        </Tabs>
        {decisionDialog}
      </div>
    );
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {header}
      <div className="min-h-0 flex-1 overflow-auto scroll-thin">
        <div className={cn('grid gap-6 px-6 py-5', option === 'B' ? 'grid-cols-1 xl:grid-cols-[1fr_320px]' : 'grid-cols-1 xl:grid-cols-[1fr_340px]')}>
          <div className="flex min-w-0 flex-col gap-6">{keyFields}{lines}{commentsBox}{audit}</div>
          <aside className="flex min-w-0 flex-col gap-6 xl:border-s xl:border-line xl:ps-6">{amountBox}{timeline}{attachments}{related}</aside>
        </div>
      </div>
      {decisionDialog}
    </div>
  );
}

/** Client statements list that sits behind the side sheet. */
export const STATEMENTS_LIST: Array<{ number: string; projectId: string; seq: number; period: string; amount: number; status: 'pending' | 'approved' | 'posted' | 'draft' | 'returned' }> = [
  { number: 'CS-P101-004', projectId: 'p101', seq: 4, period: '2026-10-22', amount: 48_620_000_000, status: 'pending' },
  { number: 'CS-P103-006', projectId: 'p103', seq: 6, period: '2026-10-22', amount: 21_340_000_000, status: 'approved' },
  { number: 'CS-P102-005', projectId: 'p102', seq: 5, period: '2026-10-22', amount: 17_950_000_000, status: 'returned' },
  { number: 'CS-P101-003', projectId: 'p101', seq: 3, period: '2026-09-22', amount: 52_180_000_000, status: 'posted' },
  { number: 'CS-P105-011', projectId: 'p105', seq: 11, period: '2026-10-22', amount: 9_480_000_000, status: 'posted' },
  { number: 'CS-P103-005', projectId: 'p103', seq: 5, period: '2026-09-22', amount: 19_870_000_000, status: 'posted' },
  { number: 'CS-P104-002', projectId: 'p104', seq: 2, period: '2026-10-22', amount: 14_200_000_000, status: 'draft' },
  { number: 'CS-P102-004', projectId: 'p102', seq: 4, period: '2026-09-22', amount: 16_330_000_000, status: 'posted' },
];
