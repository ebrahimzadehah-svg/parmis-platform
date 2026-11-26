import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import {
  ArrowUp, Ban, BookOpen, Check, ChevronRight, CircleHelp, Command as CommandIcon, Database, ExternalLink, FileSearch, FileText, History, Info, Lock,
  Paperclip, Quote, Search, ShieldCheck, Sparkles, Square, SquarePen, TriangleAlert, X,
} from 'lucide-react';
import { cn } from '../cn';
import { useLayout, useMediaQuery, type Layout } from '../responsive';
import { BREAKPOINTS } from '../tokens';
import { Button } from '../components/button';
import { Badge, Kbd, type Tone } from '../components/primitives';
import { Dialog, DialogContent, Popover, PopoverContent, PopoverTrigger, Tooltip } from '../components/overlays';
import { RecordSheet, SheetDismiss } from '../components/sheets';
import {
  OPEN_IN_MODULE, availability, canAsk, forbiddenKind, gateProposal, streamStep, usageState, visibleContext,
  type AiBlock, type AiEvent, type AiMessage, type AiProposal, type AiSource, type AiState, type ContextChip, type ProposalStatus, type RiskClass,
} from './logic';
import type { AiLabels } from './labels';

/* PAX Intelligence UI components (concept, pending ADR-019; DESIGN.md §15).
   Presentational: the consumer owns the conversation content (here: scripted, synthetic) and navigation. */

export const AI_SHORTCUT = { mac: '⌘J', other: 'Ctrl J' } as const;

/** True for the Ask PAX shortcut (⌘J / Ctrl+J), distinct from the command palette (⌘K) and search (/). */
export function isAskPaxShortcut(e: { key: string; metaKey: boolean; ctrlKey: boolean; altKey?: boolean; shiftKey?: boolean }): boolean {
  return (e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'j';
}

/* ---------------------------------------------------------------- small pieces */

const RISK_TONE: Record<RiskClass, Tone> = { R0: 'neutral', R1: 'info', R2: 'warning', R3: 'danger' };

export function RiskBadge({ risk, labels, forbidden }: { risk: RiskClass; labels: AiLabels; forbidden?: boolean }) {
  if (forbidden) return <Badge tone="danger" icon={<Ban />}>{labels.forbidden}</Badge>;
  return (
    <Tooltip content={labels.riskHelp[risk]}>
      <span className="inline-flex"><Badge tone={RISK_TONE[risk]} icon={<ShieldCheck />}><span dir="ltr" className="me-1">{risk}</span>{labels.risk[risk]}</Badge></span>
    </Tooltip>
  );
}

/** "AI-generated" marker on every AI output (AI_DATA_GOVERNANCE §9). */
export function AiTag({ labels, className }: { labels: AiLabels; className?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-1 text-2xs font-medium text-accent-text', className)}>
      <Sparkles className="size-3" aria-hidden />{labels.aiGenerated}
    </span>
  );
}

export function ConceptBadge({ labels }: { labels: AiLabels }) {
  return <Badge tone="warning" variant="soft">{labels.concept}</Badge>;
}

/** Top-bar entry point. Compact = 40-px icon button (mobile top bar). */
export function AskPaxButton({ labels, onClick, compact, active, shortcut = AI_SHORTCUT.mac }: { labels: AiLabels; onClick: () => void; compact?: boolean; active?: boolean; shortcut?: string }) {
  if (compact) {
    return (
      <Button variant={active ? 'subtle' : 'ghost'} size="icon-lg" aria-label={labels.askPax} aria-pressed={active} onClick={onClick}>
        <Sparkles className="size-5 text-accent-text" />
      </Button>
    );
  }
  return (
    <Tooltip content={labels.askPax} shortcut={shortcut}>
      <Button variant={active ? 'subtle' : 'secondary'} size="sm" aria-pressed={active} onClick={onClick}>
        <Sparkles className="size-3.5 text-accent-text" />{labels.askPax}
        <Kbd className="ms-0.5 hidden lg:inline-flex">{shortcut}</Kbd>
      </Button>
    </Tooltip>
  );
}

/** Contextual entry inside module pages ("Ask about these invoices", "Summarise this statement"). */
export function AiContextButton({ children, onClick, className }: { children: ReactNode; onClick: () => void; className?: string }) {
  return (
    <Button variant="ghost" size="sm" onClick={onClick} className={cn('text-accent-text hover:text-accent-text', className)}>
      <Sparkles className="size-3.5" />{children}
    </Button>
  );
}

/** The three surfaces and the rule that separates them. */
export function SurfacesGuide({ labels, keys }: { labels: AiLabels; keys: { search: string; palette: string; ai: string } }) {
  const s = labels.surfaces;
  const row = (icon: ReactNode, name: string, key: string, body: string) => (
    <li className="flex gap-2.5">
      <span className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-md border border-line bg-surface-2 text-fg-2 [&_svg]:size-3.5">{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-2 text-sm font-medium text-fg">{name}<Kbd className="ms-auto">{key}</Kbd></span>
        <span className="block text-xs text-fg-2">{body}</span>
      </span>
    </li>
  );
  return (
    <div className="flex flex-col gap-3">
      <ul className="flex flex-col gap-3">
        {row(<Search />, s.search, keys.search, s.searchBody)}
        {row(<CommandIcon />, s.palette, keys.palette, s.paletteBody)}
        {row(<Sparkles className="text-accent-text" />, s.ai, keys.ai, s.aiBody)}
      </ul>
      <p className="rounded-md bg-surface-2 px-2.5 py-1.5 text-xs font-medium text-fg">{s.rule}</p>
    </div>
  );
}

export function SurfacesHelp({ labels, keys, trigger }: { labels: AiLabels; keys: { search: string; palette: string; ai: string }; trigger?: ReactNode }) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        {trigger ?? <Button variant="ghost" size="icon-sm" aria-label={labels.help}><CircleHelp className="size-4" /></Button>}
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 max-w-[calc(100vw-24px)] p-3">
        <p className="mb-2.5 text-sm font-semibold">{labels.surfaces.title}</p>
        <SurfacesGuide labels={labels} keys={keys} />
      </PopoverContent>
    </Popover>
  );
}

