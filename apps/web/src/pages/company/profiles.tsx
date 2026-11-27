/* Management profiles of the company (ADR-046): per module, a profile for the whole company and, where needed, for a
   legal entity, an operational unit or a project; a locked setting is a minimum for everything below it. The controls
   of each module show what each profile switches on, which ones no profile can switch off, and the high-risk places
   that need them anyway. A preview gives the effective profile of any place. The server enforces all of it. */
import { useMemo, useState } from 'react';
import { Lock, Plus, ShieldCheck, Trash2 } from 'lucide-react';
import { Badge, Button, Checkbox, Panel, Segmented, cn, type Tone } from '@pax/ui';
import {
  CONTROLS, MANAGEMENT_PROFILES, OPERATIONAL_UNIT_TYPES, PROFILE_LEVELS, PROFILE_NAMES, rankOf,
  type ManagementProfile, type OperationalUnitType, type ProfileLevel, type ProfiledModule,
} from '@pax/shared';
import { api } from '@/lib/api';
import type { OperationalUnit } from '@/lib/context';
import { invalidate, useResource } from '@/lib/data';
import { fill, useT } from '@/lib/i18n';
import { useReady } from '@/lib/session';
import type { LegalEntity, Project } from '@/lib/types';
import { Alert, ConfirmDialog, errorText, FormDialog, SelectField, TextField, useToast } from '@/lib/ui';
import { Shell } from '@/shell/shell';
import { Loaded, PageHeader } from '../common';

interface Setting { id: string; module: ProfiledModule; level: ProfileLevel; scopeId: string | null; scopeName: string | null; profile: ManagementProfile; locked: boolean; reason: string | null }
interface Effective { module: string; profile: ManagementProfile; chosen: { level: ProfileLevel | 'default'; scopeId: string | null; profile: ManagementProfile }; floors: { kind: 'locked' | 'risk'; level?: ProfileLevel; unitType?: OperationalUnitType; profile: ManagementProfile }[]; controls: { id: string; active: boolean; why: string }[] }
const P_TONE: Record<ManagementProfile, Tone> = { essentials: 'neutral', professional: 'info', enterprise: 'accent' };
const BASIS_TONE: Record<string, Tone> = { legal: 'danger', safety: 'danger', security: 'warning', governance: 'info' };

export function ProfilesPage() {
  const { t, lang } = useT();
  const m = t.mp;
  const r = useResource((signal) => api<{ settings: Setting[]; modules: ProfiledModule[]; can: { manage: boolean } }>('GET', '/company-core/management-profiles', { signal }), [], ['profiles']);
  const [mod, setMod] = useState<ProfiledModule>('hse-quality');
  const name = (k: string) => (k === 'forms' ? t.nav.forms : (t.moduleNames as Record<string, string>)[k] ?? k);
  return (
    <Shell crumbs={[{ label: t.nav.company }, { label: m.title }]}>
      <PageHeader title={m.title} sub={m.sub} />
      <Loaded r={r}>{(d) => (
        <div className="flex flex-col gap-4">
          <div className="grid gap-3 md:grid-cols-3">
            {MANAGEMENT_PROFILES.map((p) => (
              <div key={p} className="rounded-lg border border-line bg-surface p-3">
                <Badge tone={P_TONE[p]}>{PROFILE_NAMES[p][lang]}</Badge>
                <p className="mt-2 text-xs leading-5 text-fg-2">{m.profileHelp[p]}</p>
              </div>
            ))}
          </div>
          <Alert tone="info">{m.mandatoryNote}</Alert>
          <div className="max-w-full overflow-x-auto scroll-thin"><Segmented ariaLabel={m.module} value={mod} onChange={setMod} options={d.modules.map((k) => ({ value: k, label: name(k) }))} /></div>
          <ModuleSettings key={mod} module={mod} settings={d.settings.filter((s) => s.module === mod)} manage={d.can.manage} />
          <Controls module={mod} />
          <Preview module={mod} />
        </div>
      )}</Loaded>
    </Shell>
  );
}

