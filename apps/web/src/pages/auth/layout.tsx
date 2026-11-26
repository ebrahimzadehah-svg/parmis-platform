import type { ReactNode } from 'react';
import { Languages, Moon, Sun } from 'lucide-react';
import { Button, PaxWordmark, Select } from '@pax/ui';
import { LANG_NAMES, useT } from '@/lib/i18n';
import { LANGS, usePrefs, type Lang } from '@/lib/prefs';

/* Centred card for the screens before the shell (sign-in, second factor, reset, invitation, company choice) */
export function AuthLayout({ title, sub, children, footer }: { title: string; sub?: ReactNode; children: ReactNode; footer?: ReactNode }) {
  const { t } = useT();
  const prefs = usePrefs();
  return (
    <div className="flex min-h-full flex-col items-center justify-center bg-canvas px-4 py-10">
      <div className="w-full max-w-[400px]">
        <div className="mb-6 flex items-center justify-between">
          <PaxWordmark height={26} on={prefs.dark ? 'dark' : 'light'} />
          <div className="flex items-center gap-1">
            <Select size="sm" ariaLabel={t.nav.language} value={prefs.lang} onValueChange={(v) => prefs.set({ lang: v as Lang })}
              options={LANGS.map((l) => ({ value: l, label: <span className="inline-flex items-center gap-1"><Languages className="size-3" />{LANG_NAMES[l]}</span> }))} />
            <Button variant="ghost" size="icon-sm" aria-label={t.nav.theme} onClick={() => prefs.set({ theme: prefs.dark ? 'light' : 'dark' })}>
              {prefs.dark ? <Sun className="size-4" /> : <Moon className="size-4" />}
            </Button>
          </div>
        </div>
        <main className="rounded-lg border border-line bg-surface p-6 shadow-sm">
          <h1 className="text-xl font-semibold text-fg">{title}</h1>
          {sub && <p className="mt-1 text-sm text-fg-2">{sub}</p>}
          <div className="mt-5">{children}</div>
        </main>
        {footer && <div className="mt-4 text-center text-sm">{footer}</div>}
      </div>
    </div>
  );
}

export function LinkButton({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return <Button variant="link" size="sm" type="button" onClick={onClick} className="px-0">{children}</Button>;
}
