/* Working calendars and the CPM scheduling engine — typed TypeScript port of
   baseline/src/07-app.js lines 172-377 (legacy core.js). Behaviour is kept
   identical; it is verified by tests/characterization scenarios 02 and 03
   (CALCULATION_REGISTER C-10..C-29). Target corrections (D-01..D-05) are NOT
   applied here: they belong to the new scheduling module, with their own tests.

   Time model: instant d = start of day d. An activity occupying days es..ef
   runs from instant es to ef + 1. A milestone is an instant. */
import { iso2dn, todayDn, pwd, addMonths } from './legacy/dates.js';

/* ---------- types ---------- */
export type RelType = 'FS' | 'SS' | 'FF' | 'SF' | 'FSM';
export type ConstraintType = 'SNET' | 'SNLT' | 'SO' | 'FNET' | 'FNLT' | 'FO' | 'MS' | 'MF' | 'ALAP';

export interface Pred { id: string; t?: string; lag?: number | string }
export interface Task {
  id: string; lvl: number; name?: string;
  ms?: boolean; mk?: string; d?: number;
  pr?: Pred[]; ct?: string; cs?: string | null; cal?: string;
  pct?: number; as?: string | null; af?: string | null; rem?: number | string; res?: string | null;
  wf?: number | null; it?: string;
  [k: string]: unknown;
}
export interface ProjectInfo { start?: string; cal?: string; holidays?: string[]; workdays?: number[] | null; extra?: string[] | null; mfb?: string; kind?: string; oos?: string; [k: string]: unknown }
export interface ProjectCalendar { id: string; mode?: string; hol?: string[]; own?: boolean; workdays?: number[] | null; extra?: string[] | null }
export interface Project { info: ProjectInfo; tasks: Task[]; cals?: ProjectCalendar[]; [k: string]: unknown }

export interface Cal {
  mode: string; plain: boolean;
  isWork(dn: number): boolean; next(dn: number): number; prev(dn: number): number; shift(dn: number, n: number): number;
}
export interface Rel { j: number; t: RelType; lag: number }
export interface Constraint { k: ConstraintType; d: number | null }
export interface Net {
  P: Project; T: Task[]; n: number; cal: Cal; cals: Cal[]; start: number;
  idx: Map<string, number>; par: number[]; kids: number[][]; isS: boolean[]; wbs: string[];
  rel: Rel[][]; order: number[]; cyc: Set<number>; lv: number[][]; mk: string[];
  con: (Constraint | null)[]; alap: number[]; mfb: number | null;
}
export interface Progress { asOf: number; po: boolean; eff: number[]; es: number[]; ef: number[] }
export interface FwdOptions { dur?: (i: number) => number; extra?: Map<number, number>; prog?: Progress | null; alap?: Map<number, number> }
export interface Fwd { es: number[]; ef: number[]; SI: number[]; FI: number[]; RS: number[]; dur: number[]; drv: number[]; fin: number; last: number }
export interface Bwd { ls: (number | null)[]; lf: (number | null)[]; tf: (number | null)[]; ff: (number | null)[]; lp: Uint8Array; PE: number }

/* ---------- working calendar (C-10..C-15) ---------- */
/* D-04: besides the three legacy modes, any working days of the week (ISO 8601: 1 Monday … 7 Sunday) and extra working
   dates (exceptions that override the week and the holidays). Without them the legacy modes give the same output. */
export function makeCal(info?: { cal?: string; holidays?: string[]; workdays?: number[] | null; extra?: string[] | null } | null): Cal {
  const mode = (info && info.cal) || 'all';
  /* pwd: Saturday 0 … Friday 6; ISO k maps to (k + 1) % 7 */
  const off = info && info.workdays ? [1, 2, 3, 4, 5, 6, 7].filter((k) => !info.workdays!.includes(k)).map((k) => (k + 1) % 7) : mode === 'fri' ? [6] : mode === 'thufri' ? [5, 6] : [];
  const hol = new Set(((info && info.holidays) || []).map(iso2dn));
  const extra = new Set(((info && info.extra) || []).map(iso2dn));
  const plain = !off.length && !hol.size;
  const isWork = (dn: number): boolean => plain || extra.has(dn) || (off.indexOf(pwd(dn)) < 0 && !hol.has(dn));
  const next = (dn: number): number => { if (plain) return dn; let g = 0; while (!isWork(dn) && g++ < 4000) dn++; return dn; };
  const prev = (dn: number): number => { if (plain) return dn; let g = 0; while (!isWork(dn) && g++ < 4000) dn--; return dn; };
  const shift = (dn: number, n: number): number => {
    if (plain) return dn + n;
    if (!n) return dn;
    let g = 0;
    if (n > 0) { while (n > 0 && g++ < 20000) { dn++; if (isWork(dn)) n--; } }
    else { while (n < 0 && g++ < 20000) { dn--; if (isWork(dn)) n++; } }
    return dn;
  };
  return { mode, isWork, next, prev, shift, plain };
}

