/* Inertial smooth scrolling for wheel and trackpad (the fluid feel studied on lusion.co; same idea as Lenis).
   The page keeps its NATIVE scroll position — sticky stages, anchors, find-in-page and the scrollbar keep working — we only
   ease the wheel's target: current += (target − current) × 0.1 per frame. Touch, keyboard and scrollbar drags stay native
   (we follow them). Off for prefers-reduced-motion, coarse pointers and while a modal/menu locks the page.
   Also publishes the scroll velocity as --v (−1…1) on <html> for velocity-based bending of media. */

const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
let api: { to: (y: number, ms?: number) => void } | null = null;

export function initSmoothScroll() {
  if (api) return api;
  const root = document.documentElement;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const fine = matchMedia('(pointer: fine)').matches;
  let target = scrollY;
  let current = scrollY;
  let raf = 0;
  let ours = false; // the next scroll event is one we caused
  let lastY = scrollY;
  let vel = 0;
  const max = () => document.documentElement.scrollHeight - innerHeight;
  const locked = () => getComputedStyle(document.body).overflow === 'hidden' || root.style.overflow === 'hidden';

  const frame = () => {
    raf = 0;
    if (Math.abs(target - current) > 0.4) {
      current += (target - current) * 0.1;
      ours = true;
      scrollTo(0, current);
      raf = requestAnimationFrame(frame);
    } else if (current !== target) {
      current = target; ours = true; scrollTo(0, current);
    }
  };
  const kick = () => { if (!raf) raf = requestAnimationFrame(frame); };

  if (!reduce && fine) {
    root.style.scrollBehavior = 'auto';
    addEventListener('wheel', (e) => {
      if (e.ctrlKey || locked()) return; // pinch-zoom and locked page stay native
      const scroller = (e.target as Element)?.closest?.('[data-native-scroll]');
      if (scroller) return;
      e.preventDefault();
      const unit = e.deltaMode === 1 ? 40 : e.deltaMode === 2 ? innerHeight : 1;
      target = clamp(target + e.deltaY * unit, 0, max());
      kick();
    }, { passive: false });
  }
  // velocity for media bending: runs only while the page moves, settles back to 0
  let vraf = 0;
  const vloop = () => {
    const dy = scrollY - lastY; lastY = scrollY;
    vel += (clamp(dy / 60, -1, 1) - vel) * 0.18;
    const still = Math.abs(vel) < 0.002 && dy === 0;
    root.style.setProperty('--v', still ? '0' : vel.toFixed(3));
    vraf = still ? 0 : requestAnimationFrame(vloop);
  };
  // follow native scrolling (keys, touch, scrollbar, anchors)
  addEventListener('scroll', () => {
    if (ours) { ours = false; } else { target = current = scrollY; }
    if (!reduce && !vraf) vraf = requestAnimationFrame(vloop);
  }, { passive: true });

  api = {
    /** Glide to a position with the same inertia (used by chapter navigation). */
    to(y: number) { target = clamp(y, 0, max()); if (reduce || !fine) { scrollTo(0, target); current = target; } else kick(); },
  };
  return api;
}
