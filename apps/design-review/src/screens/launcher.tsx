/* Module launcher (company context): every module of the catalogue, grouped by product family. A module is Active only
   when the company subscribes to it (ENTITLED); others are "Available to add" (no fake activity) or "Coming soon" when
   the module is not built in the product. Pinning and "recently used" are local to the preview. */
import { useEffect, useMemo, useState } from 'react';
import { ArrowUpRight, Check, Clock, Info, Lock, Pin, Search, ShoppingBag, X } from 'lucide-react';
import { Button, cn, Tooltip } from '@pax/ui';
import { Shell } from '../shell/shell';
import { useL, useFmt } from '../lib/i18n';
import { usePrefs, type Screen } from '../lib/prefs';
import { ENTITLED, MODULE_KEYS, MODULE_NAMES, type ModuleKey } from '../data/core';
import { FAMILIES, MODULE_META, type Family } from '../data/work';
import { Concept, Page, PageTitle, Pill, Seg } from '../ui/kit';

type State = 'active' | 'available' | 'soon';
const stateOf = (k: ModuleKey): State => (MODULE_META[k].soon ? 'soon' : ENTITLED.includes(k) ? 'active' : 'available');
/* where an active module opens in this preview (others open their module home, not built here) */
const OPENS: Partial<Record<ModuleKey, Screen>> = { 'project-controls': 'schedule', procurement: 'grid', risk: 'hazop', site: 'project', engineering: 'project' };
const RECENT: { k: ModuleKey; ago: number }[] = [{ k: 'project-controls', ago: 25 }, { k: 'procurement', ago: 80 }, { k: 'finance', ago: 190 }, { k: 'risk', ago: 1440 }, { k: 'site', ago: 2900 }];

