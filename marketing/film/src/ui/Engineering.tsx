/* Engineering & document control, as built in PAX (pages/engineering/*, ADR-089):
   document register (MDR) with revisions, review status and the client's code; sheet viewer for image/PDF sheets with
   revision compare (red = removed, blue = added) and markup boxes; transmittal with the client's answer per line.
   The drawing is an original synthetic sheet (PAX shows images/PDF, not native CAD). */
import React from 'react';
import { FileText, Send, CheckCircle2, MessageSquare, GitCompare, Stamp } from 'lucide-react';
import { T, FONT, num } from './theme';

const card: React.CSSProperties = {
  background: 'rgba(17,17,19,0.95)', border: `1px solid ${T.lineStrong}`, borderRadius: 14, fontFamily: FONT, color: T.fg,
  boxShadow: '0 40px 100px rgba(0,0,0,.6)', fontFeatureSettings: '"cv11", "ss01"', overflow: 'hidden',
};

const Badge: React.FC<{ tone: 'info' | 'success' | 'warning' | 'neutral' | 'accent'; children: React.ReactNode }> = ({ tone, children }) => {
  const c = { info: [T.info, T.infoSoft], success: [T.success, T.successSoft], warning: [T.warning, T.warningSoft], neutral: [T.fg2, T.surface2], accent: [T.accentText, T.accentSoft] }[tone];
  return <span style={{ fontSize: 11.5, fontWeight: 600, padding: '3px 8px', borderRadius: 5, color: c[0], background: c[1], whiteSpace: 'nowrap' }}>{children}</span>;
};

export const MDR_ROWS = [
  { no: 'NGP-T2-30-PI-DWG-0412', title: 'Piping GA — pipe rack PR-03, level +9.0', d: 'Piping', rev: 'C', st: 'review' },
  { no: 'NGP-T2-30-PI-ISO-1187', title: 'Isometric — 8"-HC-30112-A1A', d: 'Piping', rev: 'B', st: 'approved2' },
  { no: 'NGP-T2-30-ST-DWG-0221', title: 'Steel structure PR-03 — framing', d: 'Structural', rev: '1', st: 'ifc' },
  { no: 'NGP-T2-20-ME-DS-0045', title: 'Datasheet — compressor K-201', d: 'Mechanical', rev: 'D', st: 'review' },
  { no: 'NGP-T2-30-PR-PID-0103', title: 'P&ID — HP separation, train 2', d: 'Process', rev: '2', st: 'ifc' },
  { no: 'NGP-T2-40-EL-SLD-0012', title: 'Single line — substation SS-2', d: 'Electrical', rev: 'B', st: 'returned' },
  { no: 'NGP-T2-30-IN-LD-0310', title: 'Loop diagram — PT-30121', d: 'Instrument', rev: 'A', st: 'draft' },
  { no: 'NGP-T2-20-CV-DWG-0077', title: 'Foundation K-201 — rebar', d: 'Civil', rev: '1', st: 'ifc' },
  { no: 'NGP-T2-30-PI-DWG-0415', title: 'Piping GA — pipe rack PR-03, level +12.0', d: 'Piping', rev: 'B', st: 'approved2' },
  { no: 'NGP-T2-50-HS-PLN-0004', title: 'Fire & gas layout — area 50', d: 'Safety', rev: 'A', st: 'review' },
];

export const MdrPanel: React.FC<{ approved: number; highlight: number; w?: number }> = ({ approved, highlight, w = 1300 }) => {
  const status = (st: string, i: number) => {
    if (i === 0 && approved > 0.5) return <Badge tone="success">Approved · code 1</Badge>;
    return { review: <Badge tone="info">In client review</Badge>, approved2: <Badge tone="success">Approved w/ comments · 2</Badge>, ifc: <Badge tone="accent">Issued for construction</Badge>, returned: <Badge tone="warning">Revise &amp; resubmit · 3</Badge>, draft: <Badge tone="neutral">Draft</Badge> }[st];
  };
  return (
    <div style={{ ...card, width: w }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '16px 22px', borderBottom: `1px solid ${T.line}` }}>
        <FileText size={17} color={T.accentText} />
        <span style={{ fontSize: 17, fontWeight: 600 }}>Document register (MDR)</span>
        <span style={{ ...num, fontSize: 12.5, color: T.fg3, marginLeft: 8 }}>NGP-T2 · 10,482 documents · 31,906 revisions</span>
        <div style={{ flex: 1 }} />
        <span style={{ fontSize: 12, color: T.fg2, border: `1px solid ${T.line}`, borderRadius: 6, padding: '4px 10px' }}>Import Excel</span>
        <span style={{ fontSize: 12, color: '#04110e', background: T.accent, borderRadius: 6, padding: '4px 10px', fontWeight: 600 }}>New transmittal</span>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: '250px 1fr 110px 50px 210px', padding: '9px 22px', fontSize: 11.5, color: T.fg3, borderBottom: `1px solid ${T.line}`, background: T.surface }}>
        <span>Document no.</span><span>Title</span><span>Discipline</span><span>Rev</span><span>Status</span>
      </div>
      {MDR_ROWS.map((r, i) => (
        <div key={r.no} style={{
          display: 'grid', gridTemplateColumns: '250px 1fr 110px 50px 210px', alignItems: 'center', padding: '0 22px', height: 44, fontSize: 13.5,
          borderBottom: '1px solid #1a1a1d', background: i === 0 ? `rgba(34,166,144,${0.14 * highlight})` : 'transparent',
        }}>
          <span style={{ ...num, fontSize: 12.5, color: T.fg2 }}>{r.no}</span>
          <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', paddingRight: 12 }}>{r.title}</span>
          <span style={{ color: T.fg2, fontSize: 12.5 }}>{r.d}</span>
          <span style={{ ...num, fontWeight: 600 }}>{r.rev}</span>
          <span>{status(r.st, i)}</span>
        </div>
      ))}
    </div>
  );
};

