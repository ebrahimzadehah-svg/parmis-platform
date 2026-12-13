/* Procurement & inventory, as built in PAX (pages/procurement/*, pages/inventory/*):
   purchase requisition (approved by someone other than the requester), purchase order with an approval route by
   amount that locks the order once approved, and received quantities coming from inventory receipts
   (moving-average cost). Not shown (not built): RFQ, bid comparison, PO → finance commitment. */
import React from 'react';
import { ShoppingCart, ChevronDown, Check, Lock, PackageCheck, User, Send } from 'lucide-react';
import { T, FONT, num } from './theme';

const card: React.CSSProperties = {
  background: 'rgba(17,17,19,0.95)', border: `1px solid ${T.lineStrong}`, borderRadius: 14, fontFamily: FONT, color: T.fg,
  boxShadow: '0 40px 100px rgba(0,0,0,.6)', fontFeatureSettings: '"cv11", "ss01"', overflow: 'hidden',
};
const typed = (s: string, p: number) => s.slice(0, Math.round(s.length * Math.min(1, Math.max(0, p))));

const Field: React.FC<{ label: string; value: string; focus?: boolean; caret?: boolean; w?: string; suffix?: React.ReactNode }> = ({ label, value, focus, caret, w, suffix }) => (
  <div style={{ display: 'flex', flexDirection: 'column', gap: 6, width: w }}>
    <span style={{ fontSize: 12, color: T.fg2 }}>{label}</span>
    <div style={{
      height: 38, borderRadius: 8, border: `1px solid ${focus ? T.accent : '#3a3a40'}`, background: T.bg, display: 'flex', alignItems: 'center', padding: '0 12px', fontSize: 14,
      boxShadow: focus ? '0 0 0 3px rgba(34,166,144,.28)' : undefined, ...num,
    }}>
      <span style={{ flex: 1, whiteSpace: 'nowrap', overflow: 'hidden' }}>{value}{focus && caret && <span style={{ display: 'inline-block', width: 1.5, height: 17, background: T.accentText, verticalAlign: -3, marginLeft: 1 }} />}</span>
      {suffix}
    </div>
  </div>
);

export const RequisitionForm: React.FC<{ item: number; qty: number; date: number; open: number; selected: boolean; press: number; submitted: boolean; focus: string | null; caret: boolean; w?: number }> = ({ item, qty, date, open, selected, press, submitted, focus, caret, w = 720 }) => (
  <div style={{ ...card, width: w, overflow: 'visible' }}>
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '16px 22px', borderBottom: `1px solid ${T.line}` }}>
      <ShoppingCart size={17} color={T.accentText} />
      <span style={{ fontSize: 17, fontWeight: 600 }}>New purchase requisition</span>
      <div style={{ flex: 1 }} />
      <span style={{ ...num, fontSize: 12.5, color: T.fg3 }}>PR-2026-0731</span>
    </div>
    <div style={{ padding: '18px 22px 20px', display: 'flex', flexDirection: 'column', gap: 16 }}>
      <Field label="Item" value={typed('Gate valve 8" class 600 — package V-07', item)} focus={focus === 'item'} caret={caret} />
      <div style={{ display: 'flex', gap: 14 }}>
        <Field w="30%" label="Quantity" value={typed('48', qty)} focus={focus === 'qty'} caret={caret} suffix={<span style={{ color: T.fg3, fontSize: 12 }}>pcs</span>} />
        <Field w="34%" label="Needed on site" value={typed('15 Mar 2027', date)} focus={focus === 'date'} caret={caret} />
        <div style={{ flex: 1, position: 'relative' }}>
          <Field label="Project / cost centre" value={selected ? 'NGP-T2 · Area 30' : ''} focus={focus === 'project'} suffix={<ChevronDown size={15} color={T.fg3} />} />
          {open > 0 && (
            <div style={{ position: 'absolute', left: 0, right: 0, top: 70, background: T.surface2, border: `1px solid ${T.lineStrong}`, borderRadius: 10, padding: 6, zIndex: 3,
              boxShadow: '0 20px 40px rgba(0,0,0,.5)', opacity: Math.min(1, open * 2), transform: `translateY(${(1 - Math.min(1, open * 2)) * -8}px)` }}>
              {['NGP-T2 · Area 20', 'NGP-T2 · Area 30', 'NGP-T2 · Area 40', 'Head office · IT'].map((o, i) => (
                <div key={o} style={{ padding: '8px 10px', borderRadius: 6, fontSize: 13, background: i === 1 && open > 0.6 ? T.accentSoft : 'transparent', color: i === 1 && open > 0.6 ? T.accentText : T.fg }}>{o}</div>
              ))}
            </div>
          )}
        </div>
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginTop: 4 }}>
        <div style={{ flex: 1, fontSize: 12.5, color: T.fg2, opacity: qty >= 1 ? 1 : 0, ...num }}>Estimated <b style={{ color: T.fg, fontSize: 15 }}>€412,800</b> · route chosen by amount</div>
        <div style={{
          display: 'flex', alignItems: 'center', gap: 7, height: 38, padding: '0 18px', borderRadius: 8, fontSize: 14, fontWeight: 600,
          background: submitted ? T.infoSoft : T.accent, color: submitted ? T.info : '#04110e', transform: `scale(${1 - 0.05 * press})`,
        }}>{submitted ? 'In approval' : <><Send size={15} /> Submit</>}</div>
      </div>
    </div>
  </div>
);

