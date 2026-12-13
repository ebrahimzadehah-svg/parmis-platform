/* Floating panels around the schedule. Each is a real PAX surface:
   - ApprovalCard: "Progress for approval" queue (pages/schedule/proposals.tsx) fed by site.progress.reported
   - SCurveCard: planned / actual S-curve (project dashboard, pages/project.tsx)
   - KpiCard: SPI / CPI from Cost & EVM (pages/schedule/cost.tsx)
   - NetworkCard: network diagram view (pages/schedule/views.tsx) */
import React from 'react';
import { Check, ClipboardList, ArrowRight, Undo2, TrendingUp } from 'lucide-react';
import { T, FONT, num } from './theme';
import { KPI, SCURVE, UPDATE } from '../data/project';

const card: React.CSSProperties = {
  background: 'rgba(17,17,19,0.94)', border: `1px solid ${T.lineStrong}`, borderRadius: 14, fontFamily: FONT, color: T.fg,
  boxShadow: '0 40px 100px rgba(0,0,0,.6), 0 0 0 1px rgba(255,255,255,.03) inset', fontFeatureSettings: '"cv11", "ss01"', overflow: 'hidden',
};

export const ApprovalCard: React.FC<{ press: number; approved: number; w?: number }> = ({ press, approved, w = 520 }) => (
  <div style={{ ...card, width: w, padding: 0 }}>
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '16px 20px', borderBottom: `1px solid ${T.line}` }}>
      <ClipboardList size={16} color={T.accentText} />
      <span style={{ fontSize: 14, fontWeight: 600 }}>Progress for approval</span>
      <div style={{ flex: 1 }} />
      <span style={{ fontSize: 12, color: T.fg3 }}>from site · daily report</span>
    </div>
    <div style={{ padding: '16px 20px 18px' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, color: T.fg3, ...num }}>
        <span style={{ color: T.fg2 }}>{UPDATE.report}</span><span>·</span><span>Area 30 · Pipe rack PR-03</span>
      </div>
      <div style={{ fontSize: 16, fontWeight: 600, marginTop: 6, color: T.danger }}>3.2 Pipe rack PR-03 — steel erection</div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 14, marginTop: 14 }}>
        <div style={{ ...num, fontSize: 30, fontWeight: 600, color: T.fg2, letterSpacing: -0.5 }}>{UPDATE.from}%</div>
        <ArrowRight size={20} color={T.fg3} />
        <div style={{ ...num, fontSize: 30, fontWeight: 600, color: T.accentText, letterSpacing: -0.5 }}>{UPDATE.to}%</div>
        <div style={{ flex: 1 }} />
        <div style={{ fontSize: 12.5, color: T.fg2, textAlign: 'right', lineHeight: 1.5 }}>{UPDATE.qty}<br /><span style={{ color: T.fg3 }}>reported by site · 14 Dec</span></div>
      </div>
      <div style={{ height: 6, borderRadius: 3, background: T.surface3, marginTop: 14, overflow: 'hidden' }}>
        <div style={{ height: '100%', width: `${UPDATE.from + (UPDATE.to - UPDATE.from) * approved}%`, background: approved > 0.98 ? T.accent : T.vizCritical, transition: 'none' }} />
      </div>
      <div style={{ display: 'flex', gap: 10, marginTop: 16, alignItems: 'center' }}>
        {approved < 0.5 ? (
          <>
            <div style={{
              display: 'flex', alignItems: 'center', gap: 7, height: 34, padding: '0 16px', borderRadius: 7, background: T.accent, color: '#04110e', fontSize: 13.5, fontWeight: 600,
              transform: `scale(${1 - 0.06 * press})`, boxShadow: press ? `0 0 0 ${4 * press}px rgba(34,166,144,.25)` : undefined,
            }}><Check size={15} /> Approve</div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 7, height: 34, padding: '0 14px', borderRadius: 7, border: `1px solid ${T.line}`, color: T.fg2, fontSize: 13.5 }}><Undo2 size={14} /> Return</div>
          </>
        ) : (
          <div style={{
            display: 'flex', alignItems: 'center', gap: 7, height: 30, padding: '0 12px', borderRadius: 6, background: T.successSoft, color: T.success, fontSize: 13, fontWeight: 600,
            transform: `scale(${0.9 + 0.1 * Math.min(1, (approved - 0.5) * 4)})`,
          }}><Check size={14} /> Approved · schedule recalculated</div>
        )}
      </div>
    </div>
  </div>
);