/* Original synthetic piping sheet. `which` draws Rev B or Rev C; compare draws both (common grey, removed red, added blue). */
const Drawing: React.FC<{ which: 'B' | 'C' | 'compare'; draw?: number }> = ({ which, draw = 1 }) => {
  const ink = '#d7dde0';
  const common = which === 'compare' ? '#6b7378' : ink;
  const removed = which === 'compare' ? '#ff5a5a' : ink;
  const added = which === 'compare' ? '#4ea3ff' : ink;
  const showB = which !== 'C';
  const showC = which !== 'B';
  const L = 3000;
  const dash = { strokeDasharray: L, strokeDashoffset: L * (1 - draw) };
  return (
    <svg viewBox="0 0 960 600" width="100%" height="100%" style={{ display: 'block' }}>
      <rect x="10" y="10" width="940" height="580" fill="none" stroke="#3b4247" strokeWidth="1.5" />
      {/* grid refs */}
      {Array.from({ length: 8 }, (_, i) => <text key={i} x={70 + i * 115} y={26} fontSize="10" fill="#59626a" fontFamily={FONT}>{i + 1}</text>)}
      <g fill="none" stroke={common} strokeWidth="2.2" style={dash}>
        {/* rack columns and beams */}
        <path d="M80 470 V170 M300 470 V170 M520 470 V170 M740 470 V170" stroke="#4d565c" strokeWidth="3" />
        <path d="M60 170 H780 M60 300 H780" stroke="#4d565c" strokeWidth="3" />
        {/* main header */}
        <path d="M60 250 H780" strokeWidth="5" />
        <path d="M60 210 H420 Q440 210 440 230 V250" />
        <path d="M60 350 H600 Q620 350 620 370 V430 H860" />
        {/* separator vessel */}
        <rect x="820" y="180" width="90" height="230" rx="45" />
      </g>
      {/* Rev B routing (removed in C) */}
      {showB && <path d="M440 300 H560 V390 H700" fill="none" stroke={removed} strokeWidth="3.4" style={dash} />}
      {/* Rev C routing (added) + new valve */}
      {showC && (
        <g fill="none" stroke={added} strokeWidth="3.4" style={dash}>
          <path d="M440 300 H640 V390 H700" />
          <path d="M600 288 L620 300 L600 312 Z M640 288 L620 300 L640 312 Z" strokeWidth="2.4" />
        </g>
      )}
      {/* valves and instruments (common) */}
      <g fill="none" stroke={common} strokeWidth="2" style={dash}>
        <path d="M180 240 L200 250 L180 260 Z M220 240 L200 250 L220 260 Z" />
        <path d="M360 340 L380 350 L360 360 Z M400 340 L380 350 L400 360 Z" />
        <circle cx="260" cy="205" r="20" /><path d="M260 225 V250" strokeDasharray="4 4" />
        <circle cx="690" cy="205" r="20" /><path d="M690 225 V250" strokeDasharray="4 4" />
      </g>
      <g fontFamily={FONT} fontSize="10.5" fill={common === ink ? '#aab3b8' : '#7b858b'} textAnchor="middle">
        <text x="260" y="203">PT</text><text x="260" y="214">30121</text>
        <text x="690" y="203">FT</text><text x="690" y="214">30140</text>
        <text x="865" y="300">V-3010</text>
        <text x="300" y="242" textAnchor="start">12"-HC-30101-A1A</text>
        <text x="200" y="342" textAnchor="start">8"-HC-30112-A1A</text>
      </g>
      {/* title block */}
      <g fontFamily={FONT}>
        <rect x="640" y="480" width="300" height="100" fill="none" stroke="#3b4247" />
        <path d="M640 510 H940 M640 545 H940 M840 545 V580" stroke="#3b4247" />
        <text x="652" y="500" fontSize="11" fill="#8a949a">NORTHGATE ENERGY (DEMO) · NGP-T2</text>
        <text x="652" y="532" fontSize="13" fill="#d7dde0" fontWeight="600">PIPING GA — PIPE RACK PR-03</text>
        <text x="652" y="568" fontSize="11.5" fill="#aab3b8">NGP-T2-30-PI-DWG-0412</text>
        <text x="852" y="568" fontSize="12" fill="#d7dde0" fontWeight="600">REV {which === 'compare' ? 'B→C' : which}</text>
      </g>
    </svg>
  );
};

