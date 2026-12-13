/* Finance and equipment, as built in PAX:
   - equipment usage hours accepted from approved daily reports (modules/equipment, site.report.approved)
   - monthly internal hire run: preview, then post to finance (ADR-095, commit 06a1398)
   - vouchers draft → checked → posted, the poster different from the author (pages/finance/*)
   - contract progress certificate → finance voucher (contracts.service requestPosting)
   - project P&L (pages/finance/project-pnl.tsx). Values are synthetic. */
import React from 'react';
import { Truck, Receipt, Check, FileCheck2, BarChart3, Clock, Layers } from 'lucide-react';
import { T, FONT, num } from './theme';

const card: React.CSSProperties = {
  background: 'rgba(17,17,19,0.95)', border: `1px solid ${T.lineStrong}`, borderRadius: 14, fontFamily: FONT, color: T.fg,
  boxShadow: '0 40px 100px rgba(0,0,0,.6)', fontFeatureSettings: '"cv11", "ss01"', overflow: 'hidden',
};
const eur = (v: number) => `€${Math.round(v).toLocaleString('en-US')}`;

export const UsageCard: React.FC<{ accepted: number; w?: number }> = ({ accepted, w = 520 }) => (
  <div style={{ ...card, width: w, padding: '16px 20px' }}>
    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
      <Truck size={17} color={T.accentText} />
      <span style={{ fontSize: 14.5, fontWeight: 600 }}>Crawler crane CC-250</span>
      <div style={{ flex: 1 }} />
      <span style={{ fontSize: 12, color: T.fg3 }}>assigned to NGP-T2</span>
    </div>
    <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, marginTop: 12, ...num }}>
      <span style={{ fontSize: 30, fontWeight: 600, letterSpacing: -0.5, color: accepted > 0.5 ? T.accentText : T.fg }}>{accepted > 0.5 ? '9.5 h' : '—'}</span>
      <span style={{ fontSize: 13, color: T.fg2 }}>usage · 14 Dec</span>
    </div>
    <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: accepted > 0.5 ? T.success : T.fg3, marginTop: 8 }}>
      {accepted > 0.5 ? <Check size={13} /> : <Clock size={13} />}{accepted > 0.5 ? 'Accepted from approved daily report DR-2026-0912' : 'Waiting for the daily report approval'}
    </div>
  </div>
);

const HIRE = [
  { m: 'CC-250 Crawler crane', h: 212, r: 210 },
  { m: 'CC-180 Crawler crane', h: 196, r: 175 },
  { m: 'TH-04 Telehandler', h: 186, r: 62 },
  { m: 'EX-12 Excavator 30 t', h: 240, r: 95 },
  { m: 'DT-07 Dump truck', h: 228, r: 58 },
  { m: 'WG-03 Welding set ×6', h: 1040, r: 14 },
];
export const HIRE_TOTAL = HIRE.reduce((s, x) => s + x.h * x.r, 0);

export const HireRunDialog: React.FC<{ rows: number; press: number; posted: boolean; w?: number }> = ({ rows, press, posted, w = 1060 }) => (
  <div style={{ ...card, width: w }}>
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '16px 22px', borderBottom: `1px solid ${T.line}` }}>
      <Truck size={17} color={T.accentText} />
      <span style={{ fontSize: 17, fontWeight: 600 }}>Monthly internal hire — December 2026</span>
      <span style={{ fontSize: 12.5, color: T.fg3, marginLeft: 6 }}>NGP-T2 · approved rates · accepted hours only</span>
      <div style={{ flex: 1 }} />
      <span style={{ fontSize: 12, fontWeight: 600, padding: '4px 9px', borderRadius: 6, color: posted ? T.success : T.fg2, background: posted ? T.successSoft : T.surface2 }}>{posted ? 'Posted to finance' : 'Preview'}</span>
    </div>
    <div style={{ display: 'grid', gridTemplateColumns: '1fr 120px 120px 150px', padding: '9px 22px', fontSize: 11.5, color: T.fg3, borderBottom: `1px solid ${T.line}`, background: T.surface }}>
      <span>Machine</span><span style={{ textAlign: 'right' }}>Hours</span><span style={{ textAlign: 'right' }}>Rate / h</span><span style={{ textAlign: 'right' }}>Amount</span>
    </div>
    {HIRE.map((x, i) => {
      const v = Math.min(1, Math.max(0, rows * HIRE.length - i));
      return (
        <div key={x.m} style={{ display: 'grid', gridTemplateColumns: '1fr 120px 120px 150px', alignItems: 'center', padding: '0 22px', height: 40, fontSize: 13.5, borderBottom: '1px solid #1a1a1d', opacity: v, transform: `translateY(${(1 - v) * 8}px)`, ...num }}>
          <span>{x.m}</span><span style={{ textAlign: 'right', color: T.fg2 }}>{x.h.toLocaleString('en-US')}</span>
          <span style={{ textAlign: 'right', color: T.fg2 }}>{eur(x.r)}</span><span style={{ textAlign: 'right' }}>{eur(x.h * x.r)}</span>
        </div>
      );
    })}
    <div style={{ display: 'flex', alignItems: 'center', padding: '14px 22px', gap: 14 }}>
      <span style={{ fontSize: 12.5, color: T.fg3, flex: 1 }}>Only the difference since the last run is posted · closed period goes to the first open one</span>
      <span style={{ ...num, fontSize: 18, fontWeight: 600 }}>{eur(HIRE_TOTAL * Math.min(1, rows))}</span>
      <div style={{ height: 36, padding: '0 16px', borderRadius: 8, display: 'flex', alignItems: 'center', gap: 6, fontSize: 13.5, fontWeight: 600, background: posted ? T.successSoft : T.accent, color: posted ? T.success : '#04110e', transform: `scale(${1 - 0.05 * press})` }}>
        {posted ? <><Check size={15} /> Posted</> : 'Post to finance'}</div>
    </div>
  </div>
);

