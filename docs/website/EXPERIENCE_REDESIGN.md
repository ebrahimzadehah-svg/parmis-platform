# PAX website — immersive redesign around the film (creative direction, chapter map, choreography, architecture)

> **خلاصه‌ی فارسی:** وب‌سایت از یک صفحه‌ی معمولی به «ادامه‌ی فیلم» تبدیل می‌شود: هر اسکرول یک فصل تازه با ترکیب و حرکت خودش.
> زبان بصری همان فیلم است (صحنه‌ی تیره، نور سبزآبی که فقط جای جریان داده می‌رود، رابط واقعی PAX). ماژولار بودن (به خواست مالک)
> در فصل «سازمان یکپارچه» نشان داده می‌شود: هسته‌ی PAX پیدا می‌شود و ماژول‌ها یکی‌یکی با اسکرول به آن می‌پیوندند، هر کدام با
> اتصال‌های واقعی‌اش. فقط قابلیت‌های ساخته‌شده نشان داده می‌شوند (Ask PAX هنوز ساخته نشده و «به‌زودی» برچسب می‌خورد).
> نمونه‌ی اولیه در مسیر محافظت‌شده‌ی `/preview/experience/` روی Staging است و صفحه‌های فعلی سایت تا تأیید مالک دست نمی‌خورند.

- Brief: owner, 1405/09/22 (immersive scroll-driven redesign; "show the modularity, module by module; a unified, modern site").
- Status: **proof of concept** at `/preview/experience/{en,fa,fr}/` (built only with `PAX_PREVIEW_CONCEPTS=1`, owner IP only on Staging).
- Code: `apps/site/src/experience/` (engine, chapters, chapter navigation, copy in fa/en/fr).

## 1. Creative direction — "the film continues"

The approved film is chapter 1, not the whole identity. The site picks up its three signatures and turns them into a system:

| Film signature | Website system |
|---|---|
| Near-black stage `#030608`, engineering grid floor, dust | Chapters live on the same night stage; light sections appear only where reading is long (trust, pricing, footer) |
| The teal beam = data moving between modules | Light is used **only** for real data flows: a line draws when a module hands data to another, never as decoration |
| Real PAX screens in perspective | Product chapters are built from PAX's real structure (theme tokens, real field names, real limits), not screenshots |
| Kinetic type, one idea per line | Display type 64–120 px, two lines, the second line in teal |
| One continuous camera | Each chapter has its own camera: pinned stages where the scroll *is* the camera, never forced scrolling |

Unity (owner): one grid (12 columns, 4 px base), one type scale, one motion curve family, one colour system across every page;
module pages reuse the same chapter components, so the rest of the site cannot fall back to a template look.

## 2. Chapter map (validated against what PAX really does)

| # | Chapter | What it shows (real) | Choreography (each different) |
|---|---|---|---|
| 01 | **The film** | Approved 68 s film, headline *Complex Projects. One Platform.*, CTAs, sound/play/replay | Full screen; on scroll the film frame recedes and dims into the stage of chapter 2 |
| 02 | **Your entire organization. Connected.** *(modularity)* | PAX Core (companies, legal entities, units, people, roles); modules join **one by one**, each with its real events; several companies and a portfolio above | Pinned 3D stage; scroll adds modules around the core; connection counter; the ring tilts to show company layers |
| 03 | **Control complexity.** | WBS + Gantt (≤ 2,000 activities), CPM critical path, baseline, data date, progress proposal from site approved, S-curve, SPI/CPI | Pinned: camera travels along the schedule, zooms to one activity, the update fills it, the view folds into the S-curve |
| 04 | From design to delivery | MDR, revision compare, transmittal code; requisition → PO route → receipt | Horizontal track driven by vertical scroll (documents travel right) |
| 05 | **From the field to the boardroom.** | Responsive daily report (works, crews, equipment hours, photos), submit, proposal arrives in project controls. *Responsive web, not a native app* (stated on screen) | Desktop recedes, phone rises; fields fill with scroll; the light travels back to the desktop |
| 06 | Protect people. Ensure quality. | Incident → investigation → CAPA; ITP inspection → NCR; checklists | Split-depth chain, red-to-teal status morph |
| 07 | Every operation. Every cost. Connected. | Hours → monthly internal hire → voucher (draft/checked/posted); certificate → voucher; project P&L | Ledger lines stack as the light routes in |
| 08 | Empower your workforce. | Employees, attendance, leave, hour allocation, monthly approval, payroll-input export (payroll calculation not built) | Organisation tree unfolds |
| 09 | Standardize. Automate. Scale. | Library, form builder, checklist templates, approval routes | A template is picked, adapted, used |
| 10 | Intelligence across your enterprise | **Ask PAX is not built** (switched off): shown as "coming", no answers invented | Quiet, labelled teaser |
| 11 | Start with what you need. Scale without limits. | Module catalogue with real statuses, interactive "build your setup" | Interactive ecosystem (existing component, restyled) |
| 12 | Built for complex industries | Sectors only; no customers, certifications or numbers | Typographic wall over abstract plant line art |
| 13 | Trust & enterprise readiness | Permissions, audit trail, four-eyes approvals, tenant isolation, fa/en/fr + RTL — only documented items | Calm light chapter |
| 14 | One platform. Every possibility. | Logo lockup, Explore / Request a demo / Contact | Returns to the film's end frame |