export const SheetViewer: React.FC<{ which: 'B' | 'C' | 'compare'; draw?: number; markup?: number; w?: number; h?: number }> = ({ which, draw = 1, markup = 0, w = 1000, h = 700 }) => (
  <div style={{ ...card, width: w, height: h, display: 'flex', flexDirection: 'column' }}>
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '12px 18px', borderBottom: `1px solid ${T.line}` }}>
      <span style={{ ...num, fontSize: 13.5, fontWeight: 600 }}>NGP-T2-30-PI-DWG-0412</span>
      <Badge tone={which === 'B' ? 'neutral' : 'info'}>{which === 'compare' ? 'Compare Rev B ↔ Rev C' : `Rev ${which}`}</Badge>
      <div style={{ flex: 1 }} />
      {which === 'compare' && (
        <span style={{ display: 'flex', gap: 12, fontSize: 11.5, color: T.fg2 }}>
          <span><span style={{ color: '#ff5a5a' }}>■</span> removed</span><span><span style={{ color: '#4ea3ff' }}>■</span> added</span>
        </span>
      )}
      <span style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: which === 'compare' ? T.accentText : T.fg2, border: `1px solid ${which === 'compare' ? '#1d4a42' : T.line}`, borderRadius: 6, padding: '4px 9px', background: which === 'compare' ? T.accentSoft : 'transparent' }}>
        <GitCompare size={13} /> Compare</span>
    </div>
    <div style={{ flex: 1, position: 'relative', background: '#0d1012' }}>
      <div style={{ position: 'absolute', inset: 16 }}><Drawing which={which} draw={draw} /></div>
      {markup > 0 && (
        <>
          <div style={{ position: 'absolute', left: '58%', top: '41%', width: '20%', height: '25%', border: `2px solid ${T.warning}`, borderRadius: 4, opacity: Math.min(1, markup * 2), transform: `scale(${0.9 + 0.1 * Math.min(1, markup * 2)})` }} />
          <div style={{ position: 'absolute', left: '64%', top: '13%', width: 300, opacity: Math.min(1, Math.max(0, markup * 2 - 0.6)), background: T.surface2, border: `1px solid ${T.lineStrong}`, borderRadius: 10, padding: '10px 12px', fontSize: 12.5, lineHeight: 1.45 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, color: T.warning, fontWeight: 600, marginBottom: 4 }}><MessageSquare size={13} /> Markup M-07 · client</div>
            Reroute 8" line clear of K-201 access; add isolation valve. <span style={{ color: T.fg3 }}>Carried to Rev C.</span>
          </div>
        </>
      )}
    </div>
  </div>
);

export const TransmittalCard: React.FC<{ stamp: number; w?: number }> = ({ stamp, w = 560 }) => (
  <div style={{ ...card, width: w, position: 'relative' }}>
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '14px 20px', borderBottom: `1px solid ${T.line}` }}>
      <Send size={16} color={T.accentText} />
      <span style={{ fontSize: 15, fontWeight: 600 }}>Transmittal TR-T2-0214</span>
      <div style={{ flex: 1 }} />
      <span style={{ ...num, fontSize: 12, color: T.fg3 }}>to client · answer due 28 Dec</span>
    </div>
    {[['NGP-T2-30-PI-DWG-0412', 'C', stamp > 0.5 ? '1 — Approved' : 'Awaiting answer'], ['NGP-T2-30-PI-ISO-1187', 'B', '2 — Approved w/ comments'], ['NGP-T2-30-PI-DWG-0415', 'B', '2 — Approved w/ comments']].map(([no, rev, ans], i) => (
      <div key={no} style={{ display: 'grid', gridTemplateColumns: '1fr 40px 190px', alignItems: 'center', padding: '0 20px', height: 40, fontSize: 12.5, borderBottom: '1px solid #1a1a1d' }}>
        <span style={{ ...num, color: T.fg2 }}>{no}</span><span style={{ fontWeight: 600 }}>{rev}</span>
        <span style={{ color: i === 0 ? (stamp > 0.5 ? T.success : T.info) : T.success, fontWeight: i === 0 ? 600 : 400 }}>{ans}</span>
      </div>
    ))}
    <div style={{ padding: '12px 20px', fontSize: 12, color: T.fg3, display: 'flex', alignItems: 'center', gap: 6 }}><CheckCircle2 size={13} color={T.fg3} /> Client answers in the PAX reviewer portal, line by line</div>
    {stamp > 0 && (
      <div style={{
        position: 'absolute', right: 26, top: 58, transform: `rotate(-9deg) scale(${1.6 - 0.6 * Math.min(1, stamp)})`, opacity: Math.min(1, stamp * 1.5),
        border: `2.5px solid ${T.success}`, color: T.success, borderRadius: 8, padding: '6px 12px', fontWeight: 700, fontSize: 15, letterSpacing: 1, display: 'flex', alignItems: 'center', gap: 6, background: 'rgba(15,36,24,.85)',
      }}><Stamp size={16} /> CODE 1 · APPROVED</div>
    )}
  </div>
);
