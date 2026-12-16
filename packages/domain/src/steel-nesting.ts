/* Work fronts WF-4d (docs/research/rnd/WORK-FRONTS-WF4.md §10): plates and profiles. The cut list of a steel work
   (parts by mark: a profile section and length, or a plate thickness, grade and width × height, with quantities) is
   placed on stock: profiles on bars (usable remnants first, then new bars of the standard length), plates on sheets
   (remnant sheets first, then new sheets) by a fixed, reproducible rule. The saw or torch kerf, the shortest usable
   remnant and the stock sizes are project data passed in. Pure rules, no I/O. */

export interface BarRules { kerf: number; minRemnant: number }
export interface BarPiece { mark: string; length: number }
export interface BarStock { id: string; length: number; remnant: boolean }

/** one section's pieces on bars: the longest piece first into the tightest bar it fits (remnants are tried before a new
    bar of the standard length is opened); each cut takes the kerf; what is left is a usable remnant or waste */
export function planBars(pieces: readonly BarPiece[], remnants: readonly { id: string; length: number }[], standard: number, r: BarRules) {
  const bars: (BarStock & { pieces: string[]; left: number })[] = remnants.map((x) => ({ id: x.id, length: x.length, remnant: true, pieces: [], left: x.length }));
  const unplaced: string[] = [];
  let opened = 0;
  const order = [...pieces].sort((a, b) => b.length - a.length || a.mark.localeCompare(b.mark));
  for (const p of order) {
    /* a piece takes its length plus one kerf, unless it uses the bar's whole remaining length exactly */
    const need = (b: { left: number }) => (Math.abs(b.left - p.length) < 1e-9 ? p.length : p.length + r.kerf);
    if (p.length > standard + 1e-9) { unplaced.push(p.mark); continue; }
    const fits = bars.filter((b) => need(b) <= b.left + 1e-9).sort((a, b) => (a.left - need(a)) - (b.left - need(b)) || Number(b.remnant) - Number(a.remnant) || a.id.localeCompare(b.id));
    let bar = fits[0];
    if (!bar) { opened++; bar = { id: `new-${opened}`, length: standard, remnant: false, pieces: [], left: standard }; bars.push(bar); }
    bar.pieces.push(p.mark);
    bar.left = Math.round((bar.left - need(bar)) * 1e6) / 1e6;
  }
  const used = bars.filter((b) => b.pieces.length);
  const stock = used.reduce((t, b) => t + b.length, 0);
  const net = pieces.filter((p) => !unplaced.includes(p.mark)).reduce((t, p) => t + p.length, 0);
  return {
    bars: used.map((b) => ({ ...b, usable: b.left >= r.minRemnant, waste: b.left < r.minRemnant ? b.left : 0 })),
    opened, unplaced,
    waste: used.reduce((t, b) => t + (b.left < r.minRemnant ? b.left : 0), 0),
    remnants: used.filter((b) => b.left >= r.minRemnant).map((b) => b.left),
    yield: stock > 0 ? Math.round((net / stock) * 10_000) / 100 : 0,
  };
}

/* ---------------------------------------------------------------- plates */
export interface PlatePart { mark: string; w: number; h: number; rotate?: boolean }
export interface Sheet { id: string; w: number; h: number; remnant: boolean }
export interface Placement { mark: string; x: number; y: number; w: number; h: number; rotated: boolean }

/** one thickness and grade's parts on sheets by shelves: the tallest part first; each shelf as tall as its first part;
    a part goes on the first shelf of the first sheet where it fits (rotated when allowed and it fits only so); remnant
    sheets are tried before a new sheet. Kerf between parts. Deterministic. */
export function planPlates(parts: readonly PlatePart[], remnants: readonly { id: string; w: number; h: number }[], standard: { w: number; h: number }, kerf: number) {
  type Shelf = { y: number; h: number; x: number };
  const sheets: (Sheet & { shelves: Shelf[]; parts: Placement[] })[] = remnants.map((x) => ({ id: x.id, w: x.w, h: x.h, remnant: true, shelves: [], parts: [] }));
  const unplaced: string[] = [];
  let opened = 0;
  const order = [...parts].sort((a, b) => Math.max(b.w, b.h) - Math.max(a.w, a.h) || b.w * b.h - a.w * a.h || a.mark.localeCompare(b.mark));
  const tryPlace = (s: (typeof sheets)[number], p: PlatePart): boolean => {
    const forms: [number, number, boolean][] = [[p.w, p.h, false]];
    if (p.rotate !== false && p.w !== p.h) forms.push([p.h, p.w, true]);
    for (const [w, h, rot] of forms) {
      for (const sh of s.shelves) if (h <= sh.h + 1e-9 && sh.x + w <= s.w + 1e-9) { s.parts.push({ mark: p.mark, x: sh.x, y: sh.y, w, h, rotated: rot }); sh.x += w + kerf; return true; }
      const top = s.shelves.reduce((t, sh) => Math.max(t, sh.y + sh.h + kerf), 0);
      if (top + h <= s.h + 1e-9 && w <= s.w + 1e-9) { s.shelves.push({ y: top, h, x: w + kerf }); s.parts.push({ mark: p.mark, x: 0, y: top, w, h, rotated: rot }); return true; }
    }
    return false;
  };
  for (const p of order) {
    const fitsNew = (p.w <= standard.w && p.h <= standard.h) || (p.rotate !== false && p.h <= standard.w && p.w <= standard.h);
    if (!fitsNew && !sheets.some((s) => s.remnant && ((p.w <= s.w && p.h <= s.h) || (p.h <= s.w && p.w <= s.h)))) { unplaced.push(p.mark); continue; }
    let done = false;
    for (const s of [...sheets.filter((x) => x.remnant), ...sheets.filter((x) => !x.remnant)]) if (tryPlace(s, p)) { done = true; break; }
    if (!done) {
      opened++;
      const s = { id: `new-${opened}`, w: standard.w, h: standard.h, remnant: false, shelves: [] as Shelf[], parts: [] as Placement[] };
      sheets.push(s);
      if (!tryPlace(s, p)) unplaced.push(p.mark);
    }
  }
  const used = sheets.filter((s) => s.parts.length);
  const area = used.reduce((t, s) => t + s.w * s.h, 0);
  const net = used.reduce((t, s) => t + s.parts.reduce((u, x) => u + x.w * x.h, 0), 0);
  return { sheets: used.map(({ shelves: _s, ...s }) => ({ ...s, used: s.parts.reduce((u, x) => u + x.w * x.h, 0) })), opened, unplaced, yield: area > 0 ? Math.round((net / area) * 10_000) / 100 : 0 };
}

/** the stock to buy for a plan: new bars or sheets opened, by section or thickness/grade */
export const stockToBuy = (plans: readonly { key: string; opened: number }[]) => plans.filter((p) => p.opened > 0).map((p) => ({ key: p.key, count: p.opened }));
