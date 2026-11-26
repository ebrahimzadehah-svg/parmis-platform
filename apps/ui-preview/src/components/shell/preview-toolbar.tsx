import { ChevronDown, Eye, X } from 'lucide-react';
import { OPTIONS, PAGES, usePrefs } from '@/lib/prefs';
import { useT } from '@/lib/i18n';
import { cn } from '@pax/ui';
import { useAi, type AiMode } from '@/ai/ai-context';

/* Floating preview controls. Deliberately styled unlike the product (dark slab, dashed amber edge, fixed
   colours that ignore the theme) so nobody mistakes it for product UI. */

function Seg<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: Array<{ v: T; label: string }>; onChange: (v: T) => void }) {
  return (
    <div className="flex items-center gap-2">
      <span className="w-14 shrink-0 text-[11px] text-[#a1a1aa]">{label}</span>
      <div role="radiogroup" aria-label={label} className="flex flex-1 gap-0.5 rounded-md bg-[#27272a] p-0.5">
        {options.map((o) => (
          <button
            key={o.v}
            type="button"
            role="radio"
            aria-checked={value === o.v}
            onClick={() => onChange(o.v)}
            className={cn(
              'h-6 flex-1 whitespace-nowrap rounded-[4px] px-2 text-[11px] font-medium outline-none focus-visible:outline-2 focus-visible:outline-[#fbbf24]',
              value === o.v ? 'bg-[#fafafa] text-[#18181b]' : 'text-[#d4d4d8] hover:bg-[#3f3f46]',
            )}
          >
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}

export function PreviewToolbar() {
  const p = usePrefs();
  const { t } = useT();
  const ai = useAi();
  const tb = t.toolbar;
  if (!p.toolbarOpen) {
    return (
      <button
        type="button"
        onClick={() => p.set({ toolbarOpen: true })}
        aria-label={tb.show}
        className="fixed bottom-3 end-3 z-[80] flex h-8 items-center gap-1.5 rounded-full border border-dashed border-[#f59e0b] bg-[#18181b] px-3 text-[11px] font-medium text-[#fafafa] shadow-lg outline-none focus-visible:outline-2 focus-visible:outline-[#fbbf24]"
      >
        <Eye className="size-3.5" />
        {tb.title} · {p.option}
      </button>
    );
  }
  return (
    <section
      aria-label={tb.notProduct}
      className="fixed bottom-3 end-3 z-[80] w-[300px] rounded-lg border border-dashed border-[#f59e0b] bg-[#18181b] p-2.5 text-[#fafafa] shadow-2xl"
      style={{ fontFamily: 'var(--font-sans)' }}
    >
      <header className="mb-2 flex items-center gap-2">
        <span className="rounded-[3px] bg-[#f59e0b] px-1.5 py-px text-[10px] font-bold text-[#18181b]">{t.common.preview}</span>
        <span className="truncate text-xs font-semibold">{tb.title}</span>
        <button type="button" aria-label={tb.hide} onClick={() => p.set({ toolbarOpen: false })} className="ms-auto rounded p-1 text-[#a1a1aa] hover:bg-[#27272a] hover:text-white">
          <X className="size-3.5" />
        </button>
      </header>
      <div className="flex flex-col gap-1.5">
        <Seg label={tb.option} value={p.option} options={OPTIONS.map((o) => ({ v: o, label: o === 'A' ? `A · ${tb.chosen}` : o }))} onChange={(v) => p.go(p.page, '', v)} />
        <p className={cn('ps-16 text-[10.5px] leading-4', p.option === 'A' ? 'text-[#a1a1aa]' : 'text-[#fbbf24]')}>{{ A: tb.optA, B: tb.optB, C: tb.optC }[p.option]}</p>
        {p.option !== 'A' && <p className="ps-16 text-[10.5px] leading-4 text-[#a1a1aa]">{tb.archived}</p>}
        <div className="flex items-center gap-2">
          <label htmlFor="pv-page" className="w-14 shrink-0 text-[11px] text-[#a1a1aa]">{tb.page}</label>
          <div className="relative flex-1">
            <select
              id="pv-page"
              value={p.page}
              onChange={(e) => p.go(e.target.value as (typeof PAGES)[number])}
              className="h-7 w-full appearance-none rounded-md border border-[#3f3f46] bg-[#27272a] pe-7 ps-2 text-[11px] text-white outline-none focus-visible:outline-2 focus-visible:outline-[#fbbf24]"
            >
              {PAGES.map((pg, i) => <option key={pg} value={pg}>{`${i + 1}. ${t.pages[pg]}`}</option>)}
            </select>
            <ChevronDown className="pointer-events-none absolute end-2 top-1.5 size-3.5 text-[#a1a1aa]" />
          </div>
        </div>
        <Seg label={tb.language} value={p.lang} options={[{ v: 'fa', label: 'FA' }, { v: 'en', label: 'EN' }]} onChange={(v) => p.set({ lang: v })} />
        <Seg label={tb.theme} value={p.theme} options={[{ v: 'light', label: t.shell.light }, { v: 'dark', label: t.shell.dark }]} onChange={(v) => p.set({ theme: v })} />
        {p.option === 'A' && <Seg<AiMode> label={tb.ai} value={ai.mode} options={[{ v: 'on', label: tb.aiOn }, { v: 'company-off', label: tb.aiCompanyOff }, { v: 'no-access', label: tb.aiNoAccess }]} onChange={ai.setMode} />}
        <Seg label={tb.density} value={p.density} options={[{ v: 'compact', label: t.shell.compact }, { v: 'comfortable', label: t.shell.comfortable }]} onChange={(v) => p.set({ density: v })} />
      </div>
    </section>
  );
}
