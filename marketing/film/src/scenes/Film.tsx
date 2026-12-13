/* Full film, 48 s (docs/STORYBOARD.md, shots F-1 … F-9). One world, one continuous camera; every station is a real
   PAX module: Engineering (E) → Procurement (P) → Project controls (C) + Field (phone) → Finance ($) → all modules
   connected by their real events → lockup. Light only travels where PAX really moves data. */
import React, { useMemo } from 'react';
import * as THREE from 'three';
import { AbsoluteFill, FrameProvider, useCurrentFrame } from '../engine/frame';
import { Stage, Plane, useStage } from '../engine/Stage';
import { Beam, Dust, Floor, Glow, Haze, RingLine } from '../engine/gl';
import { CamKey, clamp01, easeInOutCubic, easeOutCubic, easeOutExpo, lerp, prog, V3 } from '../engine/camera';
import { beat, FILM, toOld } from '../engine/timeline';
import { BEAM_FOOT, BEAM_TIP, LogoMark, logoPoint } from '../ui/LogoMark';
import { KineticLine } from '../ui/Type';
import { Desktop, DESK_H, DESK_W, rowBarPoint } from '../ui/Desktop';
import { ApprovalCard, KpiCard, NetworkCard, SCurveCard } from '../ui/Cards';
import { Phone } from '../ui/Phone';
import { MdrPanel, SheetViewer, TransmittalCard } from '../ui/Engineering';
import { ApprovalRoute, PoCard, ReceiptCard, RequisitionForm } from '../ui/Procurement';
import { CertificateCard, CoreBadge, HireRunDialog, ModuleChip, PnlCard, UsageCard, VoucherCard } from '../ui/Finance';
import { COPY } from '../i18n';
import { T, FONT } from '../ui/theme';
import { UPDATE, UPDATED_ROW } from '../data/project';
import { Grade } from '../ui/Grade';
import { BadgeCheck, ShieldCheck, Users, Boxes, FileSignature, PenTool, HardHat, CalendarRange, Truck, Landmark, ShoppingCart, Mail } from 'lucide-react';
import { Chapter } from '../ui/Chapter';

const b = beat;
const F = FILM;
const add = (v: V3, o: V3): V3 => [v[0] + o[0], v[1] + o[1], v[2] + o[2]];
const mix3 = (a: V3, c: V3, t: number): V3 => [lerp(a[0], c[0], t), lerp(a[1], c[1], t), lerp(a[2], c[2], t)];

/* ---------- world ---------- */
const LOGO_W = 1000;
const LOGO_REST: V3 = [0, 250, -260];
// Engineering
const E_MDR: V3 = [-330, -20, -3650];
const E_SHEET_C: V3 = [560, 70, -3150];
const E_SHEET_B: V3 = [640, 110, -3560];
const E_TR: V3 = [-760, -360, -3080];
// Procurement
const P_FORM: V3 = [4250, 20, -4650];
const P_ROUTE: V3 = [4980, 330, -4360];
const P_PO: V3 = [5080, -190, -4250];
const P_GR: V3 = [4380, -470, -4180];
// Project controls (the approved PoC layout, moved)
const OC: V3 = [1200, 0, -4800];
const DESK = add([0, 0, -3600], OC);
const CARD_APPROVE = add([-560, -300, -3150], OC);
const CARD_SCURVE = add([780, 300, -3250], OC);
const CARD_KPI = add([640, -400, -3020], OC);
const CARD_NET = add([-980, 430, -3950], OC);
const PHONE_AT = add([-380, -60, -2500], OC);
// Finance
const FIN_USAGE: V3 = [-1450, 120, -7850];
const FIN_HIRE: V3 = [-2650, 0, -8650];
const FIN_VOUCHER: V3 = [-2150, -330, -8080];
const FIN_CERT: V3 = [-3350, -420, -8300];
const FIN_PNL: V3 = [-3350, 330, -8950];
// Lockup above the constellation
const LOCKUP: V3 = [1250, 3700, -6700];

const desk = (lx: number, ly: number): V3 => [DESK[0] + lx - DESK_W / 2, DESK[1] - (ly - DESK_H / 2), DESK[2] + 2];
const S = F.pcShift; // project controls = PoC + 28 beats
const pc = (x: number) => b(x + S);

