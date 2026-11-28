/* The form builder's canvas (F-2; Fieldwire / Autodesk Forms style): a palette of field types, the form as a list of
   fields that can be reordered, copied and removed, and the properties of the selected field: labels in three languages,
   required, limits, options, a condition to show it, calculated values, and for tables their columns, column sums and
   the action plan (which columns say what, who and by when). Every change is checked live by the shared engine. */
import { useMemo, useState } from 'react';
import {
  ArrowDown, ArrowUp, Calendar, Lock, Paperclip, CalendarClock, CheckSquare, Clock, Coins, Copy, Hash, Heading, Link2, List, ListChecks, ListTodo, Rows3, Trash2, Type, UserRound, WalletCards, AlignLeft, ChevronDown, Plus,
} from 'lucide-react';
import { Badge, Button, Checkbox, cn } from '@pax/ui';
import type { ActionPlan, FieldDef, FieldOption, FieldType, FormDefinition, Localized } from '@pax/domain';
import { useT } from '@/lib/i18n';
import { loc } from './model';

export const TYPE_ICON: Record<FieldType, typeof Type> = {
  section: Heading, text: Type, textarea: AlignLeft, number: Hash, money: Coins, currency: WalletCards, date: Calendar, time: Clock,
  select: List, multiselect: ListChecks, boolean: CheckSquare, person: UserRound, activity: CalendarClock, link: Link2, files: Paperclip, table: Rows3,
};
const PALETTE: FieldType[] = ['section', 'text', 'textarea', 'number', 'money', 'currency', 'date', 'time', 'select', 'multiselect', 'boolean', 'person', 'activity', 'link', 'files', 'table'];
const COLUMN_TYPES: FieldType[] = ['text', 'textarea', 'number', 'money', 'currency', 'date', 'time', 'select', 'multiselect', 'boolean', 'person', 'activity', 'link', 'files'];
const INPUT = 'h-8 w-full rounded-lg border border-line-input bg-surface px-2 text-sm text-fg outline-none focus-visible:outline-2 focus-visible:outline-focus';
const L = (s: string): Localized => ({ fa: s, en: s, fr: s });

/* a free key: f1, f2… (keys never change once a version is published: the data of written forms uses them) */
export const freeKey = (taken: readonly { key: string }[], base = 'f') => { let i = taken.length + 1; while (taken.some((f) => f.key === `${base}${i}`)) i++; return `${base}${i}`; };

export function newField(type: FieldType, taken: readonly FieldDef[], t: ReturnType<typeof useT>['t']): FieldDef {
  const label = L((t.builder.types as Record<string, string>)[type] ?? type);
  const f: FieldDef = { key: freeKey(taken, type === 'section' ? 's' : type === 'table' ? 't' : 'f'), type, label };
  if (type === 'select' || type === 'multiselect') f.options = [{ value: 'o1', label: L(t.builder.option1) }, { value: 'o2', label: L(t.builder.option2) }];
  if (type === 'table') f.columns = [{ key: 'c1', type: 'text', label: L(t.builder.column1) }];
  return f;
}

/* ---------------------------------------------------------------- palette and canvas */

export function Palette({ onAdd }: { onAdd: (type: FieldType) => void }) {
  const { t } = useT();
  return (
    <div className="grid grid-cols-2 gap-1 sm:grid-cols-3 lg:flex lg:flex-col" aria-label={t.builder.palette}>
      <p className="col-span-full px-1 pb-1 text-2xs font-semibold text-fg-2">{t.builder.palette}</p>
      {PALETTE.map((type) => {
        const Icon = TYPE_ICON[type];
        return (
          <button key={type} type="button" onClick={() => onAdd(type)}
            className="flex items-center gap-2 rounded-md border border-transparent px-2 py-1.5 text-start text-sm hover:border-line hover:bg-surface focus-visible:outline-2 focus-visible:outline-focus">
            <Icon className="size-4 shrink-0 text-fg-2" />{(t.builder.types as Record<string, string>)[type]}
            <Plus className="ms-auto size-3.5 text-fg-3" />
          </button>
        );
      })}
    </div>
  );
}

