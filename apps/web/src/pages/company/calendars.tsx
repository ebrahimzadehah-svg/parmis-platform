/* Work calendars (ADR-047 phase 5b; docs/architecture/SLA_AND_DEADLINE_ENGINE.md). The company's working week, hours
   and public holidays, and those of a site or plant that works differently (another country, a seven-day plant).
   Deadlines counted in working time, and legal deadlines that skip Sundays and public holidays, follow them; every
   date is shown in the place's time zone. A site without a calendar of its own uses its enclosing site's, else the
   company's. */
import { useState } from 'react';
import { CalendarDays, Pencil, Plus, Trash2 } from 'lucide-react';
import { Badge, Button, Checkbox, Panel } from '@pax/ui';
import { api } from '@/lib/api';
import { useUnits } from '@/lib/context';
import { invalidate, useResource } from '@/lib/data';
import { fill, useT } from '@/lib/i18n';
import { Alert, ConfirmDialog, errorText, FormDialog, SelectField, TextField, useToast } from '@/lib/ui';
import { Shell } from '@/shell/shell';
import { Loaded, PageHeader } from '../common';

interface Cal { timeZone: string; workDays: number[]; hours: { start: string; end: string }[]; holidays: string[]; extraWorkdays: string[] }
interface View { company: Cal & { source: 'company' | 'default' }; units: (Cal & { unitId: string })[]; can: { manage: boolean } }
const ZONES = (() => { try { return (Intl as unknown as { supportedValuesOf?: (k: string) => string[] }).supportedValuesOf?.('timeZone') ?? []; } catch { return []; } })();
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function CalendarsPage() {
  const { t } = useT();
  const c = t.calendars;
  const toast = useToast();
  const units = useUnits();
  const r = useResource((signal) => api<View>('GET', '/company-core/calendars', { signal }), [], ['calendars']);
  const [edit, setEdit] = useState<null | { unitId: string | null; cal: Cal }>(null);
  const [add, setAdd] = useState(false);
  const [del, setDel] = useState<string | null>(null);
  const unitName = (id: string) => { const u = units.data?.items.find((x) => x.id === id); return u ? `${u.code} — ${u.name}` : id.slice(0, 8); };
  return (
    <Shell crumbs={[{ label: c.title }]}>
      <PageHeader title={c.title} sub={c.sub} />
      <Loaded r={r}>{(d) => (
        <div className="flex flex-col gap-4">
          {d.company.source === 'default' && <Alert tone="info">{c.defaultNote}</Alert>}
          <Panel title={c.company} icon={<CalendarDays className="size-4" />} actions={d.can.manage && <Button size="sm" variant="secondary" onClick={() => setEdit({ unitId: null, cal: d.company })}><Pencil className="size-3.5" />{t.common.edit}</Button>}>
            <CalSummary cal={d.company} />
          </Panel>
          <Panel title={c.units} actions={(units.data?.items.length ?? 0) > 0 && <Button size="sm" variant="secondary" onClick={() => setAdd(true)}><Plus className="size-3.5" />{c.addUnit}</Button>}>
            <p className="mb-2 text-xs text-fg-2">{c.unitsHelp}</p>
            {d.units.length === 0 ? <p className="text-sm text-fg-3">{c.noUnits}</p> : (
              <ul className="flex flex-col gap-3">{d.units.map((u) => (
                <li key={u.unitId} className="rounded-lg border border-line p-3">
                  <div className="mb-2 flex items-center gap-2"><span className="font-medium">{unitName(u.unitId)}</span>
                    <Button size="icon-sm" variant="ghost" className="ms-auto" aria-label={t.common.edit} onClick={() => setEdit({ unitId: u.unitId, cal: u })}><Pencil className="size-3.5" /></Button>
                    <Button size="icon-sm" variant="ghost" aria-label={t.common.remove} onClick={() => setDel(u.unitId)}><Trash2 className="size-3.5" /></Button></div>
                  <CalSummary cal={u} />
                </li>))}</ul>
            )}
          </Panel>
          {edit && <CalDialog unitId={edit.unitId} title={edit.unitId ? unitName(edit.unitId) : c.company} initial={edit.cal} onClose={() => setEdit(null)} />}
          {add && <AddUnit units={(units.data?.items ?? []).filter((u) => !d.units.some((x) => x.unitId === u.id)).map((u) => ({ value: u.id, label: `${u.code} — ${u.name}` }))} onPick={(id) => { setAdd(false); setEdit({ unitId: id, cal: { ...d.company, timeZone: units.data?.items.find((x) => x.id === id)?.timezone ?? d.company.timeZone } }); }} onClose={() => setAdd(false)} />}
          <ConfirmDialog open={!!del} onOpenChange={(v) => { if (!v) setDel(null); }} title={c.removeUnit} body={c.removeUnitHelp} confirmLabel={t.common.remove} danger
            onConfirm={async () => { try { await api('DELETE', `/company-core/calendars/units/${del}`); invalidate('calendars'); } catch (e) { const m = errorText(t, e); if (m) toast(m, 'danger'); } setDel(null); }} />
        </div>
      )}</Loaded>
    </Shell>
  );
}