/* PAX Core with its ring of modules (the website's ecosystem wheel, in 3D). */
const GC: V3 = [1250, 1900, -6700];
const RING = 1550;
function orbitKey(at: number, deg: number): CamKey {
  const a = (deg * Math.PI) / 180;
  return { f: b(at), pos: [GC[0] + 3500 * Math.sin(a), GC[1] + 1750, GC[2] + 3500 * Math.cos(a)], target: [GC[0], GC[1] - 120, GC[2]], fov: 44 };
}
const KEYS: CamKey[] = [
  // F-1 intro (approved PoC)
  { f: 0, pos: [380, -250, 520], target: [230, -150, 0], fov: 30, roll: -7 },
  { f: b(3), pos: [260, -40, 980], target: [140, -10, 0], fov: 32, roll: -3 },
  { f: b(5), pos: [0, 0, 1640], target: [0, 0, 0], fov: 35, roll: 0, hold: true },
  { f: b(7), pos: [-90, 40, 1560], target: [0, 60, 0], fov: 35 },
  { f: b(10), pos: [110, 70, 1420], target: [30, 120, -100], fov: 35 },
  { f: b(11.2), pos: [150, 230, 120], target: [160, 220, -1600], fov: 52 },
  // F-2 engineering: wide from high left → rack focus B/C → macro on markup → transmittal → register
  { f: b(12), pos: [-950, 420, -1750], target: [60, 20, -3500], fov: 40 },
  { f: b(15.6), pos: [260, 140, -2230], target: [560, 80, -3250], fov: 34 },
  { f: b(18.4), pos: [700, 150, -2600], target: [720, 110, -3150], fov: 29, hold: true },
  { f: b(20.4), pos: [-450, -200, -2450], target: [-760, -360, -3080], fov: 32 },
  { f: b(22.6), pos: [-380, 90, -2350], target: [-330, -20, -3650], fov: 36 },
  // F-3 truck right along the grid into procurement
  { f: b(24.6), pos: [-250, 60, -2250], target: [-300, -20, -3650], fov: 36 },
  { f: b(26.4), pos: [4120, 160, -3550], target: [4290, 40, -4650], fov: 38, hold: true },
  { f: b(30), pos: [4150, 60, -3850], target: [4270, 20, -4650], fov: 33 },
  { f: b(31.8), pos: [4720, 300, -3600], target: [4990, 320, -4360], fov: 36 },
  { f: b(33.9), pos: [4740, 300, -3620], target: [5000, 320, -4360], fov: 36, hold: true },
  { f: b(35), pos: [4900, -150, -3650], target: [5080, -190, -4250], fov: 34 },
  { f: b(36.7), pos: [4330, -400, -3600], target: [4380, -470, -4180], fov: 34 },
  { f: b(38.7), pos: [4290, -370, -3660], target: [4370, -460, -4180], fov: 34, hold: true },
  { f: b(39.3), pos: [3400, 350, -5500], target: [1450, 150, -8400], fov: 42 },
  // F-4 crane up and over into project controls (reveal from high right), then the PoC choreography
  { f: pc(12), pos: [2350, 430, -6700], target: [1250, 20, -8400], fov: 40 },
  { f: pc(15.2), pos: [700, 180, -6850], target: [1150, -40, -8400], fov: 33 },
  { f: pc(16), pos: add([-380, -230, -2480], OC), target: add([-600, -330, -3150], OC), fov: 30, hold: true },
  { f: pc(17.2), pos: add([-240, 20, -2420], OC), target: add([-60, 20, -3600], OC), fov: 31 },
  { f: pc(18.5), pos: add([380, 120, -2250], OC), target: add([300, 60, -3500], OC), fov: 33 },
  { f: pc(19.6), pos: add([80, 1050, -1350], OC), target: add([0, -120, -3500], OC), fov: 40 },
  // F-5 field
  { f: pc(21), pos: add([70, -10, -1040], OC), target: add([-90, -60, -2500], OC), fov: 40 },
  { f: pc(23), pos: add([10, -40, -1150], OC), target: add([-110, -70, -2500], OC), fov: 38, roll: 1.2 },
  { f: b(52.3), pos: add([330, 200, -1650], OC), target: add([-480, 170, -3600], OC), fov: 36, roll: -2 },
  // F-6 finance: follow the hours to the equipment card, the hire run, the voucher, the P&L
  { f: b(53.8), pos: [-1050, 150, -7050], target: [-1500, 110, -7850], fov: 38 },
  { f: b(55.9), pos: [-2050, 60, -7550], target: [-2600, 0, -8650], fov: 38 },
  { f: b(57.7), pos: [-2120, 20, -7620], target: [-2550, -40, -8650], fov: 36, hold: true },
  { f: b(58.7), pos: [-1850, -260, -7480], target: [-2150, -330, -8080], fov: 33 },
  { f: b(60.3), pos: [-1900, -250, -7520], target: [-2200, -330, -8080], fov: 33, hold: true },
  { f: b(61.7), pos: [-2950, -360, -7700], target: [-3330, -420, -8300], fov: 34 },
  { f: b(63.6), pos: [-2950, 330, -8250], target: [-3330, 320, -8950], fov: 34, hold: true },
  { f: b(65.4), pos: [-1900, 600, -6600], target: [-1200, 900, -7800], fov: 42 },
  // F-7 crane up to PAX Core and its ring of modules, floating above the world; a real orbit around the core
  ...[[68.2, -70], [70.6, -48], [73, -25], [75.4, -2], [77.8, 20], [80.3, 38]].map(([at, deg]) => orbitKey(at, deg)),
  { f: b(81.9), pos: [2300, 3350, -4250], target: [1250, 3050, -6700], fov: 42 },
  // F-8 lockup above the core
  { f: b(84), pos: [1250, 3700, -4750], target: [1250, 3700, -6700], fov: 35 },
  { f: b(96), pos: [1250, 3700, -4950], target: [1250, 3700, -6700], fov: 35 },
];