export function Canvas({ def, selected, onSelect, onChange, issues, locked }: {
  def: FormDefinition; selected: string | null; onSelect: (k: string | null) => void; onChange: (d: FormDefinition) => void; issues: Map<string, string[]>; locked: Set<string>;
}) {
  const { t, lang } = useT();
  const move = (i: number, by: number) => { const f = [...def.fields]; const [x] = f.splice(i, 1); f.splice(i + by, 0, x!); onChange({ ...def, fields: f }); };
  const copy = (i: number) => {
    const f = [...def.fields]; const src = f[i]!;
    const c: FieldDef = { ...structuredClone(src), key: freeKey(f, src.type === 'section' ? 's' : src.type === 'table' ? 't' : 'f'), label: { fa: `${src.label.fa} ۲`, en: `${src.label.en} 2`, fr: `${src.label.fr} 2` } };
    f.splice(i + 1, 0, c); onChange({ ...def, fields: f }); onSelect(c.key);
  };
  const remove = (i: number) => { const k = def.fields[i]!.key; onChange({ ...def, fields: def.fields.filter((_, j) => j !== i) }); if (selected === k) onSelect(null); };
  if (!def.fields.length) return <p className="rounded-lg border border-dashed border-line-strong p-8 text-center text-sm text-fg-2">{t.builder.emptyCanvas}</p>;
  return (
    <ol className="flex flex-col gap-1.5">
      {def.fields.map((f, i) => {
        const Icon = TYPE_ICON[f.type];
        const bad = issues.get(f.key) ?? [];
        const isSection = f.type === 'section';
        return (
          <li key={f.key}>
            <div role="button" tabIndex={0} onClick={() => onSelect(f.key)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelect(f.key); } }}
              aria-pressed={selected === f.key}
              className={cn('group flex items-center gap-2 rounded-lg border bg-surface px-2.5 py-2 text-start outline-none focus-visible:outline-2 focus-visible:outline-focus',
                selected === f.key ? 'border-accent ring-2 ring-accent/20' : bad.length ? 'border-danger/60' : 'border-line hover:border-line-strong', isSection && 'mt-2 bg-surface-2')}>
              <Icon className="size-4 shrink-0 text-fg-2" />
              <div className="min-w-0 flex-1">
                <div className={cn('flex flex-wrap items-center gap-1.5', isSection ? 'text-sm font-semibold' : 'text-sm')}>
                  <span className="truncate">{loc(f.label, lang) || <span className="text-fg-3">{t.builder.noLabel}</span>}</span>
                  {f.required && <span className="text-danger" aria-label={t.forms.required}>*</span>}
                  {f.visibleIf && <Badge variant="outline">{t.builder.badge.conditional}</Badge>}
                  {(f.computeDays || f.computeHours) && <Badge variant="outline">{t.forms.computed}</Badge>}
                  {f.amount && <Badge tone="warning">{t.builder.badge.amount}</Badge>}
                  {f.actionPlan && <Badge tone="accent"><ListTodo className="size-3" />{t.builder.badge.actions}</Badge>}
                  {locked.has(f.key) && <Lock className="size-3 text-fg-3" aria-label={t.builder.badge.published}><title>{t.builder.badge.published}</title></Lock>}
                </div>
                <div className="truncate text-2xs text-fg-3" dir="ltr">{f.key} · {(t.builder.types as Record<string, string>)[f.type]}{f.type === 'table' ? ` · ${(f.columns ?? []).map((c) => loc(c.label, lang)).join(', ')}` : ''}</div>
                {bad.length > 0 && <div className="mt-0.5 text-2xs text-danger">{bad.join(' · ')}</div>}
              </div>
              <div className="flex shrink-0 gap-0.5 opacity-60 group-hover:opacity-100 group-focus-within:opacity-100" onClick={(e) => e.stopPropagation()}>
                <Button size="icon-sm" variant="ghost" aria-label={t.builder.up} disabled={i === 0} onClick={() => move(i, -1)}><ArrowUp className="size-3.5" /></Button>
                <Button size="icon-sm" variant="ghost" aria-label={t.builder.down} disabled={i === def.fields.length - 1} onClick={() => move(i, 1)}><ArrowDown className="size-3.5" /></Button>
                <Button size="icon-sm" variant="ghost" aria-label={t.builder.copy} onClick={() => copy(i)}><Copy className="size-3.5" /></Button>
                <Button size="icon-sm" variant="ghost" aria-label={t.builder.remove} onClick={() => remove(i)}><Trash2 className="size-3.5" /></Button>
              </div>
            </div>
          </li>
        );
      })}
    </ol>
  );
}

