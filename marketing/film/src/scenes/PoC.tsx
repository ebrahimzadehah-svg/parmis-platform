/* Proof of concept, 15 s (see docs/STORYBOARD.md, shot list PoC-1…PoC-6).
   One continuous camera through one world: the logo, the type, the workspace, the phone and the end lockup all live in
   the same space, so every transition is a camera move, not a cut — and no two moves are the same:
   PoC-1 macro arc on the rising beam · PoC-2 lateral drift over the type · PoC-3 dive through the X · PoC-4 orbit
   across the schedule, push-in to the approval, follow the light · PoC-5 crane down to the phone, whip back on the data
   · PoC-6 crane up into the lockup. */
import React, { useMemo } from 'react';
import { AbsoluteFill, Audio, staticFile, useCurrentFrame } from 'remotion';
import * as THREE from 'three';
import { Stage, Plane } from '../engine/Stage';
import { Beam, Dust, Floor, Glow, Haze, TEAL } from '../engine/gl';
import { CamKey, clamp01, easeInOutCubic, easeOutCubic, easeOutExpo, lerp, prog, V3 } from '../engine/camera';
import { beat, POC } from '../engine/timeline';
import { BEAM_FOOT, BEAM_TIP, LogoMark, logoPoint } from '../ui/LogoMark';
import { KineticLine } from '../ui/Type';
import { Desktop, DESK_H, DESK_W, rowBarPoint } from '../ui/Desktop';
import { ApprovalCard, KpiCard, NetworkCard, SCurveCard } from '../ui/Cards';
import { Phone } from '../ui/Phone';
import { COPY, DIR, Lang } from '../i18n';
import { T, FONT } from '../ui/theme';
import { UPDATE, UPDATED_ROW } from '../data/project';
import { Grade } from '../ui/Grade';

/* ---------- world layout ---------- */
const LOGO_W = 1000;
const LOGO_REST: V3 = [0, 250, -260];
const DESK: V3 = [0, 0, -3600];
const CARD_APPROVE: V3 = [-560, -300, -3150];
const CARD_SCURVE: V3 = [780, 300, -3250];
const CARD_KPI: V3 = [640, -400, -3020];
const CARD_NET: V3 = [-980, 430, -3950];
const PHONE_AT: V3 = [-380, -60, -2500];
const LOCKUP: V3 = [0, 1750, -2700];

const headOf = (a: V3, c: V3, t: number): V3 => [a[0] + (c[0] - a[0]) * t, a[1] + (c[1] - a[1]) * t, a[2] + (c[2] - a[2]) * t];
const desk = (lx: number, ly: number): V3 => [DESK[0] + lx - DESK_W / 2, DESK[1] - (ly - DESK_H / 2), DESK[2] + 2];

const b = beat;
const KEYS: CamKey[] = [
  // PoC-1: macro on the beam's foot, arcing out as it rises
  { f: 0, pos: [380, -250, 520], target: [230, -150, 0], fov: 30, roll: -7 },
  { f: b(3), pos: [260, -40, 980], target: [140, -10, 0], fov: 32, roll: -3 },
  { f: b(5), pos: [0, 0, 1640], target: [0, 0, 0], fov: 35, roll: 0, hold: true },
  // PoC-2: drift over the type
  { f: b(7), pos: [-90, 40, 1560], target: [0, 60, 0], fov: 35 },
  { f: b(10), pos: [110, 70, 1420], target: [30, 120, -100], fov: 35 },
  // PoC-3: dive through the X (beam of the receded logo) into the workspace
  { f: b(11.2), pos: [150, 230, 120], target: [160, 220, -1600], fov: 52 },
  { f: b(12), pos: [-1150, 430, -1880], target: [-120, 20, -3600], fov: 40 },
  // PoC-4: orbit across the schedule
  { f: b(15.2), pos: [520, 180, -2050], target: [120, -40, -3600], fov: 33 },
  { f: b(16), pos: [-380, -230, -2480], target: [-600, -330, -3150], fov: 30, hold: true },
  { f: b(17.2), pos: [-240, 20, -2420], target: [-60, 20, -3600], fov: 31 },
  { f: b(18.5), pos: [380, 120, -2250], target: [300, 60, -3500], fov: 33 },
  { f: b(19.6), pos: [80, 1050, -1350], target: [0, -120, -3500], fov: 40 },
  // PoC-5: crane down to the phone
  { f: b(21), pos: [70, -10, -1040], target: [-90, -60, -2500], fov: 40 },
  { f: b(23), pos: [10, -40, -1150], target: [-110, -70, -2500], fov: 38, roll: 1.2 },
  { f: b(24.3), pos: [330, 200, -1650], target: [-480, 170, -3600], fov: 36, roll: -2 },
  // PoC-6: crane up into the lockup
  { f: b(25.2), pos: [120, 760, -1250], target: [-60, 1150, -3000], fov: 38 },
  { f: b(26), pos: [0, 1750, -760], target: [0, 1750, -2700], fov: 35 },
  { f: b(30), pos: [0, 1750, -900], target: [0, 1750, -2700], fov: 35 },
];

