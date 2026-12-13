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
