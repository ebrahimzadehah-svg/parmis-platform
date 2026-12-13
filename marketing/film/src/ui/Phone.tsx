/* A phone with the PAX daily report in its responsive (phone-width) layout: works with quantities, crews, equipment
   hours from the equipment register, photos (file attachments), then submission into the approval route.
   Real: pages/site/report.tsx sections; site.report.approved feeds equipment hours, site.progress.reported feeds
   project controls. Not shown (not built): offline mode, in-app camera, drawn signature. */
import React from 'react';
import { ChevronLeft, Sun, Users, Truck, Image as ImageIcon, Send, Check, HardHat, ClipboardList, Home, Bell, Menu } from 'lucide-react';
import { T, FONT, num } from './theme';
import { PHONE } from '../data/project';

export const PHONE_W = 400;
export const PHONE_H = 840;
const SCREEN_INSET = 14;

interface Props {
  qty: number; // typing 0..1 of the quantity field
  hours: number; // typing 0..1 of the crane hours
  focus: 'qty' | 'hours' | null;
  scroll: number; // px
  press: number; // submit press 0..1
  submitted: number; // 0..1
  caret: boolean;
}

const typed = (s: string, p: number) => s.slice(0, Math.round(s.length * Math.min(1, Math.max(0, p))));

const Section: React.FC<{ icon: React.ReactNode; title: string; children: React.ReactNode; right?: string }> = ({ icon, title, children, right }) => (
  <div style={{ background: T.surface, border: `1px solid ${T.line}`, borderRadius: 14, padding: '12px 14px', marginBottom: 10 }}>
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13.5, fontWeight: 600, marginBottom: 10 }}>
      <span style={{ color: T.accentText, display: 'flex' }}>{icon}</span>{title}<div style={{ flex: 1 }} />
      {right && <span style={{ fontSize: 11.5, color: T.fg3, fontWeight: 400 }}>{right}</span>}
    </div>
    {children}
  </div>
);

const Field: React.FC<{ label: string; value: string; unit?: string; focus?: boolean; caret?: boolean }> = ({ label, value, unit, focus, caret }) => (
  <div style={{ display: 'flex', alignItems: 'center', gap: 10, minHeight: 40 }}>
    <span style={{ flex: 1, fontSize: 13, color: T.fg2 }}>{label}</span>
    <div style={{
      ...num, width: 96, height: 36, borderRadius: 8, border: `1px solid ${focus ? T.accent : '#3a3a40'}`, display: 'flex', alignItems: 'center', justifyContent: 'flex-end',
      padding: '0 10px', fontSize: 15, fontWeight: 600, background: T.bg, boxShadow: focus ? '0 0 0 3px rgba(34,166,144,.28)' : undefined,
    }}>
      {value}{focus && caret && <span style={{ width: 1.5, height: 18, background: T.accentText, marginLeft: 1 }} />}
      {unit && <span style={{ fontSize: 12, color: T.fg3, marginLeft: 5, fontWeight: 400 }}>{unit}</span>}
    </div>
  </div>
);