function ModuleSettings({ module, settings, manage }: { module: ProfiledModule; settings: Setting[]; manage: boolean }) {
  const { t, lang } = useT();
  const m = t.mp;
  const toast = useToast();
  const company = settings.find((s) => s.level === 'company');
  const others = settings.filter((s) => s.level !== 'company').sort((a, b) => PROFILE_LEVELS.indexOf(a.level) - PROFILE_LEVELS.indexOf(b.level));
  const [dlg, setDlg] = useState<null | { level: ProfileLevel; s?: Setting }>(null);
  const [del, setDel] = useState<Setting | null>(null);
  return (
    <Panel title={m.settings} flush actions={manage && <Button size="sm" variant="secondary" onClick={() => setDlg({ level: 'project' })}><Plus className="size-3.5" />{m.addPlace}</Button>}>
      <div className="flex flex-wrap items-center gap-3 border-b border-line px-3 py-3">
        <span className="text-sm font-medium">{m.levels.company}</span>
        <Badge tone={P_TONE[company?.profile ?? 'professional']}>{PROFILE_NAMES[company?.profile ?? 'professional'][lang]}</Badge>
        {!company && <span className="text-xs text-fg-2">{m.defaultNote}</span>}
        {company?.locked && <span className="inline-flex items-center gap-1 text-xs text-fg-2"><Lock className="size-3" />{m.lockedShort}</span>}
        {manage && <Button size="sm" variant="ghost" className="ms-auto" onClick={() => setDlg({ level: 'company', s: company })}>{t.common.edit}</Button>}
      </div>
      {others.length === 0 ? <p className="px-3 py-3 text-sm text-fg-2">{m.noOverrides}</p> : (
        <table className="w-full text-sm">
          <thead className="bg-surface-2 text-2xs text-fg-2"><tr className="[&>th]:px-3 [&>th]:py-1.5 [&>th]:text-start [&>th]:font-medium"><th>{m.level}</th><th>{m.place}</th><th>{m.profile}</th><th>{m.reason}</th><th /></tr></thead>
          <tbody className="divide-y divide-line">
            {others.map((s) => (
              <tr key={s.id} className="[&>td]:px-3 [&>td]:py-1.5">
                <td className="text-xs">{m.levels[s.level]}</td>
                <td className="text-xs">{s.scopeName ?? '—'}</td>
                <td><span className="inline-flex items-center gap-1.5"><Badge tone={P_TONE[s.profile]}>{PROFILE_NAMES[s.profile][lang]}</Badge>{s.locked && <Lock className="size-3 text-fg-2" aria-label={m.lockedShort} />}</span></td>
                <td className="text-xs text-fg-2">{s.reason}</td>
                <td className="whitespace-nowrap">{manage && <>
                  <Button size="sm" variant="ghost" onClick={() => setDlg({ level: s.level, s })}>{t.common.edit}</Button>
                  <Button size="icon-sm" variant="ghost" aria-label={t.common.remove} onClick={() => setDel(s)}><Trash2 className="size-3.5" /></Button>
                </>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {dlg && <SettingDialog module={module} level={dlg.level} s={dlg.s} onClose={() => setDlg(null)} />}
      <ConfirmDialog open={!!del} onOpenChange={(v) => { if (!v) setDel(null); }} title={m.removeTitle} body={m.removeBody} confirmLabel={t.common.remove} danger
        onConfirm={async () => { try { await api('DELETE', `/company-core/management-profiles/${del!.id}`); invalidate('profiles'); } catch (e) { const x = errorText(t, e); if (x) toast(x, 'danger'); } setDel(null); }} />
    </Panel>
  );
}

function SettingDialog({ module, level: initial, s, onClose }: { module: ProfiledModule; level: ProfileLevel; s?: Setting; onClose: () => void }) {
  const { t, lang } = useT();
  const m = t.mp;
  const { can } = useReady();
  const [level, setLevel] = useState<ProfileLevel>(s?.level ?? initial);
  const [scopeId, setScopeId] = useState(s?.scopeId ?? '');
  const [profile, setProfile] = useState<ManagementProfile>(s?.profile ?? 'professional');
  const [locked, setLocked] = useState(s?.locked ?? false);
  const [reason, setReason] = useState(s?.reason ?? '');
  const places = usePlaces(level, can);
  return (
    <FormDialog open onOpenChange={(v) => { if (!v) onClose(); }} title={s ? m.editTitle : m.addPlace} description={m.dialogHelp} submitLabel={t.common.save}
      canSubmit={(level === 'company' || !!scopeId) && reason.trim().length >= 3}
      onSubmit={async () => { await api('PUT', '/company-core/management-profiles', { body: { module, level, scopeId: level === 'company' ? null : scopeId, profile, locked, reason: reason.trim() } }); invalidate('profiles'); }}>
      {!s && initial !== 'company' && <SelectField label={m.level} value={level} onChange={(v) => { setLevel(v as ProfileLevel); setScopeId(''); }} options={PROFILE_LEVELS.filter((l) => l !== 'company').map((l) => ({ value: l, label: m.levels[l] }))} />}
      {level !== 'company' && !s && <SelectField label={m.place} value={scopeId} onChange={setScopeId} options={[{ value: '', label: '—' }, ...places]} />}
      <Segmented ariaLabel={m.profile} value={profile} onChange={setProfile} options={MANAGEMENT_PROFILES.map((p) => ({ value: p, label: PROFILE_NAMES[p][lang] }))} />
      <label className="flex items-start gap-2 text-sm"><Checkbox checked={locked} onCheckedChange={(v) => setLocked(v === true)} /><span>{m.lock}<span className="block text-xs text-fg-2">{m.lockHelp}</span></span></label>
      <TextField label={m.reason} value={reason} onChange={setReason} maxLength={500} hint={m.reasonHint} />
    </FormDialog>
  );
}

function usePlaces(level: ProfileLevel, can: (p: string) => boolean) {
  const les = useResource((signal) => (level === 'legal-entity' && can('company-core.legal-entity.view') ? api<{ items: LegalEntity[] }>('GET', '/company-core/legal-entities', { signal }) : Promise.resolve({ items: [] as LegalEntity[] })), [level]);
  const units = useResource((signal) => (level === 'operational-unit' ? api<{ items: OperationalUnit[] }>('GET', '/company-core/operational-units', { signal, quiet: true }).catch(() => ({ items: [] as OperationalUnit[] })) : Promise.resolve({ items: [] as OperationalUnit[] })), [level]);
  const projects = useResource((signal) => (level === 'project' && can('company-core.project.view') ? api<{ items: Project[] }>('GET', '/company-core/projects', { signal }) : Promise.resolve({ items: [] as Project[] })), [level]);
  const { lang } = useT();
  return useMemo(() => level === 'legal-entity' ? (les.data?.items ?? []).map((x) => ({ value: x.id, label: x.name }))
    : level === 'operational-unit' ? (units.data?.items ?? []).map((x) => ({ value: x.id, label: `${x.code} — ${x.name} (${OPERATIONAL_UNIT_TYPES[x.type as OperationalUnitType]?.[lang] ?? x.type})` }))
    : level === 'project' ? (projects.data?.items ?? []).map((x) => ({ value: x.id, label: `${x.code} — ${x.name}` })) : [], [level, les.data, units.data, projects.data, lang]);
}

/* what each profile switches on in this module */
function Controls({ module }: { module: ProfiledModule }) {
  const { t, lang } = useT();
  const m = t.mp;
  const list = CONTROLS.filter((c) => c.module === module);
  if (!list.length) return null;
  return (
    <Panel title={m.controls} icon={<ShieldCheck className="size-4" />} flush>
      <div className="overflow-x-auto scroll-thin">
        <table className="w-full min-w-[720px] text-sm">
          <thead className="bg-surface-2 text-2xs text-fg-2"><tr className="[&>th]:px-3 [&>th]:py-1.5 [&>th]:text-start [&>th]:font-medium"><th>{m.control}</th>{MANAGEMENT_PROFILES.map((p) => <th key={p} className="w-24 text-center">{PROFILE_NAMES[p][lang].replace(/^PAX /, '').replace(/ \(.*\)$/, '')}</th>)}<th>{m.state}</th></tr></thead>
          <tbody className="divide-y divide-line">
            {list.map((c) => (
              <tr key={c.id} className="align-top [&>td]:px-3 [&>td]:py-2">
                <td className="text-xs leading-5"><p>{c.name[lang]}</p>
                  <div className="mt-1 flex flex-wrap gap-1">
                    {c.mandatory && <Badge tone={BASIS_TONE[c.mandatory]}>{m.basis[c.mandatory]}</Badge>}
                    {c.mandatoryAt?.length ? <Badge variant="outline">{fill(m.highRisk, { t: c.mandatoryAt.map((x) => OPERATIONAL_UNIT_TYPES[x][lang]).join('، ') })}</Badge> : null}
                  </div></td>
                {MANAGEMENT_PROFILES.map((p) => <td key={p} className="text-center">{c.mandatory || rankOf(p) >= rankOf(c.from) ? <span className="text-success" aria-label={m.on}>●</span> : <span className="text-fg-3" aria-label={m.off}>○</span>}</td>)}
                <td>{c.enforced ? <Badge tone="success">{m.enforced}</Badge> : <Badge tone="neutral">{m.planned}</Badge>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Panel>
  );
}

/* the effective profile of a place */
function Preview({ module }: { module: ProfiledModule }) {
  const { t, lang } = useT();
  const m = t.mp;
  const { can } = useReady();
  const [kind, setKind] = useState<'project' | 'operational-unit'>('project');
  const [id, setId] = useState('');
  const places = usePlaces(kind, can);
  const r = useResource((signal) => (id ? api<Effective>('GET', `/company-core/management-profiles/effective?module=${module}&${kind === 'project' ? 'projectId' : 'unitId'}=${id}`, { signal }) : Promise.resolve(null)), [module, kind, id], ['profiles']);
  return (
    <Panel title={m.preview}>
      <div className="flex flex-wrap items-end gap-3">
        <Segmented ariaLabel={m.level} value={kind} onChange={(v) => { setKind(v); setId(''); }} options={[{ value: 'project', label: m.levels.project }, { value: 'operational-unit', label: m.levels['operational-unit'] }]} />
        <select className="h-8 min-w-[220px] rounded-md border border-line-input bg-surface px-2 text-sm" value={id} onChange={(e) => setId(e.target.value)} aria-label={m.place}><option value="">{m.pickPlace}</option>{places.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}</select>
      </div>
      {r.data && (
        <div className="mt-3 flex flex-col gap-2 text-sm">
          <p className="flex flex-wrap items-center gap-2"><Badge tone={P_TONE[r.data.profile]}>{PROFILE_NAMES[r.data.profile][lang]}</Badge>
            <span className="text-xs text-fg-2">{r.data.chosen.level === 'default' ? m.fromDefault : fill(m.fromLevel, { l: m.levels[r.data.chosen.level] })}</span></p>
          {r.data.floors.map((f, i) => <p key={i} className="text-xs text-fg-2">{f.kind === 'risk' ? fill(m.raisedRisk, { t: f.unitType ? OPERATIONAL_UNIT_TYPES[f.unitType][lang] : '', p: PROFILE_NAMES[f.profile][lang] }) : fill(m.raisedLock, { l: f.level ? m.levels[f.level] : '', p: PROFILE_NAMES[f.profile][lang] })}</p>)}
          <ul className="mt-1 flex flex-col gap-1">{r.data.controls.map((c) => { const x = CONTROLS.find((y) => y.id === c.id); return (
            <li key={c.id} className={cn('flex items-start gap-2 text-xs', !c.active && 'text-fg-3')}><span>{c.active ? '●' : '○'}</span><span className="flex-1">{x?.name[lang]}</span><span className="whitespace-nowrap text-fg-2">{(m.why as Record<string, string>)[c.why]}</span></li>); })}</ul>
        </div>
      )}
    </Panel>
  );
}
