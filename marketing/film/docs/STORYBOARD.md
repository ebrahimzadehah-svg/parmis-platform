# Storyboard — proof of concept (15 s, 120 BPM, 30 fps)

> **فارسی:** جدول زیر نمای‌به‌نمای نمونه‌ی ۱۵ ثانیه‌ای است. زمان‌ها به «ضرب» موسیقی (هر ضرب نیم ثانیه) بسته‌اند؛ تصویر و صدا از یک فهرست زمان‌بندی (`src/engine/timeline.ts`) خوانده می‌شوند، پس همیشه هم‌گام‌اند. تصاویر هر نما در `docs/frames/` است.

Cue source of truth: `src/engine/timeline.ts` (`POC`). Picture: `src/scenes/PoC.tsx`. Sound: `audio/compose.mjs`.

| Time | Beat | Shot / camera | Picture | Sound | Style frame |
|---|---|---|---|---|---|
| 0.0–2.5 s | 0–5 | **PoC-1** macro on the beam's foot, arcing out (fov 30→35, roll −7°→0) | Darkness, grid floor; a teal beam rises; the outline is drawn by light | Dark pad opening, sub drone; riser from beat 1; reversed swell into the hit | `frames/01-beam.png` |
| 2.5 s | 5 | settle | **Logo resolves**: beam reaches the tip; light flash fades; mark clean | **Impact**: boom + metallic shimmer | `frames/02-hit.png`, `03-logo.png` |
| 3.5–5.2 s | 7–10.5 | **PoC-2** lateral drift | Logo recedes up; "Complex projects." then "One platform." rise word by word (teal full stops) | Arp enters filtered; type ticks; soft hit on "One platform." | `frames/04-type.png` |
| 5.2–6.0 s | 10.5–12 | **PoC-3** dive through the X (fov 52), warp lines | Camera passes through the beam into a dark space; workspace fades in | Whoosh L→R, pre-drop riser | `frames/05-dive.png` |
| 6.0 s | 12 | wide reveal from high left | **Schedule workspace** in 3D: Gantt with critical path, baseline, links, data date; floating S-curve, KPI, network diagram, approval card | **Drop**: groove (kick, clap, hats, sub, pad, arp) | `frames/06-reveal.png` |
| 6.0–7.6 s | 12–15.2 | **PoC-4a** orbit across the schedule | Bars build row by row; S-curve draws; panels land | UI pops as panels land | `frames/07-orbit.png` |
| 7.6–8.0 s | 15.2–16 | **PoC-4b** macro push-in | "Progress for approval" — DR-2026-0912, PR-03 steel erection 62% → 71%; **Approve** pressed | Click | `frames/08-approve.png` |
| 8.0–9.3 s | 16–18.5 | **PoC-4c** follow the light | Light travels from the card to the Gantt bar; row highlights; bar fills 62 → 71%; S-curve actual extends to 41.8%; SPI 0.93 → 0.95; badge 3 → 2 | Data blips, confirm chime | `frames/09-update.png` |
| 9.3–10.0 s | 18.5–20 | **PoC-4d** crane up wide | Whole composition, floor grid; phone starts rising | — | `frames/10-wide.png` |
| 10.0–11.5 s | 20–23 | **PoC-5a** crane down to the phone | Phone (with real thickness, glass) rises; daily report; "From the field / to the boardroom." | Breakdown (drums thin), whoosh, device thud | `frames/11-phone.png` |
| 10.7–11.5 s | 21.5–23 | slow push, roll 1.2° | Quantity typed "38 t", crane hours "9.5 h", scroll to photos | Taps, typing ticks | `frames/12-typing.png` |
| 11.5 s | 23 | — | **Submit for approval** → "In approval" | Tap | |
| 11.7–12.2 s | 23.5–24.3 | **PoC-5b** whip back with the data | Light travels from the phone to the workspace; "Progress for approval" badge 2 → 3 | Send whoosh R→L, blips, chime | `frames/13-flow.png` |
| 12.2–13.0 s | 24.4–26 | **PoC-6** crane up with the rising light | The light rises out of the workspace toward the sky | Snare roll + riser | `frames/14-rise.png` |
| 13.0–15.0 s | 26–30 | slow push on the lockup | **Lockup**: PAX · "Complex Projects. One Platform." · "Built for the way enterprises work." | **Final hit** (Dm add9), ring-out | `frames/15-lockup.png` |

## Variants

- `PoC-fr`, `PoC-fa` — same film, French and Persian (RTL) type from `src/i18n.ts`; the product screens stay English in the PoC (the real app is trilingual; localised screens come with the full film).
- Square 1:1 and vertical 9:16 are planned as separate camera tracks over the same world (the UI is not cropped; the camera is re-choreographed).

---

# Storyboard — full film (48 s, English) — approved direction, owner 1405/09/22

