import { forwardRef, type ReactNode } from 'react';
import { useDirection } from '@radix-ui/react-direction';
import { cn } from '../cn';
import { Tooltip } from '../components/overlays';

/* Application shell: sidebar container, section label and navigation item (DESIGN.md §5.1).
   The sidebar sits at the inline-start (right in Persian, left in English) and collapses to a 52-px icon rail. */

/** Physical side pointing from the sidebar into the content (Radix `side` is physical, not logical). */
export function useInward(): 'left' | 'right' {
  return useDirection() === 'rtl' ? 'left' : 'right';
}

/** `fluid`: fills its container (inside the mobile drawer) instead of the 240 / 52-px widths. `tone`: graphite navigation
    (ADR-033, default) or the earlier light sidebar. */
export function Sidebar({ collapsed, label, children, className, fluid, tone = 'dark' }: { collapsed?: boolean; label: string; children: ReactNode; className?: string; fluid?: boolean; tone?: 'dark' | 'light' }) {
  return (
    <aside
      aria-label={label}
      className={cn('flex h-full shrink-0 flex-col bg-sidebar', tone === 'dark' && 'nav-dark', fluid ? 'w-full' : cn('border-e border-line transition-[width] duration-150', collapsed ? 'w-[52px]' : 'w-60'), className)}
    >
      {children}
    </aside>
  );
}

export function SidebarSectionLabel({ children, action, className }: { children: ReactNode; action?: ReactNode; className?: string }) {
  return (
    <div className={cn('flex h-7 items-center gap-1 px-2 text-xs font-medium text-fg-2s', className)}>
      <span className="truncate">{children}</span>
      {action && <span className="ms-auto flex items-center">{action}</span>}
    </div>
  );
}

export interface NavItemProps {
  icon?: ReactNode;
  label: ReactNode;
  /** Tooltip text on the icon rail (defaults to the label). */
  tooltip?: string;
  count?: ReactNode;
  /** `accent` = actionable count (approvals); also shows a dot on the rail. */
  countTone?: 'accent' | 'neutral';
  active?: boolean;
  collapsed?: boolean;
  onClick?: () => void;
  trailing?: ReactNode;
  /** 0 = top level, 1 = module section / project sub-item */
  depth?: 0 | 1 | 2;
  shortcut?: ReactNode;
  className?: string;
}

export const NavItem = forwardRef<HTMLButtonElement, NavItemProps>(function NavItem(
  { icon, label, tooltip, count, countTone = 'neutral', active, collapsed, onClick, trailing, depth = 0, shortcut, className, ...rest },
  ref,
) {
  const inward = useInward();
  const btn = (
    <button
      ref={ref}
      type="button"
      onClick={onClick}
      aria-current={active ? 'page' : undefined}
      aria-label={collapsed ? tooltip ?? (typeof label === 'string' ? label : undefined) : undefined}
      className={cn(
        'group/nav relative flex h-8 w-full min-w-0 items-center gap-2 rounded-md text-start text-sm outline-none transition-colors',
        'focus-visible:outline-2 focus-visible:outline-focus [&_svg]:size-4 [&_svg]:shrink-0',
        collapsed ? 'justify-center px-0' : depth === 0 ? 'px-2' : depth === 1 ? 'ps-8 pe-2' : 'ps-11 pe-2',
        active ? 'bg-surface font-medium text-fg shadow-[0_0_0_1px_var(--line)]' : 'text-fg-2s hover:bg-sidebar-hover hover:text-fg',
        className,
      )}
      {...rest}
    >
      {icon && <span className={cn('flex', active ? 'text-fg' : 'text-fg-2s group-hover/nav:text-fg')}>{icon}</span>}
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
  return <Tooltip content={tooltip ?? label} side={inward}>{btn}</Tooltip>;
});
