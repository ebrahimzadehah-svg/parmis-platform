import { useState } from 'react';
import { ArrowUpRight, Bell, CircleCheck, CircleDashed, Lock, Pin, PinOff, Search, Sparkles, Building } from 'lucide-react';
import { MODULES, RECENT_MODULES, moduleById, type Entitlement, type ModuleDef, type ModuleId } from '@/data/core';
import { useT } from '@/lib/i18n';
import { usePrefs } from '@/lib/prefs';
import { cn } from '@pax/ui';
import { Badge, Input, Kbd } from '@pax/ui';
import { Button } from '@pax/ui';
import { Tooltip } from '@pax/ui';
import { useShell } from '@/components/shell/context';
import { ModuleIcon } from './meta';

/* Module launcher pieces. The launcher lists all 12 modules: in plan, not in plan, coming soon. */

export function EntitlementBadge({ status }: { status: Entitlement }) {
  const { t } = useT();
  if (status === 'entitled') return <Badge tone="success" icon={<CircleCheck strokeWidth={2} />}>{t.launcher.status.entitled}</Badge>;
  if (status === 'not-in-plan') return <Badge tone="neutral" icon={<Lock strokeWidth={2} />}>{t.launcher.status['not-in-plan']}</Badge>;
  return <Badge tone="purple" icon={<Sparkles strokeWidth={2} />}>{t.launcher.status['coming-soon']}</Badge>;
}

export function useModuleFilter() {
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<'all' | Entitlement>('all');
  const rows = MODULES.filter(
    (m) => (filter === 'all' || m.status === filter) && (!q || `${m.name.fa} ${m.name.en} ${m.desc.fa} ${m.desc.en} ${m.code}`.toLowerCase().includes(q.toLowerCase())),
  );
  return { q, setQ, filter, setFilter, rows };
}

export function openModule(m: ModuleDef, go: ReturnType<typeof usePrefs>['go']) {
  if (m.status !== 'entitled') return;
  go(m.id === 'project-controls' ? 'pc' : m.id === 'contracts' ? 'record' : 'finance');
}

export function PinToggle({ id }: { id: ModuleId }) {
  const { t, l } = useT();
  const { pinned, togglePin } = useShell();
  const on = pinned.includes(id);
  return (
    <Tooltip content={on ? t.common.unpin : t.common.pin}>
      <Button variant="ghost" size="icon-xs" aria-pressed={on} aria-label={`${on ? t.common.unpin : t.common.pin}: ${l(moduleById(id).name)}`} onClick={(e) => { e.stopPropagation(); togglePin(id); }}>
        {on ? <Pin className="size-3.5 fill-current text-accent-text" /> : <PinOff className="size-3.5 text-fg-3" />}
      </Button>
    </Tooltip>
  );
}

export function FilterTabs({ filter, setFilter, counts }: { filter: 'all' | Entitlement; setFilter: (f: 'all' | Entitlement) => void; counts?: boolean }) {
  const { t, fmt } = useT();
  const opts: Array<'all' | Entitlement> = ['all', 'entitled', 'not-in-plan', 'coming-soon'];
  return (
    <div role="tablist" className="flex items-center gap-0.5">
      {opts.map((o) => (
        <button key={o} role="tab" type="button" aria-selected={filter === o} onClick={() => setFilter(o)}
          className={cn('inline-flex h-7 items-center gap-1.5 rounded-md px-2 text-sm outline-none focus-visible:outline-2 focus-visible:outline-focus',
            filter === o ? 'bg-surface-3 font-medium text-fg' : 'text-fg-2 hover:bg-surface-2 hover:text-fg')}>
          {t.launcher.filters[o]}
          {counts && <span className="num text-xs text-fg-2">{fmt.num(o === 'all' ? MODULES.length : MODULES.filter((m) => m.status === o).length)}</span>}
        </button>
      ))}
    </div>
  );
}