Owner's brief for the film: 45–60 s, English only, engineering, procurement and finance prominent, same music
character, free tools. Cue source: `FILM` in `src/engine/timeline.ts`; picture `src/scenes/Film.tsx`; sound
`audio/compose-film.mjs` (instruments shared in `audio/kit.mjs`).

| Time | Beats | Shot | Picture (real PAX) | Sound |
|---|---|---|---|---|
| 0–6 s | 0–12 | **F-1** intro (the approved PoC) | Beam draws the logo · "Complex projects. One platform." · dive through the X | Riser, logo hit, filtered arp, whoosh |
| 6–12.3 s | 12–24.6 | **F-2 Engineering** — wide from high left → rack focus Rev B ↔ Rev C → macro on the markup → transmittal → register | MDR (10,482 docs), sheet compare (red removed / blue added), markup M-07 carried to Rev C, transmittal TR-T2-0214, client code 1 stamp, MDR row "Approved · code 1" · chapter *From design / to decision.* | Drop A; overlay blips; stamp thud + chime |
| 12.3–13.2 s | 24.6–26.4 | whip right with speed lines | — | Whoosh L→R |
| 13.2–19 s | 26.4–38 | **F-3 Procurement** — reveal → push to the form → route → PO → receipt | Requisition typed (item, qty, date, dropdown project), submit → PO-2026-0418 route by amount (4 stages light up), PO approved & locked, goods receipt 48/48, moving-average cost · *Buy right. / Build on time.* | Typing ticks, route pops, chime, data blips |
| 19–24 s | 38–48 | **F-4 Project controls** — crane up into the PoC workspace | Gantt with critical path/baseline, S-curve, SPI/CPI, network, progress proposal approved, schedule recalculated · *Control complexity. / Deliver with confidence.* | Riser → drop B, lead bell motif |
| 24–26.3 s | 48–52.6 | **F-5 Field** — crane down to the phone | Daily report: 38 t, 9.5 h crane, photos, submit → light back to the workspace · *From the field / to the boardroom.* | Breakdown, taps, send |
| 26.3–33 s | 52.6–66 | **F-6 Finance & equipment** — follow the hours | Crane hours accepted from the approved report → monthly internal hire run (preview → post) → voucher JV-2026-1207 draft → checked → posted (poster ≠ author) → progress certificate PC-07 → voucher → project P&L budget vs actual · *Every operation. / Every cost. Connected.* | Whoosh, rows populate, post click, chimes |
| 33–41 s | 66–82 | **F-7 One platform** — crane up to the module graph above the world, slow orbit | 11 modules; 10 real events light in turn (site→controls, engineering→controls, quality→controls, site→equipment, equipment→finance, procurement→inventory, inventory→finance, contracts→finance, site→HR, site→HSE) · *Every module. / One flow of data.* | Lift, hit, a rising bell note per event |
| 41–48 s | 82–96 | **F-8 Lockup** — the light rises from project controls into the X | PAX · "Complex Projects. One Platform." · "Built for the way enterprises work." | Snare roll, riser, final hit, ring-out |

Excluded on purpose (not built): AI assistant, RFQ/bid comparison, PO → commitment, payroll calculation, offline app.


## Revision 2 — 60 s cut and PAX Core (owner, 1405/09/22)

- **Length 60 s.** Every section gets more room through one continuous time warp (`WARP` in `src/engine/timeline.ts`;
  knots film-beat → choreography-beat). Motion stays fluid (no frozen holds); the score is re-laid on the 60 s grid
  (`audio/compose-film.mjs`: music in film beats, picture cues mapped with `toNew`). New timings: engineering 6–14.3 s,
  procurement 15.2–23.4 s, project controls 24–29 s, field 29–32.3 s, finance 32.3–41 s, PAX Core 42–53 s, lockup 54–60 s.
- **F-7 rebuilt as the website's ecosystem wheel in 3D:** PAX Core at the centre (companies · people · roles ·
  projects, included with every module), 12 built modules on a ring (Engineering, Project controls, Site, Quality, HSE,
  HR, Equipment, Finance, Contracts, Inventory, Procurement, Correspondence). The core lights a spoke to every module
  (every module runs on PAX Core), then the 10 real events light between modules; the camera orbits the core. The
  posted finance voucher's light rises to the core to begin the scene; the core's light rises into the X at the end.

## Revision 3 — slower, 68 s (owner, 1405/09/22: "a little too fast; slow it so the features can be seen")

Feature sections slowed by about 25 % (WARP knots: engineering 6–16.5 s, procurement 17.5–27.2 s, project controls and
field 28–38 s, finance 38–49 s, PAX Core 50–61 s, lockup 62–68 s). Intro and lockup unchanged. Score re-laid on the new
grid (hits at 2.5, 6, 28, 50, 62 s). Two transits that grew darker with the slower pace were re-framed (purchase order →
goods receipt; finance → PAX Core, now led by the rising light from the posted voucher).
