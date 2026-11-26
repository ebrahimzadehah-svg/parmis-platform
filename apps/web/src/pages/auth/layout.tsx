/* Frame of every screen before the shell: sign-in, second factor, forgot and new password, invitation, company choice.
   Three designs for the owner's choice (staging preview, docs/phase3/AUTH_DESIGN.md):
     A  premium minimal, light enterprise      B  graphite technology, subtle light
     C  split screen with the circular module map      D  split screen with module cards around the core (owner's reference)
   Same content, same form, same security in all three; only the frame differs. */
import { useEffect, useState, type ReactNode } from 'react';
import { Languages, Moon, Sun } from 'lucide-react';
import { Button, DEFAULT_BRAND, PaxWordmark, Select, cn } from '@pax/ui';
import { LANG_NAMES, useT } from '@/lib/i18n';
import { LANGS, usePrefs, type Lang } from '@/lib/prefs';
import { Ecosystem } from './designs/ecosystem';
import { ModuleHub } from './designs/hub';

export type AuthDesign = 'a' | 'b' | 'c' | 'd';
const KEY = 'pax.web.authDesign';
const DESIGNS: AuthDesign[] = ['a', 'b', 'c', 'd'];

function readDesign(): AuthDesign {
  const q = new URLSearchParams(location.hash.split('?')[1] ?? '').get('design');
  if (q && DESIGNS.includes(q as AuthDesign)) { localStorage.setItem(KEY, q); return q as AuthDesign; }
  const s = localStorage.getItem(KEY);
  return DESIGNS.includes(s as AuthDesign) ? (s as AuthDesign) : 'c';
}

export function useAuthDesign(): [AuthDesign, (d: AuthDesign) => void] {
  const [d, setD] = useState<AuthDesign>(readDesign);
  useEffect(() => {
    const on = () => setD(readDesign());
    window.addEventListener('pax-auth-design', on);
    window.addEventListener('hashchange', on);
    return () => { window.removeEventListener('pax-auth-design', on); window.removeEventListener('hashchange', on); };
  }, []);
  return [d, (x) => { localStorage.setItem(KEY, x); window.dispatchEvent(new Event('pax-auth-design')); }];
}

function Controls({ tone, noTheme }: { tone: 'light' | 'dark' | 'auto'; noTheme?: boolean }) {
  const { t } = useT();
  const prefs = usePrefs();
  return (
    <div className={cn('flex items-center gap-1', tone === 'dark' && 'text-white')}>
      <Select size="sm" ariaLabel={t.nav.language} value={prefs.lang} onValueChange={(v) => prefs.set({ lang: v as Lang })}
        className={tone === 'dark' ? 'border-white/15 bg-white/5 text-white hover:bg-white/10' : undefined}
        options={LANGS.map((l) => ({ value: l, label: <span className="inline-flex items-center gap-1"><Languages className="size-3" />{LANG_NAMES[l]}</span> }))} />
      {!noTheme && <Button variant="ghost" size="icon-sm" aria-label={t.nav.theme} className={tone === 'dark' ? 'text-white hover:bg-white/10' : undefined}
        onClick={() => prefs.set({ theme: prefs.dark ? 'light' : 'dark' })}>
        {prefs.dark ? <Sun className="size-4" /> : <Moon className="size-4" />}
      </Button>}
    </div>
  );
}

function DesignSwitcher() {
  const { t } = useT();
  const [d, set] = useAuthDesign();
  return (
    <div className="fixed inset-x-0 bottom-3 z-50 flex justify-center px-3 print:hidden">
      <div role="radiogroup" aria-label={t.auth.designNote} title={t.auth.designNote}
        className="flex items-center gap-0.5 rounded-full border border-line bg-surface/90 p-1 text-xs shadow-float backdrop-blur">
        <span className="px-2 text-fg-2">{t.auth.design}</span>
        {DESIGNS.map((x) => (
          <button key={x} type="button" role="radio" aria-checked={d === x} onClick={() => set(x)}
            className={cn('rounded-full px-2.5 py-1 font-medium outline-none focus-visible:outline-2 focus-visible:outline-focus', d === x ? 'bg-fg text-surface' : 'text-fg hover:bg-surface-2')}>
            {t.auth[`design${x.toUpperCase() as 'A' | 'B' | 'C' | 'D'}`]}
          </button>
        ))}
      </div>
    </div>
  );
}

interface Props { title: string; sub?: ReactNode; children: ReactNode; footer?: ReactNode }

