/* Scene script of the hero showcase (docs/website/PRODUCT_TOUR_STORYBOARD.md §A). Pure data: the engine
   (engine.ts) turns it into a frame for any time t, so the same script drives autoplay, pause, chapter seeking,
   the reduced-motion poster and, later, the interactive tour. Targets are `data-sc` hooks in ShowcaseApp.tsx;
   times are milliseconds. The flow shown is ARCHITECTURE_BLUEPRINT §5 `procurement.po.approved` → finance:
   commitment; the dashboard reads it through Reporting (§3-3, company-management: read-only). */

/** every element the script may point at (cursor, camera, typing, counters, tweens) */
export const TARGETS = [
  'cursor-home', 'row-po', 'sheet', 'sheet-card', 'comment', 'comment-text', 'btn-approve', 'toast',
  'nav-approvals-count', 'nav-finance', 'nav-mgmt',
  'fin-main', 'fin-row-new', 'fin-open', 'fin-budget', 'fin-budget-pct', 'fin-bar-nov',
  'mgmt-kpis', 'mgmt-open', 'mgmt-approvals', 'mgmt-it', 'mgmt-it-pct', 'mgmt-trend', 'mgmt-trend-line', 'mgmt-trend-dot',
] as const;
export type Target = (typeof TARGETS)[number];

export type Ease = 'standard' | 'inOut' | 'out' | 'linear';
export type Fmt = 'money' | 'moneyK' | 'int' | 'pct';

export type Step =
  /** glide the cursor to the centre of a target */
  | { t: number; kind: 'move'; to: Target; d: number }
  /** press + ripple at the cursor */
  | { t: number; kind: 'click' }
  /** hover state (data-hover) on one target, or none */
  | { t: number; kind: 'hover'; on: Target | null }
  /** type the target's data-text into it, character by character */
  | { t: number; kind: 'type'; into: Target; d: number }
  /** a discrete state on the showcase root (data-<key>="value"); CSS reacts */
  | { t: number; kind: 'set'; key: StateKey; value: string }
  /** count a number from → to, formatted in the page language */
  | { t: number; kind: 'count'; target: Target; from: number; to: number; d: number; fmt: Fmt }
  /** --p from 0 to 1 on a target (bars, rows, sheet, SVG paths with data-from / data-to) */
  | { t: number; kind: 'tween'; target: Target; d: number; ease?: Ease }
  /** camera: focus a target (null = whole screen) at a zoom factor */
  | { t: number; kind: 'camera'; focus: Target | null; zoom: number; d: number }
  /** chapter / caption index */
  | { t: number; kind: 'chapter'; index: number };

export const STATE = { view: 'proc', sheet: 'closed', po: 'pending', comment: 'idle', toast: 'hidden', fin: 'before', tip: 'none' } as const;
export type StateKey = keyof typeof STATE;

export const DURATION = 22000;
/** reduced motion: the still frame shown until the user presses Play (Finance, new commitment with its tooltip) */
export const POSTER_T = 11800;
/** fade-to-start before the loop wraps */
export const LOOP_FADE = 500;