const REL_T: Record<string, 1> = { FS: 1, SS: 1, FF: 1, SF: 1, FSM: 1 };
export const relT = (p: { t?: string }): RelType => (p.t && REL_T[p.t] ? p.t : 'FS') as RelType;
export const CON_L: Record<ConstraintType, string> = { SNET: 'شروع نه زودتر از', SNLT: 'شروع نه دیرتر از', SO: 'شروع در', FNET: 'پایان نه زودتر از', FNLT: 'پایان نه دیرتر از', FO: 'پایان در', MS: 'شروع اجباری', MF: 'پایان اجباری', ALAP: 'هرچه دیرتر (ALAP)' };
export const CON_XER: Record<ConstraintType, string> = { SNET: 'CS_MSOA', SNLT: 'CS_MSOB', SO: 'CS_MSO', FNET: 'CS_MEOA', FNLT: 'CS_MEOB', FO: 'CS_MEO', MS: 'CS_MANDSTART', MF: 'CS_MANDFIN', ALAP: 'CS_ALAP' };
export const CON_HARD: Partial<Record<ConstraintType, 1>> = { SNLT: 1, FNLT: 1, SO: 1, FO: 1, MS: 1, MF: 1 };

/** Milestone kind: 's' start or 'f' finish; unset: finish if it has an FS/FF/FSM predecessor (C-24). */
export function msKind(t: Task): 's' | 'f' {
  if (t.mk === 's' || t.mk === 'f') return t.mk;
  return (t.pr || []).some(p => { const k = relT(p); return k === 'FS' || k === 'FF' || k === 'FSM'; }) ? 'f' : 's';
}
/** Instant x after L working days (negative L: before it). */
export function calAdd(cal: Cal, x: number, L: number): number {
  if (!L) return x; if (cal.plain) return x + L;
  return L > 0 ? cal.shift(cal.next(x), L - 1) + 1 : cal.shift(cal.prev(x - 1), L + 1);
}
/** Inverse of calAdd: largest x with calAdd(x, L) not past y. */
export function calSub(cal: Cal, y: number, L: number): number {
  if (!L) return y; if (cal.plain) return y - L;
  return L > 0 ? cal.shift(cal.prev(y - 1), -(L - 1)) : cal.shift(cal.next(y + 1), -L - 1);
}
/** Finish bound: with a negative lag the instant moves to the end of the previous working day. */
export const lagF = (lc: Cal, x: number, L: number): number => (L < 0 && !lc.plain) ? lc.prev(calAdd(lc, x, L) - 1) + 1 : calAdd(lc, x, L);
export const unlagF = (lc: Cal, y: number, L: number): number => (L < 0 && !lc.plain) ? calSub(lc, lc.next(y), L) : calSub(lc, y, L);
/** Working days in (a, b]; negative when b is before a. */
export function calDiff(cal: Cal, a: number, b: number): number {
  if (cal.plain) return b - a; let k = 0;
  if (b >= a) { for (let d = a + 1; d <= b; d++) if (cal.isWork(d)) k++; return k; }
  for (let d = b + 1; d <= a; d++) if (cal.isWork(d)) k++; return -k;
}