export const Phone: React.FC<Props> = ({ qty, hours, focus, scroll, press, submitted, caret }) => (
  <div style={{ width: PHONE_W, height: PHONE_H, position: 'relative', transformStyle: 'preserve-3d' }}>
    {/* thickness: layered edges behind the face */}
    {Array.from({ length: 10 }, (_, i) => (
      <div key={i} style={{
        position: 'absolute', inset: 0, borderRadius: 64, transform: `translateZ(${-(i + 1) * 1.6}px)`,
        background: i === 9 ? '#0d0f11' : `linear-gradient(135deg, #5b6268, #1c1f22 40%, #3b4146 70%, #15181a)`,
      }} />
    ))}
    {/* side buttons */}
    <div style={{ position: 'absolute', right: -3, top: 190, width: 4, height: 90, borderRadius: 2, background: '#30353a', transform: 'translateZ(-8px)' }} />
    <div style={{ position: 'absolute', left: -3, top: 160, width: 4, height: 50, borderRadius: 2, background: '#30353a', transform: 'translateZ(-8px)' }} />
    <div style={{ position: 'absolute', left: -3, top: 225, width: 4, height: 50, borderRadius: 2, background: '#30353a', transform: 'translateZ(-8px)' }} />
    {/* face */}
    <div style={{
      position: 'absolute', inset: 0, borderRadius: 64, background: '#050607', padding: SCREEN_INSET,
      boxShadow: '0 0 0 1.5px #6b737a, 0 0 0 3px #1a1d20, 0 50px 120px rgba(0,0,0,.7)',
    }}>
      <div style={{ position: 'relative', width: '100%', height: '100%', borderRadius: 50, overflow: 'hidden', background: T.bg, fontFamily: FONT, color: T.fg, fontFeatureSettings: '"cv11", "ss01"' }}>
        {/* status bar + island */}
        <div style={{ height: 50, display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 30px 0 34px', fontSize: 14, fontWeight: 600, ...num }}>
          <span>9:41</span>
          <div style={{ width: 110, height: 32, borderRadius: 16, background: '#000', position: 'absolute', left: '50%', top: 10, marginLeft: -55 }} />
          <span style={{ display: 'flex', gap: 5, alignItems: 'center' }}>
            <span style={{ display: 'flex', gap: 2, alignItems: 'flex-end' }}>{[5, 7, 9, 11].map((h) => <span key={h} style={{ width: 3, height: h, background: T.fg, borderRadius: 1 }} />)}</span>
            <span style={{ width: 22, height: 11, border: `1.5px solid ${T.fg}`, borderRadius: 3, position: 'relative' }}><span style={{ position: 'absolute', inset: 1.5, right: 5, background: T.fg, borderRadius: 1 }} /></span>
          </span>
        </div>
        {/* app bar */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 14px 10px', borderBottom: `1px solid ${T.line}` }}>
          <ChevronLeft size={20} color={T.fg2} />
          <div style={{ flex: 1 }}>
            <div style={{ fontSize: 16, fontWeight: 600 }}>Daily report</div>
            <div style={{ fontSize: 11.5, color: T.fg3, ...num }}>{PHONE.date} · NGP-T2</div>
          </div>
          <span style={{
            fontSize: 11, fontWeight: 600, padding: '4px 9px', borderRadius: 6,
            color: submitted > 0.5 ? T.info : T.fg2, background: submitted > 0.5 ? T.infoSoft : T.surface2,
          }}>{submitted > 0.5 ? 'In approval' : 'Draft · saved'}</span>
        </div>
        {/* body */}
        <div style={{ position: 'absolute', top: 108, left: 0, right: 0, bottom: 0, overflow: 'hidden' }}>
          <div style={{ padding: '12px 12px 140px', transform: `translateY(${-scroll}px)` }}>
            <div style={{ display: 'flex', gap: 8, marginBottom: 10 }}>
              <div style={{ flex: 1, display: 'flex', alignItems: 'center', gap: 8, background: T.surface, border: `1px solid ${T.line}`, borderRadius: 12, padding: '10px 12px', fontSize: 12.5 }}>
                <Sun size={16} color={T.warning} /><div><div style={{ fontWeight: 600 }}>14 °C · dry</div><div style={{ color: T.fg3, fontSize: 11 }}>wind 12 km/h</div></div></div>
              <div style={{ flex: 1, display: 'flex', alignItems: 'center', gap: 8, background: T.surface, border: `1px solid ${T.line}`, borderRadius: 12, padding: '10px 12px', fontSize: 12.5 }}>
                <HardHat size={16} color={T.accentText} /><div><div style={{ fontWeight: 600 }}>No stoppage</div><div style={{ color: T.fg3, fontSize: 11 }}>safety: normal</div></div></div>
            </div>
            <Section icon={<ClipboardList size={15} />} title="Works" right={PHONE.area}>
              <div style={{ fontSize: 13, marginBottom: 6 }}>3.2 Pipe rack PR-03 — steel erection</div>
              <Field label="Quantity today" value={typed(PHONE.works[0].qty, qty)} unit={PHONE.works[0].unit} focus={focus === 'qty'} caret={caret} />
            </Section>
            <Section icon={<Users size={15} />} title="Crews" right="44 people">
              {PHONE.crews.map((c) => (
                <div key={c.role} style={{ display: 'flex', fontSize: 13, height: 30, alignItems: 'center', borderBottom: `1px solid #1c1c20` }}>
                  <span style={{ flex: 1, color: T.fg2 }}>{c.role}</span><span style={{ ...num, fontWeight: 600 }}>{c.n}</span></div>
              ))}
            </Section>
            <Section icon={<Truck size={15} />} title="Equipment" right="from register">
              <Field label={PHONE.equipment[0].name} value={typed(PHONE.equipment[0].h, hours)} unit="h" focus={focus === 'hours'} caret={caret} />
              <Field label={PHONE.equipment[1].name} value={PHONE.equipment[1].h} unit="h" />
            </Section>
            <Section icon={<ImageIcon size={15} />} title="Photos" right="3 attached">
              <div style={{ display: 'flex', gap: 8 }}>
                {[0, 1, 2].map((k) => (
                  <div key={k} style={{ flex: 1, height: 74, borderRadius: 10, background: `linear-gradient(${140 + k * 30}deg, #2a3a40, #11181b 60%, #3d4a42)`, position: 'relative', overflow: 'hidden' }}>
                    <div style={{ position: 'absolute', left: 8 + k * 6, right: 10, bottom: 14, height: 2, background: '#7a8a88', transform: `rotate(${-8 + k * 5}deg)` }} />
                    <div style={{ position: 'absolute', left: 24, top: 10, bottom: 10, width: 2, background: '#6b7b79' }} />
                    <div style={{ position: 'absolute', right: 26, top: 16, bottom: 12, width: 2, background: '#6b7b79' }} />
                  </div>
                ))}
              </div>
            </Section>
          </div>
        </div>
        {/* sticky submit */}
        <div style={{ position: 'absolute', left: 0, right: 0, bottom: 62, padding: '10px 14px', background: 'linear-gradient(to top, #09090B 70%, rgba(9,9,11,0))' }}>
          <div style={{
            height: 48, borderRadius: 12, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, fontSize: 15, fontWeight: 600,
            background: submitted > 0.5 ? T.successSoft : T.accent, color: submitted > 0.5 ? T.success : '#04110e',
            transform: `scale(${1 - 0.05 * press})`, boxShadow: press > 0 ? `0 0 0 ${5 * press}px rgba(34,166,144,.3)` : undefined,
          }}>
            {submitted > 0.5 ? <><Check size={17} /> Submitted for approval</> : <><Send size={16} /> Submit for approval</>}
          </div>
        </div>
        {/* bottom bar (mobile shell) */}
        <div style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 62, borderTop: `1px solid ${T.line}`, background: T.sidebar, display: 'flex', justifyContent: 'space-around', alignItems: 'center', paddingBottom: 10 }}>
          {[<Home key="h" size={20} />, <ClipboardList key="c" size={20} />, <Bell key="b" size={20} />, <Menu key="m" size={20} />].map((ic, k) => (
            <span key={k} style={{ color: k === 1 ? T.accentText : T.fg3, display: 'flex' }}>{ic}</span>
          ))}
        </div>
        <div style={{ position: 'absolute', bottom: 7, left: '50%', marginLeft: -60, width: 120, height: 4.5, borderRadius: 3, background: '#e4e4e7' }} />
        {/* glass reflection */}
        <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(115deg, rgba(255,255,255,.07) 0%, rgba(255,255,255,0) 32%, rgba(255,255,255,0) 70%, rgba(255,255,255,.04) 100%)', pointerEvents: 'none' }} />
      </div>
    </div>
  </div>
);