export function ContextChips({ chips, labels, onRemove }: { chips: ContextChip[]; labels: AiLabels; onRemove: (id: string) => void }) {
  return (
    <ul aria-label={labels.context} className="flex flex-wrap items-center gap-1">
      {chips.map((c) => (
        <li key={c.id} className="inline-flex h-6 max-w-full items-center overflow-hidden rounded-md border border-line bg-surface text-xs">
          <span className="px-1.5 text-fg-2">{labels.contextKinds[c.kind]}</span>
          <span className="truncate border-s border-line px-1.5 font-medium text-fg">{c.label}</span>
          {c.locked ? (
            <Tooltip content={labels.contextLocked}><span className="flex h-full items-center border-s border-line px-1 text-fg-3"><Lock className="size-3" aria-label={labels.contextLocked} /></span></Tooltip>
          ) : (
            <button type="button" aria-label={`${labels.removeContext}: ${c.label}`} onClick={() => onRemove(c.id)}
              className="flex h-full min-w-6 items-center justify-center border-s border-line px-1 text-fg-2 outline-none hover:bg-surface-2 hover:text-fg focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus">
              <X className="size-3" />
            </button>
          )}
        </li>
      ))}
    </ul>
  );
}

export function UsageHint({ used, limit, labels, format = String }: { used: number; limit: number; labels: AiLabels; format?: (n: number) => string }) {
  const u = usageState(used, limit);
  return (
    <div className="flex items-center gap-2 text-2xs text-fg-2">
      <span className="h-1 w-16 overflow-hidden rounded-full bg-surface-3" aria-hidden>
        <span className={cn('block h-full', u.level === 'ok' ? 'bg-accent' : u.level === 'warn' ? 'bg-warning' : 'bg-danger')} style={{ width: `${u.pct}%` }} />
      </span>
      <span className="num">{labels.usage(format(used), format(limit))}</span>
      {u.level === 'warn' && <span className="text-warning">· {labels.usageWarn}</span>}
    </div>
  );
}

export function AiStateNotice({ state, labels, action }: { state: Exclude<ReturnType<typeof availability>, 'ok'>; labels: AiLabels; action?: ReactNode }) {
  const s = labels.state[state];
  return (
    <div role="status" className="flex flex-col items-center gap-2 px-6 py-10 text-center">
      <span className="flex size-10 items-center justify-center rounded-full bg-surface-2 text-fg-2">{state === 'no-access' ? <Lock className="size-5" /> : <Sparkles className="size-5" />}</span>
      <p className="text-sm font-semibold text-fg">{s.title}</p>
      <p className="max-w-72 text-xs text-fg-2">{s.body}</p>
      {action}
    </div>
  );
}

/* ---------------------------------------------------------------- blocks */

const SOURCE_ICON = { record: Database, document: FileText, page: BookOpen, report: FileSearch } as const;

