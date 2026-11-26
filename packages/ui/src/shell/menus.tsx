import { useState, type ReactNode } from 'react';
import { Bell } from 'lucide-react';
import { cn } from '../cn';
import { Button } from '../components/button';
import { Kbd, toneClass, type Tone } from '../components/primitives';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger, Popover, PopoverContent,
  PopoverTrigger,
} from '../components/overlays';

/* Quick actions ("+ New" menu) and notifications popover. */

export interface CreateItem {
  id: string;
  label: string;
  icon?: ReactNode;
  shortcut?: string;
  onSelect: () => void;
  /** separated group at the bottom (e.g. "Project") */
  secondary?: boolean;
}

export function CreateMenu({ trigger, title, items, align = 'start' }: { trigger: ReactNode; title: string; items: CreateItem[]; align?: 'start' | 'end' }) {
  const main = items.filter((i) => !i.secondary);
  const extra = items.filter((i) => i.secondary);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>{trigger}</DropdownMenuTrigger>
      <DropdownMenuContent align={align} className="w-60">
        <DropdownMenuLabel>{title}</DropdownMenuLabel>
        {main.map((it) => (
          <DropdownMenuItem key={it.id} shortcut={it.shortcut ? <Kbd>{it.shortcut}</Kbd> : undefined} onSelect={it.onSelect}>
            {it.icon}
            {it.label}
          </DropdownMenuItem>
        ))}
        {extra.length > 0 && <DropdownMenuSeparator />}
        {extra.map((it) => (
          <DropdownMenuItem key={it.id} onSelect={it.onSelect}>{it.icon}{it.label}</DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export interface NotificationItem {
  id: string;
  text: string;
  meta: string;
  unread?: boolean;
  tone: Tone;
}

export function NotificationsPopover({
  trigger, items, labels, align = 'start', side,
}: {
  trigger: ReactNode;
  items: NotificationItem[];
  labels: { title: string; markAllRead: string; unread: string };
  align?: 'start' | 'end';
  side?: 'right' | 'left' | 'bottom' | 'top';
}) {
  const [read, setRead] = useState(false);
  return (
    <Popover>
      <PopoverTrigger asChild>{trigger}</PopoverTrigger>
      <PopoverContent align={align} side={side} className="w-80">
        <div className="flex h-10 items-center border-b border-line px-3">
          <span className="text-sm font-semibold">{labels.title}</span>
          <Button variant="link" size="sm" className="ms-auto text-xs" onClick={() => setRead(true)}>{labels.markAllRead}</Button>
        </div>
        <ul className="max-h-80 overflow-auto py-1">
          {items.map((n) => (
            <li key={n.id} className="flex gap-2.5 px-3 py-2 hover:bg-surface-2">
              <Bell className={cn('mt-0.5 size-4 shrink-0', toneClass.text[n.tone])} strokeWidth={1.75} />
              <div className="min-w-0 flex-1">
                <p className={cn('text-sm', n.unread && !read ? 'font-medium text-fg' : 'text-fg-2')}>{n.text}</p>
                <p className="text-xs text-fg-2">{n.meta}</p>
              </div>
              {n.unread && !read && <span aria-label={labels.unread} className="mt-1.5 size-1.5 shrink-0 rounded-full bg-accent" />}
            </li>
          ))}
        </ul>
      </PopoverContent>
    </Popover>
  );
}
