import type { ReactNode } from 'react';
import { ChevronDown, Plus, X } from 'lucide-react';
import { cn } from '../cn';
import { Button } from '../components/button';
import { Select } from '../components/controls';
import {
  DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuTrigger, Popover, PopoverContent, PopoverTrigger,
} from '../components/overlays';
import { NO_VALUE_OPERATORS, OPERATORS, RANGE_OPERATORS, parseNumber, type FilterField, type FilterOperator, type FilterRule } from './logic';
import type { DataTableLabels, TableFormat } from './labels';

/* Advanced filter builder (DESIGN.md §6.4): rows of field · operator · value, joined by AND; shown as removable chips.
   Operators depend on the field type (text, number, amount, date, enum, status). */

const CUSTOM = '__custom';

let seq = 0;
export const ruleId = () => `f${Date.now().toString(36)}${(seq++).toString(36)}`;

function firstValue<T>(f: FilterField<T>): string {
  return f.options?.[0]?.value ?? f.presets?.[0]?.value ?? '';
}

export function newRule<T>(fields: FilterField<T>[], preset?: Omit<FilterRule, 'id'>): FilterRule {
  if (preset) return { id: ruleId(), ...preset };
  const f = fields[0];
  return { id: ruleId(), field: f?.id ?? '', op: f ? OPERATORS[f.kind][0] : 'is', value: f ? firstValue(f) : '' };
}

export function changeField<T>(rule: FilterRule, field: FilterField<T>): FilterRule {
  return { id: rule.id, field: field.id, op: OPERATORS[field.kind][0], value: firstValue(field) };
}

export function changeOperator(rule: FilterRule, op: FilterOperator): FilterRule {
  if (NO_VALUE_OPERATORS.has(op)) return { ...rule, op, value: '', value2: undefined };
  if (rule.op === 'isAnyOf' && op !== 'isAnyOf') return { ...rule, op, value: rule.value.split(',')[0] ?? '' };
  return { ...rule, op, value2: RANGE_OPERATORS.has(op) ? rule.value2 : undefined };
}

/** Human-readable value of a rule for chips and the save-view summary. */
export function describeRuleValue<T>(field: FilterField<T> | undefined, rule: FilterRule, format: TableFormat, listSep = ', '): string {
  if (NO_VALUE_OPERATORS.has(rule.op)) return '';
  if (!rule.value) return '…';
  const one = (v: string): string => {
    const opt = field?.options?.find((o) => o.value === v) ?? field?.presets?.find((p) => p.value === v);
    if (opt) return opt.label;
    if (field?.kind === 'date' && /^\d{4}-\d{2}-\d{2}$/.test(v)) return format.date(v);
    if (field?.kind === 'number' || field?.kind === 'amount') {
      const n = parseNumber(v);
      return n === null ? v : format.number(n);
    }
    return v;
  };
  if (rule.op === 'isAnyOf') return rule.value.split(',').filter(Boolean).map(one).join(listSep);
  if (rule.op === 'between') return `${one(rule.value)} – ${rule.value2 ? one(rule.value2) : '…'}`;
  return one(rule.value);
}

const inputCls = (big: boolean) =>
  cn('min-w-0 rounded-md border border-line-input bg-surface outline-none focus-visible:border-focus focus-visible:outline-2 focus-visible:outline-focus',
    big ? 'h-10 px-3 text-base' : 'h-6 px-1.5 text-xs');