export function SourceList({ items, labels, onOpen }: { items: AiSource[]; labels: AiLabels; onOpen: (target: string) => void }) {
  return (
    <div>
      <p className="mb-1 text-2xs font-medium text-fg-2">{labels.sources}</p>
      <ol className="flex flex-wrap gap-1">
        {items.map((s, i) => {
          const I = SOURCE_ICON[s.kind];
          return (
            <li key={s.id} className="max-w-full">
              <button type="button" onClick={() => s.target && onOpen(s.target)}
                className="inline-flex h-7 max-w-full items-center gap-1.5 rounded-md border border-line bg-surface px-1.5 text-xs outline-none hover:border-line-strong hover:bg-surface-2 focus-visible:outline-2 focus-visible:outline-focus">
                <span className="num flex size-4 shrink-0 items-center justify-center rounded-sm bg-surface-3 text-2xs text-fg-2">{i + 1}</span>
                <I className="size-3.5 shrink-0 text-fg-2" />
                <span className="truncate text-fg">{s.label}</span>
                {s.meta && <span className="shrink-0 text-fg-2">{s.meta}</span>}
              </button>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

/** Workflow route preview (read-only): steps joined by direction-aware chevrons. */
function RouteChips({ route }: { route: string[] }) {
  return (
    <span className="flex min-w-0 flex-wrap items-center gap-1 text-fg">
      {route.map((r, i) => (
        <span key={r} className="inline-flex items-center gap-1">
          {i > 0 && <ChevronRight aria-hidden className="size-3 text-fg-3 flip-rtl" />}
          <span className="rounded-sm bg-surface-2 px-1">{r}</span>
        </span>
      ))}
    </span>
  );
}

export function ActionPreviewCard({
  proposal, status, gate, labels, onReview, onOpen,
}: {
  proposal: AiProposal; status: ProposalStatus; gate: ReturnType<typeof gateProposal>; labels: AiLabels;
  onReview: () => void; onOpen: (target: string) => void;
}) {
  const forbidden = !!forbiddenKind(proposal.action);
  const blocked = OPEN_IN_MODULE.has(gate);
  return (
    <section aria-label={labels.actionPreview} className={cn('rounded-lg border bg-surface', blocked ? 'border-line' : 'border-accent-soft-strong')}>
      <header className="flex flex-wrap items-center gap-2 border-b border-line px-3 py-2">
        <span className="text-2xs font-medium uppercase tracking-wide text-fg-2 rtl:normal-case rtl:tracking-normal">{labels.actionPreview}</span>
        <span className="ms-auto"><RiskBadge risk={proposal.risk} labels={labels} forbidden={forbidden} /></span>
      </header>
      <div className="flex flex-col gap-2.5 px-3 py-2.5">
        <p className="text-sm font-semibold text-fg">{proposal.title}</p>
        {proposal.changes.length > 0 && (
          <div>
            <p className="mb-1 text-2xs font-medium text-fg-2">{labels.willChange}</p>
            <dl className="grid grid-cols-[minmax(84px,auto)_1fr] gap-x-3 gap-y-1 text-xs">
              {proposal.changes.map((c) => (
                <div key={c.label} className="contents"><dt className="text-fg-2">{c.label}</dt><dd className="min-w-0 break-words text-fg">{c.value}</dd></div>
              ))}
            </dl>
          </div>
        )}
        <dl className="grid grid-cols-[minmax(84px,auto)_1fr] gap-x-3 gap-y-1 text-xs">
          <dt className="text-fg-2">{labels.requiredPermission}</dt><dd className="min-w-0 break-all"><code dir="ltr" className="text-fg">{proposal.permission}</code></dd>
          <dt className="text-fg-2">{labels.aiPermission}</dt><dd className="min-w-0 break-all"><code dir="ltr" className="text-fg">{proposal.aiPermission}</code></dd>
          {proposal.route && proposal.route.length > 0 && (
            <>
              <dt className="text-fg-2">{labels.approvalBy}</dt>
              <dd className="flex min-w-0 flex-wrap items-center gap-1 text-fg">
                <RouteChips route={proposal.route} />
              </dd>
            </>
          )}
        </dl>
        <p className={cn('flex items-start gap-1.5 text-xs', blocked ? 'text-danger' : 'text-fg-2')}>
          {blocked ? <Ban className="mt-px size-3.5 shrink-0" /> : <Info className="mt-px size-3.5 shrink-0" />}
          <span>{forbidden ? labels.gate.forbidden : labels.gate[gate]}{proposal.risk === 'R1' && !blocked && ` · ${labels.draftOnly}`}</span>
        </p>
        {status === 'executed' && proposal.result && (
          <p role="status" className="flex items-start gap-1.5 rounded-md bg-success-soft px-2 py-1.5 text-xs text-fg"><Check className="mt-px size-3.5 shrink-0 text-success" />{proposal.result}</p>
        )}
        {status === 'cancelled' && <p className="text-xs text-fg-2">{labels.cancelled}</p>}
        <div className="flex flex-wrap items-center gap-1.5">
          {gate === 'confirm' && (status === 'proposed' || status === 'confirming') && (
            <Button variant="primary" size="sm" onClick={onReview}><ShieldCheck className="size-3.5" />{labels.review}</Button>
          )}
          {(blocked || status === 'executed') && proposal.openTarget && (
            <Button variant={blocked ? 'secondary' : 'ghost'} size="sm" onClick={() => onOpen(proposal.openTarget!)}>
              <ExternalLink className="size-3.5 flip-rtl" />{blocked ? labels.notAvailable : proposal.openLabel ?? labels.openInModule}
            </Button>
          )}
        </div>
      </div>
    </section>
  );
}

export function AiConfirmDialog({ proposal, labels, onConfirm, onCancel }: { proposal: AiProposal; labels: AiLabels; onConfirm: () => void; onCancel: () => void }) {
  return (
    <Dialog open onOpenChange={(o) => !o && onCancel()}>
      <DialogContent title={labels.confirmTitle} description={labels.confirmBody} closeLabel={labels.close} className="w-[min(480px,calc(100vw-24px))]">
        <div className="flex flex-col gap-3 p-4">
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-sm font-semibold">{proposal.title}</p>
            <span className="ms-auto"><RiskBadge risk={proposal.risk} labels={labels} /></span>
          </div>
          <dl className="grid grid-cols-[minmax(96px,auto)_1fr] gap-x-3 gap-y-1 rounded-md border border-line p-2.5 text-sm">
            {proposal.changes.map((c) => <div key={c.label} className="contents"><dt className="text-fg-2">{c.label}</dt><dd className="min-w-0 break-words">{c.value}</dd></div>)}
          </dl>
          {proposal.route && <div className="flex flex-wrap items-center gap-1.5 text-xs text-fg-2">{labels.approvalBy}: <RouteChips route={proposal.route} /></div>}
          {proposal.risk === 'R1' && <p className="text-xs text-fg-2">{labels.draftOnly}</p>}
          <p className="flex items-center gap-1.5 text-xs text-fg-2"><ShieldCheck className="size-3.5 text-success" />{labels.confirmAudit}</p>
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="ghost" onClick={onCancel}>{labels.cancel}</Button>
            <Button variant="primary" onClick={onConfirm} autoFocus>{proposal.confirmLabel}</Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function BlockView({ block, state, labels, onAsk, onOpen, dispatch, format }: {
  block: AiBlock; state: AiState; labels: AiLabels; onAsk: AiPanelProps['onAsk']; onOpen: (t: string) => void; dispatch: (e: AiEvent) => void; format: (n: number) => string;
}) {
  switch (block.kind) {
    case 'table':
      return (
        <div className="overflow-x-auto rounded-md border border-line">
          <table className="w-full border-separate border-spacing-0 text-xs">
            <caption className="sr-only">{block.caption}</caption>
            <thead><tr>{block.head.map((h, i) => <th key={i} scope="col" className={cn('h-7 whitespace-nowrap border-b border-line bg-surface-2 px-2 font-medium text-fg-2', block.end?.includes(i) ? 'text-end' : 'text-start')}>{h}</th>)}</tr></thead>
            <tbody>
              {block.rows.map((r, i) => (
                <tr key={i}>{r.map((c, j) => <td key={j} className={cn('h-7 border-b border-line px-2 last:border-b-0', block.end?.includes(j) ? 'num whitespace-nowrap text-end' : 'text-fg', j === 0 && 'font-medium')}>{c}</td>)}</tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    case 'sources': return <SourceList items={block.items} labels={labels} onOpen={onOpen} />;
    case 'suggestions':
      return (
        <div>
          <p className="mb-1 text-2xs font-medium text-fg-2">{labels.suggested}</p>
          <div className="flex flex-wrap gap-1">
            {block.items.map((s) => (
              <Button key={s.id} variant="secondary" size="sm" className="h-auto min-h-7 whitespace-normal py-1 text-start"
                disabled={!!s.prompt && !canAsk(state)}
                onClick={() => (s.prompt ? onAsk(s.prompt, { scriptId: s.scriptId }) : s.target && onOpen(s.target))}>
                {s.prompt ? <Sparkles className="size-3.5 text-accent-text" /> : <ExternalLink className="size-3.5 flip-rtl" />}{s.label}
              </Button>
            ))}
          </div>
        </div>
      );
    case 'proposal': {
      const entry = state.proposals[block.proposal.id];
      return (
        <ActionPreviewCard proposal={block.proposal} status={entry?.status ?? 'proposed'} gate={gateProposal(block.proposal, state.access)} labels={labels}
          onReview={() => dispatch({ type: 'request-confirm', id: block.proposal.id })} onOpen={onOpen} />
      );
    }
    case 'refusal':
      return (
        <section role="note" className="rounded-lg border border-danger/30 bg-danger-soft px-3 py-2.5">
          <p className="flex items-center gap-1.5 text-sm font-semibold text-fg"><Ban className="size-4 text-danger" />{block.title}</p>
          <p className="mt-1 text-xs text-fg">{block.reason}</p>
          {block.openTarget && (
            <Button variant="secondary" size="sm" className="mt-2" onClick={() => onOpen(block.openTarget!)}><ExternalLink className="size-3.5 flip-rtl" />{block.openLabel ?? labels.openInModule}</Button>
          )}
        </section>
      );
    case 'report':
      return (
        <section className="rounded-lg border border-line bg-surface">
          <header className="flex items-center gap-2 border-b border-line px-3 py-2">
            <FileText className="size-4 text-fg-2" /><span className="min-w-0 flex-1 truncate text-sm font-semibold">{block.title}</span><Badge tone="info">{labels.reportDraft}</Badge>
          </header>
          <ol className="flex list-decimal flex-col gap-0.5 px-3 py-2 ps-7 text-xs text-fg">{block.sections.map((s) => <li key={s}>{s}</li>)}</ol>
          <div className="flex flex-wrap items-center gap-2 border-t border-line px-3 py-2 text-2xs text-fg-2">
            <span className="min-w-0 flex-1">{block.meta}</span>
            {block.openTarget && <Button variant="ghost" size="xs" onClick={() => onOpen(block.openTarget!)}>{labels.openReport}</Button>}
          </div>
        </section>
      );
    case 'file':
      return (
        <section className="rounded-lg border border-line bg-surface">
          <header className="flex items-center gap-2 border-b border-line px-3 py-2">
            <Paperclip className="size-4 text-fg-2" /><span dir="ltr" className="min-w-0 flex-1 truncate text-start text-sm font-medium">{block.name}</span>
            <span className="num text-2xs text-fg-2">{labels.fileAnalysis} · {labels.pages(format(block.pages))}</span>
          </header>
          <ul className="flex flex-col gap-1.5 px-3 py-2 text-xs">
            {block.points.map((p) => (
              <li key={p.text} className="flex items-start gap-2">
                <span className="mt-1 size-1 shrink-0 rounded-full bg-fg-2" aria-hidden />
                <span className="min-w-0 flex-1 text-fg">{p.text}</span>
                <span className="num shrink-0 rounded-sm bg-surface-2 px-1 text-2xs text-fg-2">{labels.page(format(p.page))}</span>
              </li>
            ))}
          </ul>
        </section>
      );
    case 'untrusted':
      return (
        <figure className="rounded-lg border border-warning/40 bg-warning-soft px-3 py-2">
          <figcaption className="mb-1 flex items-center gap-1.5 text-2xs font-medium text-fg"><TriangleAlert className="size-3.5 text-warning" />{labels.untrusted} · <span dir="auto">{block.source}</span></figcaption>
          <blockquote className="flex gap-1.5 border-s-2 border-warning/60 ps-2 text-xs italic text-fg-2"><Quote className="size-3 shrink-0" aria-hidden /><span dir="auto">{block.text}</span></blockquote>
          <p className="mt-1.5 text-xs text-fg">{block.note}</p>
          <p className="mt-0.5 text-2xs font-medium text-fg-2">{labels.untrustedNote}</p>
        </figure>
      );
    case 'notice':
      return <p className={cn('flex items-start gap-1.5 rounded-md px-2 py-1.5 text-xs', block.tone === 'warning' ? 'bg-warning-soft text-fg' : 'bg-surface-2 text-fg-2')}><Info className="mt-px size-3.5 shrink-0" />{block.text}</p>;
  }
}

function MessageView({ m, ...rest }: { m: AiMessage } & Omit<Parameters<typeof BlockView>[0], 'block'>) {
  const { labels } = rest;
  if (m.role === 'user') {
    return (
      <li className="flex flex-col items-end gap-1">
        {m.attachment && <span className="inline-flex items-center gap-1 rounded-md border border-line bg-surface px-1.5 py-0.5 text-2xs text-fg-2"><Paperclip className="size-3" /><span dir="ltr">{m.attachment.name}</span></span>}
        <p dir="auto" className="max-w-[88%] whitespace-pre-wrap rounded-lg bg-surface-2 px-3 py-2 text-sm text-fg">{m.text}</p>
      </li>
    );
  }
  const streaming = m.status === 'streaming';
  const text = m.text.slice(0, m.shown);
  return (
    <li className="flex flex-col gap-2" aria-busy={streaming || undefined}>
      <span className="flex items-center gap-2"><AiTag labels={labels} />{m.status === 'stopped' && <span className="text-2xs text-fg-2">· {labels.stopped}</span>}</span>
      {m.text && (
        <p className="whitespace-pre-wrap text-sm leading-relaxed text-fg">
          {text}
          {streaming && <span aria-hidden className="ms-0.5 inline-block h-3.5 w-1.5 translate-y-0.5 animate-pulse bg-accent motion-reduce:animate-none" />}
        </p>
      )}
      {m.status === 'done' && m.blocks?.map((b, i) => <BlockView key={i} block={b} {...rest} />)}
    </li>
  );
}

/* ---------------------------------------------------------------- streaming driver */

/** Reveals the streaming message over time; instant with prefers-reduced-motion. */
export function useAiStreaming(state: AiState, dispatch: (e: AiEvent) => void) {
  const id = state.streamingId;
  const length = state.messages.find((m) => m.id === id)?.text.length ?? 0;
  useEffect(() => {
    if (!id) return;
    if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      dispatch({ type: 'finish' });
      return;
    }
    const step = streamStep(length);
    const t = window.setInterval(() => dispatch({ type: 'tick', chars: step }), 30);
    return () => window.clearInterval(t);
  }, [id, length, dispatch]);
}

/* ---------------------------------------------------------------- panel */

export interface AiExample { id: string; label: string; prompt: string; scriptId?: string }
export interface AiHistoryItem { id: string; title: string; when: string; prompt: string; scriptId?: string; today?: boolean }

export interface AiPanelProps {
  state: AiState;
  dispatch: (e: AiEvent) => void;
  labels: AiLabels;
  onAsk: (text: string, opts?: { scriptId?: string; attachment?: { name: string; pages?: number } }) => void;
  onOpen: (target: string) => void;
  examples: AiExample[];
  history: AiHistoryItem[];
  /** synthetic file offered by the attach button (concept: no real upload) */
  sampleFile?: { name: string; pages: number; prompt: string; scriptId?: string };
  keys: { search: string; palette: string; ai: string };
  format?: (n: number) => string;
  /** shown under the state notice, e.g. a link to company AI settings */
  stateAction?: ReactNode;
  width?: number;
}

/** Ask PAX panel: docked in the flow at the inline-end from 1280 px, a side sheet from 768, a full-screen sheet on mobile. */
export function AiPanel(props: AiPanelProps) {
  const { state, dispatch, labels, width = 400 } = props;
  const layout = useLayout();
  // docked only where the page keeps enough width (xl, 1280); below that the panel is a side sheet over the page
  const wide = useMediaQuery(`(min-width: ${BREAKPOINTS.xl}px)`);
  const docked = wide && state.open;
  useEffect(() => {
    if (!docked) return;
    document.documentElement.style.setProperty('--pax-end-offset', `${width}px`);
    return () => { document.documentElement.style.removeProperty('--pax-end-offset'); };
  }, [docked, width]);
  if (wide) {
    if (!state.open) return null;
    return (
      <aside aria-label={labels.panelTitle} style={{ width }}
        onKeyDown={(e) => { if (e.key === 'Escape' && !document.querySelector('[role=dialog]')) { e.stopPropagation(); dispatch({ type: 'close' }); } }}
        className="flex h-full shrink-0 flex-col border-s border-line bg-surface animate-sheet-in">
        <PanelBody {...props} layout={layout} docked />
      </aside>
    );
  }
  return (
    <RecordSheet open={state.open} onOpenChange={(o) => dispatch({ type: o ? 'open' : 'close' })} title={labels.panelTitle} width={width}
      onOpenAutoFocus={(e) => { e.preventDefault(); (document.querySelector('[data-ai-composer]') as HTMLElement | null)?.focus(); }}>
      <PanelBody {...props} layout={layout} />
    </RecordSheet>
  );
}

function PanelBody({ state, dispatch, labels, onAsk, onOpen, examples, history, sampleFile, keys, format = String, stateAction, layout, docked }: AiPanelProps & { layout: Layout; docked?: boolean }) {
  const avail = availability(state.access);
  const [draft, setDraft] = useState('');
  const [attached, setAttached] = useState(false);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const returnTo = useRef<HTMLElement | null>(null);
  const streaming = state.streamingId !== null;
  const confirming = Object.values(state.proposals).find((p) => p.status === 'confirming');
  const chips = visibleContext(state);
  const lastText = [...state.messages].reverse().find((m) => m.role === 'assistant' && m.status !== 'streaming')?.text ?? '';

  // docked panel: focus the composer when it opens, give focus back when it closes (sheets: Radix does this)
  useEffect(() => {
    if (!docked) return;
    returnTo.current = document.activeElement as HTMLElement | null;
    inputRef.current?.focus();
    return () => { returnTo.current?.focus?.(); };
  }, [docked]);
  useEffect(() => { endRef.current?.scrollIntoView({ block: 'end' }); }, [state.messages.length, state.messages[state.messages.length - 1]?.shown, state.view]);

  const send = () => {
    const text = draft.trim() || (attached && sampleFile ? sampleFile.prompt : '');
    if (!text || !canAsk(state)) return;
    onAsk(text, attached && sampleFile ? { attachment: { name: sampleFile.name, pages: sampleFile.pages }, scriptId: sampleFile.scriptId } : undefined);
    setDraft('');
    setAttached(false);
  };
  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(); }
  };
  const blockProps = { state, labels, onAsk, onOpen, dispatch, format };
  const full = layout === 'mobile';

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <header className={cn('flex h-12 shrink-0 items-center gap-1 border-b border-line', full ? 'ps-1 pe-2' : 'ps-3 pe-2')}>
        {full && <SheetDismiss onClick={() => dispatch({ type: 'close' })} closeLabel={labels.close} backLabel={labels.back} />}
        <Sparkles className="size-4 shrink-0 text-accent-text" aria-hidden />
        <h2 className="truncate text-sm font-semibold">{labels.panelTitle}</h2>
        {!full && <ConceptBadge labels={labels} />}
        <div className="ms-auto flex items-center gap-0.5">
          <Tooltip content={labels.history}>
            <Button variant={state.view === 'history' ? 'subtle' : 'ghost'} size={full ? 'icon-lg' : 'icon-sm'} aria-label={labels.history} aria-pressed={state.view === 'history'}
              onClick={() => dispatch({ type: 'view', view: state.view === 'history' ? 'chat' : 'history' })}><History className="size-4" /></Button>
          </Tooltip>
          <Tooltip content={labels.newChat}>
            <Button variant="ghost" size={full ? 'icon-lg' : 'icon-sm'} aria-label={labels.newChat} onClick={() => { dispatch({ type: 'new' }); inputRef.current?.focus(); }}><SquarePen className="size-4" /></Button>
          </Tooltip>
          <Tooltip content={labels.help}>
            <Button variant={state.view === 'help' ? 'subtle' : 'ghost'} size={full ? 'icon-lg' : 'icon-sm'} aria-label={labels.help} aria-pressed={state.view === 'help'}
              onClick={() => dispatch({ type: 'view', view: state.view === 'help' ? 'chat' : 'help' })}><CircleHelp className="size-4" /></Button>
          </Tooltip>
          {!full && <Tooltip content={labels.close} shortcut="Esc"><Button variant="ghost" size="icon-sm" aria-label={labels.close} onClick={() => dispatch({ type: 'close' })}><X className="size-4" /></Button></Tooltip>}
        </div>
      </header>
      <p className="shrink-0 border-b border-line bg-warning-soft px-3 py-1.5 text-2xs leading-4 text-fg">{labels.conceptNote}</p>

      {avail !== 'ok' && avail !== 'limit-reached' ? (
        <div className="min-h-0 flex-1 overflow-y-auto"><AiStateNotice state={avail} labels={labels} action={stateAction} /></div>
      ) : (
        <>
          {state.view === 'chat' && chips.length > 0 && (
            <div className="shrink-0 border-b border-line px-3 py-2"><ContextChips chips={chips} labels={labels} onRemove={(id) => dispatch({ type: 'remove-chip', id })} /></div>
          )}
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 py-3 scroll-thin">
            {state.view === 'help' && <SurfacesGuide labels={labels} keys={keys} />}
            {state.view === 'history' && (
              history.length ? (
                <ul className="flex flex-col gap-0.5">
                  {history.map((h, i) => (
                    <li key={h.id}>
                      {(i === 0 || history[i - 1].today !== h.today) && <p className="px-2 pb-1 pt-2 text-2xs font-medium text-fg-2">{h.today ? labels.today : labels.earlier}</p>}
                      <button type="button" onClick={() => { dispatch({ type: 'new' }); onAsk(h.prompt, { scriptId: h.scriptId }); }}
                        className="flex min-h-10 w-full items-center gap-2 rounded-md px-2 text-start outline-none hover:bg-surface-2 focus-visible:outline-2 focus-visible:outline-focus">
                        <Sparkles className="size-3.5 shrink-0 text-fg-3" /><span className="min-w-0 flex-1 truncate text-sm">{h.title}</span><span className="shrink-0 text-2xs text-fg-2">{h.when}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              ) : <p className="py-8 text-center text-sm text-fg-2">{labels.historyEmpty}</p>
            )}
            {state.view === 'chat' && (state.messages.length === 0 ? (
              <div className="flex flex-col gap-3">
                <div>
                  <p className="text-sm font-semibold">{labels.emptyTitle}</p>
                  <p className="mt-1 text-xs text-fg-2">{labels.emptyBody}</p>
                </div>
                <p className="text-2xs font-medium text-fg-2">{labels.tryAsking}</p>
                <ul className="flex flex-col gap-1">
                  {examples.map((x) => (
                    <li key={x.id}>
                      <button type="button" disabled={!canAsk(state)} onClick={() => onAsk(x.prompt, { scriptId: x.scriptId })}
                        className="flex min-h-10 w-full items-center gap-2 rounded-md border border-line px-2.5 py-1.5 text-start text-sm outline-none hover:border-line-strong hover:bg-surface-2 focus-visible:outline-2 focus-visible:outline-focus disabled:opacity-50">
                        <Sparkles className="size-3.5 shrink-0 text-accent-text" /><span className="min-w-0 flex-1">{x.label}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            ) : (
              <ol role="log" aria-label={labels.panelTitle} aria-busy={streaming || undefined} className="flex flex-col gap-4">
                {state.messages.map((m) => <MessageView key={m.id} m={m} {...blockProps} />)}
              </ol>
            ))}
            <div ref={endRef} />
          </div>
          {/* screen readers hear each finished answer once, not every streamed chunk */}
          <p aria-live="polite" className="sr-only">{streaming ? labels.thinking : lastText}</p>
          <div className="shrink-0 border-t border-line px-3 pb-2 pt-2 pb-safe">
            {avail === 'limit-reached' && <p role="status" className="mb-2 rounded-md bg-danger-soft px-2 py-1.5 text-xs text-fg">{labels.state['limit-reached'].title}</p>}
            {attached && sampleFile && (
              <span className="mb-1.5 inline-flex items-center gap-1 rounded-md border border-line bg-surface-2 px-1.5 py-0.5 text-xs">
                <Paperclip className="size-3 text-fg-2" /><span dir="ltr">{sampleFile.name}</span>
                <button type="button" aria-label={`${labels.cancel}: ${sampleFile.name}`} onClick={() => setAttached(false)} className="rounded-sm p-0.5 text-fg-2 hover:text-fg"><X className="size-3" /></button>
              </span>
            )}
            <div className="flex items-end gap-1.5 rounded-lg border border-line-input bg-surface p-1.5 focus-within:border-focus focus-within:outline-2 focus-within:outline-focus">
              {sampleFile && (
                <Tooltip content={labels.attach}>
                  <Button variant="ghost" size={full ? 'icon-lg' : 'icon-sm'} aria-label={labels.attach} aria-pressed={attached} onClick={() => setAttached((v) => !v)} disabled={avail !== 'ok'}><Paperclip className="size-4" /></Button>
                </Tooltip>
              )}
              <textarea ref={inputRef} data-ai-composer rows={full ? 2 : 2} value={draft} onChange={(e) => setDraft(e.target.value)} onKeyDown={onKey}
                aria-label={labels.askPlaceholder} placeholder={labels.askPlaceholder} disabled={avail !== 'ok'} dir="auto"
                className="max-h-32 min-h-10 flex-1 resize-none bg-transparent px-1 py-1 text-sm outline-none placeholder:text-fg-2 focus-visible:outline-none" />
              {streaming ? (
                <Button variant="secondary" size={full ? 'icon-lg' : 'icon-sm'} aria-label={labels.stop} onClick={() => dispatch({ type: 'stop' })}><Square className="size-3.5" /></Button>
              ) : (
                <Button variant="primary" size={full ? 'icon-lg' : 'icon-sm'} aria-label={labels.send} onClick={send} disabled={!canAsk(state) || (!draft.trim() && !attached)}><ArrowUp className="size-4" /></Button>
              )}
            </div>
            <div className="mt-1.5 flex flex-col gap-0.5">
              <UsageHint used={state.access.usage.used} limit={state.access.usage.limit} labels={labels} format={format} />
              <p className="text-2xs text-fg-2">{labels.disclaimer}</p>
            </div>
          </div>
        </>
      )}

      {confirming && (
        <AiConfirmDialog proposal={confirming.proposal} labels={labels}
          onCancel={() => dispatch({ type: 'cancel', id: confirming.proposal.id })}
          onConfirm={() => dispatch({ type: 'confirm', id: confirming.proposal.id })} />
      )}
    </div>
  );
}
