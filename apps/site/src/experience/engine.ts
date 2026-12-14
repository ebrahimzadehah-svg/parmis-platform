/* Scroll choreography engine (docs/website/EXPERIENCE_REDESIGN.md §3, performance audit 1405/09/23).
   One number per chapter: --p, 0…1, and one per media frame: --m.
   - Pinned chapter (tall section, sticky stage under the 64 px header): p = how far the stage has travelled (view-timeline "contain").
   - "leave" chapter (the film): p = how far the section has scrolled out of the top ("exit-crossing").
   - Other chapters: p = cover. Media: --m from the frame's top at the bottom edge to 30 % from the top.

   Scrolling is the browser's own (no wheel interception): zero input latency, native trackpad momentum, compositor-threaded.
   Where CSS scroll-driven animations exist (Chrome/Edge 115+, Safari 26+) the browser animates --p and --m itself, in the same
   frame as the scroll (experience.css) — this script then only feeds counters and the chapter navigation.
   Elsewhere (Firefox) it writes --p/--m once per frame from CACHED geometry: no layout reads while scrolling (the old engine
   read getBoundingClientRect after style writes every frame and wrote --v on <html>, which re-styled the whole page).
   Reduced motion: nothing is written; CSS shows every chapter in a complete static composition. */

type Hook = (p: number) => void;
const clamp = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);

export const cssTimelines = () => typeof CSS !== 'undefined' && CSS.supports('animation-timeline: view()') && CSS.supports('animation-range: contain 0% contain 100%');

export function initChapters(onActive?: (index: number) => void) {
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const native = cssTimelines();
  const root = document.documentElement;
  if (native) root.classList.add('xp-sda'); // scroll-driven animations drive --p/--m
  const chapters = [...document.querySelectorAll<HTMLElement>('[data-chapter]')];
  const media = native || reduce ? [] : [...document.querySelectorAll<HTMLElement>('[data-media]')];
  const hooks = new Map<HTMLElement, Hook[]>();
  const lastP = new Map<HTMLElement, number>();
  // geometry cache, refreshed only when the layout changes (resize, fonts, images) — never while scrolling
  let top: number[] = [], height: number[] = [], mTop: number[] = [], vh = innerHeight;
  let raf = 0, dirty = true, lastActive = -1;

  const measure = () => {
    const y = scrollY;
    vh = innerHeight;
    top = chapters.map((c) => c.getBoundingClientRect().top + y);
    height = chapters.map((c) => c.offsetHeight);
    mTop = media.map((m) => m.getBoundingClientRect().top + y);
    dirty = false;
  };
  // the same ranges as experience.css (view-timeline-inset: 64px 0 — the header): CSS and script agree to the pixel
  const H = 64;
  const progress = (i: number, y: number) => {
    const c = chapters[i], t = top[i] - y, h = height[i];
    if (c.dataset.chapter === 'leave') return clamp((H - t) / Math.max(1, h));
    const len = h - (vh - H);
    return len > 0 ? clamp((H - t) / len) : clamp((vh - t) / (vh - H + h));
  };

  const tick = () => {
    raf = 0;
    if (dirty) measure();
    const y = scrollY;
    // writes only from here on
    for (let i = 0; i < chapters.length; i++) {
      const t = top[i] - y;
      if (t > vh * 1.25 || t + height[i] < -vh * 0.25) continue; // far away: nothing to do
      const c = chapters[i];
      const p = progress(i, y);
      if (lastP.get(c) === p) continue;
      lastP.set(c, p);
      if (!native && !reduce) c.style.setProperty('--p', p.toFixed(4));
      hooks.get(c)?.forEach((h) => h(reduce ? 1 : p));
    }
    for (let k = 0; k < media.length; k++) {
      const t = mTop[k] - y;
      if (t > vh * 1.1 || t < -vh * 2) continue;
      media[k].style.setProperty('--m', clamp((vh - t) / (vh * 0.7)).toFixed(4));
    }
    // the active chapter: the last one whose start has passed the middle of the screen (sections between chapters,
    // such as the interactive schedule, belong to the chapter before them)
    const mid = y + vh / 2;
    let i = -1;
    for (let k = 0; k < chapters.length; k++) if (top[k] <= mid) i = k;
    if (i !== -1 && i !== lastActive) { lastActive = i; onActive?.(i); }
  };
  const schedule = () => { if (!raf) raf = requestAnimationFrame(tick); };
  const remeasure = () => { dirty = true; schedule(); };

  addEventListener('scroll', schedule, { passive: true });
  addEventListener('resize', remeasure);
  addEventListener('load', remeasure, { once: true });
  document.fonts?.ready.then(remeasure);
  const xp = chapters[0]?.closest('.xp') ?? document.body;
  new ResizeObserver(remeasure).observe(xp);
  schedule();

  return {
    chapters,
    native,
    /** Run a function with the chapter's progress whenever it changes near the viewport (counters, text). */
    on(el: HTMLElement, fn: Hook) { hooks.set(el, [...(hooks.get(el) ?? []), fn]); lastP.delete(el); schedule(); },
    /** Document position of a chapter's start (cached; for navigation). */
    topOf(el: HTMLElement) { if (dirty) measure(); const i = chapters.indexOf(el); return i < 0 ? el.getBoundingClientRect().top + scrollY : top[i]; },
  };
}
