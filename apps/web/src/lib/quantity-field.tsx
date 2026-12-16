/* RD-1 (ENGINEERING-REFERENCE-DATA.md §4.3): the smart quantity field. The user writes what the site says («اچ ۲۰، ۱۴ شاخه
   ۱۲ متری», «میلگرد ۱۶ ۱۲۰ متر»); the meanings are offered and the user picks one (a single meaning is taken, several are
   never guessed); below it, live, the weight and the paint surface with what they came from (designation, kg per metre,
   dataset version). The numbers come from @pax/domain quantities.ts, the one engine. */
import { useMemo, useState } from 'react';
import { convertToKg, kgPerMetre, kgPerSquareMetre, paintPerMetre, parseDesignation, quantityText, type Alias, type Candidate, type Converted } from '@pax/domain';
import { cn } from '@pax/ui';
import { sepOf } from './format';
import { fill, useT } from './i18n';

export interface QuantityValue { text: string; candidate: Candidate | null; result: Converted | null }

export function QuantityField({ label, aliases = [], onChange }: { label: string; aliases?: readonly Alias[]; onChange?: (v: QuantityValue) => void }) {
  const { t, fmt, lang } = useT();
  const Q = t.quantity;
  const sep = sepOf(lang);
  const [text, setText] = useState('');
  const [picked, setPicked] = useState<string | null>(null);
  const cands = useMemo(() => parseDesignation(text, aliases), [text, aliases]);
  const chosen = cands.length === 1 ? cands[0]! : cands.find((c) => c.label === picked) ?? null;
  const q = quantityText(text);
  const res = chosen && q.qty && q.unit ? convertToKg(chosen.subject, q.qty, q.unit, q.pieceLengthM) : null;
  const ok = res && typeof res === 'object' ? res : null;
  const perM = chosen ? kgPerMetre(chosen.subject) : null;
  const perM2 = chosen ? kgPerSquareMetre(chosen.subject) : null;
  const paint = chosen ? paintPerMetre(chosen.subject) : null;
  /* metres painted: from the pieces and their length, or the metres given */
  const metres = q.unit === 'm' ? Number(q.qty) : q.unit === 'piece' && q.pieceLengthM ? Number(q.qty) * Number(q.pieceLengthM) : null;
  const emit = (nt: string, np: string | null) => {
    if (!onChange) return;
    const cs = parseDesignation(nt, aliases); const c = cs.length === 1 ? cs[0]! : cs.find((x) => x.label === np) ?? null;
    const qq = quantityText(nt); const r = c && qq.qty && qq.unit ? convertToKg(c.subject, qq.qty, qq.unit, qq.pieceLengthM) : null;
    onChange({ text: nt, candidate: c, result: r && typeof r === 'object' ? r : null });
  };
  return (
    <div className="space-y-1.5" data-quantity-field>
      <label className="block text-xs font-medium" htmlFor="qty-text">{label}</label>
      <input id="qty-text" className="h-9 w-full rounded-md border border-line bg-surface px-3 text-sm" value={text} placeholder={Q.placeholder}
        onChange={(e) => { setText(e.target.value); setPicked(null); emit(e.target.value, null); }} data-quantity-input />
      {cands.length > 1 && <div className="flex flex-wrap gap-1" role="listbox" aria-label={Q.meanings} data-quantity-candidates>
        {cands.map((c) => (
          <button key={c.label} type="button" role="option" aria-selected={chosen?.label === c.label} onClick={() => { setPicked(c.label); emit(text, c.label); }}
            className={cn('rounded-md border px-2 py-0.5 text-xs num', chosen?.label === c.label ? 'border-accent bg-accent/10 text-accent' : 'border-line hover:bg-surface-2')} data-quantity-candidate={c.label}>
            {c.label}{c.why === 'alias' && <span className="ms-1 text-fg-3">{Q.companyName}</span>}</button>))}
      </div>}
      {text.trim() !== '' && cands.length === 0 && <p className="text-2xs text-fg-2" data-quantity-unknown>{Q.unknown}</p>}
      {cands.length > 1 && !chosen && <p className="text-2xs text-warning" data-quantity-pick>{Q.pick}</p>}
      {chosen && <p className="text-2xs text-fg-2" data-quantity-result={ok?.kg ?? ''}>
        {ok && <span className="font-semibold text-fg">{fill(Q.weight, { kg: fmt.dec(ok.kg) })}</span>}
        {ok && paint && metres !== null && Number.isFinite(metres) && <>{sep}{fill(Q.paint, { a: fmt.dec((Number(paint) * metres).toFixed(1)) })}</>}
        {ok && sep}<span data-quantity-trace>{fill(Q.from, { s: chosen.label })}{perM && <>{sep}{fill(Q.perM, { w: fmt.dec(perM) })}</>}{perM2 && <>{sep}{fill(Q.perM2, { w: fmt.dec(perM2) })}</>}{ok && <>{sep}{fill(Q.version, { v: fmt.num(ok.trace.version) })}</>}</span>
        {res === 'no-weight' && <span className="ms-1 text-danger" data-quantity-issue="no-weight">{Q.noWeight}</span>}
        {res === 'piece-length' && <span className="ms-1 text-warning" data-quantity-issue="piece-length">{Q.pieceLength}</span>}
        {!q.unit && <span className="ms-1" data-quantity-issue="no-quantity">{Q.noQuantity}</span>}
      </p>}
    </div>
  );
}
