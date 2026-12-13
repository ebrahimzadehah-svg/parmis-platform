/* The PAX schedule workspace as it really looks (apps/web/src/pages/schedule/workspace.tsx, dark theme): module
   sidebar, breadcrumb bar, toolbar with stats and toggles, WBS grid kept in line with the Gantt (bars, baseline bars,
   FS links, critical path in the critical colour, data-date line, milestones). Values are synthetic. */
import React from 'react';
import {
  Bell, Search, ChevronDown, GitBranch, Link2, Baseline, Upload, LayoutDashboard, CalendarRange, Layers, CheckCheck,
  Coins, Users, Flag, FileDiff, FileBarChart, ClipboardList, PenTool, ShieldCheck, BadgeCheck, ChevronRight, Filter,
} from 'lucide-react';
import { T, FONT, num } from './theme';
import { DATA_WEEK, PROJECT, ROWS, Row, TOTAL_WEEKS, UPDATED_ROW } from '../data/project';

export const DESK_W = 1720;
export const DESK_H = 1000;
const SIDEBAR = 236;
const GRID_W = 560;
const ROW_H = 25;
const HEAD_Y = 0;

interface Props {
  /** 0..1 progress of the approved update (bar fill and % on the updated row). */
  update: number;
  /** highlight on the updated row (0..1). */
  highlight: number;
  /** proposals waiting (sidebar badge). */
  waiting: number;
  /** horizontal reveal of bars (0..1) for the first appearance. */
  build: number;
  pctFrom: number;
  pctTo: number;
}

const months = ['Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec', 'Jan', 'Feb', 'Mar'];

const NavItem: React.FC<{ icon: React.ReactNode; label: string; active?: boolean; badge?: number }> = ({ icon, label, active, badge }) => (
  <div style={{
    display: 'flex', alignItems: 'center', gap: 10, height: 30, padding: '0 10px', borderRadius: 6, fontSize: 13.5,
    color: active ? T.fg : T.fg2, background: active ? '#1d1d21' : 'transparent', position: 'relative',
  }}>
    {active && <div style={{ position: 'absolute', left: -8, top: 7, bottom: 7, width: 2, borderRadius: 2, background: T.accent }} />}
    <span style={{ display: 'flex', color: active ? T.accentText : T.fg3 }}>{icon}</span>
    <span style={{ flex: 1 }}>{label}</span>
    {badge !== undefined && badge > 0 && (
      <span style={{ ...num, minWidth: 20, height: 18, borderRadius: 9, background: T.accent, color: '#04110e', fontSize: 11, fontWeight: 600, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '0 6px' }}>{badge}</span>
    )}
  </div>
);

const Stat: React.FC<{ label: string; value: string; tone?: string }> = ({ label, value, tone }) => (
  <div style={{ display: 'flex', flexDirection: 'column', gap: 2, paddingRight: 22, marginRight: 22, borderRight: `1px solid ${T.line}` }}>
    <span style={{ fontSize: 11, color: T.fg3, letterSpacing: 0.2 }}>{label}</span>
    <span style={{ ...num, fontSize: 15, fontWeight: 600, color: tone ?? T.fg }}>{value}</span>
  </div>
);

const Toggle: React.FC<{ icon: React.ReactNode; label: string; on?: boolean }> = ({ icon, label, on }) => (
  <div style={{
    display: 'flex', alignItems: 'center', gap: 6, height: 28, padding: '0 10px', borderRadius: 6, fontSize: 12.5,
    border: `1px solid ${on ? '#1d4a42' : T.line}`, background: on ? T.accentSoft : 'transparent', color: on ? T.accentText : T.fg2,
  }}>{icon}{label}</div>
);

