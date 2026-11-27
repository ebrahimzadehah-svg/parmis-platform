/* Company settings — roles and permissions (design review 2). Left: roles with member counts and template / custom
   badges. Main: permissions matrix (modules as collapsible groups, resources as rows, view/create/manage/approve
   columns, sensitive permissions shielded, unsaved changes highlighted with a save bar), members with scopes and
   individual exceptions, an effective-access checker that explains its answer (subscription → role → scope →
   exception, deny wins), and a template update proposal for a role the company edited. Synthetic data
   (src/data/roles.ts). */
import { Fragment, useMemo, useState, type ReactNode } from 'react';
import {
  ArrowLeft, ArrowRight, Ban, Check, ChevronDown, ChevronRight, CircleCheck, CircleX, Copy, GitCompare, Info, KeyRound, Lock, Plus, RotateCcw,
  Search, Shield, ShieldCheck, Sparkles, Trash2, UserPlus, Users, X, CircleDot,
} from 'lucide-react';
import { Button, Checkbox, cn, Dialog, DialogContent, Switch, Tabs, TabsList, TabsTrigger, Tooltip } from '@pax/ui';
import { Shell } from '../shell/shell';
import { Av, Pill } from '../ui/kit';
import { useFmt, useL } from '../lib/i18n';
import { COMPANY, PEOPLE, PROJECTS, person } from '../data/core';
import {
  ACTIONS, ALL_PERMS, ASSIGNMENTS, checkAccess, EXCEPTIONS, FINANCE_COMPANY_EDITS, isSensitive, perm, PERM_MODULES, permKey, ROLES, SCOPE_META, scopeLabel,
  TEMPLATE_GRANTS, TEMPLATE_UPDATE, UNITS, type Assignment, type Role, type Scope, type ScopeKind,
} from '../data/roles';

type Proposal = 'open' | 'accepted' | 'reverted' | 'dismissed';
const diff = (a: string[], b: string[]) => ({ added: a.filter((k) => !b.includes(k)), removed: b.filter((k) => !a.includes(k)) });

/* ---------------------------------------------------------------- screen */

export function RolesScreen() {
  const { t, L } = useL();
  const f = useFmt();
  const [roles, setRoles] = useState<Role[]>(() => ROLES.map((r) => ({ ...r, grants: [...r.grants] })));
  const [active, setActive] = useState('finance-manager');
  const [drafts, setDrafts] = useState<Record<string, string[]>>({});
  const [assign, setAssign] = useState<Assignment[]>(ASSIGNMENTS);
  const [tab, setTab] = useState('permissions');
  const [proposal, setProposal] = useState<Proposal>('open');
  const [dialog, setDialog] = useState<'save' | 'revert' | 'new' | 'assign' | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const say = (s: string) => { setToast(s); window.setTimeout(() => setToast((x) => (x === s ? null : x)), 4000); };

  const role = roles.find((r) => r.key === active)!;
  const draft = drafts[active] ?? role.grants;
  const changes = diff(draft, role.grants);
  const nChanges = changes.added.length + changes.removed.length;
  const members = (key: string) => assign.filter((a) => a.role === key);
  const memberCount = (r: Role) => new Set(members(r.key).map((a) => a.person)).size + r.extraMembers;
  const setDraft = (g: string[]) => setDrafts((d) => ({ ...d, [active]: g }));
  const discard = () => setDrafts((d) => { const n = { ...d }; delete n[active]; return n; });
  const save = () => {
    setRoles((rs) => rs.map((r) => (r.key === active ? { ...r, grants: draft, customized: r.kind === 'template' ? true : r.customized } : r)));
    discard();
    say(t('تغییرات نقش ذخیره و در گزارش فعالیت شرکت ثبت شد.', 'Role saved and recorded in the company audit log.', 'Rôle enregistré et consigné au journal.'));
  };
  const showProposal = role.key === TEMPLATE_UPDATE.role && proposal === 'open';

  return (
    <Shell full crumbs={[{ label: t('تنظیمات شرکت', 'Company settings', 'Paramètres') }, { label: t('نقش‌ها و دسترسی', 'Roles and access', 'Rôles et accès') }]}>
      <div className="flex min-h-0 flex-1">
        {/* role list */}
        <aside className="hidden w-72 shrink-0 flex-col border-e border-line bg-surface md:flex">
          <RoleList roles={roles} active={active} onPick={(k) => setActive(k)} count={memberCount} drafts={drafts} proposal={proposal} onNew={() => setDialog('new')} />
        </aside>

        <section className="flex min-w-0 flex-1 flex-col">
          {/* header */}
          <div className="border-b border-line bg-surface px-4 pt-3 md:px-6">
            <select value={active} onChange={(e) => setActive(e.target.value)} className="mb-3 h-9 w-full rounded-md border border-line-input bg-surface px-2 text-sm md:hidden" aria-label={t('نقش', 'Role', 'Rôle')}>
              {roles.map((r) => <option key={r.key} value={r.key}>{L(r.name)}</option>)}
            </select>
            <div className="flex flex-wrap items-start gap-3">
              <span className={cn('flex size-10 shrink-0 items-center justify-center rounded-lg', role.locked ? 'bg-surface-2 text-fg-2' : 'bg-accent-soft text-accent-text')}>{role.locked ? <Lock className="size-5" /> : <KeyRound className="size-5" />}</span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-[length:var(--h1)] font-semibold tracking-tight text-fg">{L(role.name)}</h1>
                  <RoleBadges r={role} />
                </div>
                <p className="mt-0.5 max-w-3xl text-sm text-fg-2">{L(role.desc)}</p>
                <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-fg-2">
                  <span className="ltr">{role.key}{role.templateVersion ? ` · v${role.templateVersion}` : ''}</span>
                  <span>{t('بیشترین محدوده', 'Widest scope', 'Portée max.')}: <b className="font-medium text-fg">{L(SCOPE_META[role.maxScope].label)}</b></span>
                  <span>{role.external ? t('قابل دادن به عضو بیرونی', 'Can be given to external members', 'Attribuable aux externes') : t('فقط اعضای داخلی', 'Internal members only', 'Membres internes uniquement')}</span>
                  <span className="num">{t(`${f.num(draft.length)} مجوز`, `${draft.length} permissions`, `${draft.length} autorisations`)} · {t(`${f.num(draft.filter(isSensitive).length)} حساس`, `${draft.filter(isSensitive).length} sensitive`, `${draft.filter(isSensitive).length} sensibles`)}</span>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <Button size="sm" variant="secondary" onClick={() => setDialog('new')}><Copy className="size-3.5" />{t('کپی به‌عنوان نقش تازه', 'Duplicate as custom', 'Dupliquer')}</Button>
              </div>
            </div>

            {showProposal && (
              <ProposalBanner role={role} onAccept={() => {
                setRoles((rs) => rs.map((r) => (r.key === role.key ? { ...r, grants: [...new Set([...r.grants, ...TEMPLATE_UPDATE.added])], templateVersion: TEMPLATE_UPDATE.to } : r)));
                setDrafts((d) => (d[role.key] ? { ...d, [role.key]: [...new Set([...d[role.key]!, ...TEMPLATE_UPDATE.added])] } : d));
                setProposal('accepted'); say(t('دو مجوز تازه افزوده شد؛ تغییرات خود شرکت ماند.', 'Two new permissions added; your company’s own edits were kept.', 'Deux autorisations ajoutées ; vos modifications sont conservées.'));
              }} onRevert={() => setDialog('revert')} onDismiss={() => setProposal('dismissed')} />
            )}

            <Tabs value={tab} onValueChange={setTab}>
              <TabsList className="mt-3 border-b-0">
                <TabsTrigger value="permissions" count={nChanges ? `${f.num(nChanges)}*` : undefined}>{t('مجوزها', 'Permissions', 'Autorisations')}</TabsTrigger>
                <TabsTrigger value="members" count={f.num(memberCount(role))}>{t('اعضا', 'Members', 'Membres')}</TabsTrigger>
                <TabsTrigger value="check"><Sparkles className="size-3.5" />{t('بررسی دسترسی', 'Check access', 'Vérifier un accès')}</TabsTrigger>
              </TabsList>
            </Tabs>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto thin-scroll">
            {tab === 'permissions' && (
              <Matrix role={role} draft={draft} setDraft={setDraft} saved={role.grants} />
            )}
            {tab === 'members' && <Members role={role} list={members(role.key)} onAdd={() => setDialog('assign')} onRemove={(id) => { setAssign((a) => a.filter((x) => x.id !== id)); say(t('انتساب برداشته شد.', 'Assignment removed.', 'Attribution retirée.')); }} />}
            {tab === 'check' && <Checker roles={roles} />}
          </div>

          {tab === 'permissions' && nChanges > 0 && (
            <div className="flex flex-wrap items-center gap-3 border-t border-warning/40 bg-warning-soft px-4 py-2.5 md:px-6">
              <CircleDot className="size-4 text-warning" />
              <span className="text-sm font-medium text-fg">{t(`${f.num(nChanges)} تغییر ذخیره‌نشده`, `${nChanges} unsaved change${nChanges > 1 ? 's' : ''}`, `${nChanges} modification(s) non enregistrée(s)`)}</span>
              <span className="text-xs text-fg-2">{changes.added.length > 0 && <span className="text-success">+{f.num(changes.added.length)} </span>}{changes.removed.length > 0 && <span className="text-danger">−{f.num(changes.removed.length)}</span>}</span>
              <div className="ms-auto flex gap-2">
                <Button size="sm" variant="ghost" onClick={discard}>{t('دور انداختن', 'Discard', 'Abandonner')}</Button>
                <Button size="sm" variant="primary" onClick={() => setDialog('save')}>{t('ذخیره', 'Save', 'Enregistrer')}</Button>
              </div>
            </div>
          )}
        </section>
      </div>

      {toast && <div role="status" className="fixed bottom-20 start-1/2 z-[65] flex -translate-x-1/2 items-center gap-2 rounded-lg bg-fg px-3 py-2 text-sm text-surface shadow-float rtl:translate-x-1/2"><Check className="size-4" />{toast}</div>}

      <SaveDialog open={dialog === 'save'} onClose={() => setDialog(null)} role={role} changes={changes} onSave={save} />
      <RevertDialog open={dialog === 'revert'} onClose={() => setDialog(null)} role={role} onConfirm={() => {
        setRoles((rs) => rs.map((r) => (r.key === role.key ? { ...r, grants: [...TEMPLATE_GRANTS[role.key]!], customized: false, templateVersion: TEMPLATE_UPDATE.to } : r)));
        discard(); setProposal('reverted'); say(t('نقش به قالب نسخه‌ی ۴ برگشت و از این پس خودکار به‌روز می‌شود.', 'Role restored to template v4; it will now update automatically.', 'Rôle rétabli au modèle v4 ; mises à jour automatiques.'));
      }} />
      <NewRoleDialog open={dialog === 'new'} onClose={() => setDialog(null)} roles={roles} from={active} onCreate={(name, from) => {
        const src = roles.find((r) => r.key === from)!;
        const key = `custom-${roles.length + 1}`;
        setRoles((rs) => [...rs, { key, name: { fa: name, en: name, fr: name }, desc: { fa: `کپی از «${src.name.fa}»`, en: `Copy of “${src.name.en}”`, fr: `Copie de « ${src.name.fr} »` }, kind: 'custom', maxScope: src.maxScope, external: src.external, grants: [...src.grants], extraMembers: 0 }]);
        setActive(key); setTab('permissions'); say(t('نقش تازه ساخته شد.', 'New role created.', 'Nouveau rôle créé.'));
      }} />
      <AssignDialog open={dialog === 'assign'} onClose={() => setDialog(null)} role={role} onAdd={(p, scope, until) => {
        setAssign((a) => [...a, { id: `n${a.length + 1}`, person: p, role: role.key, scope, since: '2026-11-27', until: until || undefined }]);
        say(t('عضو با محدوده‌ی انتخاب‌شده افزوده شد.', 'Member added with the chosen scope.', 'Membre ajouté avec la portée choisie.'));
      }} />
    </Shell>
  );
}