export function LauncherScreen() {
  const { t, L } = useL();
  const f = useFmt();
  const { go } = usePrefs();
  const [q, setQ] = useState('');
  const [show, setShow] = useState<'all' | State>('all');
  const [pinned, setPinned] = useState<Set<ModuleKey>>(new Set(['project-controls', 'procurement']));
  const [asked, setAsked] = useState<Set<ModuleKey>>(new Set());
  const [toast, setToast] = useState<string | null>(null);
  useEffect(() => { if (!toast) return; const h = setTimeout(() => setToast(null), 3200); return () => clearTimeout(h); }, [toast]);

  const ql = q.trim().toLowerCase();
  const match = (k: ModuleKey) => {
    if (show !== 'all' && stateOf(k) !== show) return false;
    if (!ql) return true;
    const n = MODULE_NAMES[k]; const d = MODULE_META[k].desc;
    return [n.fa, n.en, n.fr, d.fa, d.en, d.fr, k].some((s) => s.toLowerCase().includes(ql));
  };
  const groups = useMemo(() => FAMILIES.map((fam) => ({ fam, items: MODULE_KEYS.filter((k) => MODULE_META[k].family === fam.key && match(k)) })).filter((g) => g.items.length), [ql, show]); // eslint-disable-line react-hooks/exhaustive-deps
  const counts = { active: MODULE_KEYS.filter((k) => stateOf(k) === 'active').length, available: MODULE_KEYS.filter((k) => stateOf(k) === 'available').length, soon: MODULE_KEYS.filter((k) => stateOf(k) === 'soon').length };

  const togglePin = (k: ModuleKey) => {
    setPinned((s) => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); return n; });
    setToast(pinned.has(k) ? t(`«${L(MODULE_NAMES[k])}» از منو برداشته شد`, `“${L(MODULE_NAMES[k])}” unpinned from the sidebar`, `« ${L(MODULE_NAMES[k])} » désépinglé`) : t(`«${L(MODULE_NAMES[k])}» به منو سنجاق شد`, `“${L(MODULE_NAMES[k])}” pinned to the sidebar`, `« ${L(MODULE_NAMES[k])} » épinglé au menu`));
  };
  const ask = (k: ModuleKey) => { setAsked((s) => new Set(s).add(k)); setToast(t('درخواست برای مدیر سامانه فرستاده شد', 'Request sent to your administrator', 'Demande envoyée à votre administrateur')); };
  const open = (k: ModuleKey) => { const s = OPENS[k]; if (s) go(s); else setToast(t('صفحه‌ی خانه‌ی این ماژول در این پیش‌نمایش ساخته نشده', 'This module home is not part of this preview', 'L’accueil de ce module n’est pas dans cet aperçu')); };

  return (
    <Shell crumbs={[{ label: t('همه‌ی ماژول‌ها', 'All modules', 'Tous les modules') }]}>
      <Page>
        <PageTitle title={t('همه‌ی ماژول‌ها', 'All modules', 'Tous les modules')}
          sub={t(`${f.num(counts.active)} ماژول در اشتراک شرکت شما فعال است. ماژول‌های دیگر را مدیر سامانه اضافه می‌کند.`, `${f.num(counts.active)} modules are active in your company’s subscription. Others are added by an administrator.`, `${f.num(counts.active)} modules actifs dans l’abonnement. Les autres sont ajoutés par un administrateur.`)}
          actions={<Button size="sm"><ShoppingBag className="size-3.5" />{t('کاتالوگ ماژول‌ها', 'Module catalogue', 'Catalogue des modules')}</Button>} />

        <div className="mb-5 flex flex-wrap items-center gap-2">
          <label className="relative flex min-w-[240px] flex-1 items-center sm:max-w-md">
            <Search className="pointer-events-none absolute start-2.5 size-4 text-fg-3" />
            <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('جست‌وجوی ماژول یا کار، مثلاً «سفارش خرید»', 'Search modules or tasks, e.g. “purchase order”', 'Chercher un module ou une tâche, ex. « commande »')}
              className="h-9 w-full rounded-md border border-line bg-surface ps-8 pe-8 text-sm outline-none focus:border-accent" />
            {q && <button type="button" onClick={() => setQ('')} className="absolute end-2 rounded p-0.5 text-fg-2 hover:text-fg" aria-label={t('پاک کردن', 'Clear', 'Effacer')}><X className="size-3.5" /></button>}
          </label>
          <Seg label={t('وضعیت', 'State', 'État')} value={show} onChange={setShow} items={[
            { v: 'all', l: t('همه', 'All', 'Tous') },
            { v: 'active', l: <>{t('فعال', 'Active', 'Actifs')} <span className="num text-fg-3">{f.num(counts.active)}</span></> },
            { v: 'available', l: <>{t('قابل افزودن', 'Available', 'Disponibles')} <span className="num text-fg-3">{f.num(counts.available)}</span></> },
            { v: 'soon', l: <>{t('به‌زودی', 'Coming soon', 'Bientôt')} <span className="num text-fg-3">{f.num(counts.soon)}</span></> },
          ]} />
        </div>

        {!ql && show === 'all' && (
          <section className="mb-7">
            <h2 className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-fg-2"><Clock className="size-3.5" />{t('اخیراً استفاده‌شده', 'Recently used', 'Utilisés récemment')}</h2>
            <div className="thin-scroll flex gap-2 overflow-x-auto pb-1">
              {RECENT.map(({ k, ago }) => {
                const I = MODULE_META[k].icon;
                return (
                  <button key={k} type="button" onClick={() => open(k)} className="flex min-w-[200px] items-center gap-2.5 rounded-[var(--radius-card)] border border-line bg-surface px-3 py-2.5 text-start hover:border-line-strong">
                    <span className="flex size-8 items-center justify-center rounded-md bg-accent-soft text-accent-text"><I className="size-4" /></span>
                    <span className="min-w-0"><span className="block truncate text-sm font-medium text-fg">{L(MODULE_NAMES[k])}</span>
                      <span className="num block text-[11px] text-fg-2">{ago < 60 ? t(`${f.num(ago)} دقیقه پیش`, `${f.num(ago)} min ago`, `il y a ${f.num(ago)} min`) : ago < 1440 ? t(`${f.num(Math.round(ago / 60))} ساعت پیش`, `${f.num(Math.round(ago / 60))} h ago`, `il y a ${f.num(Math.round(ago / 60))} h`) : t(`${f.num(Math.round(ago / 1440))} روز پیش`, `${f.num(Math.round(ago / 1440))} d ago`, `il y a ${f.num(Math.round(ago / 1440))} j`)}</span></span>
                  </button>
                );
              })}
            </div>
          </section>
        )}

        {groups.length === 0 && (
          <div className="rounded-[var(--radius-card)] border border-dashed border-line p-10 text-center text-sm text-fg-2">
            {t('ماژولی با این جست‌وجو پیدا نشد.', 'No module matches this search.', 'Aucun module ne correspond.')}
            <button type="button" onClick={() => { setQ(''); setShow('all'); }} className="ms-2 text-accent-text hover:underline">{t('پاک کردن صافی‌ها', 'Clear filters', 'Effacer les filtres')}</button>
          </div>
        )}

        <div className="flex flex-col gap-7">
          {groups.map(({ fam, items }) => (
            <section key={fam.key} aria-labelledby={`fam-${fam.key}`}>
              <h2 id={`fam-${fam.key}`} className="mb-2 flex items-center gap-2 text-sm font-semibold text-fg">{L(fam.label)}<span className="num text-xs font-normal text-fg-3">{f.num(items.length)}</span></h2>
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                {items.map((k) => <Tile key={k} k={k} fam={fam.key} pinned={pinned.has(k)} asked={asked.has(k)} onPin={() => togglePin(k)} onAsk={() => ask(k)} onOpen={() => open(k)} />)}
              </div>
            </section>
          ))}
        </div>

        <p className="mt-8 flex items-start gap-1.5 text-xs text-fg-2"><Info className="mt-0.5 size-3.5 shrink-0" />{t('برای ماژول‌هایی که فعال نیستند هیچ داده یا فعالیتی نشان داده نمی‌شود. «به‌زودی» یعنی ماژول هنوز در محصول ساخته نشده است.', 'Modules that are not active show no data or activity. “Coming soon” means the module is not built in the product yet.', 'Les modules inactifs n’affichent ni données ni activité. « Bientôt » signifie que le module n’est pas encore développé.')}</p>

        {toast && (
          <div role="status" className="fixed inset-x-0 bottom-20 z-50 mx-auto flex w-fit items-center gap-2 rounded-lg bg-fg px-3 py-2 text-sm text-surface shadow-float md:bottom-6">
            <Check className="size-4" />{toast}
            <button type="button" onClick={() => setToast(null)} className="ms-2 opacity-70 hover:opacity-100" aria-label={t('بستن', 'Close', 'Fermer')}><X className="size-3.5" /></button>
          </div>
        )}
      </Page>
    </Shell>
  );
}