/* ---------- network structure (C-20, C-22, C-29) ---------- */
export function cpmNet(P: Project): Net {
  const T = P.tasks, n = T.length, cal = makeCal(P.info);
  /* an activity calendar adds its holidays to the project's (legacy); one marked own stands on its own (D-04, like P6) */
  const CALS = new Map((P.cals || []).map(c => [c.id, c.own ? makeCal({ cal: c.mode, holidays: c.hol || [], workdays: c.workdays ?? null, extra: c.extra ?? null }) : makeCal(Object.assign({}, P.info, { cal: c.mode, holidays: (P.info.holidays || []).concat(c.hol || []) }))]));
  const cals = T.map(t => (t.cal && CALS.get(t.cal)) || cal);
  const start = iso2dn(P.info.start) || todayDn();
  const idx = new Map<string, number>(); T.forEach((t, i) => idx.set(t.id, i));
  const par: number[] = new Array(n).fill(-1), kids: number[][] = Array.from({ length: n }, () => []);
  { const st: number[] = []; for (let i = 0; i < n; i++) { const l = T[i].lvl; while (st.length && T[st[st.length - 1]].lvl >= l) st.pop(); if (st.length) { par[i] = st[st.length - 1]; kids[par[i]].push(i); } st.push(i); } }
  const isS = kids.map(k => k.length > 0);
  const wbs: string[] = []; { const c: number[] = []; for (let i = 0; i < n; i++) { const l = T[i].lvl; c.length = l; c[l - 1] = (c[l - 1] || 0) + 1; for (let k = 0; k < l; k++) if (!c[k]) c[k] = 1; wbs.push(c.join('.')); } }
  const rel: Rel[][] = T.map((t, i) => { if (isS[i]) return []; const out: Rel[] = []; for (const p of (t.pr || [])) { const j = idx.get(p.id); if (j !== undefined && j !== i) out.push({ j, t: relT(p), lag: +(p.lag as number) || 0 }); } return out; });
  /* topological order */
  const deps = Array.from({ length: n }, (_, i) => isS[i] ? kids[i].slice() : rel[i].map(p => p.j));
  const indeg = deps.map(d => d.length), succ: number[][] = Array.from({ length: n }, () => []);
  deps.forEach((d, i) => d.forEach(j => succ[j].push(i)));
  const q: number[] = []; for (let i = 0; i < n; i++) if (!indeg[i]) q.push(i);
  const order: number[] = []; for (let h = 0; h < q.length; h++) { const i = q[h]; order.push(i); for (const s of succ[i]) if (--indeg[s] === 0) q.push(s); }
  const cyc = new Set<number>();
  if (order.length < n) { const seen = new Set(order); for (let i = 0; i < n; i++) if (!seen.has(i)) { order.push(i); cyc.add(i); } }
  const lv: number[][] = new Array(n); for (let i = n - 1; i >= 0; i--) { if (!isS[i]) { lv[i] = [i]; continue; } const a: number[] = []; for (const k of kids[i]) for (const x of lv[k]) a.push(x); lv[i] = a; }
  const mk = T.map((t, i) => (!isS[i] && t.ms) ? msKind(t) : '');
  const con: (Constraint | null)[] = T.map((t, i) => {
    if (isS[i]) return null;
    const k = (t.ct && (CON_L as Record<string, string>)[t.ct] ? t.ct : 'SNET') as ConstraintType;
    if (k === 'ALAP') return t.ms ? null : { k, d: null };
    const d = t.cs ? iso2dn(t.cs) : null; return d == null ? null : { k, d };
  });
  const alap: number[] = []; con.forEach((c, i) => { if (c && c.k === 'ALAP') alap.push(i); });
  const mfb = P.info && P.info.mfb ? iso2dn(P.info.mfb) : null;
  return { P, T, n, cal, cals, start, idx, par, kids, isS, wbs, rel, order, cyc, lv, mk, con, alap, mfb };
}