/** A: table of modules (Attio-style records) */
export function ModuleTable({ rows }: { rows: ModuleDef[] }) {
  const { t, l, fmt } = useT();
  const { go } = usePrefs();
  return (
    <table className="w-full min-w-[900px] table-fixed border-separate border-spacing-0" style={{ fontSize: 'var(--fs-table)' }}>
      <colgroup><col className="w-9" /><col className="w-64" /><col /><col className="w-32" /><col className="w-40" /><col className="w-20" /><col className="w-36" /></colgroup>
      <thead className="sticky top-0 z-10">
        <tr className="text-xs text-fg-2">
          <th className="sticky start-0 z-[1] h-8 border-b border-line bg-canvas" />
          <th className="sticky start-9 z-[1] h-8 border-b border-line bg-canvas text-start font-medium">{t.common.name}</th>
          <th className="h-8 border-b border-line bg-canvas text-start font-medium">{t.project.about}</th>
          <th className="h-8 border-b border-line bg-canvas text-start font-medium">{t.launcher.subscription}</th>
          <th className="h-8 border-b border-line bg-canvas text-start font-medium">{t.project.scope}</th>
          <th className="h-8 border-b border-line bg-canvas text-end font-medium">{t.nav.sections}</th>
          <th className="h-8 border-b border-line bg-canvas pe-3 text-end font-medium" />
        </tr>
      </thead>
      <tbody>
        {rows.map((m) => (
          <tr key={m.id} className={cn('group h-row', m.status === 'entitled' ? 'hover:bg-surface-2' : '')} onDoubleClick={() => openModule(m, go)}>
            <td className="sticky start-0 z-[1] border-b border-line bg-canvas ps-2 group-hover:bg-surface-2"><PinToggle id={m.id} /></td>
            <td className="sticky start-9 z-[1] border-b border-line bg-canvas group-hover:bg-surface-2">
              <span className="flex min-w-0 items-center gap-2">
                <span className={cn('flex size-6 shrink-0 items-center justify-center rounded-md border border-line bg-surface', m.status !== 'entitled' && 'opacity-60')}><ModuleIcon id={m.id} className="size-3.5 text-fg-2" /></span>
                <span className="truncate font-medium text-fg">{l(m.name)}</span>
                {m.open ? <span className="num shrink-0 rounded-sm bg-surface-3 px-1 text-2xs text-fg-2">{t.launcher.openItems(fmt.num(m.open))}</span> : null}
              </span>
            </td>
            <td className="max-w-0 border-b border-line pe-4"><span className="block truncate text-fg-2">{l(m.desc)}</span></td>
            <td className="border-b border-line"><EntitlementBadge status={m.status} /></td>
            <td className="border-b border-line text-fg-2">
              <span className="flex items-center gap-1.5">{m.scope !== 'project' && <Building className="size-3.5 text-fg-3" aria-hidden />}{t.launcher.scope[m.scope]}</span>
            </td>
            <td className="num border-b border-line text-end text-fg-2">{fmt.num(m.sections.length)}</td>
            <td className="border-b border-line pe-3 text-end">
              {m.status === 'entitled' ? <Button size="xs" variant="secondary" onClick={() => openModule(m, go)}>{t.launcher.open}<ArrowUpRight className="size-3 flip-rtl" /></Button>
                : m.status === 'not-in-plan' ? <Button size="xs" variant="ghost">{t.launcher.requestAccess}</Button>
                  : <Button size="xs" variant="ghost"><Bell className="size-3" />{t.launcher.notify}</Button>}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** B: keyboard-first command list */
export function ModuleCommandList({ rows }: { rows: ModuleDef[] }) {
  const { t, l } = useT();
  const { go } = usePrefs();
  const [focus, setFocus] = useState(0);
  const groups: Entitlement[] = ['entitled', 'not-in-plan', 'coming-soon'];
  const flat = groups.flatMap((g) => rows.filter((r) => r.status === g));
  return (
    <div tabIndex={0} role="listbox" aria-label={t.launcher.allModules} className="outline-none"
      onKeyDown={(e) => {
        if (e.key === 'j' || e.key === 'ArrowDown') { e.preventDefault(); setFocus((f) => Math.min(flat.length - 1, f + 1)); }
        if (e.key === 'k' || e.key === 'ArrowUp') { e.preventDefault(); setFocus((f) => Math.max(0, f - 1)); }
        if (e.key === 'Enter' && flat[focus]) openModule(flat[focus], go);
      }}>
      {groups.map((g) => {
        const items = rows.filter((r) => r.status === g);
        if (!items.length) return null;
        return (
          <div key={g}>
            <div className="sticky top-0 z-[1] flex h-8 items-center gap-2 border-b border-line bg-surface-2 px-4 text-xs font-medium text-fg-2">
              {g === 'entitled' ? <CircleCheck className="size-3.5 text-success" /> : g === 'not-in-plan' ? <Lock className="size-3.5" /> : <CircleDashed className="size-3.5 text-purple" />}
              {t.launcher.status[g]}<span className="num">{items.length}</span>
            </div>
            {items.map((m) => {
              const idx = flat.indexOf(m);
              return (
                <div key={m.id} role="option" aria-selected={idx === focus} onMouseEnter={() => setFocus(idx)} onClick={() => openModule(m, go)}
                  className={cn('flex h-row items-center gap-3 border-b border-line px-4', idx === focus && 'bg-surface-2', m.status !== 'entitled' && 'text-fg-2')}>
                  <ModuleIcon id={m.id} className="text-fg-2" />
                  <span className="w-48 shrink-0 truncate text-sm font-medium">{l(m.name)}</span>
                  <span className="min-w-0 flex-1 truncate text-sm text-fg-2">{l(m.desc)}</span>
                  <span className="hidden text-xs text-fg-2 lg:inline">{t.launcher.scope[m.scope]}</span>
                  <PinToggle id={m.id} />
                  {idx === focus && m.status === 'entitled' && <Kbd>↵</Kbd>}
                </div>
              );
            })}
          </div>
        );
      })}
    </div>
  );
}

/** C: tile grid */
export function ModuleTile({ m, compact }: { m: ModuleDef; compact?: boolean }) {
  const { t, l, fmt } = useT();
  const { go } = usePrefs();
  const entitled = m.status === 'entitled';
  return (
    <div className={cn('group relative flex flex-col gap-2 rounded-md border border-line bg-surface p-3 transition-colors', entitled ? 'hover:border-line-strong' : 'bg-surface-2/50', compact && 'gap-1 p-2.5')}>
      <div className="flex items-start gap-2.5">
        <span className={cn('flex size-8 shrink-0 items-center justify-center rounded-md border border-line', entitled ? 'bg-accent-soft text-accent-text' : 'bg-surface text-fg-2')}><ModuleIcon id={m.id} /></span>
        <div className="min-w-0 flex-1">
          <button type="button" disabled={!entitled} onClick={() => openModule(m, go)} className="block max-w-full truncate text-start text-sm font-semibold text-fg outline-none after:absolute after:inset-0 focus-visible:outline-2 focus-visible:outline-focus disabled:cursor-default">{l(m.name)}</button>
          <span className="text-xs text-fg-2">{t.launcher.scope[m.scope]}</span>
        </div>
        <span className="relative z-[1]"><PinToggle id={m.id} /></span>
      </div>
      {!compact && <p className="line-clamp-2 min-h-10 text-xs text-fg-2">{l(m.desc)}</p>}
      <div className="flex items-center gap-2">
        <EntitlementBadge status={m.status} />
        {m.open ? <span className="num whitespace-nowrap text-xs text-fg-2">{t.launcher.openItems(fmt.num(m.open))}</span> : null}
        {entitled && m.scope !== 'project' && !compact && <span className="ms-auto truncate text-2xs text-fg-2">{t.launcher.noProjectNeeded}</span>}
      </div>
    </div>
  );
}

export function LauncherSearch({ q, setQ, className }: { q: string; setQ: (v: string) => void; className?: string }) {
  const { t } = useT();
  return <Input icon={<Search />} value={q} onChange={(e) => setQ(e.target.value)} placeholder={t.launcher.search} aria-label={t.launcher.search} className={className} />;
}

export function PinnedRecentStrip() {
  const { t, l } = useT();
  const { pinned } = useShell();
  const { go } = usePrefs();
  const chip = (id: ModuleId) => {
    const m = moduleById(id);
    return (
      <button key={id} type="button" onClick={() => openModule(m, go)} className="inline-flex h-7 items-center gap-1.5 rounded-md border border-line bg-surface px-2 text-sm hover:bg-surface-2">
        <ModuleIcon id={id} className="size-3.5 text-fg-2" />{l(m.name)}
      </button>
    );
  };
  return (
    <div className="flex flex-col gap-2 md:flex-row md:items-center md:gap-6">
      <div className="flex min-w-0 flex-wrap items-center gap-1.5"><span className="me-1 text-xs font-medium text-fg-2">{t.launcher.pinned}</span>{pinned.map(chip)}</div>
      <div className="flex min-w-0 flex-wrap items-center gap-1.5"><span className="me-1 text-xs font-medium text-fg-2">{t.launcher.recent}</span>{RECENT_MODULES.map(chip)}</div>
    </div>
  );
}