function CalSummary({ cal }: { cal: Cal }) {
  const { t, fmt } = useT();
  const c = t.calendars;
  return (
    <dl className="grid grid-cols-[minmax(120px,auto)_1fr] gap-x-4 gap-y-1.5 text-sm">
      <dt className="text-fg-2">{c.timeZone}</dt><dd dir="ltr" className="text-start">{cal.timeZone}</dd>
      <dt className="text-fg-2">{c.week}</dt><dd className="flex flex-wrap gap-1">{[0, 1, 2, 3, 4, 5, 6].map((w) => <Badge key={w} tone={cal.workDays.includes(w) ? 'accent' : 'neutral'} variant={cal.workDays.includes(w) ? 'soft' : 'outline'} className={cal.workDays.includes(w) ? undefined : 'opacity-50 line-through'}>{c.days[w]}</Badge>)}</dd>
      <dt className="text-fg-2">{c.hours}</dt><dd className="num" dir="ltr">{cal.hours.map((h) => `${h.start}–${h.end}`).join(', ')}</dd>
      <dt className="text-fg-2">{c.holidays}</dt><dd>{cal.holidays.length ? <span className="text-xs">{cal.holidays.slice(0, 12).map((h) => fmt.date(h)).join('، ')}{cal.holidays.length > 12 && ` … (${fmt.num(cal.holidays.length)})`}</span> : <span className="text-fg-3">{c.noHolidays}</span>}</dd>
      {cal.extraWorkdays.length > 0 && <><dt className="text-fg-2">{c.extra}</dt><dd className="text-xs">{cal.extraWorkdays.map((h) => fmt.date(h)).join('، ')}</dd></>}
    </dl>
  );
}

function AddUnit({ units, onPick, onClose }: { units: { value: string; label: string }[]; onPick: (id: string) => void; onClose: () => void }) {
  const { t } = useT();
  const c = t.calendars;
  const [id, setId] = useState(units[0]?.value ?? '');
  return (
    <FormDialog open onOpenChange={(v) => { if (!v) onClose(); }} title={c.addUnit} submitLabel={c.next} canSubmit={!!id} onSubmit={async () => { onPick(id); }}>
      {units.length === 0 ? <p className="text-sm text-fg-2">{c.allHave}</p> : <SelectField label={c.unit} value={id} onChange={setId} options={units} />}
    </FormDialog>
  );
}

const dates = (s: string) => [...new Set(s.split(/[\s,،]+/).map((x) => x.trim()).filter((x) => DATE_RE.test(x)))].sort();

function CalDialog({ unitId, title, initial, onClose }: { unitId: string | null; title: string; initial: Cal; onClose: () => void }) {
  const { t } = useT();
  const c = t.calendars;
  const [zone, setZone] = useState(initial.timeZone);
  const [week, setWeek] = useState<number[]>(initial.workDays);
  const [hours, setHours] = useState(initial.hours.map((h) => `${h.start}-${h.end}`).join(', '));
  const [hol, setHol] = useState(initial.holidays.join('\n'));
  const [extra, setExtra] = useState(initial.extraWorkdays.join('\n'));
  const parsed = hours.split(/[,،]/).map((x) => x.trim()).filter(Boolean).map((x) => { const m = /^(\d{2}:\d{2})\s*[-–]\s*(\d{2}:\d{2})$/.exec(x); return m ? { start: m[1]!, end: m[2]! } : null; });
  const hoursOk = parsed.length > 0 && parsed.every((h) => h && h.start < h.end);
  const bad = hol.split(/[\s,،]+/).filter((x) => x && !DATE_RE.test(x)).length + extra.split(/[\s,،]+/).filter((x) => x && !DATE_RE.test(x)).length;
  return (
    <FormDialog open onOpenChange={(v) => { if (!v) onClose(); }} title={fill(c.editTitle, { p: title })} description={c.editHelp} submitLabel={t.common.save} wide canSubmit={!!zone && hoursOk && bad === 0}
      onSubmit={async () => { await api('PUT', unitId ? `/company-core/calendars/units/${unitId}` : '/company-core/calendars/company', { body: { timeZone: zone, workDays: week, hours: parsed as { start: string; end: string }[], holidays: dates(hol), extraWorkdays: dates(extra) } }); invalidate('calendars'); }}>
      {ZONES.length ? <SelectField label={c.timeZone} value={zone} onChange={setZone} options={ZONES.map((z) => ({ value: z, label: z }))} /> : <TextField label={c.timeZone} value={zone} onChange={setZone} dir="ltr" />}
      <fieldset><legend className="mb-1 text-sm font-medium">{c.week}</legend>
        <div className="flex flex-wrap gap-3">{[6, 0, 1, 2, 3, 4, 5].map((w) => (
          <label key={w} className="flex items-center gap-1.5 text-sm"><Checkbox checked={week.includes(w)} onCheckedChange={(v) => setWeek((x) => (v === true ? [...x, w] : x.filter((y) => y !== w)))} />{c.days[w]}</label>))}</div>
      </fieldset>
      <TextField label={c.hours} hint={c.hoursHelp} value={hours} onChange={setHours} dir="ltr" error={hoursOk ? undefined : c.hoursBad} />
      <label className="flex flex-col gap-1 text-sm"><span className="font-medium">{c.holidays}</span>
        <textarea rows={4} value={hol} onChange={(e) => setHol(e.target.value)} dir="ltr" className="w-full rounded-md border border-line-input bg-surface p-2 font-mono text-xs outline-none focus:border-accent" />
        <span className="text-2xs text-fg-2">{c.datesHelp}</span></label>
      <label className="flex flex-col gap-1 text-sm"><span className="font-medium">{c.extra}</span>
        <textarea rows={2} value={extra} onChange={(e) => setExtra(e.target.value)} dir="ltr" className="w-full rounded-md border border-line-input bg-surface p-2 font-mono text-xs outline-none focus:border-accent" />
        <span className="text-2xs text-fg-2">{c.extraHelp}</span></label>
      {bad > 0 && <Alert tone="warning">{c.datesBad}</Alert>}
    </FormDialog>
  );
}