export const PoC: React.FC<{ lang?: Lang; withAudio?: boolean }> = ({ lang = 'en', withAudio = true }) => {
  const f = useCurrentFrame();
  const c = COPY[lang];
  const dir = DIR[lang];

  /* ---------- logo ---------- */
  const draw = prog(f, b(1.6), b(3.4), easeInOutCubic);
  const rise = prog(f, b(1), b(4), (t) => easeInOutCubic(t));
  const logoGlow = f < b(5) ? 0.55 : Math.max(0, 0.55 - (f - b(5)) / b(2.4));
  const recede = prog(f, b(5.6), b(1.5), easeInOutCubic); // clears the stage before the first word (no overlap)
  const logoPos: V3 = [lerp(0, LOGO_REST[0], recede), lerp(0, LOGO_REST[1], recede), lerp(0, LOGO_REST[2], recede)];
  const logoScale = lerp(1, 0.55, recede);
  const foot = logoPoint(BEAM_FOOT.x, BEAM_FOOT.y, LOGO_W);
  const tip = logoPoint(BEAM_TIP.x, BEAM_TIP.y, LOGO_W);
  const axis = new THREE.Vector3(tip.x - foot.x, tip.y - foot.y, 0).normalize();
  const streakHead = new THREE.Vector3(foot.x, foot.y, 4).add(new THREE.Vector3(tip.x - foot.x, tip.y - foot.y, 0).multiplyScalar(rise));
  const streakTail = new THREE.Vector3(foot.x, foot.y, 4).add(axis.clone().multiplyScalar(-2600));

  /* ---------- workspace ---------- */
  const build = prog(f, b(11.6), b(3), easeOutCubic);
  const press = f >= b(15.9) && f < b(16.3) ? Math.sin(((f - b(15.9)) / b(0.4)) * Math.PI) : 0;
  const approved = prog(f, b(16.1), b(0.6), easeOutCubic);
  const update = prog(f, b(17.1), b(1.1), easeInOutCubic);
  const highlight = f < b(16.9) ? 0 : f < b(19) ? prog(f, b(16.9), b(0.4)) : Math.max(0, 1 - (f - b(19)) / b(1));
  const extend = prog(f, b(17.4), b(1.2), easeInOutCubic);
  const arrived = f >= b(24.2);
  const waiting = arrived ? 3 : f >= b(16.4) ? 2 : 3;
  const deskOpacity = f < b(11) ? 0 : prog(f, b(11), b(0.8));

  /* ---------- phone ---------- */
  const phoneRise = prog(f, b(19.8), b(1.4), easeOutExpo);
  const phonePos: V3 = [PHONE_AT[0], lerp(-1700, PHONE_AT[1], phoneRise), PHONE_AT[2]];
  const phoneRot: V3 = [lerp(-30, 0, phoneRise), lerp(40, 10, phoneRise) - 4 * prog(f, b(21), b(3), easeInOutCubic), lerp(-10, 0, phoneRise)];
  const qty = prog(f, b(21.5), b(0.45), (t) => t);
  const hours = prog(f, b(22.05), b(0.5), (t) => t);
  const focus = f >= b(21.4) && f < b(22) ? 'qty' : f >= b(22) && f < b(22.8) ? 'hours' : null;
  const scroll = prog(f, b(22.3), b(0.7), easeInOutCubic) * 120;
  const sPress = f >= b(22.9) && f < b(23.25) ? Math.sin(((f - b(22.9)) / b(0.35)) * Math.PI) : 0;
  const submitted = prog(f, b(23.1), b(0.3));
  const phoneOut = 0;

  /* ---------- light paths ---------- */
  const approveBtn: V3 = [CARD_APPROVE[0] - 176, CARD_APPROVE[1] - 92, CARD_APPROVE[2] + 37];
  const bar = rowBarPoint(UPDATED_ROW, 'progress', UPDATE.from);
  const barW = desk(bar.x, bar.y);
  const flow1 = prog(f, b(16.5), b(0.8), easeInOutCubic);
  const submitW: V3 = [PHONE_AT[0], PHONE_AT[1] - 330, PHONE_AT[2] + 20];
  const badgeW = desk(205, 266);
  const flow2 = prog(f, b(23.35), b(0.9), easeInOutCubic);

  /* ---------- end ---------- */
  const lp = logoPoint(1135, 321, 760, LOCKUP[0], LOCKUP[1] + 70);
  const lockX: V3 = [lp.x, lp.y, LOCKUP[2]];
  const flow3 = prog(f, b(24.4), b(1.6), easeInOutCubic);
  const endIn = prog(f, b(25.8), b(0.5), easeOutCubic);
  const flash = f >= b(26) ? Math.exp(-(f - b(26)) / 6) : 0;

  const warp = useMemo(() => Array.from({ length: 22 }, (_, i) => {
    const a = (i / 22) * Math.PI * 2 + (i % 3) * 0.4;
    const r = 260 + ((i * 97) % 400);
    return { x: 150 + Math.cos(a) * r, y: 220 + Math.sin(a) * r, z0: 200 - ((i * 131) % 900), len: 900 + ((i * 53) % 700) };
  }), []);
  const warpT = clamp01((f - b(10.6)) / b(1.6));

  return (
    <AbsoluteFill style={{ background: '#030608' }}>
      <Stage
        keys={KEYS}
        aperture={f < b(11) ? 4 : f > b(20) && f < b(25) ? 9 : 6}
        focusAt={(fr, s) => Math.hypot(s.target[0] - s.pos[0], s.target[1] - s.pos[1], s.target[2] - s.pos[2])}
        background={(
          <>
            <Floor y={-760} opacity={0.55 + 0.45 * prog(f, b(11.5), b(1.5))} center={[0, -2600]} radius={8000} cell={120}
              pool={f < b(20) ? [0, -3400] : [-380, -2500]} poolR={f < b(20) ? 1700 : 900} poolI={0.25 + 0.5 * (f > b(12) ? 1 : 0) + 0.6 * flash} />
            <Haze pos={[0, -200, -9000]} opacity={0.9} />
            <Haze pos={[0, 1600, -7000]} w={16000} h={3600} color="#0b2f30" opacity={0.6 * endIn} />
            <Dust count={900} center={[0, 0, 200]} box={[4000, 2200, 2400]} opacity={0.55} seed={3} />
            <Dust count={1600} center={[0, 0, -3000]} box={[7000, 2600, 3600]} opacity={0.6} seed={9} />
            <Dust count={700} center={[0, 1750, -2200]} box={[4200, 1800, 2400]} opacity={0.5 * endIn} seed={21} />
          </>
        )}
        foreground={(
          <>
            {/* PoC-1: the beam of light that becomes the X */}
            <Beam a={streakTail.toArray() as V3} b={streakHead.toArray() as V3} width={70} from={0} to={1}
              intensity={f < b(1) ? 0 : f < b(5) ? 0.9 * prog(f, b(1), b(0.6)) : Math.max(0, 0.9 - (f - b(5)) / b(1.2))} />
            <Glow pos={streakHead.toArray() as V3} size={300} intensity={f < b(1) ? 0 : f < b(5) ? 0.7 : Math.max(0, 0.7 - (f - b(5)) / b(0.8))} />
            <Glow pos={[tip.x * 0.4, tip.y * 0.2, 10]} size={1800} intensity={f >= b(5) ? 0.55 * Math.exp(-(f - b(5)) / 6) : 0} />
            {/* PoC-3: warp lines through the dive */}
            {warpT > 0 && warpT < 1 && warp.map((w, i) => (
              <Beam key={i} a={[w.x, w.y, w.z0 - 2600 * warpT]} b={[w.x, w.y, w.z0 - 2600 * warpT - w.len]} width={6} intensity={0.8 * Math.sin(warpT * Math.PI)} />
            ))}
            <Glow pos={[-120, 20, -3500]} size={2200} intensity={f >= b(12) ? 0.45 * Math.exp(-(f - b(12)) / 6) : 0} />
            {/* PoC-4: approval → schedule */}
            <Beam a={approveBtn} b={barW} width={52} from={Math.max(0, flow1 - 0.4)} to={flow1} intensity={flow1 > 0 && flow1 < 1 ? 1.3 : 0} />
            <Glow pos={barW} size={360} intensity={f >= b(17.2) ? 1.1 * Math.exp(-(f - b(17.2)) / 10) : 0} />
            {/* PoC-5: phone → workspace */}
            <Glow pos={submitW} size={300} intensity={f >= b(23.05) ? Math.exp(-(f - b(23.05)) / 8) : 0} />
            <Beam a={submitW} b={badgeW} width={52} from={Math.max(0, flow2 - 0.4)} to={flow2} intensity={flow2 > 0 && flow2 < 1 ? 1.3 : 0} />
            <Glow pos={badgeW} size={320} intensity={arrived ? 1.1 * Math.exp(-(f - b(24.2)) / 9) : 0} />
            {/* PoC-6: the data rises and becomes the X of the lockup */}
            <Beam a={badgeW} b={lockX} width={60} from={Math.max(0, flow3 - 0.45)} to={flow3} intensity={flow3 > 0 && f < b(26.2) ? 1.3 : 0} />
            <Glow pos={headOf(badgeW, lockX, flow3)} size={420} intensity={flow3 > 0 && f < b(26) ? 0.9 : 0} />
            {/* PoC-6 */}
            <Glow pos={[LOCKUP[0] + 200, LOCKUP[1] + 60, LOCKUP[2] - 40]} size={1900} intensity={0.55 * flash} />
          </>
        )}
      >
        {/* logo */}
        <Plane pos={logoPos} scale={logoScale} w={LOGO_W} h={(LOGO_W * 608) / 1376} dof={false} opacity={f > b(12) ? 0 : 1}>
          <LogoMark width={LOGO_W} draw={draw} beam={rise} glow={logoGlow} />
        </Plane>
        {/* type */}
        <Plane pos={[0, -60, 60]} w={1600} h={150} dof={false}>
          <KineticLine text={c.complex} frame={f} start={b(POC.typeIn)} size={118} dir={dir} accentLast={T.logoBeam} />
        </Plane>
        <Plane pos={[0, -205, 60]} w={1600} h={150} dof={false}>
          <KineticLine text={c.one} frame={f} start={b(POC.typeTwo)} size={118} dir={dir} accentLast={T.logoBeam} />
        </Plane>

        {/* workspace */}
        <Plane pos={CARD_NET} rot={[0, 18, 0]} w={640} h={300} opacity={deskOpacity}>
          <NetworkCard draw={prog(f, b(12.4), b(2.5))} />
        </Plane>
        <Plane pos={DESK} w={DESK_W} h={DESK_H} opacity={deskOpacity} maxBlur={6}>
          <Desktop update={update} highlight={highlight} waiting={waiting} build={build} pctFrom={UPDATE.from} pctTo={UPDATE.to} />
        </Plane>
        <Plane pos={CARD_SCURVE} rot={[0, -14, 0]} w={560} h={330} opacity={deskOpacity * prog(f, b(12.6), b(0.8))}>
          <SCurveCard extend={extend} draw={prog(f, b(12.6), b(2.2), easeOutCubic)} />
        </Plane>
        <Plane pos={CARD_KPI} rot={[0, -10, 0]} w={470} h={110} opacity={deskOpacity * prog(f, b(13.2), b(0.8))}>
          <KpiCard t={extend} />
        </Plane>
        <Plane pos={CARD_APPROVE} rot={[0, 12, 0]} w={520} h={262} opacity={deskOpacity * prog(f, b(13.6), b(0.8))}>
          <ApprovalCard press={press} approved={approved} />
        </Plane>

        {/* phone + field type */}
        {f >= b(19.6) && (
          <Plane pos={[phonePos[0] - 1400 * phoneOut, phonePos[1], phonePos[2]]} rot={phoneRot} w={400} h={840} dof={false} style={{ transformStyle: 'preserve-3d' }}>
            <Phone qty={qty} hours={hours} focus={focus} scroll={scroll} press={sPress} submitted={submitted} caret={Math.floor(f / 8) % 2 === 0} />
          </Plane>
        )}
        <Plane pos={[430, 120, -2440]} rot={[0, -8, 0]} w={900} h={130} dof={false}>
          <div style={{ paddingLeft: 10 }}>
            <KineticLine text={c.field[0]} frame={f} start={b(POC.fieldType)} size={70} align="left" dir={dir} out={prog(f, b(23.6), b(0.8))} />
          </div>
        </Plane>
        <Plane pos={[430, 30, -2440]} rot={[0, -8, 0]} w={900} h={130} dof={false}>
          <div style={{ paddingLeft: 10 }}>
            <KineticLine text={c.field[1]} frame={f} start={b(POC.fieldType + 0.5)} size={70} align="left" dir={dir} color={T.logoBeam} out={prog(f, b(23.6), b(0.8))} />
          </div>
        </Plane>

        {/* lockup */}
        {f >= b(25.5) && (
          <>
            <Plane pos={[LOCKUP[0], LOCKUP[1] + 70, LOCKUP[2]]} w={760} h={(760 * 608) / 1376} dof={false} scale={lerp(0.92, 1, endIn)} opacity={endIn}>
              <LogoMark width={760} draw={1} beam={1} glow={0.6 * flash} />
            </Plane>
            <Plane pos={[LOCKUP[0], LOCKUP[1] - 250, LOCKUP[2]]} w={1600} h={90} dof={false}>
              <KineticLine text={c.endLine} frame={f} start={b(26.3)} stagger={3} size={54} weight={500} dir={dir} tracking={-0.02} accentLast={T.logoBeam} />
            </Plane>
            <Plane pos={[LOCKUP[0], LOCKUP[1] - 330, LOCKUP[2]]} w={1600} h={60} dof={false} opacity={prog(f, b(27.4), b(1))}>
              <div dir={dir} style={{ textAlign: 'center', fontFamily: FONT, fontSize: 26, color: T.fg2, letterSpacing: '0.01em' }}>{c.endSub}</div>
            </Plane>
          </>
        )}
      </Stage>
      <Grade frame={f} flash={0.3 * flash + (f >= b(5) ? 0.12 * Math.exp(-(f - b(5)) / 4) : 0)} label={f > b(12) && f < b(25.5) ? c.synthetic : undefined} dir={dir} />
      {withAudio && <Audio src={staticFile('audio/poc-mix.wav')} />}
    </AbsoluteFill>
  );
};
