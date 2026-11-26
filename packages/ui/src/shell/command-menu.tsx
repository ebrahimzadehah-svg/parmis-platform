import type { ReactNode } from 'react';
import { Command } from 'cmdk';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { Search } from 'lucide-react';
import { Kbd } from '../components/primitives';

/* Command palette (⌘K / Ctrl K): groups Navigate · Create · Recent · Actions, keyboard-first (DESIGN.md §5.6).
   The app supplies the groups; this component owns layout, search and keyboard behaviour. */

export interface CommandEntry {
  id: string;
  label: ReactNode;
  /** text used for matching (both languages, codes, synonyms) */
  value: string;
  icon?: ReactNode;
  /** trailing hint: shortcut keys or a code */
  hint?: ReactNode;
  onSelect: () => void;
}

export interface CommandGroup {
  heading: string;
  items: CommandEntry[];
}

const itemCls =
  'flex h-9 cursor-default items-center gap-2.5 rounded-md px-2.5 text-sm text-fg data-[selected=true]:bg-surface-2 [&_svg]:size-4 [&_svg]:shrink-0 [&_svg]:text-fg-2';
const groupCls =
  '[&_[cmdk-group-heading]]:px-2.5 [&_[cmdk-group-heading]]:pb-1 [&_[cmdk-group-heading]]:pt-2 [&_[cmdk-group-heading]]:text-xs [&_[cmdk-group-heading]]:font-medium [&_[cmdk-group-heading]]:text-fg-2';

export function CommandMenu({
  open, onOpenChange, placeholder, empty, groups, footer,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  placeholder: string;
  empty: string;
  groups: CommandGroup[];
  footer?: ReactNode;
}) {
  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-[var(--overlay)] animate-in" />
        <DialogPrimitive.Content className="fixed inset-x-0 top-[14vh] z-50 mx-auto w-[min(640px,calc(100vw-32px))] overflow-hidden rounded-lg border border-line bg-surface shadow-float animate-in outline-none">
          <DialogPrimitive.Title className="sr-only">{placeholder}</DialogPrimitive.Title>
          <DialogPrimitive.Description className="sr-only">{placeholder}</DialogPrimitive.Description>
          <Command loop className="flex flex-col">
            <div className="flex items-center gap-2 border-b border-line px-3.5">
              <Search className="size-4 text-fg-2" />
              <Command.Input autoFocus placeholder={placeholder} className="h-12 flex-1 bg-transparent text-base outline-none placeholder:text-fg-2" />
              <Kbd>Esc</Kbd>
            </div>
            <Command.List className="max-h-[min(460px,60vh)] overflow-auto p-1.5 scroll-thin">
              <Command.Empty className="px-3 py-8 text-center text-sm text-fg-2">{empty}</Command.Empty>
              {groups.map((g) => (
                <Command.Group key={g.heading} heading={g.heading} className={groupCls}>
                  {g.items.map((it) => (
                    <Command.Item key={it.id} value={it.value} className={itemCls} onSelect={() => { it.onSelect(); onOpenChange(false); }}>
                      {it.icon}
                      <span className="min-w-0 flex-1 truncate">{it.label}</span>
                      {it.hint && <span className="ms-auto flex shrink-0 items-center gap-1 text-xs text-fg-2">{it.hint}</span>}
                    </Command.Item>
                  ))}
                </Command.Group>
              ))}
            </Command.List>
            {footer && <div className="flex items-center gap-3 border-t border-line px-3.5 py-2 text-xs text-fg-2">{footer}</div>}
          </Command>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