function Heading({ title, sub, size = 'md' }: { title: string; sub?: ReactNode; size?: 'md' | 'lg' | 'xl' }) {
  return (
    <div>
      <h1 className={cn('font-semibold tracking-[-0.02em] text-fg', size === 'xl' ? 'text-[32px] leading-10' : size === 'lg' ? 'text-[26px] leading-8' : 'text-[22px] leading-7')}>{title}</h1>
      {sub && <p className={cn('mt-1.5 leading-6 text-fg-2', size === 'xl' ? 'text-[15px]' : 'text-sm')}>{sub}</p>}
    </div>
  );
}

/* ---------------------------------------------------------------- A: premium minimal */
function DesignA({ title, sub, children, footer }: Props) {
  const { lang, t } = useT();
  const prefs = usePrefs();
  return (
    <div className="relative flex min-h-full flex-col bg-canvas">
      {/* faint dotted field fading out from the top: the only decoration */}
      <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-[420px] opacity-60 [background-image:radial-gradient(var(--line-strong)_1px,transparent_1px)] [background-size:22px_22px] [mask-image:radial-gradient(ellipse_at_top,black,transparent_70%)]" />
      <header className="relative flex h-16 items-center justify-between px-5 sm:px-8">
        <PaxWordmark height={22} on={prefs.dark ? 'dark' : 'light'} title="PAX" />
        <Controls tone="auto" />
      </header>
      <main className="relative flex flex-1 items-start justify-center px-4 pb-24 pt-[8vh]">
        <div className="auth-enter w-full max-w-[380px]">
          <p className="mb-6 text-xs font-medium uppercase tracking-[0.14em] text-accent-text">{DEFAULT_BRAND.descriptor[lang]}</p>
          <Heading title={title} sub={sub} size="lg" />
          <div className="mt-7 rounded-xl border border-line bg-surface p-6 shadow-[0_1px_2px_rgba(16,24,40,0.04),0_12px_32px_-12px_rgba(16,24,40,0.10)]">{children}</div>
          {footer && <div className="mt-5 text-center text-sm">{footer}</div>}
        </div>
      </main>
      <footer className="relative pb-16 text-center text-xs text-fg-2"><span className="font-medium text-fg">PAX</span> · {DEFAULT_BRAND.slogan[lang]} {t.auth.connected}</footer>
    </div>
  );
}

/* ---------------------------------------------------------------- B: graphite technology (always dark: it is the design) */
function DesignB({ title, sub, children, footer }: Props) {
  const { lang, t } = useT();
  return (
    <div data-theme="dark" className="relative flex min-h-full flex-col overflow-hidden bg-[linear-gradient(180deg,#131518_0%,#08090b_100%)] text-fg">
      {/* one soft light behind the form, drifting slowly; a hairline of light at the top; a fine grid that fades out */}
      <div aria-hidden className="pointer-events-none absolute inset-0">
        <div className="glow-drift absolute left-1/2 top-[12%] h-[640px] w-[860px] -translate-x-1/2 rounded-full blur-3xl bg-[radial-gradient(closest-side,rgba(60,207,180,0.20),rgba(93,174,244,0.12)_45%,transparent)]" />
        <div className="absolute inset-x-0 top-0 h-px bg-[linear-gradient(90deg,transparent,rgba(93,174,244,0.55),rgba(60,207,180,0.55),transparent)]" />
        <div className="absolute inset-0 [background-size:56px_56px] [mask-image:radial-gradient(ellipse_at_center,black_20%,transparent_70%)] [background-image:linear-gradient(rgba(255,255,255,0.035)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,0.035)_1px,transparent_1px)]" />
      </div>
      <header className="relative flex h-16 items-center justify-between px-5 sm:px-8">
        <PaxWordmark height={22} on="dark" title="PAX" />
        <Controls tone="dark" noTheme />
      </header>
      <main className="relative flex flex-1 items-center justify-center px-4 pb-24">
        <div className="auth-enter w-full max-w-[400px]">
          <div className="rounded-2xl border border-white/[0.09] bg-white/[0.04] p-7 shadow-[0_0_0_1px_rgba(0,0,0,0.4),0_30px_80px_-20px_rgba(0,0,0,0.8)] backdrop-blur-xl">
            <Heading title={title} sub={sub} />
            <div className="mt-6">{children}</div>
          </div>
          {footer && <div className="mt-5 text-center text-sm">{footer}</div>}
          <p className="mt-8 text-center text-xs text-fg-2">{DEFAULT_BRAND.slogan[lang]} <span className="text-fg">{t.auth.connected}</span></p>
        </div>
      </main>
    </div>
  );
}

