import { useMemo, useState } from 'react';
import { Check, ChevronDown, Copy, ExternalLink, Lock, Plus, Search, ShieldAlert, TriangleExclamationPoint, Info, Asterisk, UserPlus, Minus } from 'lucide-react';
import { MODULES, PEOPLE, type ModuleId } from '@/data/core';
import { ACTIONS, AUTHORITY, ROLES, ROLE_MEMBERS, SENSITIVE, TEMPLATE_MODULES, extras, has, type Action, type Grant, type Role, type Scope } from '@/data/roles';
import { useT } from '@/lib/i18n';
import { usePrefs } from '@/lib/prefs';
import { Collapsible, CollapsibleContent, CollapsibleTrigger, cn, useLayout } from '@pax/ui';
import { Avatar, Badge, Code, Input } from '@pax/ui';
import { Button } from '@pax/ui';
import { Select, Switch, Tabs, TabsContent, TabsList, TabsTrigger } from '@pax/ui';
import { Tooltip } from '@pax/ui';
import { ModuleIcon } from './meta';
import { useShell } from '@/components/shell/context';

/* Roles & permissions (UI only). Concepts and defaults: docs/phase1/PERMISSION_MODEL.md. */

const SCOPES: Scope[] = ['company', 'legal-entity', 'project', 'own'];