/* ---------------------------------------------------------------- properties */

function Labels({ value, onChange, label }: { value: Localized | null | undefined; onChange: (v: Localized) => void; label: string }) {
  const v = value ?? { fa: '', en: '', fr: '' };
  return (
    <fieldset className="flex flex-col gap-1.5">
      <legend className="pb-1 text-xs font-medium text-fg-2">{label}</legend>
      {(['fa', 'en', 'fr'] as const).map((l) => (
        <label key={l} className="flex items-center gap-2">
          <span className="w-6 shrink-0 text-2xs uppercase text-fg-3">{l}</span>
          <input value={v[l]} dir={l === 'fa' ? 'rtl' : 'ltr'} maxLength={200} onChange={(e) => onChange({ ...v, [l]: e.target.value })} className={INPUT} />
        </label>
      ))}
    </fieldset>
  );
}

function Num({ label, value, onChange, min }: { label: string; value: number | undefined; onChange: (v: number | undefined) => void; min?: number }) {
  return (
    <label className="flex flex-col gap-1 text-xs text-fg-2">{label}
      <input type="number" min={min} value={value ?? ''} onChange={(e) => onChange(e.target.value === '' ? undefined : Number(e.target.value))} className={INPUT} />
    </label>
  );
}

function Pick({ label, value, onChange, options, none }: { label: string; value: string; onChange: (v: string) => void; options: { value: string; label: string }[]; none?: string }) {
  return (
    <label className="flex flex-col gap-1 text-xs text-fg-2">{label}
      <select value={value} onChange={(e) => onChange(e.target.value)} className={INPUT}>
        {none !== undefined && <option value="">{none}</option>}
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </label>
  );
}

function Options({ value, onChange }: { value: FieldOption[]; onChange: (v: FieldOption[]) => void }) {
  const { t, lang } = useT();
  const [open, setOpen] = useState<number | null>(null);
  return (
    <div className="flex flex-col gap-1.5">
      <p className="text-xs font-medium text-fg-2">{t.builder.options}</p>
      {value.map((o, i) => (
        <div key={i} className="rounded-md border border-line">
          <div className="flex items-center gap-1 p-1">
            <input value={o.label[lang as keyof Localized] ?? ''} placeholder={t.builder.optionLabel} onChange={(e) => onChange(value.map((x, j) => (j === i ? { ...x, label: { ...x.label, [lang]: e.target.value } } : x)))} className={cn(INPUT, 'flex-1')} />
            <Button size="icon-sm" variant="ghost" aria-label={t.builder.languages} onClick={() => setOpen(open === i ? null : i)}><ChevronDown className={cn('size-3.5 transition-transform', open === i && 'rotate-180')} /></Button>
            <Button size="icon-sm" variant="ghost" aria-label={t.builder.up} disabled={i === 0} onClick={() => { const v = [...value]; const [x] = v.splice(i, 1); v.splice(i - 1, 0, x!); onChange(v); }}><ArrowUp className="size-3.5" /></Button>
            <Button size="icon-sm" variant="ghost" aria-label={t.builder.remove} disabled={value.length <= 1} onClick={() => onChange(value.filter((_, j) => j !== i))}><Trash2 className="size-3.5" /></Button>
          </div>
          {open === i && <div className="flex flex-col gap-2 border-t border-line p-2">
            <Labels label={t.builder.optionLabel} value={o.label} onChange={(l) => onChange(value.map((x, j) => (j === i ? { ...x, label: l } : x)))} />
            <label className="flex flex-col gap-1 text-xs text-fg-2">{t.builder.optionValue}
              <input value={o.value} dir="ltr" onChange={(e) => onChange(value.map((x, j) => (j === i ? { ...x, value: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 40) } : x)))} className={INPUT} />
            </label>
          </div>}
        </div>
      ))}
      <Button size="sm" variant="ghost" className="self-start" onClick={() => onChange([...value, { value: freeKey(value.map((o) => ({ key: o.value })), 'o'), label: L(`${t.builder.option} ${value.length + 1}`) }])}><Plus className="size-3.5" />{t.builder.addOption}</Button>
    </div>
  );
}