function Tile({ k, fam, pinned, asked, onPin, onAsk, onOpen }: { k: ModuleKey; fam: Family; pinned: boolean; asked: boolean; onPin: () => void; onAsk: () => void; onOpen: () => void }) {
  const { t, L } = useL();
  const st = stateOf(k);
  const meta = MODULE_META[k];
  const I = meta.icon;
  return (
    <article data-family={fam} className={cn('group relative flex flex-col gap-3 rounded-[var(--radius-card)] border bg-surface p-4 transition-colors',
      st === 'active' ? 'border-line hover:border-line-strong' : 'border-dashed border-line', st === 'soon' && 'concept-stripe')}>
      <div className="flex items-start gap-3">
        <span className={cn('flex size-10 shrink-0 items-center justify-center rounded-lg', st === 'active' ? 'bg-accent-soft text-accent-text' : 'bg-surface-2 text-fg-3')}><I className="size-5" /></span>
        <div className="min-w-0 flex-1">
          <h3 className="truncate text-sm font-semibold text-fg">{L(MODULE_NAMES[k])}</h3>
          <div className="mt-0.5">
            {st === 'active' && <Pill tone="success"><Check className="size-3" />{t('فعال', 'Active', 'Actif')}</Pill>}
            {st === 'available' && <Pill tone="neutral"><Lock className="size-3" />{t('قابل افزودن', 'Available to add', 'Disponible')}</Pill>}
            {st === 'soon' && <Concept>{t('به‌زودی', 'Coming soon', 'Bientôt')}</Concept>}
          </div>
        </div>
        {st === 'active' && (
          <Tooltip content={pinned ? t('برداشتن از منو', 'Unpin from sidebar', 'Désépingler') : t('سنجاق به منو', 'Pin to sidebar', 'Épingler au menu')}>
            <button type="button" onClick={onPin} aria-pressed={pinned} aria-label={pinned ? t('برداشتن از منو', 'Unpin from sidebar', 'Désépingler') : t('سنجاق به منو', 'Pin to sidebar', 'Épingler au menu')}
              className={cn('rounded-md p-1.5 hover:bg-surface-2', pinned ? 'text-accent-text' : 'text-fg-3 focus-visible:opacity-100 md:opacity-0 md:group-hover:opacity-100')}>
              <Pin className={cn("size-4", pinned && "fill-current")} />
            </button>
          </Tooltip>
        )}
      </div>
      <div className="min-h-[52px]">
        <p className="text-sm text-fg-2">{L(meta.desc)}</p>
      </div>
      <div className="mt-auto flex items-center gap-2">
        {st === 'active' && <Button size="sm" variant="primary" onClick={onOpen}>{t('باز کردن', 'Open', 'Ouvrir')}<ArrowUpRight className="size-3.5 rtl:-scale-x-100" /></Button>}
        {st === 'active' && pinned && <span className="inline-flex items-center gap-1 text-[11px] text-fg-2"><Pin className="size-3" />{t('در منو', 'In sidebar', 'Dans le menu')}</span>}
        {st === 'available' && (asked
          ? <span className="inline-flex items-center gap-1 text-xs text-success"><Check className="size-3.5" />{t('درخواست فرستاده شد', 'Request sent', 'Demande envoyée')}</span>
          : <Button size="sm" onClick={onAsk}>{t('درخواست از مدیر سامانه', 'Ask your administrator', 'Demander à l’administrateur')}</Button>)}
        {st === 'available' && <Button size="sm" variant="ghost">{t('در کاتالوگ', 'See in catalogue', 'Voir au catalogue')}</Button>}
        {st === 'soon' && <span className="text-xs text-fg-2">{t('هنوز در محصول ساخته نشده', 'Not built in the product yet', 'Pas encore développé')}</span>}
      </div>
    </article>
  );
}
