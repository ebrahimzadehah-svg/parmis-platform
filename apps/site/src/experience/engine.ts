/* Scroll choreography engine (docs/website/EXPERIENCE_REDESIGN.md §3). One number per chapter: --p, 0…1.
   - A pinned chapter (tall section with a sticky stage): p = how far the stage has travelled through the section.
   - A "leave" chapter (normal height, e.g. the film): p = how far the section has scrolled out of view.
   Elements animate in CSS from --p with their own segment (--a … --b): see experience.css (.seg).
   Runs one requestAnimationFrame per frame only while a chapter is near the viewport; never scrolls the page itself.
   Reduced motion: nothing is written; CSS shows every chapter in its final state. */

type Hook = (p: number) => void;
const clamp = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);

export function initChapters(onActive?: (index: number) => void) {
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const chapters = [...document.querySelectorAll<HTMLElement>('[data-chapter]')];
  const hooks = new Map<HTMLElement, Hook[]>();
  const near = new Set<HTMLElement>();
  let raf = 0;
  let lastActive = -1;

  const progress = (c: HTMLElement) => {
    const r = c.getBoundingClientRect();
    if (c.dataset.chapter === 'leave') return clamp(-r.top / Math.max(1, r.height));
    const len = r.height - innerHeight;
    return len > 0 ? clamp(-r.top / len) : clamp((innerHeight - r.top) / (innerHeight + r.height));
  };

  // media frames (Lusion-style arrival): --m = how far the frame has entered, 0 at the bottom edge → 1 at 30 % from the top
  const media = [...document.querySelectorAll<HTMLElement>('[data-media]')];
  const nearMedia = new Set<HTMLElement>();
  const mio = new IntersectionObserver((es) => { for (const e of es) (e.isIntersecting ? nearMedia.add(e.target as HTMLElement) : nearMedia.delete(e.target as HTMLElement)); schedule(); }, { rootMargin: '10% 0px' });
  media.forEach((m) => mio.observe(m));

  const tick = () => {
    raf = 0;
    for (const m of nearMedia) {
      const r = m.getBoundingClientRect();
      const t = reduce ? 1 : clamp((innerHeight - r.top) / (innerHeight * 0.7));
      m.style.setProperty('--m', t.toFixed(4));
    }
    for (const c of near) {
      const p = progress(c);
      if (!reduce) c.style.setProperty('--p', p.toFixed(4));
      hooks.get(c)?.forEach((h) => h(reduce ? 1 : p));
    }
    // the active chapter is the one crossing the middle of the screen
    const mid = innerHeight / 2;
    const i = chapters.findIndex((c) => { const r = c.getBoundingClientRect(); return r.top <= mid && r.bottom > mid; });
    if (i !== -1 && i !== lastActive) { lastActive = i; onActive?.(i); }
  };
  const schedule = () => { if (!raf) raf = requestAnimationFrame(tick); };

  const io = new IntersectionObserver((entries) => {
    for (const e of entries) (e.isIntersecting ? near.add(e.target as HTMLElement) : near.delete(e.target as HTMLElement));
    schedule();
  }, { rootMargin: '25% 0px' });
  chapters.forEach((c) => io.observe(c));
  addEventListener('scroll', schedule, { passive: true });
  addEventListener('resize', schedule);
  schedule();

  return {
    chapters,
    /** Run a function with the chapter's progress every frame it is near the viewport (counters, text). */
    on(el: HTMLElement, fn: Hook) { hooks.set(el, [...(hooks.get(el) ?? []), fn]); schedule(); },
  };
}