/* the properties of one field; for a table also its columns (each column edited with the same panel, without tables) */
export function FieldProps({ field, siblings, onChange, inTable, keyLocked }: {
  field: FieldDef; siblings: FieldDef[]; onChange: (f: FieldDef) => void; inTable?: boolean; keyLocked?: boolean;
}) {
  const { t, lang } = useT();
  const set = (patch: Partial<FieldDef>) => onChange(clean({ ...field, ...patch }));
  const others = siblings.filter((x) => x.key !== field.key);
  const conditionFields = others.filter((x) => x.type === 'select' || x.type === 'boolean');
  const cond = field.visibleIf;
  const condField = conditionFields.find((x) => x.key === cond?.field);
  const name = (f: FieldDef) => loc(f.label, lang) || f.key;
  const dates = others.filter((x) => x.type === 'date'); const times = others.filter((x) => x.type === 'time');
  const [col, setCol] = useState<number | null>(null);
  const numericCols = (field.columns ?? []).filter((c) => c.type === 'number' || c.type === 'money');
  const plan = field.actionPlan;
  const colOpts = (types: FieldType[]) => (field.columns ?? []).filter((c) => types.includes(c.type)).map((c) => ({ value: c.key, label: name(c) }));
  const setPlan = (p: Partial<ActionPlan>) => set({ actionPlan: { what: plan?.what ?? '', ...plan, ...p } });

  return (
    <div className="flex flex-col gap-3">
      <Labels label={field.type === 'section' ? t.builder.heading : t.builder.label} value={field.label} onChange={(label) => set({ label })} />
      {!inTable && field.type !== 'section' && (
        <label className="flex flex-col gap-1 text-xs text-fg-2">{t.builder.key}
          <input value={field.key} dir="ltr" disabled={keyLocked} onChange={(e) => set({ key: e.target.value.replace(/[^a-zA-Z0-9_]/g, '').slice(0, 40) })} className={INPUT} />
          <span className="text-2xs text-fg-3">{keyLocked ? t.builder.keyLocked : t.builder.keyHelp}</span>
        </label>
      )}
      {inTable && (
        <Pick label={t.builder.type} value={field.type} onChange={(v) => { const type = v as FieldType; set({ type, options: type === 'select' || type === 'multiselect' ? field.options ?? [{ value: 'o1', label: L(t.builder.option1) }] : undefined }); }}
          options={COLUMN_TYPES.map((x) => ({ value: x, label: (t.builder.types as Record<string, string>)[x] }))} />
      )}
      {field.type !== 'section' && (
        <label className="flex items-center gap-2 text-sm"><Checkbox checked={!!field.required} onCheckedChange={(v) => set({ required: v === true || undefined })} />{t.builder.required}</label>
      )}

      {(field.type === 'text' || field.type === 'textarea') && <Num label={t.builder.maxLength} min={1} value={field.maxLength} onChange={(maxLength) => set({ maxLength })} />}
      {(field.type === 'number' || field.type === 'money') && (
        <div className="grid grid-cols-2 gap-2">
          <Num label={t.builder.min} value={field.min} onChange={(min) => set({ min })} />
          <Num label={t.builder.max} value={field.max} onChange={(max) => set({ max })} />
        </div>
      )}
      {field.type === 'files' && <Num label={t.builder.maxFiles} min={1} value={field.max} onChange={(max) => set({ max })} />}
      {(field.type === 'select' || field.type === 'multiselect') && <Options value={field.options ?? []} onChange={(options) => set({ options })} />}

      {!inTable && field.type === 'number' && (dates.length >= 1 || times.length >= 1) && (
        <div className="flex flex-col gap-2 rounded-md bg-surface-2 p-2">
          <Pick label={t.builder.computed} value={field.computeDays ? 'days' : field.computeHours ? 'hours' : ''} none={t.builder.notComputed}
            onChange={(v) => set({ computeDays: v === 'days' ? { from: dates[0]?.key ?? '', to: dates[1]?.key ?? dates[0]?.key ?? '' } : undefined, computeHours: v === 'hours' ? { from: times[0]?.key ?? '', to: times[1]?.key ?? times[0]?.key ?? '' } : undefined })}
            options={[...(dates.length ? [{ value: 'days', label: t.builder.days }] : []), ...(times.length ? [{ value: 'hours', label: t.builder.hours }] : [])]} />
          {(field.computeDays || field.computeHours) && (() => {
            const c = (field.computeDays ?? field.computeHours)!; const list = (field.computeDays ? dates : times).map((x) => ({ value: x.key, label: name(x) }));
            const put = (p: Partial<typeof c>) => set(field.computeDays ? { computeDays: { ...c, ...p } } : { computeHours: { ...c, ...p } });
            return <div className="grid grid-cols-2 gap-2"><Pick label={t.builder.from} value={c.from} onChange={(from) => put({ from })} options={list} /><Pick label={t.builder.to} value={c.to} onChange={(to) => put({ to })} options={list} /></div>;
          })()}
        </div>
      )}
      {!inTable && field.type === 'date' && dates.length > 0 && (
        <Pick label={t.builder.notBefore} value={field.notBefore ?? ''} none={t.builder.noRule} onChange={(v) => set({ notBefore: v || undefined })} options={dates.map((x) => ({ value: x.key, label: name(x) }))} />
      )}
      {!inTable && (field.type === 'money' || field.type === 'number') && (
        <label className="flex items-start gap-2 text-sm"><Checkbox className="mt-0.5" checked={!!field.amount} onCheckedChange={(v) => set({ amount: v === true || undefined })} />
          <span>{t.builder.amount}<span className="block text-xs text-fg-2">{t.builder.amountHelp}</span></span></label>
      )}

      {field.type === 'table' && (
        <div className="flex flex-col gap-2 rounded-md border border-line p-2">
          <p className="text-xs font-medium text-fg-2">{t.builder.columns}</p>
          {(field.columns ?? []).map((c, i) => (
            <div key={i} className="rounded-md border border-line bg-surface">
              <button type="button" className="flex w-full items-center gap-2 px-2 py-1.5 text-start text-sm" onClick={() => setCol(col === i ? null : i)} aria-expanded={col === i}>
                {(() => { const Icon = TYPE_ICON[c.type]; return <Icon className="size-3.5 text-fg-2" />; })()}
                <span className="flex-1 truncate">{name(c)}{c.required && <span className="text-danger"> *</span>}</span>
                <ChevronDown className={cn('size-3.5 text-fg-3 transition-transform', col === i && 'rotate-180')} />
              </button>
              {col === i && (
                <div className="flex flex-col gap-3 border-t border-line p-2">
                  <FieldProps field={c} siblings={field.columns ?? []} inTable onChange={(nc) => set({ columns: (field.columns ?? []).map((x, j) => (j === i ? nc : x)) })} />
                  <div className="flex gap-1">
                    <Button size="sm" variant="ghost" disabled={i === 0} onClick={() => { const cs = [...(field.columns ?? [])]; const [x] = cs.splice(i, 1); cs.splice(i - 1, 0, x!); set({ columns: cs }); setCol(i - 1); }}><ArrowUp className="size-3.5" />{t.builder.up}</Button>
                    <Button size="sm" variant="ghost" disabled={(field.columns ?? []).length <= 1} onClick={() => { set({ columns: (field.columns ?? []).filter((_, j) => j !== i) }); setCol(null); }}><Trash2 className="size-3.5" />{t.builder.remove}</Button>
                  </div>
                </div>
              )}
            </div>
          ))}
          <Button size="sm" variant="ghost" className="self-start" disabled={(field.columns ?? []).length >= 15}
            onClick={() => { const cs = [...(field.columns ?? []), { key: freeKey(field.columns ?? [], 'c'), type: 'text' as FieldType, label: L(`${t.builder.column} ${(field.columns ?? []).length + 1}`) }]; set({ columns: cs }); setCol(cs.length - 1); }}>
            <Plus className="size-3.5" />{t.builder.addColumn}</Button>
          <div className="grid grid-cols-2 gap-2">
            <Num label={t.builder.minRows} min={0} value={field.minRows} onChange={(minRows) => set({ minRows })} />
            <Num label={t.builder.maxRows} min={1} value={field.maxRows} onChange={(maxRows) => set({ maxRows })} />
          </div>
          {numericCols.length > 0 && (
            <div className="flex flex-col gap-1">
              <p className="text-xs text-fg-2">{t.builder.sums}</p>
              {numericCols.map((c) => (
                <label key={c.key} className="flex items-center gap-2 text-sm"><Checkbox checked={(field.sumOf ?? []).includes(c.key)}
                  onCheckedChange={(v) => set({ sumOf: v === true ? [...(field.sumOf ?? []), c.key] : (field.sumOf ?? []).filter((x) => x !== c.key) })} />{name(c)}</label>
              ))}
              {(field.sumOf ?? []).length > 0 && (
                <label className="flex items-start gap-2 text-sm"><Checkbox className="mt-0.5" checked={!!field.amount} onCheckedChange={(v) => set({ amount: v === true || undefined })} />
                  <span>{t.builder.tableAmount}</span></label>
              )}
            </div>
          )}
          <div className="flex flex-col gap-2 rounded-md bg-accent-soft/40 p-2">
            <label className="flex items-start gap-2 text-sm"><Checkbox className="mt-0.5" checked={!!plan} onCheckedChange={(v) => set({ actionPlan: v === true ? { what: colOpts(['text', 'textarea'])[0]?.value ?? '', who: colOpts(['person'])[0]?.value ?? null, due: colOpts(['date'])[0]?.value ?? null, status: colOpts(['select'])[0]?.value ?? null } : null })} />
              <span><span className="font-medium">{t.builder.actionPlan}</span><span className="block text-xs text-fg-2">{t.builder.actionPlanHelp}</span></span></label>
            {plan && (
              <div className="grid grid-cols-2 gap-2">
                <Pick label={t.builder.planWhat} value={plan.what} onChange={(what) => setPlan({ what })} options={colOpts(['text', 'textarea'])} none={t.builder.choose} />
                <Pick label={t.builder.planWho} value={plan.who ?? ''} onChange={(who) => setPlan({ who: who || null })} options={colOpts(['person', 'text'])} none={t.builder.noneCol} />
                <Pick label={t.builder.planDue} value={plan.due ?? ''} onChange={(due) => setPlan({ due: due || null })} options={colOpts(['date'])} none={t.builder.noneCol} />
                <Pick label={t.builder.planStatus} value={plan.status ?? ''} onChange={(status) => setPlan({ status: status || null })} options={colOpts(['select'])} none={t.builder.noneCol} />
              </div>
            )}
          </div>
        </div>
      )}

      {!inTable && field.type !== 'section' && (
        <div className="flex flex-col gap-2 rounded-md bg-surface-2 p-2">
          <Pick label={t.builder.showWhen} value={cond?.field ?? ''} none={t.builder.always} onChange={(v) => set({ visibleIf: v ? { field: v, equals: conditionFields.find((x) => x.key === v)?.type === 'boolean' ? true : conditionFields.find((x) => x.key === v)?.options?.[0]?.value ?? '' } : null })}
            options={conditionFields.map((x) => ({ value: x.key, label: name(x) }))} />
          {cond && condField && (
            <Pick label={t.builder.equals} value={String(cond.equals)} onChange={(v) => set({ visibleIf: { field: cond.field, equals: condField.type === 'boolean' ? v === 'true' : v } })}
              options={condField.type === 'boolean' ? [{ value: 'true', label: t.builder.yes }, { value: 'false', label: t.builder.no }] : (condField.options ?? []).map((o) => ({ value: o.value, label: loc(o.label, lang) }))} />
          )}
          {conditionFields.length === 0 && <p className="text-2xs text-fg-3">{t.builder.conditionHint}</p>}
        </div>
      )}
      {field.type !== 'section' && <Labels label={t.builder.help} value={field.help ?? null} onChange={(help) => set({ help: help.fa || help.en || help.fr ? help : null })} />}
    </div>
  );
}

/* drop the empty optional properties so the stored definition stays small and readable */
function clean(f: FieldDef): FieldDef {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(f)) if (v !== undefined && v !== null && !(Array.isArray(v) && v.length === 0 && k !== 'options' && k !== 'columns')) out[k] = v;
  return out as unknown as FieldDef;
}

/* issues of the engine, by field key, in plain words */
export function useIssueText() {
  const { t } = useT();
  return useMemo(() => (code: string) => (t.builder.issues as Record<string, string>)[code] ?? code, [t]);
}