Proof of concept = chapters 01, 01→02 transition, 02 (with the modular build-up), 03, 05, chapter navigation.

## 3. Scroll choreography

- **Engine (`experience/engine.ts`, ~2 KB):** every chapter is a tall section with a sticky stage. The engine writes one number,
  `--p` (0…1), on each chapter in view (one `requestAnimationFrame` per frame, only while a chapter intersects). Elements carry
  their own segment (`--a`, `--b`); CSS turns it into a local, eased progress (`--t`) and uses only `transform`, `opacity`,
  `clip-path` and SVG `stroke-dashoffset`: GPU-friendly, no layout per frame. A few chapters register a JS hook for text
  that counts (e.g. "6 modules · 9 connections").
- **Control stays with the visitor:** no scroll hijacking, no snapping, no forced scrolling (except the film's optional glide
  after it ends, cancelled by any input). Every chapter is reachable from the chapter navigation and by keyboard.
- **Reduced motion:** stages are not pinned; each chapter shows its final, complete composition.
- **Transitions:** the film recedes into chapter 2's stage; chapter 2's ring flattens into the schedule's timeline of chapter 3;
  chapter 3's desktop recedes for the phone of chapter 5.

## 4. Technical architecture

| Option | Decision |
|---|---|
| Astro (existing, no hydration, ADR-010) | **Kept.** Chapters are Astro components rendered at build time; tiny scripts only |
| Own scroll engine + CSS variables | **Chosen** for pinning and scrubbing (2 KB, deterministic, same philosophy as the existing showcase engine) |
| GSAP + ScrollTrigger | Now free to use, excellent, but ~70 KB for what the engine does here; kept as a fallback if a chapter needs complex timelines |
| CSS scroll-driven animations (`animation-timeline`) | Not used as the only mechanism (Firefox support incomplete); the engine gives the same result everywhere |
| Three.js / R3F | Not on the homepage PoC (the film already carries the 3D); reserved for chapter 11 if needed, with a static fallback |
| Rive / Lottie | Not needed: real interface components instead of designer loops |
| Video | The approved film only: poster first, lazy, 720p/1080p, WebM + MP4 |

## 5. Responsive strategy

Mobile is its own direction: shorter pinned stages (≈ 160–220 vh instead of 300–400 vh), vertical compositions (the ring
becomes an arc, the Gantt shows fewer columns and a taller rows window, the phone is shown full-bleed), larger type steps,
touch-sized chapter navigation as a top progress bar with the chapter name; no hover-only information.

## 6. Performance strategy

Poster as LCP (96 KB), video after first paint; no image-heavy chapters; all chapter markup is static HTML (no client
framework); the engine pauses when no chapter is visible; offscreen video paused. Targets: LCP ≤ 2.5 s, CLS ≤ 0.1, INP ≤ 200 ms —
to be **measured** on Staging (Lighthouse/Playwright traces), not assumed.
