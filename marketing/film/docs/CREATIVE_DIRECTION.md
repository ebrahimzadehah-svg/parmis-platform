# PAX launch film — creative direction (v0.1, proof of concept)

> **خلاصه‌ی فارسی:** ایده‌ی اصلی «نورِ اجرا» است: تیر سبزآبیِ حرف X در لوگوی PAX، در فیلم یک پرتو نور است که از تاریکی بالا می‌آید، لوگو را می‌سازد، سپس داده را بین ماژول‌ها جابه‌جا می‌کند (از کارگاه تا برنامه‌ی زمانی) و در پایان دوباره به همان X تبدیل می‌شود. فضا سه‌بعدی و پیوسته است (یک دوربین، بی‌برش)، رابط واقعی PAX با داده‌ی ساختگی، و هیچ قابلیتِ ساخته‌نشده‌ای نشان داده نمی‌شود. این سند برای تأیید جهت خلاقانه پیش از ساخت فیلم کامل است.

## 1. Idea: *The beam of execution*

PAX's logo already contains its story. The outline letters are structure; the solid teal beam that rises through the X is
**execution** — the brand line is *From Strategy to Execution*. The film turns that beam into light:

1. In darkness, a single teal beam rises and draws the wordmark (*the platform appears*).
2. The camera dives **through the beam** into the PAX workspace: a living project — schedule, approvals, S-curve.
3. Light becomes the visible path of data between modules: a site progress proposal is approved and the schedule
   moves; a daily report submitted on a phone travels back to the workspace.
4. The data rises and **becomes the X** of the final lockup. The film ends where it began, with meaning added.

Everything that light connects is a real PAX data flow (see §5). The beam is our signature: no other product film has it,
because no other logo has it.

## 2. What we took from the references (not copied)

| Reference | Lesson we use | How PAX differs |
|---|---|---|
| AXIS case study (Vimeo 1197944203) | Black stage with a floor glow, hairline outlines, a light streak as a transition, macro tilted UI with depth of field | Teal light instead of white; an engineering grid floor; real product screens, not a fictional app |
| Linear | Restraint, dark surfaces, precise type, light only where it means something | Industrial density: a schedule with critical path, not a list |
| Stripe / Vercel | One continuous world, camera choreography instead of cuts | Our world is a project site's information model |
| Apple | Device presence: the phone is a hero object with weight and reflections | The phone shows a real field workflow (daily report → approval) |
| Ramp / Raycast | Kinetic type on beat, one idea per line | Three-language type system (EN/FR/FA, RTL) |
| SAP / Autodesk | Credibility through complexity and real data structures | Same, without the corporate-template look |

## 3. Visual language

| Element | Rule |
|---|---|
| Stage | Near-black `#030608`, an engineering grid floor that fades to haze, drifting dust motes for depth. No stock imagery. |
| Light | Teal `#2DD4BF` (the logo's dark-mode beam) is the **only** light colour. Light = data or brand, never decoration. |
| Product UI | The real PAX dark theme (DESIGN.md §3.2): Inter, emerald accent `#22A690`, viz palette for charts, critical path in the critical colour. Screens are rebuilt from the product's own structure, so they stay sharp at 4K. |
| Logo | Exact geometry and colours of `packages/ui/src/Logo.tsx`. Glow exists only while the light draws it; at rest the mark is clean (brand rule: no gradients or shadows on the logo). |
| Type | Inter 600, tight tracking (−0.035 em), words rising out of masks with a short de-blur. One idea per line, ≤ 5 words. Teal full stop as the accent. |
| Camera | One world, one continuous camera. Every move is different (§4). Real perspective, depth of field by distance from the focal plane. |
| Honesty | "Synthetic demonstration data" is on screen whenever product screens are. Fictional company: *Northgate Energy (Demo)*. |

## 4. Camera vocabulary (no move repeats)

| Shot | Move | Feeling |
|---|---|---|
| PoC-1 | Macro on the beam's foot, arcing out as it rises | Birth, precision |
| PoC-2 | Slow lateral drift over the type | Calm confidence |
| PoC-3 | Dive through the X, warp lines, wide reveal | Entering the system |
| PoC-4 | Orbit across the schedule → macro push-in on *Approve* → follow the light to the Gantt bar → crane up wide | Control, cause and effect |
| PoC-5 | Crane down to the phone; whip back with the data | From the field to the boardroom |
| PoC-6 | Crane up with the rising light into the lockup | Resolution |

## 5. Truth table (what the PoC shows and why it is allowed)

| On screen | Real in PAX | Evidence |
|---|---|---|
| Schedule: WBS grid + Gantt, FS links, CPM critical path, baseline bars, float, data date, DCMA check, XER/MSP import button | Yes | `apps/web/src/pages/schedule/workspace.tsx`, `io.tsx`, `dcma.tsx`; `packages/domain/src/cpm.ts` |
| 1,846 activities | Within the real limit (2,000 per schedule) | `packages/shared/src/contracts/project-controls.ts` SCHEDULE_LIMITS |
| "Progress for approval" from a daily report, approved, schedule recalculated | Yes (`site.progress.reported` → proposal → approval) | `pages/schedule/proposals.tsx`; `modules/project-controls/index.ts` |
| S-curve planned/actual, SPI/CPI | Yes | `pages/project.tsx`, `pages/schedule/cost.tsx` |
| Network diagram | Yes | `pages/schedule/views.tsx` |
| Daily report on a phone: works quantity, crews, equipment hours from the register, photos attached, submit for approval | Yes (responsive layout) | `pages/site/report.tsx`, `shell/shell.tsx` (mobile bottom bar) |

**Deliberately not shown (not built today):** Ask PAX / AI answers (switched off, ADR-019 pending), offline/PWA, in-app
camera capture, drawn signatures, RFQ / bid comparison, PO → finance commitment, payroll calculation, permit-to-work,
executive BI dashboard, CAD/P&ID native viewer, more than 2,000 activities in one schedule.

## 6. Full film outline (after approval; 90–120 s, same world)

| # | Scene | Real PAX content | Signature move |
|---|---|---|---|
| 1 | Brand birth | Logo drawn by the beam | Macro arc |
| 2 | Organisation | Companies, portfolios, operational units, *My day* with real tasks | Pull-out through stacked company layers |
| 3 | Engineering | MDR, revision compare overlay, markup on the sheet, transmittal with client codes, QR check | Macro rack-focus between two revisions |
| 4 | Procurement & contracts | Requisition → PO approval route → inventory receipt; contract certificate → finance voucher | Panels assembling along an approval route |
| 5 | Project controls (hero) | Dense Gantt, critical path, baseline vs actual, EVM, look-ahead PPC, P6 XER import | Long tracking shot along the critical path |
| 6 | Field & mobile | Daily report, crews, equipment, photos, diary | Phone hero, crane down |
| 7 | HSE & quality | Incident → investigation timeline → CAPA; ITP inspection → acceptance grid → progress credit | Split-depth workflow chain |
| 8 | Finance, equipment, HR | Equipment hours → monthly internal hire → voucher; attendance → payroll-input export | Light routing through a ledger |
| 9 | ~~Ask PAX~~ | **Replaced** by *Multilingual by design*: the same screen flipping EN → FR → FA (RTL) | Rotation of one panel |
| 10 | Integrated platform | All modules as one node graph with the real events between them | 3D orbit of the graph |
| 11 | Lockup | Data rises into the X | Crane up |

Scene 9 can return as "Ask PAX" only when the assistant is built and switched on.