export const SCRIPT: Step[] = [
  // ── 1 · Procurement: open the purchase order waiting for approval (0–3.0 s)
  { t: 0, kind: 'chapter', index: 0 },
  { t: 300, kind: 'move', to: 'row-po', d: 1100 },
  { t: 1300, kind: 'hover', on: 'row-po' },
  { t: 1650, kind: 'click' },
  { t: 1700, kind: 'set', key: 'sheet', value: 'open' },
  { t: 1700, kind: 'tween', target: 'sheet', d: 450, ease: 'standard' },
  { t: 1750, kind: 'hover', on: null },
  { t: 1900, kind: 'camera', focus: 'sheet-card', zoom: 1.22, d: 1000 },

  // ── 2 · Approve with a comment (3.0–8.8 s)
  { t: 2300, kind: 'move', to: 'comment', d: 800 },
  { t: 3000, kind: 'chapter', index: 1 },
  { t: 3150, kind: 'click' },
  { t: 3200, kind: 'set', key: 'comment', value: 'focus' },
  { t: 3350, kind: 'type', into: 'comment-text', d: 1700 },
  { t: 5150, kind: 'move', to: 'btn-approve', d: 700 },
  { t: 5800, kind: 'hover', on: 'btn-approve' },
  { t: 6100, kind: 'click' },
  { t: 6200, kind: 'set', key: 'comment', value: 'idle' },
  { t: 6200, kind: 'set', key: 'po', value: 'approved' },
  { t: 6200, kind: 'hover', on: null },
  { t: 6250, kind: 'count', target: 'nav-approvals-count', from: 6, to: 5, d: 1, fmt: 'int' },
  { t: 6400, kind: 'set', key: 'toast', value: 'shown' },
  { t: 6400, kind: 'tween', target: 'toast', d: 400, ease: 'standard' },
  { t: 7300, kind: 'camera', focus: null, zoom: 1, d: 900 },
  { t: 7600, kind: 'move', to: 'nav-finance', d: 1000 },
  { t: 8550, kind: 'hover', on: 'nav-finance' },

  // ── 3 · Finance records the commitment (8.8–13.8 s)
  { t: 8800, kind: 'click' },
  { t: 8850, kind: 'chapter', index: 2 },
  { t: 8900, kind: 'set', key: 'view', value: 'fin' },
  { t: 8900, kind: 'set', key: 'toast', value: 'hidden' },
  { t: 8900, kind: 'hover', on: null },
  { t: 9300, kind: 'set', key: 'fin', value: 'after' },
  { t: 9300, kind: 'tween', target: 'fin-row-new', d: 650, ease: 'standard' },
  { t: 9300, kind: 'camera', focus: 'fin-main', zoom: 1.3, d: 1000 },
  { t: 9900, kind: 'count', target: 'fin-open', from: 612400, to: 630800, d: 1300, fmt: 'money' },
  { t: 9900, kind: 'tween', target: 'fin-budget', d: 1300, ease: 'out' },
  { t: 9900, kind: 'count', target: 'fin-budget-pct', from: 62, to: 70, d: 1300, fmt: 'pct' },
  { t: 10200, kind: 'tween', target: 'fin-bar-nov', d: 1000, ease: 'out' },
  { t: 10500, kind: 'move', to: 'fin-row-new', d: 800 },
  { t: 11300, kind: 'set', key: 'tip', value: 'fin' },
  { t: 12500, kind: 'set', key: 'tip', value: 'none' },
  { t: 12500, kind: 'camera', focus: null, zoom: 1, d: 800 },
  { t: 12700, kind: 'move', to: 'nav-mgmt', d: 950 },
  { t: 13600, kind: 'hover', on: 'nav-mgmt' },

  // ── 4 · The executive dashboard reads the same numbers (13.8–22 s)
  { t: 13850, kind: 'click' },
  { t: 13900, kind: 'chapter', index: 3 },
  { t: 13950, kind: 'set', key: 'view', value: 'mgmt' },
  { t: 13950, kind: 'hover', on: null },
  { t: 14300, kind: 'camera', focus: 'mgmt-kpis', zoom: 1.3, d: 1000 },
  { t: 14700, kind: 'count', target: 'mgmt-open', from: 612.4, to: 630.8, d: 1300, fmt: 'moneyK' },
  { t: 14700, kind: 'count', target: 'mgmt-approvals', from: 6, to: 5, d: 1, fmt: 'int' },
  { t: 14900, kind: 'tween', target: 'mgmt-it', d: 1200, ease: 'out' },
  { t: 14900, kind: 'count', target: 'mgmt-it-pct', from: 62, to: 70, d: 1200, fmt: 'pct' },
  { t: 15100, kind: 'tween', target: 'mgmt-trend-line', d: 1200, ease: 'standard' },
  { t: 15100, kind: 'tween', target: 'mgmt-trend-dot', d: 1200, ease: 'standard' },
  { t: 15400, kind: 'move', to: 'mgmt-trend-dot', d: 1000 },
  { t: 16500, kind: 'set', key: 'tip', value: 'mgmt' },
  { t: 18300, kind: 'set', key: 'tip', value: 'none' },
  { t: 18300, kind: 'camera', focus: null, zoom: 1, d: 1100 },
  { t: 18500, kind: 'move', to: 'cursor-home', d: 1300 },
  // hold on the result, then fade to the first frame (engine: last LOOP_FADE ms)
];

/** start of each chapter, for the chapter buttons */
export const CHAPTER_STARTS = SCRIPT.filter((s): s is Extract<Step, { kind: 'chapter' }> => s.kind === 'chapter').map((s) => s.t);
