import type { ReactNode } from 'react';
import {
  Banknote, BookUser, ChartGantt, CircleCheck, CircleDashed, CircleDot, CircleX, ClipboardList, Clock, DraftingCompass, FilePen,
  Forklift, Handshake, HardHat, Landmark, Mail, ShoppingCart, Undo2, Building, CircleSlash, Circle, CircleExclamationPoint,
} from 'lucide-react';
import type { ModuleId, ProjectHealth } from '@/data/core';
import type { DocStatus } from '@/data/finance';
import type { MsStatus } from '@/data/pc';
import type { Dict } from '@/i18n/en';
import { Badge, type Tone } from '@/components/ui/primitives';
import { cn } from '@/lib/cn';

/* Mapping of domain states to tone, icon and label. One icon per concept. */

const MODULE_ICONS: Record<ModuleId, typeof ChartGantt> = {
  'project-controls': ChartGantt,
  site: ClipboardList,
  engineering: DraftingCompass,
  'hse-quality': HardHat,
  contracts: FilePen,
  subcontracts: Handshake,
  procurement: ShoppingCart,
  finance: Landmark,
  hr: BookUser,
  equipment: Forklift,
  correspondence: Mail,
  'company-management': Building,
};

export function ModuleIcon({ id, className, strokeWidth = 1.75 }: { id: ModuleId; className?: string; strokeWidth?: number }) {
  const I = MODULE_ICONS[id];
  return <I className={cn('size-4 shrink-0', className)} strokeWidth={strokeWidth} aria-hidden />;
}

export const docStatusTone: Record<DocStatus, Tone> = {
  draft: 'neutral', pending: 'info', returned: 'warning', approved: 'success', posted: 'accent', paid: 'purple', rejected: 'danger',
};

const DOC_ICON: Record<DocStatus, typeof Circle> = {
  draft: CircleDashed, pending: Clock, returned: Undo2, approved: CircleCheck, posted: CircleDot, paid: Banknote, rejected: CircleX,
};

export function DocStatusBadge({ status, t, variant = 'soft' }: { status: DocStatus; t: Dict; variant?: 'soft' | 'plain' }) {
  const I = DOC_ICON[status];
  return (
    <Badge tone={docStatusTone[status]} variant={variant === 'plain' ? 'plain' : 'soft'} icon={<I className={variant === 'plain' ? cn(toneIconClass(docStatusTone[status])) : undefined} strokeWidth={2} />}>
      {t.status[status]}
    </Badge>
  );
}

/** Linear-style status glyph alone (option B rows) */
export function DocStatusIcon({ status, className }: { status: DocStatus; className?: string }) {
  const I = DOC_ICON[status];
  return <I className={cn('size-3.5 shrink-0', toneIconClass(docStatusTone[status]), className)} strokeWidth={2} aria-hidden />;
}

export function toneIconClass(t: Tone) {
  return { success: 'text-success', warning: 'text-warning', danger: 'text-danger', info: 'text-info', neutral: 'text-neutral', accent: 'text-accent-text', purple: 'text-purple' }[t];
}

export const healthTone: Record<ProjectHealth, Tone> = { 'on-track': 'success', 'at-risk': 'warning', delayed: 'danger', 'on-hold': 'neutral' };
const HEALTH_ICON: Record<ProjectHealth, typeof Circle> = { 'on-track': CircleCheck, 'at-risk': CircleExclamationPoint, delayed: Clock, 'on-hold': CircleSlash };

export function healthLabel(h: ProjectHealth, t: Dict) {
  return { 'on-track': t.status.onTrack, 'at-risk': t.status.atRisk, delayed: t.status.delayed, 'on-hold': t.status.onHold }[h];
}

export function HealthBadge({ health, t, variant = 'soft' }: { health: ProjectHealth; t: Dict; variant?: 'soft' | 'plain' }) {
  const I = HEALTH_ICON[health];
  return (
    <Badge tone={healthTone[health]} variant={variant} icon={<I className={variant === 'plain' ? toneIconClass(healthTone[health]) : undefined} strokeWidth={2} />}>
      {healthLabel(health, t)}
    </Badge>
  );
}

export const msTone: Record<MsStatus, Tone> = { achieved: 'success', 'on-track': 'info', 'at-risk': 'warning', late: 'danger' };
export function msLabel(s: MsStatus, t: Dict) {
  return { achieved: t.status.achieved, 'on-track': t.status.onTrack, 'at-risk': t.status.atRisk, late: t.status.late }[s];
}
export function MsBadge({ status, t }: { status: MsStatus; t: Dict }) {
  const I = { achieved: CircleCheck, 'on-track': Circle, 'at-risk': CircleExclamationPoint, late: Clock }[status];
  return <Badge tone={msTone[status]} icon={<I strokeWidth={2} />}>{msLabel(status, t)}</Badge>;
}

/** SPI / CPI value coloured by threshold, with an arrow glyph so colour is not the only cue */
export function IndexValue({ v, fmt2, className }: { v: number; fmt2: (n: number) => string; className?: string }) {
  const tone = v >= 1 ? 'text-success' : v >= 0.95 ? 'text-warning' : 'text-danger';
  return (
    <span className={cn('num inline-flex items-center gap-1 font-medium', tone, className)}>
      <span aria-hidden className="text-2xs">{v >= 1 ? '▲' : '▼'}</span>
      {fmt2(v)}
    </span>
  );
}

export function SectionLabel({ children, className, action }: { children: ReactNode; className?: string; action?: ReactNode }) {
  return (
    <div className={cn('flex h-7 items-center gap-2 px-2 text-xs font-medium text-fg-2s', className)}>
      <span className="truncate">{children}</span>
      {action && <span className="ms-auto">{action}</span>}
    </div>
  );
}