/* ---------------------------------------------------------------- left list */

function RoleBadges({ r }: { r: Role }) {
  const { t } = useL();
  return (
    <span className="inline-flex flex-wrap items-center gap-1">
      {r.locked && <Pill tone="neutral"><Lock className="size-3" />{t('قفل', 'Locked', 'Verrouillé')}</Pill>}
      {r.kind === 'template' ? <Pill tone="info">{t('قالب PAX', 'Template', 'Modèle')}</Pill> : <Pill tone="purple">{t('سفارشی', 'Custom', 'Personnalisé')}</Pill>}
      {r.customized && <Tooltip content={t('شرکت این نقش را تغییر داده؛ به‌روزرسانی‌های قالب به‌صورت پیشنهاد می‌آید.', 'Your company edited this role; template updates arrive as proposals.', 'Modifié par votre entreprise ; les mises à jour arrivent en propositions.')}><span><Pill tone="warning">{t('ویرایش‌شده', 'Edited', 'Modifié')}</Pill></span></Tooltip>}
    </span>
  );
}

function RoleList({ roles, active, onPick, count, drafts, proposal, onNew }: { roles: Role[]; active: string; onPick: (k: string) => void; count: (r: Role) => number; drafts: Record<string, string[]>; proposal: Proposal; onNew: () => void }) {
  const { t, L } = useL();
  const f = useFmt();
  const [q, setQ] = useState('');
  const groups: { label: string; items: Role[] }[] = [
    { label: t('قالب‌های PAX', 'PAX templates', 'Modèles PAX'), items: roles.filter((r) => r.kind === 'template') },
    { label: t('ساخته‌ی شرکت شما', 'Made by your company', 'Créés par votre entreprise'), items: roles.filter((r) => r.kind === 'custom') },
  ];
  const ql = q.trim().toLowerCase();
  return (
    <>
      <div className="border-b border-line p-3">
        <div className="mb-2 flex items-center justify-between"><h2 className="text-sm font-semibold text-fg">{t('نقش‌ها', 'Roles', 'Rôles')}</h2><span className="num text-xs text-fg-2">{f.num(roles.length)}</span></div>
        <label className="relative flex items-center"><Search className="pointer-events-none absolute start-2 size-3.5 text-fg-2" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('جست‌وجوی نقش', 'Find a role', 'Chercher un rôle')} className="h-8 w-full rounded-md border border-line-input bg-surface ps-7 pe-2 text-sm outline-none focus-visible:border-focus" />
        </label>
      </div>
      <nav className="min-h-0 flex-1 overflow-y-auto p-2 thin-scroll" aria-label={t('نقش‌ها', 'Roles', 'Rôles')}>
        {groups.map((g) => {
          const items = g.items.filter((r) => !ql || L(r.name).toLowerCase().includes(ql) || r.key.includes(ql));
          if (!items.length) return null;
          return (
            <div key={g.label} className="mb-3">
              <div className="px-2 pb-1 text-[11px] font-medium uppercase tracking-wide text-fg-3">{g.label}</div>
              {items.map((r) => {
                const on = r.key === active;
                const dirty = drafts[r.key] && diff(drafts[r.key]!, r.grants).added.length + diff(drafts[r.key]!, r.grants).removed.length > 0;
                return (
                  <button key={r.key} type="button" onClick={() => onPick(r.key)} aria-current={on ? 'true' : undefined}
                    className={cn('flex w-full items-start gap-2 rounded-md px-2 py-2 text-start', on ? 'bg-accent-soft' : 'hover:bg-surface-2')}>
                    <span className={cn('mt-0.5 flex size-6 shrink-0 items-center justify-center rounded', on ? 'bg-surface text-accent-text' : 'bg-surface-2 text-fg-2')}>{r.locked ? <Lock className="size-3.5" /> : <KeyRound className="size-3.5" />}</span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-1.5">
                        <span className={cn('truncate text-sm', on ? 'font-semibold text-fg' : 'font-medium text-fg')}>{L(r.name)}</span>
                        {dirty && <Tooltip content={t('تغییر ذخیره‌نشده', 'Unsaved changes', 'Non enregistré')}><span className="size-1.5 shrink-0 rounded-full bg-warning" aria-label={t('تغییر ذخیره‌نشده', 'Unsaved changes', 'Non enregistré')} /></Tooltip>}
                        {r.key === TEMPLATE_UPDATE.role && proposal === 'open' && <Tooltip content={t('پیشنهاد به‌روزرسانی قالب', 'Template update proposal', 'Proposition de mise à jour')}><Sparkles className="size-3 shrink-0 text-info" aria-label={t('پیشنهاد به‌روزرسانی', 'Update proposal', 'Proposition')} /></Tooltip>}
                      </span>
                      <span className="mt-0.5 flex items-center gap-1.5 text-[11px] text-fg-2">
                        <Users className="size-3" /><span className="num">{f.num(count(r))}</span>
                        <span className="text-fg-3">·</span>
                        <span>{r.kind === 'template' ? (r.customized ? t('قالب، ویرایش‌شده', 'Template, edited', 'Modèle, modifié') : t('قالب', 'Template', 'Modèle')) : t('سفارشی', 'Custom', 'Personnalisé')}</span>
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          );
        })}
      </nav>
      <div className="border-t border-line p-3">
        <Button size="sm" variant="secondary" className="w-full" onClick={onNew}><Plus className="size-3.5" />{t('نقش سفارشی تازه', 'New custom role', 'Nouveau rôle')}</Button>
        <p className="mt-2 text-[11px] leading-4 text-fg-3">{t('نقش = مجموعه‌ای از مجوزها. «کجا» را هنگام دادن نقش به هر نفر انتخاب می‌کنید.', 'A role is a set of permissions. You choose “where” when you give the role to a person.', 'Un rôle = un ensemble d’autorisations. Le « où » se choisit à l’attribution.')}</p>
      </div>
    </>
  );
}

/* ---------------------------------------------------------------- template update proposal */

function ProposalBanner({ role, onAccept, onRevert, onDismiss }: { role: Role; onAccept: () => void; onRevert: () => void; onDismiss: () => void }) {
  const { t, L } = useL();
  const f = useFmt();
  const [open, setOpen] = useState(false);
  return (
    <div className="mt-3 rounded-[var(--radius-card)] border border-info/40 bg-info-soft">
      <div className="flex flex-wrap items-center gap-3 px-3 py-2.5">
        <Sparkles className="size-4 shrink-0 text-info" />
        <div className="min-w-0 flex-1 text-sm">
          <b className="font-semibold text-fg">{t(`قالب «${L(role.name)}» به نسخه‌ی ${f.num(TEMPLATE_UPDATE.to)} رسید: ${f.num(TEMPLATE_UPDATE.added.length)} مجوز تازه`, `“${L(role.name)}” template v${TEMPLATE_UPDATE.to} is out: +${TEMPLATE_UPDATE.added.length} new permissions`, `Modèle « ${L(role.name)} » v${TEMPLATE_UPDATE.to} : +${TEMPLATE_UPDATE.added.length} autorisations`)}</b>
          <span className="block text-xs text-fg-2">{t('چون شرکت شما این نقش را تغییر داده، چیزی خودکار عوض نشد. شما تصمیم می‌گیرید.', 'Because your company edited this role, nothing changed automatically. You decide.', 'Comme votre entreprise a modifié ce rôle, rien n’a changé automatiquement. À vous de décider.')}</span>
        </div>
        <Button size="sm" variant="ghost" onClick={() => setOpen((v) => !v)} aria-expanded={open}><GitCompare className="size-3.5" />{open ? t('پنهان کردن تفاوت‌ها', 'Hide differences', 'Masquer') : t('دیدن تفاوت‌ها', 'Review differences', 'Voir les différences')}</Button>
        <Button size="sm" variant="secondary" onClick={onRevert}><RotateCcw className="size-3.5" />{t('برگشت به قالب', 'Back to template', 'Revenir au modèle')}</Button>
        <Button size="sm" variant="primary" onClick={onAccept}><Check className="size-3.5" />{t('پذیرفتن مجوزهای تازه', 'Accept new permissions', 'Accepter les nouvelles')}</Button>
        <button type="button" onClick={onDismiss} aria-label={t('بعداً', 'Later', 'Plus tard')} className="rounded p-1 text-fg-2 hover:bg-surface"><X className="size-3.5" /></button>
      </div>
      {open && (
        <div className="grid gap-3 border-t border-info/30 bg-surface px-3 py-3 text-sm md:grid-cols-2">
          <div>
            <div className="mb-1.5 text-xs font-medium text-fg-2">{t(`تازه در نسخه‌ی ${f.num(TEMPLATE_UPDATE.to)}`, `New in v${TEMPLATE_UPDATE.to}`, `Nouveau en v${TEMPLATE_UPDATE.to}`)}</div>
            <ul className="flex flex-col gap-1">{TEMPLATE_UPDATE.added.map((k) => <PermLine key={k} k={k} sign="+" />)}</ul>
            <p className="mt-2 text-xs text-fg-2">{L(TEMPLATE_UPDATE.why)}</p>
          </div>
          <div>
            <div className="mb-1.5 text-xs font-medium text-fg-2">{t('تغییرهای خود شرکت (با «برگشت به قالب» از بین می‌رود)', 'Your company’s edits (lost with “back to template”)', 'Vos modifications (perdues avec « revenir au modèle »)')}</div>
            <ul className="flex flex-col gap-1">
              {FINANCE_COMPANY_EDITS.added.map((k) => <PermLine key={k} k={k} sign="+" mine />)}
              {FINANCE_COMPANY_EDITS.removed.map((k) => <PermLine key={k} k={k} sign="−" mine />)}
            </ul>
          </div>
        </div>
      )}
    </div>
  );
}

function PermLine({ k, sign, mine }: { k: string; sign: '+' | '−'; mine?: boolean }) {
  const { t, L } = useL();
  const p = perm(k);
  return (
    <li className="flex items-center gap-2 text-sm">
      <span className={cn('flex size-5 shrink-0 items-center justify-center rounded text-xs font-bold', sign === '+' ? 'bg-success-soft text-success' : 'bg-danger-soft text-danger')} aria-label={sign === '+' ? t('افزوده', 'added', 'ajouté') : t('برداشته', 'removed', 'retiré')}>{sign}</span>
      <span className="min-w-0 flex-1 truncate text-fg">{L(ACTIONS.find((a) => a.key === p.action)!.label)} · {L(p.resource.name)} <span className="text-fg-2">({L(p.module.name)})</span></span>
      {isSensitive(k) && <Shield className="size-3.5 shrink-0 text-warning" aria-label={t('حساس', 'sensitive', 'sensible')} />}
      {mine && <Pill tone="purple">{t('شرکت شما', 'Yours', 'Vous')}</Pill>}
      <code className="ltr hidden text-[11px] text-fg-3 lg:inline">{k}</code>
    </li>
  );
}

/* ---------------------------------------------------------------- permissions matrix */

function Matrix({ role, draft, setDraft, saved }: { role: Role; draft: string[]; setDraft: (g: string[]) => void; saved: string[] }) {
  const { t, L } = useL();
  const f = useFmt();
  const [closed, setClosed] = useState<string[]>(['equipment']);
  const [q, setQ] = useState('');
  const [onlyGranted, setOnlyGranted] = useState(false);
  const [codes, setCodes] = useState(false);
  const locked = !!role.locked;
  const template = TEMPLATE_GRANTS[role.key];
  const has = (k: string) => draft.includes(k);
  const toggle = (k: string, on: boolean) => setDraft(on ? [...draft, k] : draft.filter((x) => x !== k));
  const ql = q.trim().toLowerCase();

  return (
    <div className="px-4 py-4 md:px-6">
      {locked && (
        <div className="mb-3 flex items-start gap-2 rounded-md border border-line bg-surface-2 px-3 py-2 text-sm text-fg-2">
          <Lock className="mt-0.5 size-4 shrink-0" />{t('این نقش قفل است تا شرکت هرگز بدون مدیر نماند. مجوزهایش را فقط PAX با قالب تازه تغییر می‌دهد.', 'This role is locked so the company is never left without an administrator. Only a new PAX template changes it.', 'Ce rôle est verrouillé pour que l’entreprise ne reste jamais sans administrateur.')}
        </div>
      )}
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <label className="relative flex w-full items-center sm:w-64"><Search className="pointer-events-none absolute start-2.5 size-3.5 text-fg-2" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('یافتن مجوز، مثلاً «پرداخت»', 'Find a permission, e.g. “payment”', 'Chercher, ex. « paiement »')} className="h-8 w-full rounded-md border border-line-input bg-surface ps-8 pe-2 text-sm outline-none focus-visible:border-focus" />
        </label>
        <label className="flex items-center gap-2 text-xs text-fg-2"><Switch checked={onlyGranted} onCheckedChange={setOnlyGranted} />{t('فقط داده‌شده‌ها', 'Only granted', 'Seulement accordées')}</label>
        <label className="flex items-center gap-2 text-xs text-fg-2"><Switch checked={codes} onCheckedChange={setCodes} />{t('نمایش کد فنی', 'Show technical keys', 'Afficher les clés')}</label>
        <div className="ms-auto flex gap-1">
          <Button size="xs" variant="ghost" onClick={() => setClosed([])}>{t('باز کردن همه', 'Expand all', 'Tout déplier')}</Button>
          <Button size="xs" variant="ghost" onClick={() => setClosed(PERM_MODULES.map((m) => m.key))}>{t('بستن همه', 'Collapse all', 'Tout replier')}</Button>
        </div>
      </div>

      <div className="overflow-x-auto rounded-[var(--radius-card)] border border-line bg-surface">
        <table className="w-full min-w-[640px] border-separate border-spacing-0 text-sm">
          <thead className="sticky top-0 z-10 bg-surface-2">
            <tr className="text-xs text-fg-2">
              <th scope="col" className="h-10 border-b border-line px-4 text-start font-medium">{t('بخش', 'What', 'Quoi')}</th>
              {ACTIONS.map((a) => (
                <th key={a.key} scope="col" className="w-28 border-b border-line px-2 text-center font-medium">
                  <Tooltip content={L(a.hint)}><span className="inline-flex cursor-help items-center gap-1 underline decoration-dotted decoration-fg-3 underline-offset-4">{L(a.label)}</span></Tooltip>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {PERM_MODULES.map((m) => {
              const res = m.resources.filter((r) => (!ql || L(r.name).toLowerCase().includes(ql) || L(r.hint).toLowerCase().includes(ql) || r.key.includes(ql) || L(m.name).toLowerCase().includes(ql)) && (!onlyGranted || r.actions.some((a) => has(permKey(m.key, r.key, a)))));
              if (!res.length) return null;
              const keys = m.resources.flatMap((r) => r.actions.map((a) => permKey(m.key, r.key, a)));
              const n = keys.filter(has).length;
              const isOpen = !closed.includes(m.key) || !!ql;
              const groupState = n === 0 ? false : n === keys.length ? true : 'indeterminate';
              return (
                <Fragment key={m.key}>
                  <tr className="bg-surface-2/50">
                    <th scope="rowgroup" colSpan={5} className="border-b border-line px-2 py-0 text-start">
                      <div className="flex h-10 items-center gap-2">
                        <button type="button" onClick={() => setClosed((c) => (c.includes(m.key) ? c.filter((x) => x !== m.key) : [...c, m.key]))} aria-expanded={isOpen} className="flex min-w-0 flex-1 items-center gap-2 rounded px-1 py-1 text-start hover:bg-surface-2">
                          {isOpen ? <ChevronDown className="size-4 shrink-0 text-fg-2" /> : <ChevronRight className="size-4 shrink-0 text-fg-2 rtl:-scale-x-100" />}
                          <span className="truncate text-sm font-semibold text-fg">{L(m.name)}</span>
                          <span className="num text-xs font-normal text-fg-2">{f.num(n)} / {f.num(keys.length)}</span>
                          {!m.entitled && <Pill tone="neutral"><Ban className="size-3" />{t('در اشتراک شما نیست؛ بی‌اثر', 'Not in your subscription — no effect', 'Hors abonnement — sans effet')}</Pill>}
                        </button>
                        {!locked && (
                          <Tooltip content={t('همه‌ی این بخش', 'Whole section', 'Toute la section')}>
                            <span className="me-2 inline-flex"><Checkbox checked={groupState} aria-label={`${t('همه‌ی', 'All of', 'Tout')} ${L(m.name)}`} onCheckedChange={(c) => setDraft(c === true ? [...new Set([...draft, ...keys])] : draft.filter((k) => !keys.includes(k)))} /></span>
                          </Tooltip>
                        )}
                      </div>
                    </th>
                  </tr>
                  {isOpen && res.map((r) => (
                    <tr key={r.key} className={cn('hover:bg-surface-2/60', !m.entitled && 'opacity-60')}>
                      <th scope="row" className="h-[var(--row-h)] border-b border-line ps-10 pe-4 text-start font-normal">
                        <span className="block text-sm text-fg">{L(r.name)}</span>
                        <span className="block text-[11px] text-fg-2">{codes ? <code className="ltr">{m.key}.{r.key}</code> : L(r.hint)}</span>
                      </th>
                      {ACTIONS.map((a) => {
                        if (!r.actions.includes(a.key)) return <td key={a.key} className="border-b border-line text-center text-fg-3" aria-label={t('کاربرد ندارد', 'Not applicable', 'Non applicable')}>—</td>;
                        const k = permKey(m.key, r.key, a.key);
                        const on = has(k);
                        const changed = on !== saved.includes(k);
                        const sens = r.sensitive?.includes(a.key);
                        const offTemplate = template && role.customized && on !== template.includes(k);
                        return (
                          <td key={a.key} className={cn('border-b border-line px-2 text-center', changed && 'bg-warning-soft')}>
                            <span className="relative inline-flex items-center gap-1">
                              <Checkbox checked={on} disabled={locked} onCheckedChange={(c) => toggle(k, c === true)} aria-label={`${L(a.label)} · ${L(r.name)}${sens ? ` (${t('حساس', 'sensitive', 'sensible')})` : ''}`} />
                              {sens && <Tooltip content={t('حساس: داده‌ی محرمانه یا کار برگشت‌ناپذیر. دادنش در گزارش فعالیت ثبت می‌شود.', 'Sensitive: confidential data or an irreversible action. Granting it is logged.', 'Sensible : données confidentielles ou action irréversible. Journalisé.')}><Shield className="size-3.5 text-warning" aria-hidden /></Tooltip>}
                              {offTemplate && !changed && <Tooltip content={t('با قالب PAX فرق دارد (تغییر شرکت شما)', 'Differs from the PAX template (your company’s edit)', 'Diffère du modèle PAX (votre modification)')}><span className="absolute -end-2 -top-1 size-1.5 rounded-full bg-purple" aria-hidden /></Tooltip>}
                              {changed && <span className="sr-only">{t('تغییر ذخیره‌نشده', 'unsaved change', 'non enregistré')}</span>}
                            </span>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-fg-2">
        <span className="inline-flex items-center gap-1.5"><span className="size-3 rounded-sm bg-warning-soft ring-1 ring-warning/40" aria-hidden />{t('تغییر ذخیره‌نشده', 'Unsaved change', 'Non enregistré')}</span>
        <span className="inline-flex items-center gap-1.5"><Shield className="size-3.5 text-warning" />{t('مجوز حساس', 'Sensitive permission', 'Autorisation sensible')}</span>
        {role.customized && <span className="inline-flex items-center gap-1.5"><span className="size-1.5 rounded-full bg-purple" aria-hidden />{t('متفاوت با قالب', 'Differs from template', 'Diffère du modèle')}</span>}
        <span className="inline-flex items-center gap-1.5"><span className="text-fg-3">—</span>{t('برای این بخش کاربرد ندارد', 'Not applicable here', 'Non applicable')}</span>
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------- members */

function ScopeChip({ s }: { s: Scope }) {
  const { L } = useL();
  const isCode = s.kind === 'project';
  return (
    <Tooltip content={L(SCOPE_META[s.kind].hint)}>
      <span className="inline-flex items-center gap-1.5 text-xs">
        <Pill tone={s.kind === 'company' ? 'accent' : s.kind === 'own' ? 'neutral' : 'info'}>{L(SCOPE_META[s.kind].label)}</Pill>
        {s.target !== undefined && <span className={cn('text-fg', isCode && 'ltr')}>{scopeLabel(s, L)}</span>}
      </span>
    </Tooltip>
  );
}

function Members({ role, list, onAdd, onRemove }: { role: Role; list: Assignment[]; onAdd: () => void; onRemove: (id: string) => void }) {
  const { t, L } = useL();
  const f = useFmt();
  const people = new Set(list.map((a) => a.person));
  const ex = EXCEPTIONS.filter((x) => people.has(x.person));
  return (
    <div className="grid gap-4 px-4 py-4 md:px-6 xl:grid-cols-[1fr_380px]">
      <section className="rounded-[var(--radius-card)] border border-line bg-surface">
        <header className="flex items-center justify-between gap-2 border-b border-line px-4 py-2.5">
          <div><h2 className="text-sm font-semibold text-fg">{t('چه کسانی این نقش را دارند و کجا', 'Who holds this role, and where', 'Qui a ce rôle, et où')}</h2>
            <p className="text-xs text-fg-2">{t('یک نفر می‌تواند یک نقش را در چند محدوده داشته باشد.', 'A person can hold the same role in several scopes.', 'Une personne peut avoir le même rôle sur plusieurs portées.')}</p></div>
          <Button size="sm" variant="primary" onClick={onAdd} disabled={role.locked && list.length > 3}><UserPlus className="size-3.5" />{t('دادن نقش', 'Assign', 'Attribuer')}</Button>
        </header>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[560px] text-sm">
            <thead><tr className="border-b border-line text-xs text-fg-2">
              <th scope="col" className="px-4 py-2 text-start font-medium">{t('نفر', 'Person', 'Personne')}</th>
              <th scope="col" className="px-[var(--cell-px)] py-2 text-start font-medium">{t('محدوده', 'Scope', 'Portée')}</th>
              <th scope="col" className="px-[var(--cell-px)] py-2 text-start font-medium">{t('از', 'Since', 'Depuis')}</th>
              <th scope="col" className="px-[var(--cell-px)] py-2 text-start font-medium">{t('تا', 'Until', 'Jusqu’au')}</th>
              <th scope="col" className="w-10 px-2 py-2"><span className="sr-only">{t('کارها', 'Actions', 'Actions')}</span></th>
            </tr></thead>
            <tbody className="divide-y divide-line">
              {list.map((a) => {
                const p = person(a.person);
                return (
                  <tr key={a.id} className="group h-[var(--row-h)] hover:bg-surface-2">
                    <td className="px-4 py-1.5"><span className="flex items-center gap-2"><Av id={p.id} size={26} /><span className="leading-tight"><span className="block font-medium text-fg">{p.name}</span><span className="block text-[11px] text-fg-2">{L(p.role)}</span></span></span></td>
                    <td className="px-[var(--cell-px)] py-1.5"><ScopeChip s={a.scope} /></td>
                    <td className="num px-[var(--cell-px)] py-1.5 text-xs text-fg-2">{f.date(a.since)}</td>
                    <td className="num px-[var(--cell-px)] py-1.5 text-xs text-fg-2">{a.until ? f.date(a.until) : t('بی‌پایان', 'No end', 'Sans fin')}</td>
                    <td className="px-2 py-1.5">
                      {!(role.locked && list.length <= 1) && (
                        <Tooltip content={t('برداشتن نقش از این نفر', 'Remove from this person', 'Retirer à cette personne')}>
                          <Button size="icon-xs" variant="ghost" aria-label={t('برداشتن', 'Remove', 'Retirer')} className="opacity-100 md:opacity-0 md:group-hover:opacity-100 md:focus-visible:opacity-100" onClick={() => onRemove(a.id)}><Trash2 className="size-3.5" /></Button>
                        </Tooltip>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {role.extraMembers > 0 && <p className="border-t border-line px-4 py-2 text-xs text-fg-2">{t(`و ${f.num(role.extraMembers)} نفر دیگر`, `and ${role.extraMembers} more people`, `et ${role.extraMembers} autres personnes`)}</p>}
        {role.locked && <p className="flex items-center gap-1.5 border-t border-line px-4 py-2 text-xs text-fg-2"><ShieldCheck className="size-3.5 text-success" />{t('دست‌کم یک عضو فعال با ورود دومرحله‌ای همیشه می‌ماند.', 'At least one active member with two-step sign-in always remains.', 'Au moins un membre actif avec double authentification reste toujours.')}</p>}
      </section>

      <section className="rounded-[var(--radius-card)] border border-line bg-surface">
        <header className="border-b border-line px-4 py-2.5">
          <h2 className="text-sm font-semibold text-fg">{t('استثناهای فردی', 'Individual exceptions', 'Exceptions individuelles')}</h2>
          <p className="text-xs text-fg-2">{t('برای یک نفر، بیرون از نقش: «اجازه» چیزی اضافه می‌کند، «منع» چیزی را می‌گیرد. منع همیشه برنده است.', 'For one person, outside their roles: “allow” adds, “deny” takes away. Deny always wins.', 'Pour une personne : « autoriser » ajoute, « refuser » retire. Le refus l’emporte toujours.')}</p>
        </header>
        <ul className="divide-y divide-line">
          {ex.map((x) => {
            const p = perm(x.permission);
            return (
              <li key={x.id} className="flex gap-2.5 px-4 py-3">
                <Av id={x.person} size={24} />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-sm font-medium text-fg">{person(x.person).name}</span>
                    {x.effect === 'allow' ? <Pill tone="success"><Check className="size-3" />{t('اجازه', 'Allow', 'Autoriser')}</Pill> : <Pill tone="danger"><Ban className="size-3" />{t('منع', 'Deny', 'Refuser')}</Pill>}
                  </div>
                  <p className="mt-0.5 text-sm text-fg">{L(ACTIONS.find((a) => a.key === p.action)!.label)} · {L(p.resource.name)} {isSensitive(x.permission) && <Shield className="inline size-3.5 text-warning" aria-label={t('حساس', 'sensitive', 'sensible')} />}</p>
                  <div className="mt-1 flex flex-wrap items-center gap-2"><ScopeChip s={x.scope} />{x.until && <span className="num text-[11px] text-fg-2">{t('تا', 'until', 'jusqu’au')} {f.date(x.until)}</span>}</div>
                  <p className="mt-1 text-xs italic text-fg-2">“{L(x.reason)}”</p>
                </div>
              </li>
            );
          })}
          {ex.length === 0 && <li className="px-4 py-6 text-center text-sm text-fg-2">{t('هیچ‌کدام از اعضای این نقش استثنا ندارد.', 'No member of this role has an exception.', 'Aucun membre de ce rôle n’a d’exception.')}</li>}
        </ul>
      </section>
    </div>
  );
}

/* ---------------------------------------------------------------- effective access checker */

function Checker({ roles }: { roles: Role[] }) {
  const { t, L } = useL();
  const [who, setWho] = useState('u9');
  const [what, setWhat] = useState(permKey('finance', 'payment', 'approve'));
  const [where, setWhere] = useState('p2');
  const res = useMemo(() => checkAccess(who, what, where, roles), [who, what, where, roles]);
  const p = perm(what);
  const pr = PROJECTS.find((x) => x.id === where)!;
  const examples: { l: string; w: string; k: string; p: string }[] = [
    { l: t('ژولی، تأیید پرداخت، PL-1180', 'Julie · approve payment · PL-1180', 'Julie · approuver paiement · PL-1180'), w: 'u9', k: permKey('finance', 'payment', 'approve'), p: 'p2' },
    { l: t('نگار، تعیین مبنا، RF-2041', 'Negar · set baseline · RF-2041', 'Negar · référence · RF-2041'), w: 'u1', k: permKey('project-controls', 'baseline', 'manage'), p: 'p1' },
    { l: t('کلر، تعیین مبنا، PL-1180', 'Claire · set baseline · PL-1180', 'Claire · référence · PL-1180'), w: 'u3', k: permKey('project-controls', 'baseline', 'manage'), p: 'p2' },
    { l: t('پل، تأیید سفارش خرید، PC-0907', 'Paul · approve PO · PC-0907', 'Paul · approuver BC · PC-0907'), w: 'u6', k: permKey('procurement', 'purchase-order', 'approve'), p: 'p3' },
    { l: t('آرش، دستور کار، PW-3302', 'Arash · work order · PW-3302', 'Arash · ordre de travail · PW-3302'), w: 'u4', k: permKey('equipment', 'work-order', 'create'), p: 'p4' },
  ];
  const sel = 'h-9 min-w-0 rounded-md border border-line-input bg-surface px-2 text-sm text-fg outline-none focus-visible:border-focus';
  const A = res.answer;
  return (
    <div className="grid gap-4 px-4 py-4 md:px-6 xl:grid-cols-[1fr_340px]">
      <div className="flex flex-col gap-4">
        <section className="rounded-[var(--radius-card)] border border-line bg-surface p-4">
          <h2 className="mb-1 text-sm font-semibold text-fg">{t('آیا این نفر می‌تواند…؟', 'Can this person…?', 'Cette personne peut-elle… ?')}</h2>
          <p className="mb-3 text-xs text-fg-2">{t('پاسخ همان محاسبه‌ای است که سرور برای هر درخواست انجام می‌دهد، با دلیل قدم‌به‌قدم.', 'The answer follows the same calculation the server makes on every request, with the reason step by step.', 'Même calcul que le serveur à chaque requête, avec le raisonnement pas à pas.')}</p>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="text-fg-2">{t('آیا', 'Can', 'Est-ce que')}</span>
            <select className={sel} value={who} onChange={(e) => setWho(e.target.value)} aria-label={t('نفر', 'Person', 'Personne')}>{PEOPLE.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
            <select className={cn(sel, 'max-w-full flex-1 sm:flex-none')} value={what} onChange={(e) => setWhat(e.target.value)} aria-label={t('کار', 'Permission', 'Autorisation')}>
              {PERM_MODULES.map((m) => (
                <optgroup key={m.key} label={L(m.name)}>
                  {ALL_PERMS.filter((x) => x.module.key === m.key).map((x) => <option key={x.key} value={x.key}>{L(ACTIONS.find((a) => a.key === x.action)!.label)} · {L(x.resource.name)}{isSensitive(x.key) ? ' ⚠' : ''}</option>)}
                </optgroup>
              ))}
            </select>
            <span className="text-fg-2">{t('در', 'on', 'sur')}</span>
            <select className={sel} value={where} onChange={(e) => setWhere(e.target.value)} aria-label={t('پروژه', 'Project', 'Projet')}>{PROJECTS.map((x) => <option key={x.id} value={x.id}>{x.code} · {L(x.name)}</option>)}</select>
            <span className="text-fg-2">{t('؟', '?', ' ?')}</span>
          </div>
          <div className="mt-3 flex flex-wrap gap-1.5">
            <span className="text-[11px] text-fg-3">{t('نمونه‌ها:', 'Try:', 'Exemples :')}</span>
            {examples.map((e) => <button key={e.l} type="button" onClick={() => { setWho(e.w); setWhat(e.k); setWhere(e.p); }} className="h-6 rounded-full border border-line px-2 text-[11px] text-fg-2 hover:border-line-strong hover:text-fg">{e.l}</button>)}
          </div>
        </section>

        <section className={cn('rounded-[var(--radius-card)] border p-4', A === 'yes' ? 'border-success/40 bg-success-soft' : A === 'partial' ? 'border-warning/40 bg-warning-soft' : 'border-danger/40 bg-danger-soft')} aria-live="polite">
          <div className="flex items-start gap-3">
            {A === 'yes' ? <CircleCheck className="size-7 shrink-0 text-success" /> : A === 'partial' ? <CircleDot className="size-7 shrink-0 text-warning" /> : <CircleX className="size-7 shrink-0 text-danger" />}
            <div className="min-w-0">
              <p className="text-lg font-semibold text-fg">{A === 'yes' ? t('بله، می‌تواند', 'Yes, they can', 'Oui') : A === 'partial' ? t('فقط برای موارد خودش', 'Only for their own records', 'Seulement pour ses propres éléments') : t('نه، نمی‌تواند', 'No, they cannot', 'Non')}</p>
              <p className="text-sm text-fg-2">{person(who).name} · {L(ACTIONS.find((a) => a.key === p.action)!.label)} {L(p.resource.name)} · <span className="ltr">{pr.code}</span></p>
              {isSensitive(what) && <p className="mt-1 inline-flex items-center gap-1 text-xs text-warning"><Shield className="size-3.5" />{t('مجوز حساس', 'Sensitive permission', 'Autorisation sensible')}</p>}
            </div>
          </div>
        </section>

        <section className="rounded-[var(--radius-card)] border border-line bg-surface p-4">
          <h3 className="mb-3 text-sm font-semibold text-fg">{t('چرا؟ مسیر تصمیم', 'Why? The decision path', 'Pourquoi ? Le cheminement')}</h3>
          <ol className="flex flex-col gap-0">
            {res.steps.map((s, i) => {
              const ok = s.ok;
              const Icon = ok === true ? Check : ok === 'partial' ? CircleDot : X;
              const stepName = s.kind === 'subscription' ? t('۱. اشتراک', '1. Subscription', '1. Abonnement') : s.kind === 'role' ? t('۲. نقش و محدوده', '2. Role and scope', '2. Rôle et portée') : t('۳. استثنای فردی', '3. Individual exception', '3. Exception individuelle');
              return (
                <li key={i} className="relative flex gap-3 pb-4 last:pb-0">
                  {i < res.steps.length - 1 && <span className="absolute start-[11px] top-6 bottom-0 w-px bg-line" aria-hidden />}
                  <span className={cn('z-[1] flex size-6 shrink-0 items-center justify-center rounded-full', ok === true ? 'bg-success text-white' : ok === 'partial' ? 'bg-warning text-white' : 'bg-danger text-white')}><Icon className="size-3.5" /></span>
                  <div className="min-w-0 flex-1">
                    <div className="text-[11px] font-medium uppercase tracking-wide text-fg-3">{stepName}</div>
                    <div className="flex flex-wrap items-center gap-2 text-sm"><span className="font-medium text-fg">{L(s.label)}</span>{s.scope && <><ArrowRight className="size-3 text-fg-3 rtl:hidden" /><ArrowLeft className="hidden size-3 text-fg-3 rtl:inline" /><ScopeChip s={s.scope} /></>}</div>
                    {s.detail && <p className={cn('text-xs', s.kind === 'exception' ? 'italic text-fg-2' : 'text-fg-2')}>{s.kind === 'exception' ? `“${L(s.detail)}”` : L(s.detail)}</p>}
                  </div>
                </li>
              );
            })}
          </ol>
          {res.steps.some((s) => s.kind === 'exception' && s.ok === false) && <p className="mt-3 flex items-center gap-1.5 rounded-md bg-danger-soft px-2.5 py-1.5 text-xs text-danger"><Ban className="size-3.5" />{t('منع فردی بر همه‌ی نقش‌ها و اجازه‌ها مقدم است.', 'An individual deny overrides every role and allow.', 'Un refus individuel l’emporte sur tout.')}</p>}
          {A === 'no' && res.wouldGrant.length > 0 && p.module.entitled && (
            <p className="mt-3 text-xs text-fg-2">{t('نقش‌هایی که این مجوز را دارند: ', 'Roles that include this permission: ', 'Rôles qui l’incluent : ')}{res.wouldGrant.map((k) => L(roles.find((r) => r.key === k)!.name)).join(t('، ', ', ', ', '))}</p>
          )}
        </section>
      </div>

      <aside className="flex flex-col gap-3">
        <Explainer />
      </aside>
    </div>
  );
}

function Explainer() {
  const { t } = useL();
  const items: { icon: ReactNode; h: string; b: string }[] = [
    { icon: <Info className="size-4" />, h: t('اشتراک شرکت', 'Company subscription', 'Abonnement'), b: t('اول بررسی می‌شود. ماژولی که شرکت ندارد، با هیچ نقشی باز نمی‌شود.', 'Checked first. A module your company does not have cannot be opened by any role.', 'Vérifié d’abord. Un module non souscrit ne s’ouvre avec aucun rôle.') },
    { icon: <KeyRound className="size-4" />, h: t('نقش', 'Role', 'Rôle'), b: t('مجموعه‌ای از مجوزها مثل «تأیید پرداخت». هر مجوز سه بخش دارد: ماژول، بخش و کار.', 'A set of permissions such as “approve payment”. Each has three parts: module, area and action.', 'Un ensemble d’autorisations, ex. « approuver un paiement ».') },
    { icon: <Users className="size-4" />, h: t('محدوده', 'Scope', 'Portée'), b: t('کجا: کل شرکت، یک شخصیت حقوقی، یک واحد، یک پروژه، پروژه‌هایی که عضو است، یا فقط موارد خودش.', 'Where: whole company, a legal entity, a unit, a project, the projects they belong to, or only their own records.', 'Où : entreprise, entité, unité, projet, ses projets, ou ses éléments.') },
    { icon: <Ban className="size-4" />, h: t('استثنا', 'Exception', 'Exception'), b: t('برای یک نفر: «اجازه» اضافه می‌کند، «منع» می‌گیرد. منع همیشه برنده است.', 'For one person: allow adds, deny removes. Deny always wins.', 'Pour une personne : autoriser ajoute, refuser retire. Le refus gagne.') },
  ];
  return (
    <section className="rounded-[var(--radius-card)] border border-line bg-surface p-4">
      <h3 className="mb-3 text-sm font-semibold text-fg">{t('دسترسی چطور کار می‌کند', 'How access works', 'Comment fonctionne l’accès')}</h3>
      <ol className="flex flex-col gap-3">
        {items.map((x) => (
          <li key={x.h} className="flex gap-2.5">
            <span className="flex size-7 shrink-0 items-center justify-center rounded-md bg-accent-soft text-accent-text">{x.icon}</span>
            <div><div className="text-sm font-medium text-fg">{x.h}</div><p className="text-xs text-fg-2">{x.b}</p></div>
          </li>
        ))}
      </ol>
      <p className="mt-3 border-t border-line pt-3 text-xs text-fg-2">{t('اجازه‌ی نوع کار با مجوز است؛ مبلغ و مسیر تأیید را «سقف اختیار» و «گردش تأیید» جدا تعیین می‌کنند.', 'Permission says which kind of action; amounts and routing are set separately by approval limits and approval flows.', 'L’autorisation dit quel type d’action ; plafonds et circuits sont réglés à part.')}</p>
    </section>
  );
}

/* ---------------------------------------------------------------- dialogs */

function Foot({ children }: { children: ReactNode }) {
  return <div className="flex justify-end gap-2 border-t border-line bg-surface-2 px-4 py-3">{children}</div>;
}

function SaveDialog({ open, onClose, role, changes, onSave }: { open: boolean; onClose: () => void; role: Role; changes: { added: string[]; removed: string[] }; onSave: () => void }) {
  const { t, L } = useL();
  const f = useFmt();
  const sens = changes.added.filter(isSensitive).length;
  const willCustomize = role.kind === 'template' && !role.customized;
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent title={t(`ذخیره‌ی تغییرات «${L(role.name)}»`, `Save changes to “${L(role.name)}”`, `Enregistrer « ${L(role.name)} »`)} closeLabel={t('بستن', 'Close', 'Fermer')}>
        <div className="flex flex-col gap-3 px-4 py-3">
          <p className="text-sm text-fg-2">{t(`برای همه‌ی ${f.num(role.extraMembers)}+ عضو این نقش، از همین حالا اعمال می‌شود.`, `Applies right away to everyone holding this role.`, `S’applique immédiatement à tous les membres de ce rôle.`)}</p>
          <ul className="flex max-h-56 flex-col gap-1 overflow-y-auto rounded-md border border-line p-2">
            {changes.added.map((k) => <PermLine key={k} k={k} sign="+" />)}
            {changes.removed.map((k) => <PermLine key={k} k={k} sign="−" />)}
          </ul>
          {sens > 0 && <p className="flex items-start gap-1.5 rounded-md bg-warning-soft px-2.5 py-1.5 text-xs text-fg"><Shield className="mt-0.5 size-3.5 shrink-0 text-warning" />{t(`${f.num(sens)} مجوز حساس داده می‌شود و در گزارش فعالیت مشخص می‌ماند.`, `${sens} sensitive permission(s) will be granted and flagged in the audit log.`, `${sens} autorisation(s) sensible(s) accordée(s), signalée(s) au journal.`)}</p>}
          {willCustomize && <p className="flex items-start gap-1.5 rounded-md bg-info-soft px-2.5 py-1.5 text-xs text-fg"><Info className="mt-0.5 size-3.5 shrink-0 text-info" />{t('بعد از ذخیره، این نقش «ویرایش‌شده» حساب می‌شود: به‌روزرسانی‌های بعدی قالب PAX خودکار اعمال نمی‌شود و به‌صورت پیشنهاد می‌آید.', 'After saving, this role counts as edited: future PAX template updates no longer apply automatically — they arrive as proposals.', 'Après enregistrement, ce rôle est « modifié » : les mises à jour du modèle arrivent en propositions.')}</p>}
        </div>
        <Foot><Button size="sm" variant="ghost" onClick={onClose}>{t('انصراف', 'Cancel', 'Annuler')}</Button><Button size="sm" variant="primary" onClick={() => { onSave(); onClose(); }}>{t('ذخیره', 'Save', 'Enregistrer')}</Button></Foot>
      </DialogContent>
    </Dialog>
  );
}

function RevertDialog({ open, onClose, role, onConfirm }: { open: boolean; onClose: () => void; role: Role; onConfirm: () => void }) {
  const { t, L } = useL();
  const d = diff(TEMPLATE_GRANTS[role.key] ?? [], role.grants);
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent title={t('برگشت به قالب PAX', 'Back to the PAX template', 'Revenir au modèle PAX')} closeLabel={t('بستن', 'Close', 'Fermer')}>
        <div className="flex flex-col gap-3 px-4 py-3 text-sm">
          <p className="text-fg-2">{t(`«${L(role.name)}» دقیقاً مثل قالب نسخه‌ی ${TEMPLATE_UPDATE.to} می‌شود و از این پس خودکار به‌روز می‌شود. تغییرهای شرکت شما از بین می‌رود:`, `“${L(role.name)}” becomes exactly template v${TEMPLATE_UPDATE.to} and updates automatically from now on. Your company’s edits are undone:`, `« ${L(role.name)} » redevient le modèle v${TEMPLATE_UPDATE.to}. Vos modifications sont annulées :`)}</p>
          <ul className="flex flex-col gap-1 rounded-md border border-line p-2">
            {d.added.map((k) => <PermLine key={k} k={k} sign="+" />)}
            {d.removed.map((k) => <PermLine key={k} k={k} sign="−" />)}
          </ul>
        </div>
        <Foot><Button size="sm" variant="ghost" onClick={onClose}>{t('انصراف', 'Cancel', 'Annuler')}</Button><Button size="sm" variant="danger" onClick={() => { onConfirm(); onClose(); }}><RotateCcw className="size-3.5" />{t('برگشت به قالب', 'Back to template', 'Revenir au modèle')}</Button></Foot>
      </DialogContent>
    </Dialog>
  );
}

function NewRoleDialog({ open, onClose, roles, from, onCreate }: { open: boolean; onClose: () => void; roles: Role[]; from: string; onCreate: (name: string, from: string) => void }) {
  const { t, L } = useL();
  const [name, setName] = useState('');
  const [src, setSrc] = useState(from);
  return (
    <Dialog open={open} onOpenChange={(o) => { if (o) { setName(''); setSrc(from); } else onClose(); }}>
      <DialogContent title={t('نقش سفارشی تازه', 'New custom role', 'Nouveau rôle personnalisé')} closeLabel={t('بستن', 'Close', 'Fermer')}>
        <div className="flex flex-col gap-3 px-4 py-3 text-sm">
          <label className="flex flex-col gap-1"><span className="font-medium text-fg">{t('نام نقش', 'Role name', 'Nom du rôle')}</span>
            <input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder={t('مثلاً «ناظر کیفیت کارگاه»', 'e.g. “Site quality inspector”', 'ex. « Contrôleur qualité chantier »')} className="h-9 rounded-md border border-line-input bg-surface px-2.5 outline-none focus-visible:border-focus" />
          </label>
          <label className="flex flex-col gap-1"><span className="font-medium text-fg">{t('شروع از', 'Start from', 'Partir de')}</span>
            <select value={src} onChange={(e) => setSrc(e.target.value)} className="h-9 rounded-md border border-line-input bg-surface px-2">{roles.map((r) => <option key={r.key} value={r.key}>{L(r.name)}</option>)}</select>
          </label>
          <p className="text-xs text-fg-2">{t('نقش سفارشی از قالب‌های PAX به‌روزرسانی نمی‌گیرد؛ کاملاً دست شماست.', 'A custom role never receives PAX template updates; it is entirely yours.', 'Un rôle personnalisé ne reçoit jamais de mises à jour PAX.')}</p>
        </div>
        <Foot><Button size="sm" variant="ghost" onClick={onClose}>{t('انصراف', 'Cancel', 'Annuler')}</Button><Button size="sm" variant="primary" disabled={!name.trim()} onClick={() => { onCreate(name.trim(), src); onClose(); }}>{t('ساختن', 'Create', 'Créer')}</Button></Foot>
      </DialogContent>
    </Dialog>
  );
}

function AssignDialog({ open, onClose, role, onAdd }: { open: boolean; onClose: () => void; role: Role; onAdd: (p: string, s: Scope, until: string) => void }) {
  const { t, L } = useL();
  const [p, setP] = useState('u4');
  const [kind, setKind] = useState<ScopeKind>('project');
  const [target, setTarget] = useState('p1');
  const [until, setUntil] = useState('');
  const order: ScopeKind[] = ['company', 'legal-entity', 'unit', 'project', 'member-of', 'own'];
  const allowed = order.slice(order.indexOf(role.maxScope) >= 0 ? Math.min(order.indexOf(role.maxScope), 3) : 0);
  const targets: { v: string; l: string }[] = kind === 'legal-entity' ? COMPANY.entities.map((e, i) => ({ v: String(i), l: L(e) })) : kind === 'unit' ? UNITS.map((u, i) => ({ v: String(i), l: L(u) })) : kind === 'project' ? PROJECTS.map((x) => ({ v: x.id, l: `${x.code} · ${L(x.name)}` })) : [];
  const sel = 'h-9 rounded-md border border-line-input bg-surface px-2 text-sm';
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent title={t(`دادن نقش «${L(role.name)}»`, `Assign “${L(role.name)}”`, `Attribuer « ${L(role.name)} »`)} closeLabel={t('بستن', 'Close', 'Fermer')}>
        <div className="flex flex-col gap-3 px-4 py-3 text-sm">
          <label className="flex flex-col gap-1"><span className="font-medium text-fg">{t('به چه کسی', 'To whom', 'À qui')}</span>
            <select value={p} onChange={(e) => setP(e.target.value)} className={sel}>{PEOPLE.map((x) => <option key={x.id} value={x.id}>{x.name} — {L(x.role)}</option>)}</select>
          </label>
          <div className="flex flex-col gap-1"><span className="font-medium text-fg">{t('کجا (محدوده)', 'Where (scope)', 'Où (portée)')}</span>
            <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3" role="radiogroup">
              {allowed.map((k) => (
                <button key={k} type="button" role="radio" aria-checked={kind === k} onClick={() => { setKind(k); setTarget(k === 'project' ? 'p1' : '0'); }}
                  className={cn('rounded-md border px-2 py-1.5 text-start text-xs', kind === k ? 'border-accent bg-accent-soft text-fg' : 'border-line text-fg-2 hover:border-line-strong')}>{L(SCOPE_META[k].label)}</button>
              ))}
            </div>
            <span className="text-xs text-fg-2">{L(SCOPE_META[kind].hint)}</span>
          </div>
          {targets.length > 0 && <select value={target} onChange={(e) => setTarget(e.target.value)} className={sel} aria-label={t('کدام', 'Which', 'Lequel')}>{targets.map((x) => <option key={x.v} value={x.v}>{x.l}</option>)}</select>}
          <label className="flex flex-col gap-1"><span className="font-medium text-fg">{t('تا تاریخ (اختیاری)', 'Until (optional)', 'Jusqu’au (facultatif)')}</span>
            <input type="date" value={until} onChange={(e) => setUntil(e.target.value)} className={cn(sel, 'ltr')} />
          </label>
        </div>
        <Foot><Button size="sm" variant="ghost" onClick={onClose}>{t('انصراف', 'Cancel', 'Annuler')}</Button><Button size="sm" variant="primary" onClick={() => { onAdd(p, targets.length ? { kind, target } : { kind }, until); onClose(); }}><UserPlus className="size-3.5" />{t('دادن نقش', 'Assign', 'Attribuer')}</Button></Foot>
      </DialogContent>
    </Dialog>
  );
}