export const ROUTE = [
  { role: 'Buyer', who: 'M. Laurent' },
  { role: 'Procurement manager', who: 'S. Novak' },
  { role: 'Project manager', who: 'A. Haddad' },
  { role: 'Finance director', who: '> €250k', cond: true },
];

export const ApprovalRoute: React.FC<{ lit: number[]; w?: number }> = ({ lit, w = 980 }) => (
  <div style={{ ...card, width: w, padding: '18px 24px 22px' }}>
    <div style={{ fontSize: 13, color: T.fg2, marginBottom: 16, display: 'flex', gap: 8 }}><b style={{ color: T.fg, fontWeight: 600 }}>PO-2026-0418</b> approval route <span style={{ color: T.fg3 }}>· chosen by amount · each stage a different person</span></div>
    <div style={{ display: 'flex', alignItems: 'center' }}>
      {ROUTE.map((s, i) => {
        const p = Math.min(1, Math.max(0, lit[i] ?? 0));
        return (
          <React.Fragment key={s.role}>
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8, width: 150 }}>
              <div style={{
                width: 44, height: 44, borderRadius: 22, display: 'flex', alignItems: 'center', justifyContent: 'center',
                background: p > 0.5 ? T.accent : T.surface2, border: `1.5px solid ${p > 0.5 ? T.accent : T.lineStrong}`, color: p > 0.5 ? '#04110e' : T.fg3,
                boxShadow: p > 0.5 ? `0 0 ${24 * (1 - Math.abs(p - 0.75) * 2)}px rgba(45,212,191,.6)` : undefined, transform: `scale(${1 + 0.12 * Math.sin(Math.min(1, p) * Math.PI)})`,
              }}>{p > 0.5 ? <Check size={20} /> : <User size={18} />}</div>
              <div style={{ fontSize: 13, fontWeight: 600, textAlign: 'center' }}>{s.role}</div>
              <div style={{ fontSize: 11.5, color: s.cond ? T.warning : T.fg3 }}>{s.who}</div>
            </div>
            {i < ROUTE.length - 1 && (
              <div style={{ flex: 1, height: 2, background: T.lineStrong, position: 'relative', marginBottom: 46 }}>
                <div style={{ position: 'absolute', inset: 0, width: `${Math.min(1, Math.max(0, (lit[i + 1] ?? 0) * 2)) * 100}%`, background: T.logoBeam, boxShadow: '0 0 10px rgba(45,212,191,.8)' }} />
              </div>
            )}
          </React.Fragment>
        );
      })}
    </div>
  </div>
);

export const PoCard: React.FC<{ approved: number; w?: number }> = ({ approved, w = 560 }) => (
  <div style={{ ...card, width: w }}>
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '14px 20px', borderBottom: `1px solid ${T.line}` }}>
      <span style={{ ...num, fontSize: 15, fontWeight: 600 }}>PO-2026-0418</span>
      <span style={{ fontSize: 12.5, color: T.fg3 }}>Sample Valves Europe (fictional)</span>
      <div style={{ flex: 1 }} />
      <span style={{
        display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 600, padding: '4px 9px', borderRadius: 6,
        color: approved > 0.5 ? T.success : T.info, background: approved > 0.5 ? T.successSoft : T.infoSoft, transform: `scale(${approved > 0.5 ? 0.9 + 0.1 * Math.min(1, (approved - 0.5) * 4) : 1})`,
      }}>{approved > 0.5 ? <><Lock size={12} /> Approved · locked</> : 'In approval · stage 4/4'}</span>
    </div>
    <div style={{ padding: '14px 20px', display: 'grid', gridTemplateColumns: '1fr auto', rowGap: 8, fontSize: 13, ...num }}>
      <span style={{ color: T.fg2 }}>Gate valve 8" class 600 × 48</span><span>€398,400</span>
      <span style={{ color: T.fg2 }}>Inspection &amp; certificates</span><span>€14,400</span>
      <span style={{ fontWeight: 600 }}>Total</span><span style={{ fontWeight: 600, fontSize: 16 }}>€412,800</span>
    </div>
    <div style={{ padding: '0 20px 14px', fontSize: 11.5, color: T.fg3 }}>A change after approval opens a revision.</div>
  </div>
);

export const ReceiptCard: React.FC<{ received: number; w?: number }> = ({ received, w = 520 }) => {
  const n = Math.round(48 * received);
  return (
    <div style={{ ...card, width: w, padding: '16px 20px' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <PackageCheck size={17} color={T.accentText} />
        <span style={{ fontSize: 14.5, fontWeight: 600 }}>Goods receipt GR-2026-1093</span>
        <div style={{ flex: 1 }} />
        <span style={{ fontSize: 12, color: T.fg3 }}>Warehouse W-02 · laydown area 30</span>
      </div>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, marginTop: 12, ...num }}>
        <span style={{ fontSize: 30, fontWeight: 600, letterSpacing: -0.5, color: n === 48 ? T.accentText : T.fg }}>{n}</span>
        <span style={{ fontSize: 15, color: T.fg2 }}>/ 48 received against PO-2026-0418</span>
      </div>
      <div style={{ height: 6, borderRadius: 3, background: T.surface3, marginTop: 10, overflow: 'hidden' }}>
        <div style={{ height: '100%', width: `${received * 100}%`, background: T.accent }} />
      </div>
      <div style={{ fontSize: 12, color: T.fg2, marginTop: 10, ...num }}>Stock card updated · moving-average cost €8,300.00 / pc</div>
    </div>
  );
};
