import { forwardRef, type ReactNode } from 'react';
import { ListTodo, Inbox } from 'lucide-react';
import { useT } from '@/lib/i18n';
import { usePrefs } from '@/lib/prefs';
import { cn, NavItem as DsNavItem, Tooltip, Popover, PopoverContent, PopoverTrigger, useInward as dsUseInward } from '@pax/ui';
import { ApprovalList, TaskList } from '@/blocks/dashboard';
import { APPROVALS, TASKS } from '@/data/work';

/* Sidebar item. Option A (the design system) renders @pax/ui's NavItem; looks B and C are the archived alternatives. */

export type NavLook = 'A' | 'B' | 'C';

interface NavItemProps {
  icon?: ReactNode;
  label: ReactNode;
  tooltip?: string;
  count?: ReactNode;
  countTone?: 'accent' | 'neutral';
  active?: boolean;
  collapsed?: boolean;
  look: NavLook;
  onClick?: () => void;
  trailing?: ReactNode;
  depth?: 0 | 1 | 2;
  shortcut?: ReactNode;
  className?: string;
}

export const NavItem = forwardRef<HTMLButtonElement, NavItemProps>(function NavItem(
  { icon, label, tooltip, count, countTone = 'neutral', active, collapsed, look, onClick, trailing, depth = 0, shortcut, className, ...rest },
  ref,
) {
  const { dir } = usePrefs();
  if (look === 'A') {
    return <DsNavItem ref={ref} icon={icon} label={label} tooltip={tooltip} count={count} countTone={countTone} active={active} collapsed={collapsed} onClick={onClick} trailing={trailing} depth={depth} shortcut={shortcut} className={className} {...rest} />;
  }
  const h = look === 'B' ? 'h-7' : 'h-8';
  const btn = (
    <button
      ref={ref}
      type="button"
      onClick={onClick}
      aria-current={active ? 'page' : undefined}
      aria-label={collapsed ? tooltip ?? (typeof label === 'string' ? label : undefined) : undefined}
      className={cn(
        'group/nav relative flex w-full min-w-0 items-center gap-2 rounded-md text-start outline-none transition-colors',
        'focus-visible:outline-2 focus-visible:outline-focus [&_svg]:size-4 [&_svg]:shrink-0',
        h,
        collapsed ? 'justify-center px-0' : depth === 0 ? 'px-2' : depth === 1 ? 'ps-8 pe-2' : 'ps-11 pe-2',
        look === 'B' ? 'text-[13px]' : 'text-sm',
        active
          ? look === 'B'
            ? 'bg-sidebar-active text-fg'
            : 'bg-accent-soft text-fg font-medium'
          : 'text-fg-2s hover:bg-sidebar-hover hover:text-fg',
        className,
      )}
      {...rest}
    >
      {icon && <span className={cn('flex', active ? (look === 'C' ? 'text-accent-text' : 'text-fg') : 'text-fg-2s group-hover/nav:text-fg')}>{icon}</span>}
      {!collapsed && <span className="min-w-0 flex-1 truncate">{label}</span>}
      {!collapsed && shortcut && <span className="hidden shrink-0 group-hover/nav:inline-flex">{shortcut}</span>}
      {!collapsed && count !== undefined && (
        <span className={cn('num shrink-0 rounded-sm px-1 text-2xs font-medium', countTone === 'accent' ? 'bg-accent text-on-accent' : 'text-fg-2s')}>{count}</span>
      )}
      {!collapsed && trailing}
      {collapsed && count !== undefined && countTone === 'accent' && <span className="absolute end-1 top-1 size-1.5 rounded-full bg-accent" aria-hidden />}
    </button>
  );
  if (!collapsed) return btn;
  return <Tooltip content={tooltip ?? label} side={dir === 'rtl' ? 'left' : 'right'}>{btn}</Tooltip>;
});

export function TasksPopover({ trigger, side = 'right' }: { trigger: ReactNode; side?: 'right' | 'left' | 'bottom' }) {
  const { t, fmt } = useT();
  return (
    <Popover>
      <PopoverTrigger asChild>{trigger}</PopoverTrigger>
      <PopoverContent side={side} align="start" className="w-96 max-w-[calc(100vw-24px)]">
        <div className="flex h-10 items-center gap-2 border-b border-line px-3 text-sm font-semibold"><ListTodo className="size-4 text-fg-2" />{t.nav.myTasks}<span className="num text-xs font-normal text-fg-2">{fmt.num(TASKS.filter((x) => !x.done).length)}</span></div>
        <TaskList />
      </PopoverContent>
    </Popover>
  );
}

export function ApprovalsPopover({ trigger, side = 'right' }: { trigger: ReactNode; side?: 'right' | 'left' | 'bottom' }) {
  const { t, fmt } = useT();
  return (
    <Popover>
      <PopoverTrigger asChild>{trigger}</PopoverTrigger>
      <PopoverContent side={side} align="start" className="w-[480px] max-w-[calc(100vw-24px)]">
        <div className="flex h-10 items-center gap-2 border-b border-line px-3 text-sm font-semibold"><Inbox className="size-4 text-fg-2" />{t.nav.approvals}<span className="num text-xs font-normal text-fg-2">{fmt.num(APPROVALS.length)}</span></div>
        <ApprovalList dense limit={6} />
      </PopoverContent>
    </Popover>
  );
}

export const useInward = dsUseInward;
