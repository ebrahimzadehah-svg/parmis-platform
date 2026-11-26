import { useState, type ReactNode } from 'react';
import { Command } from 'cmdk';
import { Building, Check, ChevronsUpDown, Search, Settings } from 'lucide-react';
import { cn } from '../cn';
import { PaxMonogram } from '../Logo';
import { Code } from '../components/primitives';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger, Popover, PopoverContent,
  PopoverTrigger,
} from '../components/overlays';

/* Company switcher (top of the sidebar) and project switcher (projects are optional context; ADR-006). */

export interface CompanyOption {
  id: string;
  name: string;
  meta?: string;
}

export function CompanySwitcher({
  companies, value, onValueChange, entities = [], collapsed, labels, onSettings, className,
}: {
  companies: CompanyOption[];
  value: string;
  onValueChange: (id: string) => void;
  /** legal entities of the current company (read-only list) */
  entities?: string[];
  collapsed?: boolean;
  labels: { switchCompany: string; companies: string; legalEntities: string; settings: string };
  onSettings?: () => void;
  className?: string;
}) {
  const current = companies.find((c) => c.id === value) ?? companies[0];
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={labels.switchCompany}
        className={cn(
          'flex min-w-0 items-center gap-2 rounded-md text-start outline-none hover:bg-sidebar-hover focus-visible:outline-2 focus-visible:outline-focus data-[state=open]:bg-sidebar-hover',
          collapsed ? 'size-8 justify-center' : 'h-8 flex-1 px-1.5',
          className,
        )}
      >
        <PaxMonogram size={20} />
        {!collapsed && (
          <>
            <span className="min-w-0 flex-1 truncate text-sm font-semibold">{current.name}</span>
            <ChevronsUpDown className="size-3.5 shrink-0 text-fg-2" />
          </>
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-64">
        <DropdownMenuLabel>{labels.companies}</DropdownMenuLabel>
        {companies.map((c) => (
          <DropdownMenuItem key={c.id} onSelect={() => onValueChange(c.id)}>
            <Building />
            <span className="flex min-w-0 flex-col">
              <span className="truncate">{c.name}</span>
              {c.meta && <span className="truncate text-xs text-fg-2">{c.meta}</span>}
            </span>
            {c.id === value && <Check className="ms-auto text-accent-text!" />}
          </DropdownMenuItem>
        ))}
        {entities.length > 0 && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuLabel>{labels.legalEntities}</DropdownMenuLabel>
            {entities.map((e) => (
              <DropdownMenuItem key={e} className="text-fg-2"><span className="ms-6 truncate">{e}</span></DropdownMenuItem>
            ))}
          </>
        )}
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={onSettings}><Settings />{labels.settings}</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export type ProjectColour = 'c1' | 'c2' | 'c3' | 'n';

export function ProjectDot({ colour, className }: { colour: ProjectColour; className?: string }) {
  const bg = { c1: 'var(--chart-1)', c2: 'var(--chart-2)', c3: 'var(--chart-3)', n: 'var(--fg-3)' }[colour];
  return <span aria-hidden className={cn('inline-block size-2 shrink-0 rounded-[3px]', className)} style={{ background: bg }} />;
}

export interface ProjectOption {
  id: string;
  name: string;
  code: string;
  colour: ProjectColour;
  /** extra search text (other language, client…) */
  keywords?: string;
}

export function ProjectSwitcher({
  projects, value, onValueChange, trigger, labels, align = 'start',
}: {
  projects: ProjectOption[];
  /** null = no project (company-wide) */
  value: string | null;
  onValueChange: (id: string | null) => void;
  trigger: ReactNode;
  labels: { find: string; none: string; empty: string; hint: string };
  align?: 'start' | 'end';
}) {
  const [open, setOpen] = useState(false);
  const pick = (id: string | null) => { onValueChange(id); setOpen(false); };
  const item = 'flex h-8 items-center gap-2 rounded-md px-2 text-sm data-[selected=true]:bg-surface-2';
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>{trigger}</PopoverTrigger>
      <PopoverContent align={align} className="w-72">
        <Command className="flex flex-col" loop>
          <div className="flex items-center gap-2 border-b border-line px-3">
            <Search className="size-4 text-fg-2" />
            <Command.Input autoFocus placeholder={labels.find} className="h-9 flex-1 bg-transparent text-sm outline-none placeholder:text-fg-2" />
          </div>
          <Command.List className="max-h-72 overflow-auto p-1">
            <Command.Empty className="px-2 py-4 text-center text-sm text-fg-2">{labels.empty}</Command.Empty>
            <Command.Item value="company-wide" onSelect={() => pick(null)} className={item}>
              <Building className="size-4 text-fg-2" />
              {labels.none}
              {value === null && <Check className="ms-auto size-4 text-accent-text" />}
            </Command.Item>
            {projects.map((p) => (
              <Command.Item key={p.id} value={`${p.code} ${p.name} ${p.keywords ?? ''}`} onSelect={() => pick(p.id)} className={item}>
                <ProjectDot colour={p.colour} />
                <span className="truncate">{p.name}</span>
                <Code className="ms-auto text-xs text-fg-2">{p.code}</Code>
                {value === p.id && <Check className="size-4 text-accent-text" />}
              </Command.Item>
            ))}
          </Command.List>
          <p className="border-t border-line px-3 py-2 text-xs text-fg-2">{labels.hint}</p>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