export const Desktop: React.FC<Props> = ({ update, highlight, waiting, build, pctFrom, pctTo }) => {
  const ganttW = DESK_W - SIDEBAR - GRID_W - 2;
  const wk = ganttW / 120; // 120 weeks visible
  const off = 6; // first visible week
  const x = (w: number) => (w - off) * wk;
  const rows = ROWS;
  const rowY = (i: number) => i * ROW_H;
  const idx = new Map(rows.map((r, i) => [r.id, i]));
  const pctOf = (r: Row) => (r.id === UPDATED_ROW ? pctFrom + (pctTo - pctFrom) * update : r.pct);

  return (
    <div style={{
      width: DESK_W, height: DESK_H, background: T.bg, borderRadius: 14, overflow: 'hidden', fontFamily: FONT, color: T.fg,
      border: `1px solid ${T.lineStrong}`, display: 'flex', boxShadow: '0 60px 140px rgba(0,0,0,.65), 0 0 0 1px rgba(255,255,255,.04) inset',
      fontFeatureSettings: '"cv11", "ss01"',
    }}>
      {/* Sidebar */}
      <div style={{ width: SIDEBAR, background: T.sidebar, borderRight: `1px solid ${T.line}`, padding: '14px 14px', display: 'flex', flexDirection: 'column', gap: 2 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, height: 36, marginBottom: 8 }}>
          <svg width="26" height="26" viewBox="0 0 48 48"><rect width="48" height="48" rx="11" fill={T.accent} />
            <g transform="translate(8.6 5.8) scale(0.0565)"><path d="M43.3 37H340.5A172 186 0 0 1 512 223A172 186 0 0 1 342.5 409H116V610H34V330H330.5A102.5 108.25 0 0 0 433 221.75A102.5 108.25 0 0 0 330.5 113.5H132.2Z" fill="none" stroke="#fff" strokeWidth="30" /></g></svg>
          <span style={{ fontSize: 13.5, fontWeight: 600, flex: 1 }}>{PROJECT.company}</span>
          <ChevronDown size={14} color={T.fg3} />
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, height: 32, border: `1px solid ${T.line}`, borderRadius: 7, padding: '0 10px', color: T.fg3, fontSize: 13, marginBottom: 14 }}>
          <Search size={14} /> <span style={{ flex: 1 }}>Search or jump to</span>
          <span style={{ fontSize: 10.5, border: `1px solid ${T.line}`, borderRadius: 4, padding: '1px 5px' }}>⌘K</span>
        </div>
        <div style={{ fontSize: 11, color: T.fg3, padding: '4px 10px' }}>{PROJECT.code}</div>
        <div style={{ fontSize: 13.5, fontWeight: 600, padding: '0 10px 10px', lineHeight: 1.3 }}>{PROJECT.name}</div>
        <NavItem icon={<LayoutDashboard size={15} />} label="Project dashboard" />
        <NavItem icon={<CalendarRange size={15} />} label="Schedule" active />
        <NavItem icon={<Layers size={15} />} label="Baselines" />
        <NavItem icon={<CheckCheck size={15} />} label="Progress for approval" badge={waiting} />
        <NavItem icon={<ClipboardList size={15} />} label="Look-ahead" />
        <NavItem icon={<Coins size={15} />} label="Cost & EVM" />
        <NavItem icon={<Users size={15} />} label="Resources" />
        <NavItem icon={<Flag size={15} />} label="Milestones" />
        <NavItem icon={<FileDiff size={15} />} label="Changes" />
        <NavItem icon={<FileBarChart size={15} />} label="Monthly report" />
        <div style={{ fontSize: 11, color: T.fg3, padding: '16px 10px 4px' }}>Project</div>
        <NavItem icon={<ClipboardList size={15} />} label="Daily reports" />
        <NavItem icon={<PenTool size={15} />} label="Engineering" />
        <NavItem icon={<BadgeCheck size={15} />} label="Quality" />
        <NavItem icon={<ShieldCheck size={15} />} label="Safety (HSE)" />
      </div>

      {/* Main */}
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minWidth: 0 }}>
        <div style={{ height: 52, borderBottom: `1px solid ${T.line}`, display: 'flex', alignItems: 'center', padding: '0 20px', gap: 8, fontSize: 13, color: T.fg2 }}>
          <span>{PROJECT.company}</span><ChevronRight size={13} color={T.fg3} /><span>{PROJECT.code} {PROJECT.name}</span>
          <ChevronRight size={13} color={T.fg3} /><span style={{ color: T.fg, fontWeight: 500 }}>Schedule</span>
          <div style={{ flex: 1 }} />
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, width: 300, height: 32, border: `1px solid ${T.line}`, borderRadius: 7, padding: '0 10px', color: T.fg3 }}>
            <Search size={14} /> <span style={{ flex: 1 }}>Search projects, pages and actions…</span></div>
          <Bell size={17} color={T.fg2} style={{ marginLeft: 10 }} />
        </div>
        {/* Toolbar */}
        <div style={{ padding: '16px 20px 12px', borderBottom: `1px solid ${T.line}` }}>
          <div style={{ display: 'flex', alignItems: 'flex-end' }}>
            <div style={{ fontSize: 22, fontWeight: 600, letterSpacing: -0.3, marginRight: 34 }}>Schedule</div>
            <Stat label="Activities" value={PROJECT.activities.toLocaleString('en-US')} />
            <Stat label="Critical" value={String(PROJECT.critical)} tone={T.danger} />
            <Stat label="Data date" value={PROJECT.dataDate} />
            <Stat label="Forecast finish" value={PROJECT.forecastFinish} />
            <Stat label="Baseline Rev.2 finish" value={PROJECT.baselineFinish} tone={T.fg2} />
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12.5, color: T.success, background: T.successSoft, padding: '5px 10px', borderRadius: 6 }}>
              <BadgeCheck size={14} /> DCMA 13 / 14</div>
          </div>
          <div style={{ display: 'flex', gap: 8, marginTop: 14 }}>
            <Toggle icon={<Filter size={13} />} label="All activities" />
            <Toggle icon={<GitBranch size={13} />} label="Critical path" on />
            <Toggle icon={<Link2 size={13} />} label="Links" on />
            <Toggle icon={<Baseline size={13} />} label="Baseline" on />
            <div style={{ flex: 1 }} />
            <Toggle icon={<Upload size={13} />} label="Import XER / MSP" />
            <Toggle icon={<CalendarRange size={13} />} label="Week" />
          </div>
        </div>
        {/* Grid + Gantt */}
        <div style={{ flex: 1, display: 'flex', minHeight: 0, position: 'relative' }}>
          <div style={{ width: GRID_W, borderRight: `1px solid ${T.line}`, display: 'flex', flexDirection: 'column' }}>
            <div style={{ height: 40, display: 'grid', gridTemplateColumns: '52px 1fr 70px 62px 52px', alignItems: 'center', padding: '0 14px', fontSize: 11.5, color: T.fg3, borderBottom: `1px solid ${T.line}`, background: T.surface }}>
              <span>ID</span><span>Activity</span><span>Finish</span><span>Float</span><span style={{ textAlign: 'right' }}>%</span>
            </div>
            {rows.map((r, i) => {
              const hl = r.id === UPDATED_ROW ? highlight : 0;
              const p = pctOf(r);
              return (
                <div key={r.id} style={{
                  height: ROW_H, display: 'grid', gridTemplateColumns: '52px 1fr 70px 62px 52px', alignItems: 'center', padding: '0 14px', fontSize: 12.5,
                  borderBottom: `1px solid #1a1a1d`, background: hl ? `rgba(34,166,144,${0.16 * hl})` : 'transparent',
                  color: r.crit ? T.danger : T.fg, fontWeight: r.summary ? 600 : 400,
                }}>
                  <span style={{ ...num, color: T.fg3, fontSize: 11.5 }}>{r.id}</span>
                  <span style={{ paddingLeft: r.level * 14, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', color: r.summary ? T.fg : r.crit ? T.danger : T.fg }}>
                    {r.summary && <ChevronDown size={12} style={{ marginRight: 4, verticalAlign: -1, color: T.fg3 }} />}{r.name}</span>
                  <span style={{ ...num, color: T.fg2, fontSize: 11.5 }}>{weekDate(r.start + r.dur)}</span>
                  <span style={{ ...num, color: r.crit ? T.danger : T.fg2, fontSize: 11.5 }}>{r.summary ? '' : `${r.float ?? 0}w`}</span>
                  <span style={{ ...num, textAlign: 'right', color: hl > 0.05 ? T.accentText : T.fg2, fontWeight: hl > 0.05 ? 600 : 400 }}>{r.ms ? '' : `${p.toFixed(0)}`}</span>
                </div>
              );
            })}
          </div>
          <div style={{ flex: 1, position: 'relative', overflow: 'hidden' }}>
            {/* timescale */}
            <div style={{ height: 40, borderBottom: `1px solid ${T.line}`, background: T.surface, position: 'relative' }}>
              {Array.from({ length: 28 }, (_, m) => {
                const w = m * 4.345 - off + 0;
                if (w < -4 || w > 122) return null;
                const year = 2026 + Math.floor((m + 3) / 12);
                return (
                  <div key={m} style={{ position: 'absolute', left: w * wk, top: 0, height: 40, borderLeft: `1px solid ${T.line}`, paddingLeft: 6, fontSize: 11, color: T.fg3, display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
                    <span style={{ color: (m % 12) === 9 || m === 0 ? T.fg2 : 'transparent', fontSize: 10 }}>{year}</span>
                    <span>{months[m % 12]}</span>
                  </div>
                );
              })}
            </div>
            <div style={{ position: 'absolute', top: 40, left: 0, right: 0, bottom: 0 }}>
              {/* grid columns */}
              {Array.from({ length: 28 }, (_, m) => (
                <div key={m} style={{ position: 'absolute', top: 0, bottom: 0, left: (m * 4.345 - off) * wk, borderLeft: `1px solid ${T.vizGrid}` }} />
              ))}
              {rows.map((r, i) => (r.id === UPDATED_ROW && highlight > 0 ? (
                <div key={`h${r.id}`} style={{ position: 'absolute', left: 0, right: 0, top: rowY(i), height: ROW_H, background: `rgba(34,166,144,${0.12 * highlight})` }} />
              ) : null))}
              {/* links */}
              <svg width={ganttW} height={rows.length * ROW_H} style={{ position: 'absolute', left: 0, top: 0, overflow: 'visible' }}>
                {rows.map((r, i) => {
                  if (!r.link) return null;
                  const j = idx.get(r.link);
                  if (j === undefined) return null;
                  const s = rows[j];
                  const x1 = x(r.start + r.dur);
                  const y1 = rowY(i) + ROW_H / 2;
                  const x2 = x(s.start);
                  const y2 = rowY(j) + ROW_H / 2;
                  const crit = r.crit && s.crit;
                  const vis = Math.min(1, Math.max(0, build * 1.4 - 0.3 - (i / rows.length) * 0.4));
                  const mid = Math.max(x1 + 8, Math.min(x2 - 8, x1 + 8));
                  return (
                    <g key={r.id} opacity={vis}>
                      <path d={`M${x1} ${y1} H${mid} V${y2} H${x2 - 4}`} fill="none" stroke={crit ? T.vizCritical : '#5b6660'} strokeWidth={crit ? 1.4 : 1} />
                      <path d={`M${x2 - 5} ${y2 - 3.5} L${x2} ${y2} L${x2 - 5} ${y2 + 3.5}Z`} fill={crit ? T.vizCritical : '#5b6660'} />
                    </g>
                  );
                })}
              </svg>
              {/* bars */}
              {rows.map((r, i) => {
                const y = rowY(i);
                const reveal = Math.min(1, Math.max(0, build * 1.6 - (i / rows.length) * 0.6));
                if (r.ms) {
                  const cx = x(r.start);
                  return (
                    <div key={r.id} style={{ position: 'absolute', left: cx - 7, top: y + 5.5, width: 14, height: 14, opacity: reveal }}>
                      <div style={{ width: 11, height: 11, margin: 1.5, transform: 'rotate(45deg)', background: r.crit ? T.vizCritical : T.fg2, borderRadius: 1.5 }} />
                    </div>
                  );
                }
                const left = x(r.start);
                const w = r.dur * wk * reveal;
                const p = pctOf(r);
                if (r.summary) {
                  return (
                    <div key={r.id} style={{ position: 'absolute', left, top: y + 8, width: w, height: 7 }}>
                      <div style={{ position: 'absolute', inset: 0, background: '#d4d4d8', borderRadius: 1 }} />
                      <div style={{ position: 'absolute', left: 0, bottom: -4, borderLeft: '4px solid #d4d4d8', borderBottom: '4px solid transparent', width: 0 }} />
                      <div style={{ position: 'absolute', right: 0, bottom: -4, borderRight: '4px solid #d4d4d8', borderBottom: '4px solid transparent', width: 0 }} />
                    </div>
                  );
                }
                const color = r.crit ? T.vizCritical : T.vizPrimary;
                const hl = r.id === UPDATED_ROW ? highlight : 0;
                return (
                  <React.Fragment key={r.id}>
                    {r.bl && (
                      <div style={{ position: 'absolute', left: x(r.bl[0]), top: y + 17, width: r.bl[1] * wk * reveal, height: 4, background: T.vizBaseline, borderRadius: 1 }} />
                    )}
                    <div style={{
                      position: 'absolute', left, top: y + 5, width: w, height: 11, borderRadius: 3, background: `${color}55`,
                      boxShadow: hl ? `0 0 ${18 * hl}px rgba(45,212,191,${0.7 * hl}), 0 0 0 1px rgba(45,212,191,${hl})` : undefined,
                    }}>
                      <div style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: `${p}%`, background: hl ? `color-mix(in srgb, ${color}, #2dd4bf ${Math.round(hl * 60)}%)` : color, borderRadius: 3 }} />
                    </div>
                  </React.Fragment>
                );
              })}
              {/* data date */}
              <div style={{ position: 'absolute', top: -40, bottom: 0, left: x(DATA_WEEK), width: 0, borderLeft: `1.5px dashed ${T.accentText}` }} />
              <div style={{ position: 'absolute', top: -38, left: x(DATA_WEEK) + 5, fontSize: 10.5, color: T.accentText, background: T.accentSoft, padding: '1px 6px', borderRadius: 4, ...num }}>Data date</div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

function weekDate(w: number) {
  const d = new Date(Date.UTC(2026, 3, 6) + w * 7 * 86400000);
  return `${String(d.getUTCDate()).padStart(2, '0')} ${months[(d.getUTCMonth() + 9) % 12]} ${String(d.getUTCFullYear()).slice(2)}`;
}

/** Gantt-local position of a row's bar end, for aiming beams at it (in desktop pixel coordinates). */
export function rowBarPoint(id: string, at: 'start' | 'end' | 'progress' = 'progress', pct = 0) {
  const i = ROWS.findIndex((r) => r.id === id);
  const r = ROWS[i];
  const ganttW = DESK_W - SIDEBAR - GRID_W - 2;
  const wk = ganttW / 120;
  const gx = SIDEBAR + GRID_W + 1;
  const top = 52 + 104 + 40; // top bar + toolbar + timescale (approximate, matched visually)
  const xw = at === 'start' ? r.start : at === 'end' ? r.start + r.dur : r.start + (r.dur * pct) / 100;
  return { x: gx + (xw - 6) * wk, y: top + HEAD_Y + i * ROW_H + ROW_H / 2 };
}