export const VoucherCard: React.FC<{ stage: number; w?: number }> = ({ stage, w = 600 }) => {
  const steps = ['Draft', 'Checked', 'Posted'];
  return (
    <div style={{ ...card, width: w }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '14px 20px', borderBottom: `1px solid ${T.line}` }}>
        <Receipt size={16} color={T.accentText} />
        <span style={{ ...num, fontSize: 15, fontWeight: 600 }}>Voucher JV-2026-1207</span>
        <span style={{ fontSize: 12, color: T.fg3 }}>source: equipment hire · Dec 2026</span>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 110px 110px', padding: '8px 20px', fontSize: 11.5, color: T.fg3 }}><span>Account · detail</span><span style={{ textAlign: 'right' }}>Debit</span><span style={{ textAlign: 'right' }}>Credit</span></div>
      {[['Equipment hire cost · project NGP-T2', HIRE_TOTAL, 0], ['Equipment hire recovery · machine pool', 0, HIRE_TOTAL]].map(([a, d, c]) => (
        <div key={a as string} style={{ display: 'grid', gridTemplateColumns: '1fr 110px 110px', padding: '0 20px', height: 38, alignItems: 'center', fontSize: 13, borderTop: '1px solid #1a1a1d', ...num }}>
          <span>{a}</span><span style={{ textAlign: 'right' }}>{d ? eur(d as number) : ''}</span><span style={{ textAlign: 'right' }}>{c ? eur(c as number) : ''}</span>
        </div>
      ))}
      <div style={{ display: 'flex', alignItems: 'center', padding: '14px 20px', gap: 8, borderTop: `1px solid ${T.line}` }}>
        {steps.map((s, i) => {
          const on = stage >= i;
          return (
            <React.Fragment key={s}>
              <span style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12.5, fontWeight: 600, padding: '4px 10px', borderRadius: 6,
                color: on ? (i === 2 ? T.success : T.accentText) : T.fg3, background: on ? (i === 2 ? T.successSoft : T.accentSoft) : T.surface2 }}>
                {on && <Check size={12} />}{s}</span>
              {i < 2 && <span style={{ width: 22, height: 1.5, background: stage > i ? T.accentText : T.lineStrong }} />}
            </React.Fragment>
          );
        })}
        <div style={{ flex: 1 }} />
        <span style={{ fontSize: 11.5, color: T.fg3 }}>poster ≠ author</span>
      </div>
    </div>
  );
};

export const CertificateCard: React.FC<{ approved: number; w?: number }> = ({ approved, w = 520 }) => (
  <div style={{ ...card, width: w, padding: '16px 20px' }}>
    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
      <FileCheck2 size={17} color={T.accentText} />
      <span style={{ fontSize: 14.5, fontWeight: 600 }}>Progress certificate PC-07 · client contract</span>
    </div>
    <div style={{ display: 'grid', gridTemplateColumns: '1fr auto', rowGap: 6, marginTop: 12, fontSize: 13, ...num }}>
      <span style={{ color: T.fg2 }}>Gross to date</span><span>€104,850,000</span>
      <span style={{ color: T.fg2 }}>Retention 5% · advance recovery</span><span>−€8,912,250</span>
      <span style={{ fontWeight: 600 }}>Net this certificate</span><span style={{ fontWeight: 600 }}>€3,420,600</span>
    </div>
    <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: approved > 0.5 ? T.success : T.fg3, marginTop: 10 }}>
      <Check size={13} /> {approved > 0.5 ? 'Approved (four eyes) · voucher created in finance' : 'Prepared · waiting for approval'}
    </div>
  </div>
);

