/* The coloured icon of a section heading (ADR-083, the owner's choice of 1405/09/14, option A: the icon alone, in the
   colour of what the section is about, no tile). One colour per kind, the same everywhere in PAX: work and projects
   indigo, documents and forms blue, money green, time and deadlines yellow, safety and alerts orange, people violet,
   quality and approvals teal, the system grey. Red is never a heading colour: it stays for what is urgent. The kind is
   read from the icon itself, so every heading of every page follows without being touched; a page may name it. */
import { isValidElement, type ReactNode } from 'react';
import { cn } from '../cn';

export type HeadingKind = 'work' | 'docs' | 'money' | 'time' | 'safety' | 'people' | 'quality' | 'system';
export const HEADING_KINDS: readonly HeadingKind[] = ['work', 'docs', 'money', 'time', 'safety', 'people', 'quality', 'system'];

const BY_ICON: Record<string, HeadingKind> = Object.fromEntries(([
  ['work', 'ListChecks ListTodo FolderKanban Gauge Briefcase BriefcaseBusiness Layers GitBranch Wrench Factory Building Building2 Hammer Rows3 Flag Network Boxes'],
  ['docs', 'FileText FileUp FileSignature FileSpreadsheet FileSearch FilePlus2 ClipboardList BookOpen BookOpenCheck Library Archive IdCard Files Folder'],
  ['money', 'Banknote Landmark Wallet Receipt ReceiptText PiggyBank Coins Calculator Scale PieChart ArrowLeftRight CreditCard'],
  ['time', 'CalendarDays CalendarClock CalendarCheck CalendarCheck2 CalendarRange Calendar Clock Clock3 Hourglass History FileClock Timer'],
  ['safety', 'ShieldAlert AlertTriangle TriangleAlert Flame HardHat Bell Siren'],
  ['people', 'Users Users2 UserCog UserRound User Contact'],
  ['quality', 'ShieldCheck ClipboardCheck CheckCheck BadgeCheck PackageCheck Gavel ListChecks2 CircleCheck'],
  ['system', 'LayoutGrid KeyRound Settings Settings2 SlidersHorizontal HelpCircle Sparkles Cog Plug'],
] as const).flatMap(([k, names]) => names.split(' ').map((n) => [n, k as HeadingKind])));

/** the kind of a heading from its icon (a lucide icon names itself); unknown icons are the system's grey */
export function headingKindOf(icon: ReactNode): HeadingKind {
  if (!isValidElement(icon)) return 'system';
  const t = icon.type as { displayName?: string; name?: string };
  return BY_ICON[t.displayName ?? t.name ?? ''] ?? 'system';
}

export function HeadingIcon({ icon, kind, className }: { icon: ReactNode; kind?: HeadingKind; className?: string }) {
  const k = kind ?? headingKindOf(icon);
  return <span aria-hidden data-heading-kind={k} className={cn('inline-flex shrink-0 [&_svg]:size-4', className)} style={{ color: `var(--head-${k})` }}>{icon}</span>;
}