const MODS: { k: string; name: string; line: string; icon: React.ReactNode }[] = [
  { k: 'eng', name: 'Engineering', line: 'MDR · revisions · transmittals', icon: <PenTool size={24} /> },
  { k: 'pc', name: 'Project controls', line: 'CPM · baselines · EVM', icon: <CalendarRange size={24} /> },
  { k: 'site', name: 'Site', line: 'daily reports · diary · measures', icon: <HardHat size={24} /> },
  { k: 'qa', name: 'Quality', line: 'ITP · inspections · NCR', icon: <BadgeCheck size={24} /> },
  { k: 'hse', name: 'HSE', line: 'incidents · investigation · CAPA', icon: <ShieldCheck size={24} /> },
  { k: 'hr', name: 'HR', line: 'attendance · leave · payroll input', icon: <Users size={24} /> },
  { k: 'eqp', name: 'Equipment', line: 'usage · rates · maintenance', icon: <Truck size={24} /> },
  { k: 'fin', name: 'Finance', line: 'ledger · vouchers · project P&L', icon: <Landmark size={24} /> },
  { k: 'con', name: 'Contracts', line: 'clients · subcontractors · certificates', icon: <FileSignature size={24} /> },
  { k: 'inv', name: 'Inventory', line: 'warehouses · stock · receipts', icon: <Boxes size={24} /> },
  { k: 'proc', name: 'Procurement', line: 'requisitions · POs · approval routes', icon: <ShoppingCart size={24} /> },
  { k: 'cor', name: 'Correspondence', line: 'letters · secretariat · archive', icon: <Mail size={24} /> },
];
const modAt = (k: string, lift = 0): V3 => {
  const i = MODS.findIndex((m) => m.k === k);
  const a = (i / MODS.length) * Math.PI * 2 + Math.PI * 0.85;
  return [GC[0] + RING * Math.sin(a), GC[1] + lift, GC[2] + RING * Math.cos(a)];
};
const SPOKE_AT = (i: number) => 68.7 + i * 0.22; // every module is built on PAX Core
/* Real events between modules (light along chords, above the core). */
const EDGES: [string, string, number][] = [
  ['site', 'pc', 71.8], // site.progress.reported
  ['eng', 'pc', 72.4], // engineering.progress.reported
  ['qa', 'pc', 73], // quality.inspection.accepted
  ['site', 'eqp', 73.6], // site.report.approved → machine hours
  ['eqp', 'fin', 74.2], // monthly internal hire → voucher
  ['proc', 'inv', 74.8], // purchase order → goods receipt
  ['inv', 'fin', 75.4], // stock documents → vouchers
  ['con', 'fin', 76], // progress certificate → voucher
  ['site', 'hr', 76.6], // approved attendance → HR
  ['site', 'hse', 77.2], // site man-hours → HSE
];

/* Faces a world point toward the camera (for labels in the orbit). */
const Billboard: React.FC<{ pos: V3; w: number; h: number; scale?: number; opacity?: number; children: React.ReactNode }> = ({ pos, w, h, scale = 1, opacity = 1, children }) => {
  const { state } = useStage();
  const dx = state.pos[0] - pos[0], dy = state.pos[1] - pos[1], dz = state.pos[2] - pos[2];
  const ry = (Math.atan2(dx, dz) * 180) / Math.PI;
  const rx = -(Math.atan2(dy, Math.hypot(dx, dz)) * 180) / Math.PI;
  return <Plane pos={pos} rot={[rx, ry, 0]} w={w} h={h} scale={scale} opacity={opacity} dof={false}>{children}</Plane>;
};

/** The 60 s cut: the choreography (FilmBody, written on the 48 s grid) seen through the time warp. */
export const Film: React.FC = () => {
  const n = useCurrentFrame();
  return <FrameProvider frame={toOld(n / 15) * 15}><FilmBody /></FrameProvider>;
};