function ValueEditor<T>({ field, rule, onChange, labels, big }: {
  field: FilterField<T>; rule: FilterRule; onChange: (r: FilterRule) => void; labels: DataTableLabels; big: boolean;
}) {
  if (NO_VALUE_OPERATORS.has(rule.op)) return <span className="min-w-0 flex-1" />;
  const size = big ? 'lg' : 'sm';
  const selCls = 'min-w-0 flex-1';

  if (field.options) {
    if (rule.op === 'isAnyOf') {
      const chosen = rule.value.split(',').filter(Boolean);
      const toggle = (v: string, on: boolean) => {
        const next = on ? [...chosen, v] : chosen.filter((x) => x !== v);
        onChange({ ...rule, value: field.options!.map((o) => o.value).filter((x) => next.includes(x)).join(',') });
      };
      return (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button type="button" aria-label={labels.value}
              className={cn('inline-flex min-w-0 flex-1 items-center justify-between gap-1.5 rounded-md border border-line bg-surface text-fg outline-none hover:bg-surface-2 focus-visible:outline-2 focus-visible:outline-focus', big ? 'h-10 px-3 text-base' : 'h-6 px-1.5 text-xs')}>
              <span className="truncate">{chosen.length ? chosen.map((v) => field.options!.find((o) => o.value === v)?.label ?? v).join(', ') : labels.chooseValues}</span>
              <ChevronDown className="size-3.5 shrink-0 text-fg-2" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="max-h-72 overflow-y-auto">
            {field.options.map((o) => (
              <DropdownMenuCheckboxItem key={o.value} checked={chosen.includes(o.value)} onCheckedChange={(v) => toggle(o.value, !!v)} onSelect={(e) => e.preventDefault()}>
                {o.label}
              </DropdownMenuCheckboxItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      );
    }
    return <Select size={size} ariaLabel={labels.value} value={rule.value} onValueChange={(v) => onChange({ ...rule, value: v })} options={field.options} className={selCls} />;
  }

  if (field.kind === 'date') {
    const dateInput = (key: 'value' | 'value2', aria: string) => {
      const v = rule[key] ?? '';
      const iso = field.presets?.find((p) => p.value === v)?.date ?? v;
      return (
        <input type="date" dir="ltr" aria-label={aria} value={/^\d{4}-\d{2}-\d{2}$/.test(iso) ? iso : ''}
          onChange={(e) => onChange({ ...rule, [key]: e.target.value })} className={cn(inputCls(big), 'flex-1')} />
      );
    };
    if (rule.op === 'between') {
      return <span className="flex min-w-0 flex-1 items-center gap-1.5">{dateInput('value', labels.value)}<span className="text-xs text-fg-2">{labels.valueTo}</span>{dateInput('value2', labels.valueTo)}</span>;
    }
    if (field.presets?.length) {
      const isPreset = field.presets.some((p) => p.value === rule.value);
      return (
        <span className="flex min-w-0 flex-1 items-center gap-1.5">
          <Select size={size} ariaLabel={labels.value} value={isPreset ? rule.value : CUSTOM}
            onValueChange={(v) => onChange({ ...rule, value: v === CUSTOM ? (field.presets![0].date ?? '') : v })}
            options={[...field.presets.map((p) => ({ value: p.value, label: p.label })), { value: CUSTOM, label: labels.customDate }]} className={selCls} />
          {!isPreset && dateInput('value', labels.value)}
        </span>
      );
    }
    return dateInput('value', labels.value);
  }

  const numeric = field.kind === 'number' || field.kind === 'amount';
  const text = (key: 'value' | 'value2', aria: string) => (
    <input aria-label={aria} value={rule[key] ?? ''} onChange={(e) => onChange({ ...rule, [key]: e.target.value })}
      dir={numeric ? 'ltr' : undefined} inputMode={numeric ? 'decimal' : undefined} className={cn(inputCls(big), 'flex-1')} />
  );
  if (rule.op === 'between') {
    return <span className="flex min-w-0 flex-1 items-center gap-1.5">{text('value', labels.value)}<span className="text-xs text-fg-2">{labels.valueTo}</span>{text('value2', labels.valueTo)}</span>;
  }
  return text('value', labels.value);
}

export interface FilterEditorProps<T> {
  rules: FilterRule[];
  setRules: (r: FilterRule[]) => void;
  fields: FilterField<T>[];
  labels: DataTableLabels;
  defaultRule?: Omit<FilterRule, 'id'>;
}

/** The rule list itself; `stacked` = mobile layout (one control per line, 40-px targets). */
export function FilterRules<T>({ rules, setRules, fields, labels, defaultRule, stacked }: FilterEditorProps<T> & { stacked?: boolean }) {
  const byId = new Map(fields.map((f) => [f.id, f]));
  const replace = (r: FilterRule) => setRules(rules.map((x) => (x.id === r.id ? r : x)));
  const add = () => setRules([...rules, newRule(fields, defaultRule)]);
  const big = !!stacked;
  return (
    <div className="flex flex-col gap-1.5">
      {rules.length === 0 && <p className="px-1 py-1 text-sm text-fg-2">{labels.addFilter}…</p>}
      {rules.map((r, i) => {
        const f = byId.get(r.field) ?? fields[0];
        if (!f) return null;
        const fieldSel = (
          <Select size={big ? 'lg' : 'sm'} ariaLabel={labels.field} value={f.id} onValueChange={(v) => replace(changeField(r, byId.get(v)!))}
            options={fields.map((x) => ({ value: x.id, label: x.label }))} className={big ? 'min-w-0 flex-1' : 'w-32'} />
        );
        const opSel = (
          <Select size={big ? 'lg' : 'sm'} ariaLabel={labels.operator} value={r.op} onValueChange={(v) => replace(changeOperator(r, v as FilterOperator))}
            options={OPERATORS[f.kind].map((o) => ({ value: o, label: labels.ops[o] }))} className={big ? 'w-full' : 'w-28'} />
        );
        const remove = (
          <Button variant="ghost" size={big ? 'icon-lg' : 'icon-xs'} aria-label={labels.remove} onClick={() => setRules(rules.filter((x) => x.id !== r.id))}>
            <X className={big ? 'size-4' : 'size-3.5'} />
          </Button>
        );
        if (stacked) {
          return (
            <fieldset key={r.id} className="flex flex-col gap-2 rounded-md border border-line p-2">
              <legend className="sr-only">{`${i === 0 ? labels.where : labels.and} ${f.label}`}</legend>
              <div className="flex items-center gap-2">{fieldSel}{remove}</div>
              {opSel}
              <div className="flex min-w-0">
                <ValueEditor field={f} rule={r} onChange={replace} labels={labels} big />
              </div>
            </fieldset>
          );
        }
        return (
          <div key={r.id} className="flex items-center gap-1.5">
            <span className="w-10 shrink-0 text-end text-xs text-fg-2">{i === 0 ? labels.where : labels.and}</span>
            {fieldSel}{opSel}
            <ValueEditor field={f} rule={r} onChange={replace} labels={labels} big={false} />
            {remove}
          </div>
        );
      })}
      <div className={cn('flex items-center', !stacked && 'pt-1')}>
        <Button variant="ghost" size={big ? 'lg' : 'sm'} onClick={add}><Plus className="size-3.5" />{labels.addFilter}</Button>
        {rules.length > 0 && <Button variant="ghost" size={big ? 'lg' : 'sm'} className="ms-auto" onClick={() => setRules([])}>{labels.clearFilters}</Button>}
      </div>
    </div>
  );
}

export function FilterPopover<T>({ trigger, ...props }: FilterEditorProps<T> & { trigger: ReactNode }) {
  return (
    <Popover>
      <PopoverTrigger asChild>{trigger}</PopoverTrigger>
      <PopoverContent className="w-[560px] max-w-[calc(100vw-24px)] p-2">
        <FilterRules {...props} />
      </PopoverContent>
    </Popover>
  );
}

export function FilterChips<T>({ rules, setRules, fields, labels, format, listSep, square, addTrigger }: FilterEditorProps<T> & {
  format: TableFormat; listSep?: string; square?: boolean; addTrigger?: ReactNode;
}) {
  if (!rules.length) return null;
  const byId = new Map(fields.map((f) => [f.id, f]));
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {rules.map((r) => {
        const f = byId.get(r.field);
        const v = describeRuleValue(f, r, format, listSep);
        return (
          <span key={r.id} className={cn('inline-flex h-6 max-w-full items-center overflow-hidden border border-line bg-surface text-xs', square ? 'rounded-sm' : 'rounded-md')}>
            <span className="truncate px-1.5 text-fg-2">{f?.label ?? r.field}</span>
            <span className="shrink-0 border-x border-line px-1.5 text-fg-2">{labels.ops[r.op]}</span>
            {v && <span className="truncate px-1.5 font-medium text-fg">{v}</span>}
            <button type="button" aria-label={`${labels.remove}: ${f?.label ?? r.field}`} onClick={() => setRules(rules.filter((x) => x.id !== r.id))}
              className="flex h-full shrink-0 items-center border-s border-line px-1 text-fg-2 hover:bg-surface-2 hover:text-fg focus-visible:outline-2 focus-visible:outline-focus">
              <X className="size-3" />
            </button>
          </span>
        );
      })}
      {addTrigger}
    </div>
  );
}