/* ---------- forward pass (C-21..C-25, C-40..C-44) ---------- */
export function cpmFwd(N: Net, o?: FwdOptions | null): Fwd {
  o = o || {}; const { T, n, isS, kids, order, rel, cals, cal: pcal, start, mk } = N;
  const es: number[] = new Array(n), ef: number[] = new Array(n), SI: number[] = new Array(n), FI: number[] = new Array(n), RS: number[] = new Array(n), dur: number[] = new Array(n).fill(0), drv: number[] = new Array(n).fill(-1);
  const pg = o.prog || null, DD = pg ? pg.asOf + 1 : 0, durOf = o.dur || ((i: number) => ((T[i].d as number) | 0) || 1), extra = o.extra || null;
  for (const i of order) {
    if (isS[i]) {
      let a = Infinity, b = -Infinity, sa = Infinity, fb = -Infinity, kb = -1;
      for (const k of kids[i]) { if (es[k] === undefined) continue; if (es[k] < a) a = es[k]; if (ef[k] > b) b = ef[k]; if (SI[k] < sa) sa = SI[k]; if (FI[k] > fb) { fb = FI[k]; kb = k; } }
      if (a === Infinity) { a = b = sa = start; fb = start + 1; }
      es[i] = a; ef[i] = b; SI[i] = RS[i] = sa; FI[i] = fb; drv[i] = kb; continue;
    }
    const t = T[i], c = cals[i], ms = !!t.ms, eff = pg ? (pg.eff[i] || 0) : 0;
    if (pg && eff >= 1 - 1e-9) {   /* finished: actual dates */
      let f = t.af ? iso2dn(t.af) : null; if (f == null) f = Math.min(pg.asOf, pg.ef[i]);
      let s = t.as ? iso2dn(t.as) : null; if (s == null) s = Math.min(f, pg.es[i]); if (s > f) s = f;
      if (ms) { es[i] = ef[i] = f; SI[i] = FI[i] = RS[i] = mk[i] === 's' ? f : f + 1; } else { es[i] = s; ef[i] = f; SI[i] = RS[i] = s; FI[i] = f + 1; }
      continue;
    }
    let d = ms ? 0 : Math.max(1, durOf(i)); if (extra && !ms) d += extra.get(i) || 0;
    const started = !!pg && !ms && (eff > 0 || !!t.as);
    if (!ms && d < 1) d = 1;
    if (started) { const rm = Math.round(+(t.rem as number)); if (rm > 0) d = Math.max(1, rm + (extra ? extra.get(i) || 0 : 0)); else if (eff > 0) d = Math.max(1, Math.ceil(d * (1 - eff))); }   /* remaining duration */
    dur[i] = d;
    let sB = -Infinity, fB = -Infinity, bS = -1, bF = -1;   /* bounds for start and finish instants */
    if (!(started && pg && pg.po)) for (const p of rel[i]) {
      const j = p.j; if (es[j] === undefined) continue; const lc = isS[j] ? pcal : cals[j]; let v: number;
      switch (p.t) {
        case 'SS': v = calAdd(lc, SI[j], p.lag); if (v > sB) { sB = v; bS = j; } break;
        case 'FF': v = lagF(lc, FI[j], p.lag); if (v > fB) { fB = v; bF = j; } break;
        case 'SF': v = lagF(lc, SI[j], p.lag); if (v > fB) { fB = v; bF = j; } break;
        case 'FSM': v = addMonths(ef[j], p.lag); if (v > sB) { sB = v; bS = j; } break;
        default: v = calAdd(lc, FI[j], p.lag); if (v > sB) { sB = v; bS = j; }
      }
    }
    const cn = N.con[i], al = o.alap ? o.alap.get(i) : undefined; let by: number;
    if (ms) {
      const k = mk[i]; let X = Math.max(sB, fB); by = sB >= fB ? bS : bF;
      if (X === -Infinity) X = start;
      if (cn && cn.d != null) { const cx = k === 'f' ? cn.d + 1 : cn.d; if (cn.k === 'MS' || cn.k === 'MF') { X = cx; by = -1; } else if ((cn.k === 'SNET' || cn.k === 'SO' || cn.k === 'FNET' || cn.k === 'FO') && cx > X) { X = cx; by = -1; } }
      if (pg && DD > X) { X = DD; by = -1; }
      let day = k === 'f' ? c.next(X - 1) : c.next(X); if (day < start) day = c.next(start);
      es[i] = ef[i] = day; SI[i] = FI[i] = RS[i] = k === 'f' ? day + 1 : day;
    } else {
      let s = sB; by = bS;
      if (fB > -Infinity) { const v = c.shift(c.next(fB - 1), -(d - 1)); if (v > s) { s = v; by = bF; } }
      if (s === -Infinity) s = start;
      if (cn && cn.d != null && !(started && (cn.k === 'SNET' || cn.k === 'SO' || cn.k === 'MS'))) {
        if (cn.k === 'SNET' || cn.k === 'SO') { if (cn.d > s) { s = cn.d; by = -1; } }
        else if (cn.k === 'FNET' || cn.k === 'FO') { const v = c.shift(c.next(cn.d), -(d - 1)); if (v > s) { s = v; by = -1; } }
        else if (cn.k === 'MS') { s = cn.d; by = -1; }
        else if (cn.k === 'MF') { s = c.shift(c.next(cn.d), -(d - 1)); by = -1; }
      }
      if (al != null && !started && al > s) { s = al; by = -1; }   /* ALAP: pushed by its free float */
      if (started && t.res) { const r = iso2dn(t.res); if (r != null && r > s) { s = r; by = -1; } }   /* resume after suspension */
      if (pg && DD > s) { s = DD; by = -1; }
      s = c.next(s); if (s < start) s = c.next(start);
      const e = c.shift(s, d - 1); RS[i] = s; ef[i] = e; FI[i] = e + 1;
      if (started && pg) { let a = t.as ? iso2dn(t.as) : null; if (a == null) a = Math.min(pg.es[i], pg.asOf); if (a > s) a = s; es[i] = SI[i] = a; } else { es[i] = SI[i] = s; }
    }
    drv[i] = by;
  }
  let fin = -Infinity, last = -1; for (let i = 0; i < n; i++) if (!isS[i] && ef[i] != null && ef[i] > fin) { fin = ef[i]; last = i; }
  return { es, ef, SI, FI, RS, dur, drv, fin, last };
}

