import { useEffect, useState } from 'react';
import { Button, Panel, Select } from '@pax/ui';
import { ImageUp, Trash2 } from 'lucide-react';
import { uploadFile } from '@/lib/files';
import { CompanyLogo, bumpLogo } from '@/lib/logo';
import { api, ApiError } from '@/lib/api';
import { invalidate, useResource } from '@/lib/data';
import { useT } from '@/lib/i18n';
import { useReady } from '@/lib/session';
import type { Profile } from '@/lib/types';
import { Alert, TextField, errorText, useToast } from '@/lib/ui';
import { Shell } from '@/shell/shell';
import { Loaded, PageHeader } from '../common';

/* Company profile (company-core 3.4): name, legal name, time zone, rounding and calendar. Optimistic concurrency
   with the version (a stale save answers 409 and the form reloads). */
export function CompanyProfilePage() {
  const { t } = useT();
  const { can, refresh } = useReady();
  const r = useResource((signal) => api<Profile>('GET', '/company-core/profile', { signal }), [], ['profile']);
  return (
    <Shell crumbs={[{ label: t.nav.company }, { label: t.nav.profile }]}>
      <PageHeader title={t.company.profileTitle} />
      <div className="flex flex-col gap-6">
        <LogoPanel editable={can('company-core.profile.manage')} />
        <Loaded r={r}>{(p) => <ProfileForm key={p.version} p={p} editable={can('company-core.profile.manage')} onSaved={() => { invalidate('profile'); void refresh(); }} />}</Loaded>
      </div>
    </Shell>
  );
}

function ProfileForm({ p, editable, onSaved }: { p: Profile; editable: boolean; onSaved: () => void }) {
  const { t } = useT();
  const toast = useToast();
  const [name, setName] = useState(p.name);
  const [legalName, setLegalName] = useState(p.legalName ?? '');
  const [timezone, setTimezone] = useState(p.timezone);
  const [rounding, setRounding] = useState<'half-up' | 'half-even'>(p.settings?.rounding ?? 'half-up');
  const [calendar, setCalendar] = useState<'persian' | 'gregorian'>(p.settings?.calendar ?? (p.country === 'IR' ? 'persian' : 'gregorian'));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => setError(null), [name, legalName, timezone, rounding, calendar]);
  const zones = (() => { try { return (Intl as unknown as { supportedValuesOf(k: string): string[] }).supportedValuesOf('timeZone'); } catch { return [p.timezone]; } })();
  return (
    <form className="flex max-w-2xl flex-col gap-4" onSubmit={async (e) => {
      e.preventDefault(); setBusy(true); setError(null);
      try {
        await api('PUT', '/company-core/profile', { body: { version: p.version, name: name.trim(), legalName: legalName.trim() || null, timezone, settings: { rounding, calendar } } });
        toast(t.common.saved); onSaved();
      } catch (err) {
        if (err instanceof ApiError && err.code === 'conflict') { toast(t.errors['stale-version'], 'danger'); invalidate('profile'); } else setError(errorText(t, err));
      } finally { setBusy(false); }
    }}>
      {!editable && <Alert tone="info">{t.company.readOnly}</Alert>}
      <Panel>
        <fieldset disabled={!editable || busy} className="grid gap-4 sm:grid-cols-2">
          <TextField label={t.common.name} value={name} onChange={setName} required maxLength={200} />
          <TextField label={t.company.legalName} value={legalName} onChange={setLegalName} optional maxLength={200} />
          <div className="flex flex-col gap-1">
            <span className="text-sm font-medium">{t.company.timezone}</span>
            <select className="h-ctl rounded-md border border-line bg-surface px-2 text-sm text-fg" dir="ltr" value={timezone} onChange={(e) => setTimezone(e.target.value)} aria-label={t.company.timezone}>
              {(zones.includes(timezone) ? zones : [timezone, ...zones]).map((z) => <option key={z} value={z}>{z}</option>)}
            </select>
          </div>
          <div className="flex flex-col gap-1"><span className="text-sm font-medium">{t.common.country} · {t.common.currency}</span><span className="flex h-ctl items-center text-sm text-fg-2" dir="ltr">{p.country} · {p.currency}</span></div>
          <div className="flex flex-col gap-1">
            <span className="text-sm font-medium">{t.company.rounding}</span>
            <Select ariaLabel={t.company.rounding} value={rounding} onValueChange={(v) => setRounding(v as 'half-up' | 'half-even')} options={[{ value: 'half-up', label: t.company.halfUp }, { value: 'half-even', label: t.company.halfEven }]} />
          </div>
          <div className="flex flex-col gap-1">
            <span className="text-sm font-medium">{t.company.calendar}</span>
            <Select ariaLabel={t.company.calendar} value={calendar} onValueChange={(v) => setCalendar(v as 'persian' | 'gregorian')} options={[{ value: 'persian', label: t.company.persian }, { value: 'gregorian', label: t.company.gregorian }]} />
          </div>
        </fieldset>
      </Panel>
      {error && <Alert>{error}</Alert>}
      {editable && <div><Button variant="primary" type="submit" disabled={busy || !name.trim()}>{busy ? t.common.saving : t.common.save}</Button></div>}
    </form>
  );
}

/* the company's logo (F-3): printed on every form; a PNG, JPEG or WEBP picture of at most 2 MB */
function LogoPanel({ editable }: { editable: boolean }) {
  const { t } = useT();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const pick = () => {
    const i = document.createElement('input'); i.type = 'file'; i.accept = '.png,.jpg,.jpeg,.webp';
    i.onchange = async () => {
      const f = i.files?.[0]; if (!f) return;
      setBusy(true);
      try { const m = await uploadFile(f); await api('PUT', '/documents/company-logo', { body: { fileId: m.id } }); bumpLogo(); toast(t.company.logoSaved); }
      catch (e) { const msg = errorText(t, e); toast(msg || t.company.logoBad, 'danger'); } finally { setBusy(false); }
    };
    i.click();
  };
  const remove = async () => { setBusy(true); try { await api('PUT', '/documents/company-logo', { body: { fileId: null } }); bumpLogo(); toast(t.company.logoRemoved); } catch (e) { toast(errorText(t, e), 'danger'); } finally { setBusy(false); } };
  return (
    <Panel title={t.company.logo} className="max-w-2xl">
      <div className="flex flex-wrap items-center gap-4">
        <div className="grid h-20 w-40 place-items-center rounded-md border border-dashed border-line-strong bg-surface-2 p-2"><CompanyLogo className="max-h-16 max-w-36 object-contain" fallback={<span className="text-xs text-fg-3">{t.company.noLogo}</span>} /></div>
        <div className="flex flex-1 flex-col gap-2">
          <p className="text-sm text-fg-2">{t.company.logoHelp}</p>
          {editable && <div className="flex gap-2">
            <Button variant="secondary" size="sm" disabled={busy} onClick={pick}><ImageUp className="size-4" />{t.company.logoPick}</Button>
            <Button variant="ghost" size="sm" disabled={busy} onClick={() => void remove()}><Trash2 className="size-4" />{t.company.logoRemove}</Button>
          </div>}
        </div>
      </div>
    </Panel>
  );
}
