/* Hero showcase engine (docs/website/MOTION_DESIGN_GUIDELINES.md). A tiny timeline: frame(t) derives the whole
   screen — state attributes, cursor, click ripple, typing, counters, tweens and the camera — from the scene
   script alone, so play, pause, chapter seeking, looping and the reduced-motion poster are the same function at
   different t. No library, no strings (the server rendered them), no network.
   Coordinates are physical canvas pixels measured from data-sc hooks, so the RTL layout mirrors by itself. */
import type { Lang } from '../content/types';
import { format } from './format';
import { CHAPTER_STARTS, DURATION, LOOP_FADE, POSTER_T, SCRIPT, STATE, type Ease, type Step, type Target } from './script';

const W = 1120;
const H = 640;
/** narrow containers show a cursor-following close-up of a 440 × 550 window */
const NARROW = 560;
const NARROW_VIEW = { w: 440, h: 550 };

type Pt = { x: number; y: number };
type Cam = { x: number; y: number; z: number };
type Of<K extends Step['kind']> = Extract<Step, { kind: K }>;

function bezier(x1: number, y1: number, x2: number, y2: number) {
  const f = (a: number, b: number, u: number) => 3 * a * u * (1 - u) ** 2 + 3 * b * u * u * (1 - u) + u ** 3;
  return (x: number) => {
    let lo = 0, hi = 1, u = x;
    for (let i = 0; i < 18; i++) { if (f(x1, x2, u) < x) lo = u; else hi = u; u = (lo + hi) / 2; }
    return f(y1, y2, u);
  };
}
/** DESIGN.md §3.7 `cubic-bezier(.2,.8,.2,1)` is `standard` */
const EASE: Record<Ease, (x: number) => number> = {
  standard: bezier(0.2, 0.8, 0.2, 1), inOut: bezier(0.65, 0, 0.35, 1), out: bezier(0.33, 1, 0.68, 1), linear: (x) => x,
};
const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const lerp = (a: number, b: number, p: number) => a + (b - a) * p;
const of = <K extends Step['kind']>(k: K) => SCRIPT.filter((s): s is Of<K> => s.kind === k);
/** the latest step of a list that has started at t */
const last = <S extends Step>(list: S[], t: number) => { let r: S | undefined; for (const s of list) if (s.t <= t) r = s; return r; };

const MOVES = of('move');
const CLICKS = of('click');
const HOVERS = of('hover');
const TYPES = of('type');
const SETS = of('set');
const COUNTS = of('count');
const TWEENS = of('tween');
const CAMS = of('camera');
const CHAPS = of('chapter');

