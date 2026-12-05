/* A row of a register opens its record with a click anywhere on it; for the keyboard and screen readers its key cell
   is a real link (AUD-002, DEF-055): it takes Tab with a visible ring, opens with Enter, keeps Back and the page's
   filters (they live in the address), and Ctrl/⌘ or the middle button open it in a new tab as any link. The row's own
   click still works for the mouse; the link stops it so the record is not opened twice. */
import type { ReactNode } from 'react';
import { cn } from '@pax/ui';
import { href } from '@/lib/router';

const RING = 'rounded-sm outline-none hover:underline focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-1 focus-visible:ring-offset-surface';

export function RowLink({ to, query, children, className }: { to: string; query?: Record<string, string | undefined>; children: ReactNode; className?: string }) {
  return <a href={href(to, query)} data-row-link onClick={(e) => e.stopPropagation()} className={cn(RING, className)}>{children}</a>;
}

/* the same for a row that opens a panel on the page instead of an address */
export function RowButton({ onOpen, children, className }: { onOpen: () => void; children: ReactNode; className?: string }) {
  return <button type="button" data-row-link onClick={(e) => { e.stopPropagation(); onOpen(); }} className={cn(RING, 'text-start', className)}>{children}</button>;
}