/* S-curve: hairline chart, planned (dashed), actual (solid), extends at the update. */
export const SCurveCard: React.FC<{ extend: number; draw: number; w?: number; h?: number }> = ({ extend, draw, w = 560, h = 330 }) => {
  const pw = w - 64;
  const ph = h - 120;
  const px = (i: number) => 40 + (i / 36) * pw;
  const py = (v: number) => 70 + ph - (v / 100) * ph;
  const planned = SCURVE.planned.slice(0, Math.max(2, Math.round(draw * 37)));
  const pPath = planned.map((v, i) => `${i ? 'L' : 'M'}${px(i).toFixed(1)} ${py(v).toFixed(1)}`).join(' ');
  const act = SCURVE.actual.slice(0, Math.max(2, Math.round(Math.min(1, draw * 2.4) * SCURVE.actual.length)));
  const lastI = act.length - 1;
  const lastV = lastI === SCURVE.actual.length - 1 ? SCURVE.actual[lastI] + (SCURVE.actualAfter - SCURVE.actual[lastI]) * extend : act[lastI];
  const aPts = act.map((v, i) => [px(i), py(i === lastI ? lastV : v)]);
  const aPath = aPts.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(' ');
  const area = `${aPath} L${aPts[aPts.length - 1][0]} ${py(0)} L${px(0)} ${py(0)}Z`;
  const pct = lastV;
  return (
    <div style={{ ...card, width: w, height: h }}>
      <div style={{ display: 'flex', alignItems: 'baseline', padding: '16px 20px 0' }}>
        <div>
          <div style={{ fontSize: 13, color: T.fg2 }}>Progress — S-curve</div>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, marginTop: 4 }}>
            <span style={{ ...num, fontSize: 28, fontWeight: 600, letterSpacing: -0.6 }}>{pct.toFixed(1)}%</span>
            <span style={{ ...num, fontSize: 13, color: T.fg3 }}>actual · planned {KPI.plannedPct.toFixed(1)}%</span>
          </div>
        </div>
        <div style={{ flex: 1 }} />
        <div style={{ display: 'flex', gap: 14, fontSize: 11.5, color: T.fg2 }}>
          <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}><span style={{ width: 14, borderTop: `1.5px dashed ${T.vizSecondary}` }} />Planned</span>
          <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}><span style={{ width: 14, borderTop: `2px solid ${T.accentText}` }} />Actual</span>
        </div>
      </div>
      <svg width={w} height={h - 60} style={{ position: 'absolute', marginTop: -10 }}>
        <defs>
          <linearGradient id="sc-area" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor={T.accentText} stopOpacity="0.22" /><stop offset="1" stopColor={T.accentText} stopOpacity="0" /></linearGradient>
        </defs>
        {[0, 25, 50, 75, 100].map((v) => (
          <g key={v}><line x1={40} x2={40 + pw} y1={py(v)} y2={py(v)} stroke={T.vizGrid} />
            <text x={32} y={py(v) + 4} fontSize={10} fill={T.fg3} textAnchor="end" fontFamily={FONT}>{v}</text></g>
        ))}
        {['2026', '2027', '2028', '2029'].map((y, k) => <text key={y} x={px(k * 12 - 0) + (k === 0 ? 0 : 0)} y={py(0) + 18} fontSize={10} fill={T.fg3} fontFamily={FONT}>{y}</text>)}
        <path d={area} fill="url(#sc-area)" />
        <path d={pPath} fill="none" stroke={T.vizSecondary} strokeWidth={1.5} strokeDasharray="4 4" />
        <path d={aPath} fill="none" stroke={T.accentText} strokeWidth={2.2} />
        <circle cx={aPts[aPts.length - 1][0]} cy={aPts[aPts.length - 1][1]} r={4 + 3 * extend * (1 - extend) * 4} fill={T.accentText} />
        <circle cx={aPts[aPts.length - 1][0]} cy={aPts[aPts.length - 1][1]} r={10} fill="none" stroke={T.accentText} strokeOpacity={0.35} />
      </svg>
    </div>
  );
};