const CATS = [
  { c: 'Labour', b: 38.2, a: 36.9 },
  { c: 'Equipment', b: 14.6, a: 15.1 },
  { c: 'Materials', b: 61.4, a: 57.8 },
  { c: 'Subcontracts', b: 29.8, a: 27.4 },
];
export const PnlCard: React.FC<{ grow: number; w?: number }> = ({ grow, w = 600 }) => {
  const max = 64;
  return (
    <div style={{ ...card, width: w, padding: '16px 20px 18px' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <BarChart3 size={17} color={T.accentText} />
        <span style={{ fontSize: 14.5, fontWeight: 600 }}>Project P&amp;L — NGP-T2</span>
        <div style={{ flex: 1 }} />
        <span style={{ display: 'flex', gap: 12, fontSize: 11.5, color: T.fg2 }}>
          <span style={{ display: 'flex', alignItems: 'center', gap: 5 }}><span style={{ width: 10, height: 10, borderRadius: 2, background: T.vizBaseline }} />Budget</span>
          <span style={{ display: 'flex', alignItems: 'center', gap: 5 }}><span style={{ width: 10, height: 10, borderRadius: 2, background: T.vizPrimaryHi }} />Actual</span>
        </span>
      </div>
      <div style={{ display: 'flex', gap: 22, margin: '12px 0 14px', ...num }}>
        <div><div style={{ fontSize: 11.5, color: T.fg3 }}>Revenue certified</div><div style={{ fontSize: 22, fontWeight: 600 }}>€104.9M</div></div>
        <div><div style={{ fontSize: 11.5, color: T.fg3 }}>Cost to date</div><div style={{ fontSize: 22, fontWeight: 600 }}>€137.2M</div></div>
        <div><div style={{ fontSize: 11.5, color: T.fg3 }}>EAC</div><div style={{ fontSize: 22, fontWeight: 600 }}>€247.1M</div></div>
      </div>
      {CATS.map((x, i) => {
        const g = Math.min(1, Math.max(0, grow * 1.4 - i * 0.12));
        return (
          <div key={x.c} style={{ display: 'grid', gridTemplateColumns: '100px 1fr 70px', alignItems: 'center', gap: 10, height: 30, fontSize: 12.5, ...num }}>
            <span style={{ color: T.fg2 }}>{x.c}</span>
            <div style={{ position: 'relative', height: 14 }}>
              <div style={{ position: 'absolute', left: 0, top: 0, height: 6, width: `${(x.b / max) * 100 * g}%`, background: T.vizBaseline, borderRadius: 2 }} />
              <div style={{ position: 'absolute', left: 0, top: 8, height: 6, width: `${(x.a / max) * 100 * g}%`, background: T.vizPrimaryHi, borderRadius: 2 }} />
            </div>
            <span style={{ textAlign: 'right' }}>€{(x.a * g).toFixed(1)}M</span>
          </div>
        );
      })}
    </div>
  );
};

/* Small module chip for the integrated-platform constellation. */
export const ModuleChip: React.FC<{ icon: React.ReactNode; name: string; line: string; on: number }> = ({ icon, name, line, on }) => (
  <div style={{ ...card, width: 420, padding: '16px 20px', display: 'flex', alignItems: 'center', gap: 14, borderColor: on > 0.5 ? '#1d4a42' : T.lineStrong }}>
    <div style={{ width: 46, height: 46, borderRadius: 12, background: on > 0.5 ? T.accentSoft : T.surface2, color: on > 0.5 ? T.accentText : T.fg2, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{icon}</div>
    <div><div style={{ fontSize: 22, fontWeight: 600, letterSpacing: -0.3 }}>{name}</div><div style={{ fontSize: 14, color: T.fg2, marginTop: 2 }}>{line}</div></div>
  </div>
);

/* PAX Core, as on the website's ecosystem wheel: the centre every module is built on (company-core: companies,
   legal entities, people, roles and permissions, project register). */
export const CoreBadge: React.FC<{ pulse: number }> = ({ pulse }) => (
  <div style={{ width: 560, height: 560, borderRadius: 280, position: 'relative', fontFamily: FONT, color: T.fg, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
    background: 'radial-gradient(circle at 50% 40%, #12302b 0%, #0b1513 55%, #070b0a 100%)', border: `2px solid ${T.accent}`,
    boxShadow: `0 0 ${60 + 80 * pulse}px rgba(45,212,191,${0.25 + 0.35 * pulse}), inset 0 0 80px rgba(45,212,191,.12)` }}>
    <div style={{ position: 'absolute', inset: 26, borderRadius: '50%', border: '1px solid rgba(45,212,191,.28)' }} />
    <div style={{ width: 92, height: 92, borderRadius: 24, background: T.accentSoft, border: '1px solid #1d4a42', display: 'flex', alignItems: 'center', justifyContent: 'center', color: T.logoBeam, marginBottom: 22 }}>
      <Layers size={48} />
    </div>
    <div style={{ fontSize: 58, fontWeight: 600, letterSpacing: -1 }}>PAX Core</div>
    <div style={{ fontSize: 22, color: T.fg2, marginTop: 10 }}>companies · people · roles · projects</div>
    <div style={{ fontSize: 18, color: T.accentText, marginTop: 18, padding: '6px 16px', borderRadius: 20, background: T.accentSoft }}>included with every module</div>
  </div>
);