const FilmBody: React.FC = () => {
  const f = useCurrentFrame();
  const c = COPY.en;
  const dir = 'ltr' as const;

  /* ---------- intro ---------- */
  const draw = prog(f, b(1.6), b(3.4), easeInOutCubic);
  const rise = prog(f, b(1), b(4), easeInOutCubic);
  const logoGlow = f < b(5) ? 0.55 : Math.max(0, 0.55 - (f - b(5)) / b(2.4));
  const recede = prog(f, b(5.6), b(1.5), easeInOutCubic);
  const logoPos = mix3([0, 0, 0], LOGO_REST, recede);
  const foot = logoPoint(BEAM_FOOT.x, BEAM_FOOT.y, LOGO_W);
  const tip = logoPoint(BEAM_TIP.x, BEAM_TIP.y, LOGO_W);
  const axis = new THREE.Vector3(tip.x - foot.x, tip.y - foot.y, 0).normalize();
  const streakHead = new THREE.Vector3(foot.x, foot.y, 4).add(new THREE.Vector3(tip.x - foot.x, tip.y - foot.y, 0).multiplyScalar(rise));
  const streakTail = new THREE.Vector3(foot.x, foot.y, 4).add(axis.clone().multiplyScalar(-2600));
  const warp = useMemo(() => Array.from({ length: 22 }, (_, i) => {
    const a = (i / 22) * Math.PI * 2 + (i % 3) * 0.4;
    const r = 260 + ((i * 97) % 400);
    return { x: 150 + Math.cos(a) * r, y: 220 + Math.sin(a) * r, z0: 200 - ((i * 131) % 900), len: 900 + ((i * 53) % 700) };
  }), []);
  const warpT = clamp01((f - b(10.6)) / b(1.6));
  const whipT = clamp01((f - b(24.5)) / b(2));
  const whip = useMemo(() => Array.from({ length: 18 }, (_, i) => ({ y: -500 + ((i * 137) % 1100), z: -2600 - ((i * 211) % 1900), x0: 300 + ((i * 89) % 1400), len: 700 + ((i * 61) % 900) })), []);

  /* ---------- engineering ---------- */
  const eIn = prog(f, b(11.2), b(1));
  const sheetDraw = prog(f, b(11.8), b(2.6), easeInOutCubic);
  const which: 'B' | 'C' | 'compare' = f < b(F.compare) ? 'C' : 'compare';
  const markup = prog(f, b(F.markup), b(1));
  const stamp = prog(f, b(F.stamp), b(0.35), easeOutCubic);
  const mdrApproved = f >= b(F.mdrApproved) ? 1 : 0;
  const mdrHl = f < b(F.mdrApproved) ? 0 : Math.max(0, 1 - (f - b(F.mdrApproved + 2)) / b(1.5));

  /* ---------- procurement ---------- */
  const pIn = prog(f, b(25.3), b(0.9));
  const item = prog(f, b(F.fields), b(0.9), (t) => t);
  const qty = prog(f, b(F.fields + 1), b(0.2), (t) => t);
  const date = prog(f, b(F.fields + 1.25), b(0.4), (t) => t);
  const ddOpen = f >= b(F.dropdown) && f < b(F.select + 0.25) ? prog(f, b(F.dropdown), b(0.3)) + (f > b(F.select) ? 0.4 : 0) : 0;
  const selected = f >= b(F.select + 0.2);
  const pFocus = f < b(F.fields + 0.95) ? 'item' : f < b(F.fields + 1.2) ? 'qty' : f < b(F.dropdown) ? 'date' : f < b(F.select + 0.3) ? 'project' : null;
  const prPress = f >= b(F.submitPr - 0.15) && f < b(F.submitPr + 0.2) ? Math.sin(((f - b(F.submitPr - 0.15)) / b(0.35)) * Math.PI) : 0;
  const lit = [0, 1, 2, 3].map((i) => prog(f, b(F.route + i * 0.6), b(0.5), easeOutCubic));
  const poApproved = prog(f, b(F.poApproved + 0.4), b(0.4));
  const received = prog(f, b(F.receipt + 0.9), b(1.2), easeInOutCubic);

  /* ---------- project controls + field (PoC choreography, +28 beats) ---------- */
  const build = prog(f, pc(11.6), b(3), easeOutCubic);
  const press = f >= pc(15.9) && f < pc(16.3) ? Math.sin(((f - pc(15.9)) / b(0.4)) * Math.PI) : 0;
  const approved = prog(f, pc(16.1), b(0.6), easeOutCubic);
  const update = prog(f, pc(17.1), b(1.1), easeInOutCubic);
  const highlight = f < pc(16.9) ? 0 : f < pc(19) ? prog(f, pc(16.9), b(0.4)) : Math.max(0, 1 - (f - pc(19)) / b(1));
  const extend = prog(f, pc(17.4), b(1.2), easeInOutCubic);
  const arrived = f >= pc(24.2);
  const waiting = arrived ? 3 : f >= pc(16.4) ? 2 : 3;
  const deskOpacity = prog(f, b(37.6), b(1.4));
  const phoneRise = prog(f, pc(19.8), b(1.4), easeOutExpo);
  const phonePos: V3 = [PHONE_AT[0], lerp(PHONE_AT[1] - 1640, PHONE_AT[1], phoneRise), PHONE_AT[2]];
  const phoneRot: V3 = [lerp(-30, 0, phoneRise), lerp(40, 10, phoneRise) - 4 * prog(f, pc(21), b(3), easeInOutCubic), lerp(-10, 0, phoneRise)];
  const pqty = prog(f, pc(21.5), b(0.45), (t) => t);
  const hours = prog(f, pc(22.05), b(0.5), (t) => t);
  const focus = f >= pc(21.4) && f < pc(22) ? 'qty' : f >= pc(22) && f < pc(22.8) ? 'hours' : null;
  const scroll = prog(f, pc(22.3), b(0.7), easeInOutCubic) * 120;
  const sPress = f >= pc(22.9) && f < pc(23.25) ? Math.sin(((f - pc(22.9)) / b(0.35)) * Math.PI) : 0;
  const submitted = prog(f, pc(23.1), b(0.3));
  const approveBtn: V3 = [CARD_APPROVE[0] - 176, CARD_APPROVE[1] - 92, CARD_APPROVE[2] + 37];
  const bar = rowBarPoint(UPDATED_ROW, 'progress', UPDATE.from);
  const barW = desk(bar.x, bar.y);
  const flow1 = prog(f, pc(16.5), b(0.8), easeInOutCubic);
  const submitW: V3 = [PHONE_AT[0], PHONE_AT[1] - 330, PHONE_AT[2] + 20];
  const badgeW = desk(205, 266);
  const flow2 = prog(f, pc(23.35), b(0.9), easeInOutCubic);

  /* ---------- finance ---------- */
  const flow3 = prog(f, b(F.toFin), b(1), easeInOutCubic); // phone → equipment hours
  const usage = prog(f, b(F.equip), b(0.3));
  const hireRows = prog(f, b(F.hireRun), b(1.4), (t) => t);
  const hirePress = f >= b(F.post - 0.15) && f < b(F.post + 0.2) ? Math.sin(((f - b(F.post - 0.15)) / b(0.35)) * Math.PI) : 0;
  const hirePosted = f >= b(F.post + 0.2);
  const flow4 = prog(f, b(F.post + 0.1), b(0.6), easeInOutCubic); // hire → voucher
  const vStage = f < b(F.checked) ? 0 : f < b(F.posted) ? 1 : 2;
  const cert = prog(f, b(F.cert + 0.6), b(0.4));
  const pnl = prog(f, b(F.pnl + 1), b(1.6), easeOutCubic);
  const finIn = prog(f, b(52), b(1.2));
  const worldOut = 1 - prog(f, b(66), b(1.6));

  /* ---------- constellation + end ---------- */
  const g = prog(f, b(66.5), b(1.6));
  const labelsIn = prog(f, b(68), b(1.2));
  const lp = logoPoint(1135, 321, 760, LOCKUP[0], LOCKUP[1] + 70);
  const lockX: V3 = [lp.x, lp.y, LOCKUP[2]];
  const riseSrc: V3 = [GC[0], GC[1] + 60, GC[2]];
  const ringIn = prog(f, b(66.8), b(1)) * (1 - prog(f, b(83.2), b(0.9)));
  const flow6 = prog(f, b(64.8), b(2.6), easeInOutCubic); // the posted voucher's data rises to PAX Core
  const flow5 = prog(f, b(F.rise - 1.4), b(1.6), easeInOutCubic);
  const endIn = prog(f, b(F.endHit - 0.2), b(0.5), easeOutCubic);
  const flash = f >= b(F.endHit) ? Math.exp(-(f - b(F.endHit)) / 6) : 0;
  const head = (a: V3, cc: V3, t: number): V3 => mix3(a, cc, t);

  /* depth of field: rack focus on the two revisions in the engineering scene */
  const focusAt = (fr: number, s: { pos: V3; target: V3 }) => {
    const d = (p: V3) => Math.hypot(p[0] - s.pos[0], p[1] - s.pos[1], p[2] - s.pos[2]);
    if (fr >= b(14.2) && fr < b(16.4)) return lerp(d(E_SHEET_B), d(E_SHEET_C), prog(fr, b(15.4), b(0.8), easeInOutCubic));
    return d(s.target);
  };
  const aperture = f < b(11) ? 4 : f > pc(20) && f < b(53) ? 9 : f > b(67) ? 3 : 6;

  const typeOut = (start: number, len = 3) => prog(f, b(start + len), b(0.8));

  return (
    <AbsoluteFill style={{ background: '#030608' }}>
      <Stage
        keys={KEYS}
        aperture={aperture}
        focusAt={focusAt}
        background={(
          <>
            <Floor y={-760} opacity={(0.5 + 0.35 * prog(f, b(11.5), b(1.5))) * (1 - 0.55 * prog(f, b(66), b(2)))} center={[800, -6000]} radius={12000} cell={120}
              pool={f < b(26) ? [100, -3400] : f < b(38) ? [4600, -4500] : f < b(52.5) ? [1200, -8200] : f < b(66) ? [-2600, -8500] : [800, -6400]}
              poolR={f > b(66) ? 2600 : 1500} poolI={(f > b(66) ? 0.15 : 0.22 + 0.25 * (f > b(12) ? 1 : 0)) + 0.3 * flash} />
            <Haze pos={[0, -200, -16000]} w={40000} h={6000} opacity={0.9} />
            <RingLine center={[GC[0], GC[1] - 30, GC[2]]} radius={RING} opacity={0.5 * ringIn} />
            <RingLine center={[GC[0], GC[1] - 30, GC[2]]} radius={RING * 0.5} opacity={0.28 * ringIn} />
            <RingLine center={[GC[0], GC[1] - 30, GC[2]]} radius={RING * 1.42} opacity={0.18 * ringIn} />
            <Haze pos={[800, 3400, -12000]} w={20000} h={4200} color="#0b2f30" opacity={0.6 * endIn} />
            <Dust count={900} center={[0, 0, 200]} box={[4000, 2200, 2400]} opacity={0.55} seed={3} />
            <Dust count={1400} center={[0, 0, -3300]} box={[5000, 2400, 3000]} opacity={0.55} seed={9} />
            <Dust count={1200} center={[4600, 0, -4500]} box={[4000, 2400, 3000]} opacity={0.5} seed={13} />
            <Dust count={1800} center={[0, 0, -8200]} box={[9000, 2600, 4000]} opacity={0.55} seed={17} />
            <Dust count={800} center={[800, 3600, -5600]} box={[4200, 1800, 2400]} opacity={0.5 * endIn} seed={21} />
          </>
        )}
        foreground={(
          <>
            {/* F-1 */}
            <Beam a={streakTail.toArray() as V3} b={streakHead.toArray() as V3} width={70}
              intensity={f < b(1) ? 0 : f < b(5) ? 0.9 * prog(f, b(1), b(0.6)) : Math.max(0, 0.9 - (f - b(5)) / b(1.2))} />
            <Glow pos={streakHead.toArray() as V3} size={300} intensity={f < b(1) ? 0 : f < b(5) ? 0.7 : Math.max(0, 0.7 - (f - b(5)) / b(0.8))} />
            <Glow pos={[tip.x * 0.4, tip.y * 0.2, 10]} size={1800} intensity={f >= b(5) ? 0.55 * Math.exp(-(f - b(5)) / 6) : 0} />
            {warpT > 0 && warpT < 1 && warp.map((w, i) => (
              <Beam key={i} a={[w.x, w.y, w.z0 - 2600 * warpT]} b={[w.x, w.y, w.z0 - 2600 * warpT - w.len]} width={6} intensity={0.8 * Math.sin(warpT * Math.PI)} />
            ))}
            {whipT > 0 && whipT < 1 && whip.map((w, i) => (
              <Beam key={`w${i}`} a={[w.x0 + 3600 * whipT, w.y, w.z]} b={[w.x0 + 3600 * whipT + w.len, w.y, w.z]} width={5} intensity={0.7 * Math.sin(whipT * Math.PI)} />
            ))}
            <Glow pos={[0, 20, -3400]} size={2200} intensity={f >= b(12) ? 0.4 * Math.exp(-(f - b(12)) / 6) : 0} />
            {/* F-2: the client's answer lands */}
            <Glow pos={add(E_TR, [150, 60, 40])} size={420} intensity={f >= b(F.stamp) ? 0.9 * Math.exp(-(f - b(F.stamp)) / 7) : 0} />
            {/* F-3: route stages light up */}
            {lit.map((p, i) => (
              <Glow key={i} pos={[P_ROUTE[0] - 400 + i * 270, P_ROUTE[1] + 30, P_ROUTE[2] + 20]} size={260} intensity={p > 0 && p < 1 ? 0.8 * Math.sin(p * Math.PI) : 0} />
            ))}
            {/* F-4 / F-5: the PoC light paths */}
            <Beam a={approveBtn} b={barW} width={52} from={Math.max(0, flow1 - 0.4)} to={flow1} intensity={flow1 > 0 && flow1 < 1 ? 1.3 : 0} />
            <Glow pos={barW} size={360} intensity={f >= pc(17.2) ? 1.1 * Math.exp(-(f - pc(17.2)) / 10) : 0} />
            <Glow pos={submitW} size={300} intensity={f >= pc(23.05) ? Math.exp(-(f - pc(23.05)) / 8) : 0} />
            <Beam a={submitW} b={badgeW} width={52} from={Math.max(0, flow2 - 0.4)} to={flow2} intensity={flow2 > 0 && flow2 < 1 ? 1.3 : 0} />
            <Glow pos={badgeW} size={320} intensity={arrived ? 1.1 * Math.exp(-(f - pc(24.2)) / 9) : 0} />
            {/* F-6: hours → equipment → hire → voucher */}
            <Beam a={submitW} b={FIN_USAGE} width={52} from={Math.max(0, flow3 - 0.4)} to={flow3} intensity={flow3 > 0 && flow3 < 1 ? 1.3 : 0} />
            <Glow pos={FIN_USAGE} size={380} intensity={f >= b(F.equip) ? Math.exp(-(f - b(F.equip)) / 8) : 0} />
            <Beam a={add(FIN_HIRE, [380, -250, 10])} b={FIN_VOUCHER} width={44} from={Math.max(0, flow4 - 0.4)} to={flow4} intensity={flow4 > 0 && flow4 < 1 ? 1.2 : 0} />
            <Glow pos={add(FIN_VOUCHER, [-150, -70, 30])} size={320} intensity={f >= b(F.posted) ? 0.9 * Math.exp(-(f - b(F.posted)) / 8) : 0} />
            <Beam a={add(FIN_VOUCHER, [0, 60, 0])} b={[GC[0], GC[1], GC[2]]} width={60} from={Math.max(0, flow6 - 0.4)} to={flow6} intensity={flow6 > 0 && flow6 < 1 ? 1.3 : 0} />
            <Glow pos={head(add(FIN_VOUCHER, [0, 60, 0]), [GC[0], GC[1], GC[2]], flow6)} size={480} intensity={flow6 > 0 && flow6 < 1 ? 0.95 : 0} />
            {/* F-7: the core lights its spokes (every module runs on PAX Core), then the real events light between modules */}
            {MODS.map((m, i) => {
              const at = SPOKE_AT(i);
              const t = prog(f, b(at), b(0.7), easeOutCubic);
              const on = f > b(at + 0.7);
              const A: V3 = [GC[0], GC[1] - 10, GC[2]];
              const C = modAt(m.k, -10);
              return (
                <React.Fragment key={`s${m.k}`}>
                  <Beam a={A} b={C} width={46} from={on ? 0 : Math.max(0, t - 0.6)} to={t} flat={on} intensity={(t > 0 ? (on ? 0.3 : 1.2) : 0) * ringIn} />
                  {on && <Glow pos={C} size={460} intensity={0.8 * Math.exp(-(f - b(at + 0.7)) / 8) * ringIn} />}
                </React.Fragment>
              );
            })}
            {EDGES.map(([a, c, at], i) => {
              const A = modAt(a, 70); const C = modAt(c, 70);
              const t = prog(f, b(at), b(0.8), easeInOutCubic);
              const on = f > b(at + 0.8);
              return (
                <React.Fragment key={i}>
                  <Beam a={A} b={C} width={70} from={on ? 0 : Math.max(0, t - 0.5)} to={t} flat={on} intensity={(t > 0 ? (on ? 0.42 : 1.4) : 0) * ringIn} />
                  {t > 0 && t < 1 && <Glow pos={head(A, C, t)} size={520} intensity={ringIn} />}
                </React.Fragment>
              );
            })}
            <Glow pos={[GC[0], GC[1] + 40, GC[2]]} size={1500} intensity={(f >= b(68.4) ? 0.35 + 0.5 * Math.exp(-(f - b(68.4)) / 10) : 0) * ringIn} />
            {/* F-8: the data rises into the X */}
            <Beam a={riseSrc} b={lockX} width={70} from={Math.max(0, flow5 - 0.45)} to={flow5} intensity={flow5 > 0 && f < b(F.endHit + 0.2) ? 1.3 : 0} />
            <Glow pos={head(riseSrc, lockX, flow5)} size={460} intensity={flow5 > 0 && f < b(F.endHit) ? 0.9 : 0} />
            <Glow pos={[LOCKUP[0] + 200, LOCKUP[1] + 60, LOCKUP[2] - 40]} size={1900} intensity={0.55 * flash} />
          </>
        )}
      >
        {/* ---------- F-1 ---------- */}
        <Plane pos={logoPos} scale={lerp(1, 0.55, recede)} w={LOGO_W} h={(LOGO_W * 608) / 1376} dof={false} opacity={f > b(12) ? 0 : 1}>
          <LogoMark width={LOGO_W} draw={draw} beam={rise} glow={logoGlow} />
        </Plane>
        {f < b(12) && (
          <>
            <Plane pos={[0, -60, 60]} w={1600} h={150} dof={false}><KineticLine text={c.complex} frame={f} start={b(F.typeIn)} size={118} accentLast={T.logoBeam} /></Plane>
            <Plane pos={[0, -205, 60]} w={1600} h={150} dof={false}><KineticLine text={c.one} frame={f} start={b(F.typeTwo)} size={118} accentLast={T.logoBeam} /></Plane>
          </>
        )}

        {/* ---------- F-2 engineering ---------- */}
        {f > b(10.8) && f < b(40) && (
          <>
            <Plane pos={E_MDR} w={1300} h={560} opacity={eIn} maxBlur={8}><MdrPanel approved={mdrApproved} highlight={mdrHl} /></Plane>
            <Plane pos={E_SHEET_B} rot={[0, -16, 0]} w={1000} h={700} opacity={eIn * (1 - prog(f, b(16), b(0.8)))}><SheetViewer which="B" draw={sheetDraw} /></Plane>
            <Plane pos={E_SHEET_C} rot={[0, -16, 0]} w={1000} h={700} opacity={eIn}><SheetViewer which={which} draw={sheetDraw} markup={markup} /></Plane>
            <Plane pos={E_TR} rot={[0, 14, 0]} w={560} h={250} opacity={prog(f, b(19.2), b(0.8))}><TransmittalCard stamp={stamp} /></Plane>
          </>
        )}

        {/* ---------- F-3 procurement ---------- */}
        {f > b(24) && f < b(42) && (
          <>
            <Plane pos={P_FORM} rot={[0, -12, 0]} w={720} h={420} opacity={pIn} style={{ overflow: 'visible' }}>
              <RequisitionForm item={item} qty={qty} date={date} open={ddOpen} selected={selected} press={prPress} submitted={f >= b(F.submitPr + 0.2)} focus={pFocus} caret={Math.floor(f / 8) % 2 === 0} />
            </Plane>
            <Plane pos={P_ROUTE} rot={[0, -18, 0]} w={980} h={190} opacity={prog(f, b(F.submitPr), b(0.6))}><ApprovalRoute lit={lit} /></Plane>
            <Plane pos={P_PO} rot={[0, -18, 0]} w={560} h={230} opacity={prog(f, b(34), b(0.6))}><PoCard approved={poApproved} /></Plane>
            <Plane pos={P_GR} rot={[0, -8, 0]} w={520} h={160} opacity={prog(f, b(35.8), b(0.5))}><ReceiptCard received={received} /></Plane>
          </>
        )}

        {/* ---------- F-4 project controls ---------- */}
        {f > b(36) && (
          <>
            <Plane pos={CARD_NET} rot={[0, 18, 0]} w={640} h={300} opacity={worldOut * deskOpacity}><NetworkCard draw={prog(f, pc(12.4), b(2.5))} /></Plane>
            <Plane pos={DESK} w={DESK_W} h={DESK_H} opacity={worldOut * deskOpacity} maxBlur={6}>
              <Desktop update={update} highlight={highlight} waiting={waiting} build={build} pctFrom={UPDATE.from} pctTo={UPDATE.to} />
            </Plane>
            <Plane pos={CARD_SCURVE} rot={[0, -14, 0]} w={560} h={330} opacity={worldOut * deskOpacity * prog(f, pc(12.6), b(0.8))}><SCurveCard extend={extend} draw={prog(f, pc(12.6), b(2.2), easeOutCubic)} /></Plane>
            <Plane pos={CARD_KPI} rot={[0, -10, 0]} w={470} h={110} opacity={worldOut * deskOpacity * prog(f, pc(13.2), b(0.8))}><KpiCard t={extend} /></Plane>
            <Plane pos={CARD_APPROVE} rot={[0, 12, 0]} w={520} h={262} opacity={worldOut * deskOpacity * prog(f, pc(13.6), b(0.8))}><ApprovalCard press={press} approved={approved} /></Plane>
          </>
        )}

        {/* ---------- F-5 field ---------- */}
        {f >= pc(19.6) && (
          <Plane pos={phonePos} rot={phoneRot} w={400} h={840} dof={false} style={{ transformStyle: 'preserve-3d' }} opacity={worldOut}>
            <Phone qty={pqty} hours={hours} focus={focus} scroll={scroll} press={sPress} submitted={submitted} caret={Math.floor(f / 8) % 2 === 0} />
          </Plane>
        )}
        {f > b(48) && f < b(53) && (
          <>
            <Plane pos={add([430, 120, -2440], OC)} rot={[0, -8, 0]} w={900} h={130} dof={false}>
              <div style={{ paddingLeft: 10 }}><KineticLine text={c.field[0]} frame={f} start={b(F.fieldType)} size={70} align="left" out={prog(f, pc(23.6), b(0.8))} /></div>
            </Plane>
            <Plane pos={add([430, 30, -2440], OC)} rot={[0, -8, 0]} w={900} h={130} dof={false}>
              <div style={{ paddingLeft: 10 }}><KineticLine text={c.field[1]} frame={f} start={b(F.fieldType + 0.5)} size={70} align="left" color={T.logoBeam} out={prog(f, pc(23.6), b(0.8))} /></div>
            </Plane>
          </>
        )}

        {/* ---------- F-6 finance ---------- */}
        {f > b(51) && (
          <>
            <Plane pos={FIN_USAGE} rot={[0, 18, 0]} w={520} h={140} opacity={worldOut * finIn}><UsageCard accepted={usage} /></Plane>
            <Plane pos={FIN_HIRE} rot={[0, 16, 0]} w={1060} h={430} opacity={worldOut * prog(f, b(55), b(0.8))}><HireRunDialog rows={hireRows} press={hirePress} posted={hirePosted} /></Plane>
            <Plane pos={FIN_VOUCHER} rot={[0, 14, 0]} w={600} h={230} opacity={worldOut * prog(f, b(F.voucher - 0.2), b(0.5))}><VoucherCard stage={vStage} /></Plane>
            <Plane pos={FIN_CERT} rot={[0, 20, 0]} w={520} h={170} opacity={worldOut * prog(f, b(60.4), b(0.6))}><CertificateCard approved={cert} /></Plane>
            <Plane pos={FIN_PNL} rot={[0, 20, 0]} w={600} h={290} opacity={worldOut * prog(f, b(F.pnl - 0.4), b(0.6))}><PnlCard grow={pnl} /></Plane>
          </>
        )}

        {/* ---------- F-7 PAX Core and its modules ---------- */}
        {ringIn > 0.001 && (
          <>
            <Billboard pos={[GC[0], GC[1] + 40, GC[2]]} w={560} h={560} scale={1.2} opacity={ringIn * prog(f, b(67.8), b(0.8))}>
              <CoreBadge pulse={f >= b(68.4) ? Math.exp(-(f - b(68.4)) / 10) : 0} />
            </Billboard>
            {MODS.map((m, i) => {
              const lit = f > b(SPOKE_AT(i) + 0.7);
              return (
                <Billboard key={m.k} pos={modAt(m.k, 20)} w={420} h={80} scale={1.55} opacity={ringIn * prog(f, b(SPOKE_AT(i) + 0.3), b(0.6))}>
                  <ModuleChip icon={m.icon} name={m.name} line={m.line} on={lit ? 1 : 0} />
                </Billboard>
              );
            })}
          </>
        )}

        {/* ---------- F-8 lockup ---------- */}
        {f >= b(F.endHit - 0.5) && (
          <>
            <Plane pos={[LOCKUP[0], LOCKUP[1] + 70, LOCKUP[2]]} w={760} h={(760 * 608) / 1376} dof={false} scale={lerp(0.92, 1, endIn)} opacity={endIn}>
              <LogoMark width={760} draw={1} beam={1} glow={0.6 * flash} />
            </Plane>
            <Plane pos={[LOCKUP[0], LOCKUP[1] - 250, LOCKUP[2]]} w={1600} h={90} dof={false}>
              <KineticLine text={c.endLine} frame={f} start={b(F.endHit + 0.3)} stagger={3} size={54} weight={500} tracking={-0.02} accentLast={T.logoBeam} />
            </Plane>
            <Plane pos={[LOCKUP[0], LOCKUP[1] - 330, LOCKUP[2]]} w={1600} h={60} dof={false} opacity={prog(f, b(F.endHit + 1.4), b(1))}>
              <div style={{ textAlign: 'center', fontFamily: FONT, fontSize: 26, color: T.fg2, letterSpacing: '0.01em' }}>{c.endSub}</div>
            </Plane>
          </>
        )}
      </Stage>

      {/* chapter titles (screen space) */}
      <Chapter frame={f} start={b(F.engType)} end={b(F.engType + 4)} label={c.engL} a={c.engA} c={c.engB} />
      <Chapter frame={f} start={b(F.procType)} end={b(F.procType + 3.6)} label={c.procL} a={c.procA} c={c.procB} />
      <Chapter frame={f} start={b(F.pcType)} end={b(F.pcType + 3)} label={c.pcL} a={c.pcA} c={c.pcB} />
      <Chapter frame={f} start={b(F.finType)} end={b(F.finType + 3.6)} label={c.finL} a={c.finA} c={c.finB} />
      <Chapter frame={f} start={b(F.graphType)} end={b(F.graphType + 9.5)} label={c.graphL} a={c.graphA} c={c.graphB} top />
      <Grade frame={f} flash={0.3 * flash + (f >= b(5) ? 0.12 * Math.exp(-(f - b(5)) / 4) : 0)} label={f > b(12) && f < b(83.5) ? c.synthetic : undefined} dir={dir} />
    </AbsoluteFill>
  );
};