/* ---------- backward pass: late dates, total and free float, longest path (C-26, C-27) ---------- */
export function cpmBwd(N: Net, F: Fwd, o?: FwdOptions | null): Bwd {
  const { T, n, isS, order, rel, cals, cal: pcal, mk, lv, cyc } = N, pg = (o && o.prog) || null;
  const { SI, FI, RS, dur } = F;
  let PE = -Infinity; for (let i = 0; i < n; i++) if (!isS[i] && FI[i] != null && FI[i] > PE) PE = FI[i];
  const LFI: number[] = new Array(n).fill(N.mfb != null ? N.mfb + 1 : PE), FRI: number[] = new Array(n).fill(Infinity);
  const ls: (number | null)[] = new Array(n).fill(null), lf: (number | null)[] = new Array(n).fill(null), tf: (number | null)[] = new Array(n).fill(null), ff: (number | null)[] = new Array(n).fill(null), lp = new Uint8Array(n);
  const isDone = (i: number) => !!pg && (pg.eff[i] || 0) >= 1 - 1e-9, isStarted = (i: number) => !!pg && !T[i].ms && ((pg.eff[i] || 0) > 0 || !!T[i].as);
  /* latest finish day (or milestone day) whose instant does not pass I, and that day's instant */
  const dayOf = (x: number, I: number) => (T[x].ms && mk[x] === 's') ? cals[x].prev(I) : cals[x].prev(I - 1);
  const insOf = (x: number, day: number) => (T[x].ms && mk[x] === 's') ? day : day + 1;
  for (let i = 0; i < n; i++) if (!isS[i] && FI[i] === PE) lp[i] = 1;
  const bound = (x: number, late: number, early: number, onStart: boolean, drive: boolean) => {
    if (isDone(x)) return;
    if (onStart && !T[x].ms) { if (isStarted(x)) return; const c = cals[x], d = Math.max(dur[x] - 1, 0); if (late < Infinity) late = c.shift(c.prev(late), d) + 1; if (early < Infinity) early = c.shift(c.prev(early), d) + 1; }
    if (late < LFI[x]) LFI[x] = late; if (early < FRI[x]) FRI[x] = early;
    if (drive && early < Infinity && F.ef[x] >= dayOf(x, early)) lp[x] = 1;
  };
  for (let k = order.length - 1; k >= 0; k--) {
    const i = order[k]; if (isS[i]) continue;
    const c = cals[i], ms = !!T[i].ms, cn = N.con[i]; let LS_I: number, LF_I: number;
    if (cn && cn.d != null && !isDone(i)) {   /* late constraints */
      const fin = ms ? insOf(i, cn.d) : cn.d + 1, dd = Math.max(dur[i] - 1, 0);
      if (cn.k === 'FNLT' || cn.k === 'FO') { if (fin < LFI[i]) LFI[i] = fin; }
      else if (cn.k === 'SNLT' || cn.k === 'SO') { if (!isStarted(i)) { const v = ms ? fin : c.shift(c.prev(cn.d), dd) + 1; if (v < LFI[i]) LFI[i] = v; } }
      else if (cn.k === 'MF') LFI[i] = ms ? fin : c.next(cn.d) + 1;
      else if (cn.k === 'MS') { if (!isStarted(i)) LFI[i] = ms ? fin : F.ef[i] + 1; }
    }
    const lfi = dayOf(i, LFI[i]); lf[i] = lfi;
    if (ms) { ls[i] = lfi; LS_I = LF_I = insOf(i, lfi); } else { const lsi = c.shift(lfi, -Math.max(dur[i] - 1, 0)); ls[i] = lsi; LS_I = lsi; LF_I = lfi + 1; }
    if (cyc.has(i) || isDone(i) || (pg && pg.po && isStarted(i))) continue;
    const ES_I = RS[i], EF_I = FI[i];
    for (const p of rel[i]) {
      const j = p.j; if (F.es[j] === undefined) continue; const lc = isS[j] ? pcal : cals[j], L = p.lag; let late: number, early: number, onStart = false;
      switch (p.t) {
        case 'SS': late = calSub(lc, LS_I, L); early = calSub(lc, ES_I, L); onStart = true; break;
        case 'FF': late = unlagF(lc, LF_I, L); early = unlagF(lc, EF_I, L); break;
        case 'SF': late = unlagF(lc, LF_I, L); early = unlagF(lc, EF_I, L); onStart = true; break;
        case 'FSM': late = addMonths(LS_I, -L) + 1; early = addMonths(ES_I, -L) + 1; break;
        default: late = calSub(lc, LS_I, L); early = calSub(lc, ES_I, L);
      }
      if (!isS[j]) { bound(j, late, early, onStart, !!lp[i]); continue; }
      /* link from a summary: a finish bound reaches every activity under it */
      if (!onStart) { for (const x of lv[j]) bound(x, late, early, false, !!lp[i]); continue; }
      /* start bound of a summary (earliest start below it): applied conservatively to the earliest activities */
      let m1 = Infinity; for (const x of lv[j]) if (SI[x] < m1) m1 = SI[x];
      const v0 = p.t === 'SF' ? lagF(lc, m1, L) : calAdd(lc, m1, L), drives = !!lp[i] && (ms ? (mk[i] === 'f' ? c.next(v0 - 1) : c.next(v0)) >= F.es[i] : p.t === 'SF' ? c.next(v0 - 1) >= F.ef[i] : c.next(v0) >= RS[i]);
      for (const x of lv[j]) if (SI[x] === m1) { if (drives) lp[x] = 1; bound(x, late, early, true, false); }
    }
  }
  for (let i = 0; i < n; i++) {
    const lfi = lf[i]; if (isS[i] || lfi == null) continue;
    const c = cals[i], tfi = calDiff(c, F.ef[i], lfi); tf[i] = tfi;
    if (FRI[i] === Infinity) ff[i] = tfi; else { let v = Math.min(calDiff(c, F.ef[i], dayOf(i, FRI[i])), tfi); if (tfi >= 0 && v < 0) v = 0; ff[i] = v; }
  }
  return { ls, lf, tf, ff, lp, PE };
}

/* ---------- full solve: ALAP activities move by their free float, then recompute (C-28) ---------- */
export function cpmSolve(N: Net, o?: FwdOptions | null): { F: Fwd; B: Bwd } {
  let F = cpmFwd(N, o), B = cpmBwd(N, F, o);
  if (N.alap.length) {
    const pg = o && o.prog, m = new Map<number, number>();
    for (const i of N.alap) { if (pg && ((pg.eff[i] || 0) > 0 || N.T[i].as)) continue; const ffi = B.ff[i]; if (ffi != null && ffi > 0) m.set(i, N.cals[i].shift(F.RS[i], ffi)); }
    if (m.size) { const o2: FwdOptions = Object.assign({}, o || {}, { alap: m }); F = cpmFwd(N, o2); B = cpmBwd(N, F, o2); }
  }
  return { F, B };
}