export const KpiCard: React.FC<{ t: number; w?: number }> = ({ t, w = 470 }) => {
  const spi = KPI.spiFrom + (KPI.spiTo - KPI.spiFrom) * t;
  const tile = (label: string, value: string, sub: string, tone?: string, delta?: string) => (
    <div style={{ flex: 1, padding: '14px 16px', borderRight: `1px solid ${T.line}` }}>
      <div style={{ fontSize: 11.5, color: T.fg3 }}>{label}</div>
      <div style={{ ...num, fontSize: 26, fontWeight: 600, marginTop: 4, color: tone ?? T.fg, letterSpacing: -0.5 }}>{value}</div>
      <div style={{ fontSize: 11.5, color: T.fg2, marginTop: 2, display: 'flex', gap: 6, alignItems: 'center', ...num }}>
        {delta && <span style={{ color: T.success, display: 'flex', alignItems: 'center', gap: 3 }}><TrendingUp size={12} />{delta}</span>}{sub}</div>
    </div>
  );
  return (
    <div style={{ ...card, width: w, display: 'flex' }}>
      {tile('SPI', spi.toFixed(2), 'schedule', spi < 0.95 ? T.warning : T.fg, t > 0.5 ? '+0.02' : undefined)}
      {tile('CPI', KPI.cpi.toFixed(2), 'cost', T.fg)}
      {tile('Budget', '€250.0M', 'BAC · EAC €247.1M')}
    </div>
  );
};

/* Network diagram: activities as nodes, logic as connectors (critical in the critical colour). */
export const NetworkCard: React.FC<{ draw: number; w?: number; h?: number }> = ({ draw, w = 640, h = 300 }) => {
  const nodes = [
    { id: '1.2', x: 30, y: 40, c: true, t: 'Iso. Area 30' }, { id: '3.2', x: 30, y: 170, c: true, t: 'PR-03 steel' },
    { id: '3.3', x: 230, y: 105, c: true, t: 'Piping erection' }, { id: '2.2', x: 230, y: 220, c: true, t: 'K-201 FAT' },
    { id: '3.5', x: 430, y: 220, c: true, t: 'K-201 set' }, { id: '3.6', x: 430, y: 60, c: true, t: 'Hydrotest' },
    { id: '3.7', x: 230, y: 10, c: false, t: 'Cable pulling' },
  ];
  const links = [['1.2', '3.3'], ['3.2', '3.3'], ['3.3', '3.6'], ['2.2', '3.5'], ['3.5', '3.6'], ['3.7', '3.6']];
  const pos = new Map(nodes.map((n) => [n.id, n]));
  return (
    <div style={{ ...card, width: w, height: h, position: 'relative' }}>
      <div style={{ padding: '14px 18px', fontSize: 13, color: T.fg2 }}>Network diagram · critical path</div>
      <svg width={w} height={h} style={{ position: 'absolute', left: 0, top: 30 }}>
        {links.map(([a, b], k) => {
          const A = pos.get(a)!; const Bn = pos.get(b)!;
          const x1 = A.x + 150, y1 = A.y + 22, x2 = Bn.x + 10, y2 = Bn.y + 22;
          const len = 400;
          const crit = A.c && Bn.c;
          return <path key={k} d={`M${x1} ${y1} C${x1 + 40} ${y1} ${x2 - 40} ${y2} ${x2} ${y2}`} fill="none" stroke={crit ? T.vizCritical : '#5b6660'} strokeWidth={1.4}
            strokeDasharray={len} strokeDashoffset={len * (1 - Math.min(1, Math.max(0, draw * 1.6 - k * 0.1)))} />;
        })}
      </svg>
      {nodes.map((n, k) => (
        <div key={n.id} style={{
          position: 'absolute', left: n.x + 10, top: n.y + 30, width: 140, height: 44, borderRadius: 8, border: `1px solid ${n.c ? '#5a3431' : T.line}`,
          background: T.surface2, padding: '6px 10px', opacity: Math.min(1, Math.max(0, draw * 2 - k * 0.12)),
        }}>
          <div style={{ ...num, fontSize: 10.5, color: n.c ? T.danger : T.fg3 }}>{n.id}</div>
          <div style={{ fontSize: 12, color: T.fg, whiteSpace: 'nowrap' }}>{n.t}</div>
        </div>
      ))}
    </div>
  );
};