export function mount(fig: HTMLElement) {
  const $ = <E extends Element = HTMLElement>(sel: string) => fig.querySelector<E & Element>(sel) as E | null;
  const view = $('[data-sc-view]')!;
  const root = $('[data-sc-root]')!;
  const cursor = $<SVGElement>('.sc-cursor')!;
  const ripple = $('.sc-ripple')!;
  const veil = $('.sc-veil')!;
  const lang = (document.documentElement.lang || 'en') as Lang;
  const el = (t: Target) => root.querySelector<HTMLElement>(`[data-sc="${t}"]`);
  const caps = Array.from(fig.querySelectorAll<HTMLElement>('[data-sc-cap]'));
  const chapBtns = Array.from(fig.querySelectorAll<HTMLElement>('[data-sc-chapter]'));
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');

  let pos = new Map<Target, Pt>();
  let vw = view.clientWidth;
  let t = 0;
  let running = false;
  let userPaused = false;
  let started = !reduced.matches; // reduced motion: poster until the user asks
  let inView = false;
  let raf = 0;
  let prev = 0;
  const written = new Map<unknown, string>();
  const put = (key: unknown, v: string, write: () => void) => { if (written.get(key) !== v) { written.set(key, v); write(); } };

  /* ── measurement: centres of every hook in canvas pixels, with all tweens at their end state */
  function measure() {
    root.classList.add('sc-measure');
    const base = root.getBoundingClientRect();
    const k = base.width / W;
    pos = new Map();
    for (const node of root.querySelectorAll<HTMLElement>('[data-sc]')) {
      const r = node.getBoundingClientRect();
      pos.set(node.dataset.sc as Target, { x: (r.left - base.left + r.width / 2) / k, y: (r.top - base.top + r.height / 2) / k });
    }
    root.classList.remove('sc-measure');
  }
  const at = (tg: Target | null): Pt => (tg && pos.get(tg)) || { x: W / 2, y: H / 2 };

  /* ── pure derivations */
  function cursorAt(time: number): Pt {
    let from = at('cursor-home');
    for (const m of MOVES) {
      const to = at(m.to);
      if (time < m.t) return from;
      if (time < m.t + m.d) { const p = EASE.inOut((time - m.t) / m.d); return { x: lerp(from.x, to.x, p), y: lerp(from.y, to.y, p) }; }
      from = to;
    }
    return from;
  }
  function camAt(time: number): Cam {
    let from: Cam = { x: W / 2, y: H / 2, z: 1 };
    for (const c of CAMS) {
      const f = at(c.focus);
      const to: Cam = { x: f.x, y: f.y, z: reduced.matches ? 1 : c.zoom };
      if (time < c.t) return from;
      if (time < c.t + c.d) { const p = EASE.inOut((time - c.t) / c.d); return { x: lerp(from.x, to.x, p), y: lerp(from.y, to.y, p), z: lerp(from.z, to.z, p) }; }
      from = to;
    }
    return from;
  }

  function frame(time: number) {
    // discrete state
    const state: Record<string, string> = { ...STATE };
    for (const s of SETS) if (s.t <= time) state[s.key] = s.value;
    for (const [k, v] of Object.entries(state)) put(`s:${k}`, v, () => root.setAttribute(`data-${k}`, v));
    // hover
    const hv = last(HOVERS, time)?.on ?? null;
    put('hover', String(hv), () => {
      root.querySelectorAll('[data-hover]').forEach((n) => n.removeAttribute('data-hover'));
      if (hv) el(hv)?.setAttribute('data-hover', '');
    });
    // tweens (--p, and point lists on SVG polylines)
    for (const tg of new Set(TWEENS.map((s) => s.target))) {
      const s = last(TWEENS.filter((x) => x.target === tg), time);
      const p = s ? EASE[s.ease ?? 'standard'](clamp((time - s.t) / s.d)) : 0;
      const node = el(tg);
      if (!node) continue;
      put(`tw:${tg}`, p.toFixed(3), () => {
        node.style.setProperty('--p', p.toFixed(3));
        const a = node.dataset.from, b = node.dataset.to;
        if (a && b) {
          const A = a.split(/[ ,]/).map(Number), B = b.split(/[ ,]/).map(Number);
          const pts = A.map((v, i) => lerp(v, B[i], p).toFixed(1));
          node.setAttribute('points', pts.reduce((acc, v, i) => acc + (i % 2 ? `,${v}` : `${i ? ' ' : ''}${v}`), ''));
        }
      });
    }
    // counters
    for (const tg of new Set(COUNTS.map((s) => s.target))) {
      const list = COUNTS.filter((x) => x.target === tg);
      const s = last(list, time);
      const v = s ? lerp(s.from, s.to, EASE.out(clamp((time - s.t) / s.d))) : list[0].from;
      const txt = format(v, (s ?? list[0]).fmt, lang);
      const node = el(tg);
      if (node) put(`ct:${tg}`, txt, () => { node.textContent = txt; });
    }
    // typing
    for (const s of TYPES) {
      const node = el(s.into);
      if (!node) continue;
      const text = node.dataset.text ?? '';
      const p = clamp((time - s.t) / s.d);
      const n = time < s.t ? 0 : Math.round(text.length * p);
      put(`ty:${s.into}`, String(n), () => { node.textContent = text.slice(0, n); });
      put(`tyc:${s.into}`, String(p > 0 && p < 1), () => node.toggleAttribute('data-typing', p > 0 && p < 1));
    }
    // cursor, click press and ripple
    const c = cursorAt(time);
    const ck = last(CLICKS, time);
    const since = ck ? time - ck.t : Infinity;
    const press = since < 220 ? 1 - 0.14 * Math.sin((Math.PI * since) / 220) : 1;
    const cam = camAt(time);
    const z = narrow() ? 1 : cam.z;
    cursor.style.transform = `translate(${c.x - 3}px, ${c.y - 2}px) scale(${(press / z).toFixed(3)})`;
    if (since < 520) {
      const q = since / 520;
      const rp = cursorAt(ck!.t);
      ripple.style.transform = `translate(${rp.x}px, ${rp.y}px) translate(-50%, -50%) scale(${(0.4 + 1.3 * q) / z})`;
      ripple.style.opacity = String(0.45 * (1 - q));
    } else ripple.style.opacity = '0';
    // camera
    camera(narrow() ? { x: c.x, y: c.y, z: 1 } : cam);
    // loop fade
    veil.style.opacity = String(clamp((time - (DURATION - LOOP_FADE)) / LOOP_FADE));
    // chapters and captions
    const ch = last(CHAPS, time)?.index ?? 0;
    put('chap', String(ch), () => {
      caps.forEach((n, i) => { n.hidden = i !== ch; });
      chapBtns.forEach((b, i) => b.toggleAttribute('data-current', i === ch));
    });
    chapBtns.forEach((b, i) => {
      const a = CHAPTER_STARTS[i], e = CHAPTER_STARTS[i + 1] ?? DURATION;
      b.style.setProperty('--p', clamp((time - a) / (e - a)).toFixed(3));
    });
  }

  const narrow = () => vw < NARROW;
  function camera(cam: Cam) {
    const vw0 = narrow() ? NARROW_VIEW.w : W;
    const vh0 = narrow() ? NARROW_VIEW.h : H;
    const k = (vw / vw0) * cam.z;
    const hw = vw0 / cam.z / 2, hh = vh0 / cam.z / 2;
    const x = clamp(cam.x, hw, W - hw), y = clamp(cam.y, hh, H - hh);
    const vh = (vw * vh0) / vw0;
    root.style.transform = `translate(${(vw / 2 - k * x).toFixed(2)}px, ${(vh / 2 - k * y).toFixed(2)}px) scale(${k.toFixed(4)})`;
  }

  /* ── clock */
  function loop(now: number) {
    const dt = Math.min(100, now - prev);
    prev = now;
    t += dt;
    if (t >= DURATION) {
      if (reduced.matches) { t = DURATION - LOOP_FADE; frame(t); setRunning(false); userPaused = true; sync(); return; }
      t = 0;
      instant(() => frame(0));
      veil.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 420, easing: 'ease-out' });
    } else frame(t);
    raf = requestAnimationFrame(loop);
  }
  function setRunning(on: boolean) {
    if (on === running) return;
    running = on;
    fig.toggleAttribute('data-running', on);
    root.getAnimations({ subtree: true }).forEach((a) => (on ? a.play() : a.pause()));
    if (on) { prev = performance.now(); raf = requestAnimationFrame(loop); } else cancelAnimationFrame(raf);
  }
  const sync = () => {
    fig.toggleAttribute('data-user-paused', userPaused || !started);
    fig.toggleAttribute('data-poster', !started);
    setRunning(started && !userPaused && inView && !document.hidden);
  };
  function instant(fn: () => void) {
    root.classList.add('sc-instant');
    fn();
    void root.offsetWidth;
    root.classList.remove('sc-instant');
  }
  function seek(time: number) { t = time; written.clear(); instant(() => frame(t)); }

  /* ── controls */
  $('[data-sc-toggle]')?.addEventListener('click', () => {
    if (!started) { started = true; userPaused = false; seek(0); }
    else if (userPaused && t >= DURATION - LOOP_FADE) { userPaused = false; seek(0); }
    else userPaused = !userPaused;
    sync();
  });
  $('[data-sc-replay]')?.addEventListener('click', () => { started = true; userPaused = false; seek(0); sync(); });
  chapBtns.forEach((b, i) => b.addEventListener('click', () => { started = true; userPaused = false; seek(CHAPTER_STARTS[i]); sync(); }));

  /* ── lifecycle: nothing is measured or animated until the showcase first scrolls into view */
  let ready: Promise<void> | undefined;
  const boot = () => (ready ??= (document.fonts?.ready ?? Promise.resolve()).then(() => {
    vw = view.clientWidth;
    measure();
    // still-frame mode for QA and poster capture: …/#sc-t=11800 opens paused at that time
    const still = /sc-t=(\d+)/.exec(location.hash);
    if (still) { started = true; userPaused = true; }
    seek(still ? Math.min(DURATION, Number(still[1])) : started ? 0 : POSTER_T);
    fig.setAttribute('data-ready', '');
  }));
  new ResizeObserver(() => { vw = view.clientWidth; if (ready) { written.clear(); frame(t); } }).observe(view);
  new IntersectionObserver((es) => {
    inView = es[es.length - 1].intersectionRatio >= 0.35;
    if (inView) boot().then(sync); else sync();
  }, { threshold: [0, 0.35, 0.6] }).observe(view);
  document.addEventListener('visibilitychange', sync);
  reduced.addEventListener('change', () => { if (reduced.matches) started = false; sync(); });
  fig.toggleAttribute('data-poster', !started);
}
