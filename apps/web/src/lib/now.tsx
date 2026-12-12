/* The line of the moment at the top of a home (ADR-083, the owner, 1405/09/14): first the sky as it is now (a sun by day,
   a setting sun at dusk, tonight's moon in its true phase), then the greeting by the hour, the reader's time and date
   (the Persian calendar in Persian), and the time of the company's other places (Tehran, Paris) when they differ, so a
   manager in Paris knows the hour on an Iranian site. The moon's phase is not written: it is the moon's tooltip and
   its label for screen readers. Updated every half minute. */
import { useEffect, useState } from 'react';
import { MoonGlyph, moonPhase, SunGlyph } from '@pax/ui';
import { sepOf, useT } from '@/lib/i18n';

export interface Place { tz: string; name: string }
/** the main time zone of a country PAX has rules for (ADR-079); others are not guessed */
export const ZONE_OF_COUNTRY: Record<string, string> = { IR: 'Asia/Tehran', FR: 'Europe/Paris' };

export function greetingOf(hour: number): 'goodMorning' | 'goodAfternoon' | 'goodEvening' {
  return hour >= 5 && hour < 12 ? 'goodMorning' : hour >= 12 && hour < 18 ? 'goodAfternoon' : 'goodEvening';
}

export function NowLine({ name, zones = [] }: { name?: string; zones?: string[] }) {
  const { t, lang } = useT();
  const S = t.shell;
  const [now, setNow] = useState(() => new Date());
  useEffect(() => { const id = window.setInterval(() => setNow(new Date()), 30_000); return () => window.clearInterval(id); }, []);
  const loc = lang === 'fa' ? 'fa-IR-u-nu-arabext' : lang === 'fr' ? 'fr-FR' : 'en-GB';
  const here = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const CITY: Record<string, string> = { 'Asia/Tehran': S.cityTehran, 'Europe/Paris': S.cityParis };
  const time = (tz?: string) => new Intl.DateTimeFormat(loc, { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: tz }).format(now);
  const parts = new Intl.DateTimeFormat(lang === 'fa' ? 'fa-IR-u-ca-persian-nu-arabext' : loc, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).formatToParts(now);
  const part = (k: string) => parts.find((x) => x.type === k)?.value ?? '';
  const date = `${part('weekday')} ${part('day')} ${part('month')} ${part('year')}`;
  const others = [...new Set(zones)].filter((z) => z !== here && CITY[z]);
  const h = now.getHours();
  const moon = moonPhase(now);
  const moonLabel = `${(S.moonPhases as Record<string, string>)[moon.name]}${sepOf(lang)}${new Intl.NumberFormat(loc, { style: 'percent' }).format(moon.illumination)}`;
  const sky = h >= 6 && h < 17 ? <SunGlyph size={20} label={S.day} /> : h >= 17 && h < 20 ? <SunGlyph size={20} setting label={S.dusk} /> : <span title={moonLabel} className="inline-flex"><MoonGlyph size={18} at={now} label={moonLabel} /></span>;
  /* the separator between the time, the date and the other cities: Persian takes its comma, set against the item before
     it, since « · » between Persian digits reads as the zero «۰» (DEF-141) */
  const dot = lang === 'fa' ? <span className="-ms-2 text-fg-3" data-sep>،</span> : <span className="text-fg-3" data-sep>·</span>;
  return (
    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-fg-2" data-now-line>
      {sky}
      {name !== undefined && <span>{S[greetingOf(h)]}{name ? `${lang === 'fa' ? '،' : ','} ${name}` : ''}</span>}
      {name !== undefined && dot}
      <span>{CITY[here] ? `${CITY[here]} ` : ''}<span className="num font-[510] text-fg">{time()}</span></span>
      {dot}<span>{date}</span>
      {others.map((z) => <span key={z} className="contents">{dot}<span>{CITY[z]} <span className="num font-[510] text-fg">{time(z)}</span></span></span>)}
    </div>
  );
}
