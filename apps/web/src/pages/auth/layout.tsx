/* Frame of every screen before the shell: sign-in, second factor, forgot and new password, invitation, company choice.
   Design C, chosen by the owner (ADR-026, docs/phase3/AUTH_DESIGN.md): the form on the start side, a dark brand panel on
   the end side with the slogan and the animated PAX module map; below 768 px a short brand band above the form. */
import type { ReactNode } from 'react';
import { Languages, Moon, Sun } from 'lucide-react';
import { Button, DEFAULT_BRAND, PaxWordmark, Select, cn } from '@pax/ui';
import { LANG_NAMES, useT } from '@/lib/i18n';
import { LANGS, usePrefs, type Lang } from '@/lib/prefs';
import { Ecosystem } from './designs/ecosystem';

function Controls() {
  const { t } = useT();
  const prefs = usePrefs();
  return (
    <div className="flex items-center gap-1">
      <Select size="sm" ariaLabel={t.nav.language} value={prefs.lang} onValueChange={(v) => prefs.set({ lang: v as Lang })}
        options={LANGS.map((l) => ({ value: l, label: <span className="inline-flex items-center gap-1"><Languages className="size-3" />{LANG_NAMES[l]}</span> }))} />
      <Button variant="ghost" size="icon-sm" aria-label={t.nav.theme}
        onClick={() => prefs.set({ theme: prefs.dark ? 'light' : 'dark' })}>
        {prefs.dark ? <Sun className="size-4" /> : <Moon className="size-4" />}
      </Button>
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

/* ---------------------------------------------------------------- design C */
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

function DesignC({ title, sub, children, footer }: Props) {
  const { lang, t } = useT();
  const prefs = usePrefs();
  /* From 768 px the form and the module map share one centre line: both are centred on the full height of the window,
     the header, the footer links and the panel's headline sit on top as overlays. */
  return (
    <div className="flex min-h-full bg-surface">
      {/* form: the start side (right in Persian) */}
      <section className="relative flex min-h-full w-full flex-col md:min-h-screen md:w-[52%] xl:w-[46%]">
        <header className="flex h-16 items-center justify-between px-5 sm:px-10 md:absolute md:inset-x-0 md:top-0 md:z-10">
          <PaxWordmark height={28} on={prefs.dark ? 'dark' : 'light'} title="PAX" />
          <Controls />
        </header>
        {/* phones: a short brand band instead of the panel */}
        <div className="relative mx-5 mb-2 overflow-hidden rounded-2xl bg-[radial-gradient(120%_120%_at_80%_0%,#1d4a4c_0%,#13232c_55%,#0e1a21_100%)] px-5 py-4 text-white md:hidden">
          <div className="text-[11px] font-medium uppercase tracking-[0.16em] text-[#7fd8c6]">{DEFAULT_BRAND.descriptor[lang]}</div>
          <div className="mt-1 text-lg font-semibold leading-6">{DEFAULT_BRAND.slogan[lang]}</div>
          <div className="mt-0.5 text-xs text-white/60">{t.auth.connected}</div>
        </div>
        <main className="flex flex-1 items-center justify-center px-5 pb-10 pt-6 sm:px-10 md:py-24">
          <div className="auth-enter w-full max-w-[400px]">
            <Heading title={title} sub={sub} size="xl" />
            <div className="mt-8">{children}</div>
            {footer && <div className="mt-6 text-center text-sm">{footer}</div>}
          </div>
        </main>
        <div className="pb-6 md:absolute md:inset-x-0 md:bottom-0"><FooterLinks /></div>
      </section>
      {/* brand panel: the end side */}
      <aside aria-hidden className="relative hidden min-h-screen flex-1 overflow-hidden bg-[radial-gradient(90%_70%_at_50%_50%,#173638_0%,#111e25_55%,#0b151b_100%)] text-white md:block">
        <div className="absolute inset-0 opacity-30 [background-image:radial-gradient(rgba(255,255,255,0.10)_1px,transparent_1px)] [background-size:24px_24px] [mask-image:radial-gradient(ellipse_at_center,black,transparent_72%)]" />
        {/* the map, centred on the window like the form; kept clear of the headline on short windows */}
        <div className="absolute inset-0 flex items-center justify-center px-8 xl:px-14">
          <Ecosystem className="h-auto w-full max-w-[min(580px,60vh,calc(100vh-340px))] text-white" />
        </div>
        <div className="absolute inset-x-0 top-0 px-10 pt-12 xl:px-14">
          <p className="text-xs font-medium uppercase tracking-[0.18em] text-[#7fd8c6]">{DEFAULT_BRAND.descriptor[lang]}</p>
          <h2 className="mt-4 max-w-[560px] text-[clamp(26px,2.8vw,36px)] font-semibold leading-[1.15] tracking-[-0.02em]">{DEFAULT_BRAND.slogan[lang]}<br /><span className="text-white/60">{t.auth.connected}</span></h2>
        </div>
      </aside>
    </div>
  );
}

export function AuthLayout(props: Props) {
  return <DesignC {...props} />;
}

export function LinkButton({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return <Button variant="link" size="sm" type="button" onClick={onClick} className="px-0">{children}</Button>;
}