export function RolesList({ selected, onSelect, dense }: { selected: string; onSelect: (id: string) => void; dense?: boolean }) {
  const { t, l, fmt } = useT();
  const [q, setQ] = useState('');
  const match = (r: Role) => !q || `${r.name.fa} ${r.name.en} ${r.id}`.toLowerCase().includes(q.toLowerCase());
  const groups: Array<[string, Role[]]> = [
    [t.roles.custom, ROLES.filter((r) => r.kind === 'custom' && match(r))],
    [t.roles.templates, ROLES.filter((r) => r.kind === 'template' && match(r))],
  ];
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="p-2"><Input icon={<Search />} placeholder={t.roles.search} value={q} onChange={(e) => setQ(e.target.value)} aria-label={t.roles.search} /></div>
      <div className="min-h-0 flex-1 overflow-auto px-1.5 pb-2 scroll-thin" role="listbox" aria-label={t.roles.title}>
        {groups.map(([label, rows]) => rows.length > 0 && (
          <div key={label} className="mb-2">
            <p className="flex h-7 items-center px-2 text-xs font-medium text-fg-2">{label}<span className="num ms-1.5">{fmt.num(rows.length)}</span></p>
            {rows.map((r) => (
              <button key={r.id} type="button" role="option" aria-selected={selected === r.id} onClick={() => onSelect(r.id)}
                className={cn('flex w-full items-center gap-2 rounded-md px-2 text-start outline-none focus-visible:outline-2 focus-visible:outline-focus', dense ? 'h-7' : 'h-8',
                  selected === r.id ? 'bg-accent-soft text-fg' : 'hover:bg-surface-2')}>
                {r.kind === 'template' ? <Lock className="size-3.5 shrink-0 text-fg-2" /> : <span className="size-3.5 shrink-0 rounded-[3px] border border-accent bg-accent-soft" aria-hidden />}
                <span className="min-w-0 flex-1 truncate text-sm">{l(r.name)}</span>
                <span className="num shrink-0 text-xs text-fg-2">{fmt.num(r.members)}</span>
              </button>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

export function RoleDetail({ roleId }: { roleId: string }) {
  const { t, l, fmt, lang } = useT();
  const { option } = usePrefs();
  const { toast } = useShell();
  const mobile = useLayout() === 'mobile';
  const role = ROLES.find((r) => r.id === roleId)!;
  const editable = role.kind === 'custom';
  const [grants, setGrants] = useState<Partial<Record<ModuleId, Grant>>>(role.grants);
  const [sensitive, setSensitive] = useState(role.sensitive);
  const [changes, setChanges] = useState(0);
  const modules = useMemo(() => {
    const ids = new Set<ModuleId>([...TEMPLATE_MODULES, ...(Object.keys(role.grants) as ModuleId[])]);
    return MODULES.filter((m) => ids.has(m.id) || role.kind === 'custom');
  }, [role]);

  const toggle = (m: ModuleId, a: Action) => {
    if (!editable) return;
    const letter = { view: 'V', create: 'C', edit: 'E', approve: 'A', delete: 'D', export: 'X' }[a];
    const g = grants[m] ?? { letters: '', scope: role.scope };
    const letters = g.letters.includes(letter) ? g.letters.replace(letter, '') : g.letters + letter;
    setGrants({ ...grants, [m]: { ...g, letters } });
    setChanges((c) => c + 1);
  };
  const setScope = (m: ModuleId, s: Scope) => {
    const g = grants[m] ?? { letters: 'V', scope: s };
    setGrants({ ...grants, [m]: { ...g, scope: s } });
    setChanges((c) => c + 1);
  };

  const sod = useMemo(() => {
    const out: Array<{ code: keyof typeof t.roles.sodRules; why: string; level: 'warn' | 'info' }> = [];
    const fin = grants.finance?.letters ?? '';
    const proc = grants.procurement?.letters ?? '';
    const site = grants.site?.letters ?? '';
    if (fin.includes('C') && fin.includes('A')) { out.push({ code: 'SOD-01', why: t.roles.sodWhy.createApprove, level: 'warn' }); out.push({ code: 'SOD-02', why: t.roles.sodWhy.createApprove, level: 'warn' }); out.push({ code: 'SOD-03', why: t.roles.sodWhy.createApprove, level: 'info' }); }
    if (proc.includes('C') && proc.includes('A')) out.push({ code: 'SOD-04', why: t.roles.sodWhy.buyApprove, level: 'warn' });
    if (sensitive['finance.bank-account'] || sensitive['hr.bank-account']) out.push({ code: 'SOD-05', why: t.roles.sodWhy.bank, level: 'info' });
    if (site.includes('C') && site.includes('A')) out.push({ code: 'SOD-06', why: t.roles.sodWhy.site, level: 'warn' });
    return out;
  }, [grants, sensitive, t]);

  const members = ROLE_MEMBERS[role.id] ?? [];
  const authority = AUTHORITY[role.id] ?? [];

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col">
      <div className={cn('flex shrink-0 flex-col gap-1 border-b border-line', option === 'B' ? 'px-4 py-3' : 'px-4 py-3 md:px-5')}>
        <div className="flex flex-wrap items-center gap-2">
          <h2 className={cn('font-semibold', option === 'B' ? 'text-base' : 'text-lg')}>{l(role.name)}</h2>
          {role.kind === 'template' ? <Badge tone="neutral" icon={<Lock />}>{t.roles.template}</Badge> : <Badge tone="accent">{t.roles.customTag}</Badge>}
          <Code className="text-xs text-fg-2">{role.id}</Code>
          <div className="ms-auto flex items-center gap-1.5">
            <Button variant="ghost" size="sm"><ExternalLink className="size-3.5" />{t.roles.effective_access}</Button>
            {editable && changes > 0 ? (
              <>
                <Badge tone="info">{t.roles.changedCells(fmt.num(changes))}</Badge>
                <Button variant="ghost" size="sm" onClick={() => { setGrants(role.grants); setSensitive(role.sensitive); setChanges(0); }}>{t.roles.discard}</Button>
                <Button variant="primary" size="sm" onClick={() => { setChanges(0); toast(t.record.simulated); }}>{t.roles.saveChanges}</Button>
              </>
            ) : (
              <Button variant="secondary" size="sm"><Copy className="size-3.5" />{t.roles.duplicate}</Button>
            )}
          </div>
        </div>
        <p className="text-sm text-fg-2">{l(role.desc)} · {t.roles.members(fmt.num(role.members))}{role.basedOn && ` · ${t.roles.basedOn(l(ROLES.find((r) => r.id === role.basedOn)!.name))}`}</p>
      </div>

      <Tabs defaultValue="permissions" className="flex min-h-0 flex-1 flex-col">
        <TabsList className={cn('shrink-0 overflow-x-auto scrollbar-none', option === 'B' ? 'px-4' : 'px-4 md:px-5')}>
          <TabsTrigger value="permissions">{t.roles.tabs.permissions}</TabsTrigger>
          <TabsTrigger value="sensitive" count={fmt.num(Object.values(sensitive).filter(Boolean).length)}>{t.roles.tabs.sensitive}</TabsTrigger>
          <TabsTrigger value="members" count={fmt.num(role.members)}>{t.roles.tabs.members}</TabsTrigger>
          <TabsTrigger value="sod" count={sod.length ? fmt.num(sod.length) : undefined}>{t.roles.tabs.sod}</TabsTrigger>
          <TabsTrigger value="authority">{t.roles.tabs.authority}</TabsTrigger>
        </TabsList>
        <div className="min-h-0 flex-1 overflow-auto scroll-thin">
          <TabsContent value="permissions" className={cn('outline-none', option === 'B' ? 'p-4' : 'p-4 md:p-5')}>
            {!editable && <p className="mb-3 flex items-center gap-2 rounded-md bg-surface-2 px-3 py-2 text-sm text-fg-2"><Info className="size-4 shrink-0" />{t.roles.templateNote}</p>}
            {sod.some((s) => s.level === 'warn') && (
              <p className="mb-3 flex items-center gap-2 rounded-md border border-warning/30 bg-warning-soft px-3 py-2 text-sm text-fg">
                <TriangleExclamationPoint className="size-4 shrink-0 text-warning" />
                <span className="min-w-0 flex-1">{t.roles.sodRules[sod.find((s) => s.level === 'warn')!.code]} <span className="text-fg-2">({sod.filter((s) => s.level === 'warn').map((s) => s.code).join(lang === 'fa' ? '، ' : ', ')})</span></span>
              </p>
            )}
            {mobile ? (
              <ul className="flex flex-col gap-2" aria-label={t.roles.tabs.permissions}>
                {modules.map((m) => {
                  const g = grants[m.id];
                  const inactive = m.status !== 'entitled';
                  const outside = !TEMPLATE_MODULES.includes(m.id) && !role.grants[m.id] && role.kind === 'template';
                  const granted = ACTIONS.filter((a) => has(g, a)).length;
                  return (
                    <li key={m.id} className={cn('rounded-md border border-line bg-surface', inactive && 'opacity-70')}>
                      <Collapsible>
                        <CollapsibleTrigger className="group flex min-h-12 w-full items-center gap-2 px-3 text-start outline-none focus-visible:outline-2 focus-visible:outline-focus">
                          <ModuleIcon id={m.id} className="text-fg-2" />
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-sm text-fg">{l(m.name)}</span>
                            <span className="block truncate text-xs text-fg-2">
                              {fmt.num(granted)} / {fmt.num(ACTIONS.length)} · {g ? t.roles.scopes[g.scope] : '—'}{inactive && ` · ${t.launcher.status[m.status]}`}
                            </span>
                          </span>
                          {g?.letters.includes('*') && <Asterisk className="size-3.5 shrink-0 text-purple" aria-label={t.roles.sensitiveMark} />}
                          <ChevronDown className="size-4 shrink-0 text-fg-2 transition-transform group-data-[state=open]:rotate-180" />
                        </CollapsibleTrigger>
                        <CollapsibleContent className="border-t border-line px-3 pb-2">
                          {inactive && <p className="pt-2 text-xs text-fg-2">{t.roles.inactive}</p>}
                          <ul className="divide-y divide-line">
                            {ACTIONS.map((a) => {
                              const v = has(g, a);
                              return (
                                <li key={a}>
                                  <label className="flex min-h-11 items-center gap-2">
                                    <span className="flex-1 text-sm text-fg">{t.roles.actions[a]}</span>
                                    {v === 'own' && <Badge tone="accent" variant="outline">{t.roles.ownOnly}</Badge>}
                                    <Switch checked={!!v} disabled={!editable} onCheckedChange={() => toggle(m.id, a)}
                                      aria-label={`${l(m.name)} · ${t.roles.actions[a]}: ${v === 'yes' ? t.roles.granted : v === 'own' ? t.roles.ownOnly : t.roles.notGranted}`} />
                                  </label>
                                </li>
                              );
                            })}
                          </ul>
                          {extras(g).length > 0 && (
                            <div className="flex items-center gap-2 border-t border-line py-2 text-xs text-fg-2">
                              <span className="flex-1">{t.roles.other}</span>
                              <span className="flex gap-1">{extras(g).map((x) => <span key={x} dir="ltr" className="inline-flex h-5 items-center rounded-sm bg-surface-3 px-1 text-2xs font-medium">{x}</span>)}</span>
                            </div>
                          )}
                          <div className="flex min-h-11 items-center gap-2 border-t border-line pt-2">
                            <span className="flex-1 text-sm text-fg-2">{t.roles.scope}</span>
                            {outside ? <span className="text-xs text-fg-2">{t.roles.fromManifest}</span>
                              : editable ? (
                                <Select size="lg" ariaLabel={`${t.roles.scope} · ${l(m.name)}`} value={g?.scope ?? role.scope} onValueChange={(v) => setScope(m.id, v as Scope)}
                                  options={SCOPES.map((sc) => ({ value: sc, label: t.roles.scopes[sc] }))} className="w-40" />
                              ) : g ? <Badge tone="neutral" variant="outline">{t.roles.scopes[g.scope]}</Badge> : <span className="text-fg-3">—</span>}
                          </div>
                        </CollapsibleContent>
                      </Collapsible>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <div className="overflow-x-auto rounded-md border border-line">
                <table className="w-full min-w-[820px] border-separate border-spacing-0 text-sm" style={{ fontSize: 'var(--fs-table)' }}>
                  <thead>
                    <tr className="text-xs text-fg-2">
                      <th className="sticky start-0 z-[1] h-9 border-b border-line bg-surface-2 ps-3 text-start font-medium">{t.roles.module}</th>
                      {ACTIONS.map((a) => <th key={a} className="h-9 w-[76px] border-b border-line bg-surface-2 text-center font-medium">{t.roles.actions[a]}</th>)}
                      <th className="h-9 border-b border-line bg-surface-2 px-2 text-start font-medium">{t.roles.other}</th>
                      <th className="h-9 w-40 border-b border-line bg-surface-2 pe-3 text-start font-medium">{t.roles.scope}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {modules.map((m) => {
                      const g = grants[m.id];
                      const inactive = m.status !== 'entitled';
                      const outside = !TEMPLATE_MODULES.includes(m.id) && !role.grants[m.id] && role.kind === 'template';
                      return (
                        <tr key={m.id} className={cn('group', inactive && 'opacity-60')}>
                          <th scope="row" className="sticky start-0 z-[1] h-row border-b border-line bg-surface ps-3 text-start font-normal group-hover:bg-surface-2">
                            <span className="flex items-center gap-2">
                              <ModuleIcon id={m.id} className="text-fg-2" />
                              <span className="truncate text-fg">{l(m.name)}</span>
                              {g?.letters.includes('*') && <Tooltip content={t.roles.sensitiveMark}><Asterisk className="size-3.5 text-purple" aria-label={t.roles.sensitiveMark} /></Tooltip>}
                              {inactive && <Tooltip content={t.roles.inactive}><span className="text-2xs text-fg-2">({t.launcher.status[m.status]})</span></Tooltip>}
                            </span>
                          </th>
                          {ACTIONS.map((a) => {
                            const v = has(g, a);
                            return (
                              <td key={a} className="h-row border-b border-line text-center group-hover:bg-surface-2">
                                <button type="button" disabled={!editable} onClick={() => toggle(m.id, a)}
                                  aria-label={`${l(m.name)} · ${t.roles.actions[a]}: ${v === 'yes' ? t.roles.granted : v === 'own' ? t.roles.ownOnly : t.roles.notGranted}`}
                                  aria-pressed={!!v}
                                  className={cn('inline-flex size-6 items-center justify-center rounded-sm outline-none focus-visible:outline-2 focus-visible:outline-focus',
                                    v === 'yes' && 'bg-accent text-on-accent', v === 'own' && 'border border-accent bg-accent-soft text-accent-text',
                                    !v && 'text-fg-3', editable && !v && 'hover:bg-surface-3', !editable && 'cursor-default')}>
                                  {v === 'yes' ? <Check className="size-3.5" strokeWidth={2.5} /> : v === 'own' ? <span className="text-2xs font-semibold">{t.roles.scopes.own.slice(0, 1)}</span> : <Minus className="size-3" />}
                                </button>
                              </td>
                            );
                          })}
                          <td className="h-row border-b border-line px-2 group-hover:bg-surface-2">
                            <span className="flex gap-1">{extras(g).map((x) => <span key={x} dir="ltr" className="inline-flex h-5 items-center rounded-sm bg-surface-3 px-1 text-2xs font-medium text-fg-2">{x}</span>)}</span>
                          </td>
                          <td className="h-row border-b border-line pe-3 group-hover:bg-surface-2">
                            {outside ? <span className="text-xs text-fg-2">{t.roles.fromManifest}</span>
                              : g || editable ? (
                                editable ? (
                                  <Select size="sm" ariaLabel={`${t.roles.scope} · ${l(m.name)}`} value={g?.scope ?? role.scope} onValueChange={(v) => setScope(m.id, v as Scope)}
                                    options={SCOPES.map((s) => ({ value: s, label: t.roles.scopes[s] }))} className="w-32" />
                                ) : <Badge tone="neutral" variant="outline">{t.roles.scopes[g!.scope]}</Badge>
                              ) : <span className="text-fg-3">—</span>}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
            <div className="mt-3 flex flex-wrap items-center gap-4 text-xs text-fg-2">
              <span className="font-medium">{t.roles.legend}</span>
              <span className="flex items-center gap-1.5"><span className="inline-flex size-4 items-center justify-center rounded-sm bg-accent text-on-accent"><Check className="size-3" strokeWidth={2.5} /></span>{t.roles.granted}</span>
              <span className="flex items-center gap-1.5"><span className="inline-flex size-4 items-center justify-center rounded-sm border border-accent bg-accent-soft text-2xs font-semibold text-accent-text">{t.roles.scopes.own.slice(0, 1)}</span>{t.roles.ownOnly}</span>
              <span className="flex items-center gap-1.5"><Minus className="size-3 text-fg-3" />{t.roles.notGranted}</span>
              <span className="flex items-center gap-1.5"><Asterisk className="size-3.5 text-purple" />{t.roles.sensitiveMark}</span>
              <span dir="ltr" className="flex items-center gap-1.5">S · P · M</span><span>{t.roles.other}</span>
            </div>
          </TabsContent>

          <TabsContent value="sensitive" className={cn('outline-none', option === 'B' ? 'p-4' : 'p-4 md:p-5')}>
            <p className="mb-3 text-sm text-fg-2">{t.roles.sensitiveHint}</p>
            <ul className="divide-y divide-line rounded-md border border-line">
              {SENSITIVE.map((s) => (
                <li key={s.id} className="flex items-center gap-3 px-3 py-2.5">
                  <ShieldAlert className={cn('size-4 shrink-0', sensitive[s.id] ? 'text-purple' : 'text-fg-3')} />
                  <div className="min-w-0 flex-1">
                    <p className="flex items-center gap-2 text-sm font-medium">{l(s.name)}<Code className="text-xs font-normal text-fg-2">{s.id}</Code></p>
                    <p className="text-xs text-fg-2">{t.roles.fields}: {l(s.fields)}</p>
                  </div>
                  <span className="hidden text-xs text-fg-2 sm:inline">{t.roles.maskedAs} <span dir="ltr" className="num rounded-sm bg-surface-2 px-1.5 py-0.5 font-mono">{sensitive[s.id] ? '1234 5678 9012' : s.mask}</span></span>
                  <Switch checked={!!sensitive[s.id]} disabled={!editable} aria-label={l(s.name)}
                    onCheckedChange={(v) => { setSensitive({ ...sensitive, [s.id]: v }); setChanges((c) => c + 1); }} />
                </li>
              ))}
            </ul>
          </TabsContent>

          <TabsContent value="members" className={cn('outline-none', option === 'B' ? 'p-4' : 'p-4 md:p-5')}>
            <div className="mb-3 flex items-center"><Button variant="secondary" size="sm" className="ms-auto"><UserPlus className="size-3.5" />{t.roles.addMember}</Button></div>
            <table className="w-full overflow-hidden rounded-md border border-line text-sm" style={{ fontSize: 'var(--fs-table)' }}>
              <thead><tr className="h-8 bg-surface-2 text-xs text-fg-2">
                <th className="ps-3 text-start font-medium">{t.roles.memberCol}</th><th className="text-start font-medium">{t.roles.scopeCol}</th>
                <th className="text-start font-medium">{t.roles.fromCol}</th><th className="pe-3 text-start font-medium">{t.roles.toCol}</th>
              </tr></thead>
              <tbody>
                {(members.length ? members : [{ id: 'reza' as const, scope: role.scope, scopeLabel: { fa: t.roles.scopes[role.scope], en: t.roles.scopes[role.scope] }, from: '2025-04-04' }]).map((m) => (
                  <tr key={m.id} className="h-row border-t border-line">
                    <td className="ps-3"><span className="flex items-center gap-2"><Avatar name={l(PEOPLE[m.id].name)} seed={m.id} size={22} /><span className="flex flex-col leading-tight"><span>{l(PEOPLE[m.id].name)}</span><span className="text-xs text-fg-2">{l(PEOPLE[m.id].title)}</span></span></span></td>
                    <td><span className="flex items-center gap-1.5"><Badge tone="neutral" variant="outline">{t.roles.scopes[m.scope]}</Badge><span className="text-xs text-fg-2">{l(m.scopeLabel)}</span></span></td>
                    <td className="num text-fg-2">{fmt.date(m.from)}</td>
                    <td className="pe-3 text-fg-2">{'to' in m && m.to ? <span className="flex items-center gap-1.5"><span className="num">{fmt.date(m.to)}</span>{'delegation' in m && m.delegation && <Badge tone="purple">{t.roles.delegation}</Badge>}</span> : t.roles.noEnd}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TabsContent>

          <TabsContent value="sod" className={cn('outline-none', option === 'B' ? 'p-4' : 'p-4 md:p-5')}>
            <p className="mb-3 text-sm text-fg-2">{t.roles.sodHint}</p>
            <ul className="flex flex-col gap-2">
              {(Object.keys(t.roles.sodRules) as Array<keyof typeof t.roles.sodRules>).map((code) => {
                const hit = sod.find((s) => s.code === code);
                return (
                  <li key={code} className={cn('flex items-start gap-3 rounded-md border px-3 py-2.5', hit?.level === 'warn' ? 'border-warning/40 bg-warning-soft' : 'border-line')}>
                    {hit?.level === 'warn' ? <TriangleExclamationPoint className="mt-0.5 size-4 shrink-0 text-warning" /> : hit ? <Info className="mt-0.5 size-4 shrink-0 text-info" /> : <Check className="mt-0.5 size-4 shrink-0 text-fg-3" />}
                    <div className="min-w-0">
                      <p className="flex items-baseline gap-2 text-sm"><Code className="font-medium">{code}</Code><span>{t.roles.sodRules[code]}</span></p>
                      {hit && <p className="text-xs text-fg-2">{hit.why}</p>}
                    </div>
                  </li>
                );
              })}
            </ul>
          </TabsContent>

          <TabsContent value="authority" className={cn('outline-none', option === 'B' ? 'p-4' : 'p-4 md:p-5')}>
            <div className="mb-3 flex items-start gap-3">
              <p className="flex-1 text-sm text-fg-2">{t.roles.authorityHint}</p>
              <Button variant="secondary" size="sm"><ExternalLink className="size-3.5" />{t.roles.openWorkflow}</Button>
            </div>
            {authority.length === 0 ? <p className="rounded-md border border-dashed border-line-strong px-3 py-6 text-center text-sm text-fg-2">{t.roles.noAuthority}</p> : (
              <table className="w-full overflow-hidden rounded-md border border-line text-sm" style={{ fontSize: 'var(--fs-table)' }}>
                <thead><tr className="h-8 bg-surface-2 text-xs text-fg-2">
                  <th className="ps-3 text-start font-medium">{t.roles.docType}</th><th className="text-end font-medium">{t.roles.limit}</th>
                  <th className="ps-6 text-start font-medium">{t.roles.scope}</th><th className="pe-3 text-start font-medium">{t.roles.effective}</th>
                </tr></thead>
                <tbody>
                  {authority.map((a) => (
                    <tr key={a.doc.en} className="h-row border-t border-line">
                      <td className="ps-3 flex h-row items-center gap-2"><Lock className="size-3.5 text-fg-3" />{l(a.doc)}</td>
                      <td className="num text-end">{a.limit === null ? <span className="text-warning">{t.roles.noLimit}</span> : <>{fmt.num(a.limit)} <span className="text-2xs text-fg-2">{fmt.cur('IRR')}</span></>}</td>
                      <td className="ps-6 text-fg-2">{l(a.scope)}</td>
                      <td className="num pe-3 text-fg-2">{fmt.date(a.from)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </TabsContent>
        </div>
      </Tabs>
    </div>
  );
}

export function NewRoleButton() {
  const { t } = useT();
  return <Button variant="primary" size="sm"><Plus className="size-3.5" />{t.roles.newRole}</Button>;
}