/* ---------------------------------------------------------------- C: split screen with the module hub */
function FooterLinks() {
  const { t, lang } = useT();
  const site = (path: string) => `/${lang}/${path}/`;
  return (
    <nav aria-label="PAX" className="flex items-center justify-center gap-2 text-xs text-fg-2">
      <a className="hover:text-fg hover:underline" href={site('privacy')}>{t.auth.privacy}</a><span aria-hidden>·</span>
      <a className="hover:text-fg hover:underline" href={site('terms')}>{t.auth.terms}</a><span aria-hidden>·</span>
      <a className="hover:text-fg hover:underline" href={site('help')}>{t.auth.support}</a>
    </nav>
  );
}

function SplitDesign({ title, sub, children, footer, visual }: Props & { visual: 'map' | 'hub' }) {
  const { lang, t } = useT();
  const prefs = usePrefs();
  return (
    <div className="flex min-h-full bg-surface">
      {/* form: the start side (right in Persian) */}
      <section className="flex min-h-full w-full flex-col md:w-[52%] xl:w-[46%]">
        <header className="flex h-16 items-center justify-between px-5 sm:px-10">
          <PaxWordmark height={24} on={prefs.dark ? 'dark' : 'light'} title="PAX" />
          <Controls tone="auto" />
        </header>
        {/* phones: a short brand band instead of the panel */}
        <div className="relative mx-5 mb-2 overflow-hidden rounded-2xl bg-[radial-gradient(120%_120%_at_80%_0%,#1d4a4c_0%,#13232c_55%,#0e1a21_100%)] px-5 py-4 text-white md:hidden">
          <div className="text-[11px] font-medium uppercase tracking-[0.16em] text-[#7fd8c6]">{visual === 'hub' ? t.auth.kicker : DEFAULT_BRAND.descriptor[lang]}</div>
          <div className="mt-1 text-lg font-semibold leading-6">{DEFAULT_BRAND.slogan[lang]}</div>
          <div className="mt-0.5 text-xs text-white/60">{visual === 'hub' ? t.auth.oneLine : t.auth.connected}</div>
        </div>
        <main className="flex flex-1 items-center justify-center px-5 pb-10 pt-6 sm:px-10">
          <div className="auth-enter w-full max-w-[400px]">
            <Heading title={title} sub={sub} size="xl" />
            <div className="mt-8">{children}</div>
            {footer && <div className="mt-6 text-center text-sm">{footer}</div>}
          </div>
        </main>
        <div className="pb-20 md:pb-16"><FooterLinks /></div>
      </section>
      {/* brand panel: the end side */}
      <aside aria-hidden className="relative hidden flex-1 flex-col overflow-hidden bg-[radial-gradient(90%_70%_at_50%_55%,#173638_0%,#111e25_55%,#0b151b_100%)] text-white md:flex">
        <div className="absolute inset-0 opacity-30 [background-image:radial-gradient(rgba(255,255,255,0.10)_1px,transparent_1px)] [background-size:24px_24px] [mask-image:radial-gradient(ellipse_at_center,black,transparent_72%)]" />
        <div className="relative px-10 pt-12 xl:px-14">
          <p className="text-xs font-medium uppercase tracking-[0.18em] text-[#7fd8c6]">{visual === 'hub' ? t.auth.kicker : DEFAULT_BRAND.descriptor[lang]}</p>
          {visual === 'hub' ? <>
            <h2 className="mt-4 text-[clamp(28px,3vw,40px)] font-semibold leading-[1.15] tracking-[-0.02em]">{DEFAULT_BRAND.slogan[lang]}</h2>
            <p className="mt-3 text-[15px] text-white/65">{t.auth.oneLine}</p>
          </> : (
            <h2 className="mt-4 max-w-[560px] text-[clamp(28px,3vw,38px)] font-semibold leading-[1.15] tracking-[-0.02em]">{DEFAULT_BRAND.slogan[lang]}<br /><span className="text-white/60">{t.auth.connected}</span></h2>
          )}
        </div>
        <div className="relative flex flex-1 items-center justify-center px-8 py-6 xl:px-14">
          {visual === 'hub' ? <ModuleHub className="max-w-[min(560px,62vh)]" /> : <Ecosystem className="h-auto w-full max-w-[min(580px,66vh)] text-white" />}
        </div>
        {visual === 'hub' && <p className="relative px-10 pb-12 text-[15px] font-medium text-[#7fd8c6] xl:px-14">{t.auth.connected}</p>}
      </aside>
    </div>
  );
}

export function AuthLayout(props: Props) {
  const [design] = useAuthDesign();
  return (
    <>
      {design === 'a' ? <DesignA {...props} /> : design === 'b' ? <DesignB {...props} /> : <SplitDesign {...props} visual={design === 'd' ? 'hub' : 'map'} />}
      <DesignSwitcher />
    </>
  );
}

export function LinkButton({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return <Button variant="link" size="sm" type="button" onClick={onClick} className="px-0">{children}</Button>;
}
