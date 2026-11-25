# PAX Design System — DESIGN.md

**PAX** · Unified Enterprise Management Platform · *From Strategy to Execution.*

| | |
|---|---|
| Status | Approved direction (owner brief, 1405/09/05 = 2026-11-25; ADR-015; accent changed to the logo blue by ADR-016). Living document: change by ADR. |
| Applies to | Public Website · Platform Owner Console · Company Workspace · Module Workspaces · Project Workspace |
| Implementation | Tokens and theme: `packages/ui` (`tokens.ts`, `theme.ts`, `brand.ts`, `Logo.tsx`). Reference gallery: `apps/ui-gallery`. Component library: Mantine 9 + TanStack Table, themed only through these tokens. |
| Scope limit | Visual layer only. Business logic, calculations, workflows, permissions and security architecture are **not** changed by this document. |

> **خلاصه‌ی فارسی:** این سند زبان بصری PAX را برای همه‌ی بخش‌ها تعیین می‌کند: رنگ‌های کربن، گرافیت، برفی و فولادی با آبی لوگو (`#5DAEF4`) به‌عنوان رنگ تأکید، دو قلم (Inter برای انگلیسی و فرانسوی، Vazirmatn برای فارسی)، فاصله‌گذاری ۴ پیکسلی، گوشه‌های کم‌گرد، خط‌های نازک به‌جای سایه، حرکت کوتاه و کاربردی، ناوبری ماژولار، پشتیبانی کامل راست‌به‌چپ و چپ‌به‌راست، حالت روشن و تیره و هدف دسترس‌پذیری WCAG 2.2 AA. هیچ منطق کسب‌وکار، محاسبه، گردش کار یا امنیتی با این سند تغییر نمی‌کند.

---

## 1. Principles

| Principle | Means in practice |
|---|---|
| **Precise** | Every element sits on the 4-px grid. Numbers are tabular and aligned. Labels say exactly what a value is (unit, period, currency). |
| **Restrained** | ~90% of any screen is neutral (Snow, white, Graphite, Steel). Sky, the logo blue, is the accent for the one primary action, the current selection and links, never decoration. |
| **Engineered** | Structure over ornament: 1-px borders instead of shadows, small radii, no gradients, no illustrations inside the product. |
| **Dense but calm** | Enterprise users work in tables for hours. 14-px body, 32–40-px rows, generous whitespace *around* groups rather than inside controls. |
| **Honest** | Product previews on the website are real screens with synthetic data. Nothing is shown that the product cannot do (Master Prompt §6). |
| **Bilingual by construction** | Persian (RTL) and English/French (LTR) are equal. Layout uses logical properties only; nothing is designed LTR-first and "flipped later". |
| **Accessible** | WCAG 2.2 AA is a release criterion, enforced by automated tests where it can be measured (contrast is tested in `packages/ui/test`). |

Design references (inspiration for quality, **not** to be copied): Linear (primary direction: precision, dark-first craft), Attio (enterprise minimalism), Rippling (modular product navigation), Stripe (product and integration pages), Vercel (technical typography). PAX uses its own logo, palette, layouts, copy and illustrations.

---

## 2. Brand

| Element | Value |
|---|---|
| Name | **PAX** (always capitals in the wordmark; "Pax" acceptable in running text) |
| Descriptor | Unified Enterprise Management Platform · پلتفرم یکپارچه‌ی مدیریت سازمانی · Plateforme unifiée de gestion d’entreprise |
| Slogan | From Strategy to Execution. · از راهبرد تا اجرا. · De la stratégie à l’exécution. |
| Acronym line (optional, logo lockup) | Platform for Administration & eXecution |

### 2.1 Logo

The logo is the owner's original file (`docs/phase2/assets/pax-logo-reference.png`) traced to vector on its own coordinates (`PaxWordmark` in `Logo.tsx`; pixel overlap with the original: outlines 96.3%, blue beam 98.9%).

| Rule | Value |
|---|---|
| Colours | Outline Navy `#0F2533` on light; white on dark (Carbon, Graphite). Beam Sky `#5DAEF4` in both. Single colour: Carbon or white only. |
| Lockups | (a) Wordmark alone — app headers, favicon-adjacent. (b) Wordmark + acronym line — splash, documents. (c) Wordmark + descriptor in Inter 500 to the inline-end — website header, emails. |
| Clear space | Height of the A's inner apex gap (≈ 0.35 × letter height) on all sides. |
| Minimum size | 16 px letter height on screen (wordmark); below that use the **P monogram** (`PaxMonogram`: P on a Graphite tile, 16–64 px). |
| Direction | The wordmark is always LTR, including in Persian UI; it is never mirrored or translated. |
| Don't | Recolour the beam (it stays Sky `#5DAEF4`, owner decision 1405/09/05), add gradients or shadows, outline the solid beam, stretch, rotate, place on busy photos without a solid plate. |

---

## 3. Foundations (tokens)

### 3.1 Colour

**Brand palette (owner brief):**

| Token | Hex | Role (light mode) | Role (dark mode) | Contrast |
|---|---|---|---|---|
| Carbon | `#08090A` | Rare: strongest text, logo mono | **Page background** | 19.93 : white |
| Graphite | `#15181D` | **Primary text** | **Surfaces**: cards, inputs, sidebars | 17.79 : white |
| Snow | `#F7F8FA` | **Page background** | Primary text alternative | 18.75 : Carbon |
| Steel | `#8B949E` | Icons, dividers, disabled — **never text** (3.08 : white) | **Secondary text** (6.48 : Carbon) | |
| Sky (logo blue) | `#5DAEF4` | **Accent** (ADR-016): primary button **with Carbon text** (8.38), selection tint, active indicators on dark surfaces — **never text on light surfaces** (2.38 : white) | **Accent everywhere**: links, focus ring, indicators, buttons (8.38 : Carbon, 7.48 : Graphite) | 2.38 : white |

**Derived steps (only where WCAG 2.2 AA requires them):**

| Step | Hex | Why |
|---|---|---|
| Sky 7 (light-mode link, focus, indicators) | `#1C64A8` | Sky on white is 2.38. Links, focus ring, tab indicators, progress bars and checkboxes in light mode use this darker step of the same blue (6.11 on white, 5.75 on Snow). |
| Sky 3 (button hover) | `#8CC4F7` | Hover of the Sky button, Carbon text stays (10.77). |
| Steel 6 (secondary text, light) | `#5E6A75` | Steel is 3.08 on white; secondary text needs 4.5 (5.53 on white, 5.15 on Snow). |
| Neutral 3 / Dark 4 (borders) | `#E2E5EA` / `#2A2F37` | 1-px borders: visible but quiet; ≥ 3 : 1 is **not** required for decorative separators, it **is** for input boundaries (inputs use Neutral 4 `#C9CED6` / Dark 3 `#4B535D`). |

Full scales (lightest → darkest) live in `tokens.ts`: `primary` (Sky 0–9, logo blue = 4), `neutral` (Snow = 1, Steel = 5, Graphite = 9), `dark` (text 0, Steel 2, Graphite 6, Carbon 7).

**Semantic status** (never used as chart series; always icon + label, never colour alone):

| Status | Use | Token |
|---|---|---|
| Success | approved, completed, posted | green (light variant for badges) |
| Warning | returned, late, near limit | yellow |
| Danger | rejected, overdue, failed, destructive action | red |
| Info | submitted, in progress, system notice | blue |
| Neutral | draft, not started, archived | gray |

**Proportions:** neutrals ≈ 90%, Sky ≤ 5–10%, status colours only where state exists. One filled Sky button per view region.

### 3.2 Typography

| Language | Family | Notes |
|---|---|---|
| English, French | **Inter** (variable, self-hosted, OFL) | `font-feature-settings: "cv11", "ss01"` optional; **tabular numbers** (`tnum`) in tables, KPIs and amounts |
| Persian | **Vazirmatn** (variable, self-hosted, OFL) | Persian digits (۰–۹) in Persian UI via CLDR (`Intl`, `fa-IR`); Latin codes (A-120, IDs, e-mails) stay LTR in a `dir="ltr"` span |
| Code, IDs | system mono stack | Document numbers, keys, logs |

**Scale (product):**

| Role | Size / line height (LTR) | Line height (fa) | Weight | Tracking (Inter) |
|---|---|---|---|---|
| Display (website hero) | 56 / 1.05 · 44 on tablet · 36 on mobile | 1.35 | 600 | −0.03em |
| H1 page title | 32 / 1.2 | 1.45 | 600 | −0.02em |
| H2 section | 24 / 1.25 | 1.5 | 600 | −0.015em |
| H3 panel title | 20 / 1.3 | 1.5 | 600 | −0.01em |
| H4 card title | 16 / 1.35 | 1.55 | 600 | −0.005em |
| Body (default) | **14 / 1.5** | 1.7 | 400 | 0 |
| Body large (website) | 16–18 / 1.6 | 1.8 | 400 | 0 |
| Small / table meta | 13 / 1.45 | 1.65 | 400–500 | 0 |
| Caption / label | 12 / 1.4 | 1.6 | 500 | +0.01em (uppercase eyebrow only, LTR only) |
| KPI value | 28–32 / 1.1 | 1.3 | 500 | −0.02em, tabular |

Rules: weights 400 / 500 / 600 only (no 300, no 800+). Never all-caps Persian. Maximum line length 72 ch (LTR), 64 ch (fa). French text runs ~15–20% longer than English: layouts must not rely on English string length.

### 3.3 Iconography

Tabler Icons (MIT), outline style, **1.5 px stroke**, sizes **16** (inline, tables), **18–20** (buttons, navigation), **24** (empty states). Icons take the text colour of their context (Steel / dimmed by default, Graphite when active, Sky (Sky 7 in light mode) only when the item is selected). One icon per concept across the product (an icon registry in `packages/ui`). In RTL, mirror only icons that imply direction (arrows, chevrons, "back", send, undo/redo, indent); never mirror clocks, checkmarks, media controls or logos.

### 3.4 Spacing and layout

4-px base grid. Tokens: 4, 8, 12, 16, 20, 24, 32, 40, 48, 64, 80, 96 (`SPACE` in `tokens.ts`).

| Context | Value |
|---|---|
| Control height | 32 (compact) · 36 (default) · 40 (website, touch) |
| Table row | 36 default · 32 compact · 44 comfortable |
| Card padding | 16 (dense panels) · 24 (default) |
| Gap between related items | 8 · between groups 24 · between page sections 48 (app) / 96–128 (website) |
| Page gutter | 16 mobile · 24 tablet · 32 desktop |
| Content width | App: fluid, readable forms max 720; Website: 1200 container, 12 columns, 24 gutter |

### 3.5 Radius

`xs 2` (tags) · `sm 4` (inputs in compact tables, tooltips) · **`md 6` (buttons, inputs, menus — default)** · `lg 8` (cards, panels, dialogs) · `xl 12` (website media frames only). No pill-shaped cards; pills only for status badges and segmented controls.

### 3.6 Borders and elevation

Surfaces are separated by **1-px borders** and background steps (Snow page → white card in light; Carbon page → Graphite card in dark), not by shadows. Shadows exist only for floating layers: `md` for menus/popovers/tooltips, `lg` for dialogs and drawers. Focus: 2-px ring, Sky 7 in light mode and Sky in dark mode, with 2-px offset (`:focus-visible` only).

### 3.7 Motion

Functional only: confirm an action, show where something came from, preserve context. Durations **120 ms** (hover, press), **180 ms** (menus, tabs, toasts), **240 ms** (dialogs, drawers); easing `cubic-bezier(.2,0,0,1)`. No looping, parallax, decorative entrance animations or animated gradients. `prefers-reduced-motion: reduce` → instant transitions (opacity changes only).

### 3.8 Density

Two density modes stored per user: **Default** and **Compact** (row 32, control 32, card padding 16). Website is always comfortable.

---

## 4. Components

All components come from `packages/ui` (Mantine themed by tokens); apps do not style raw HTML.

| Component | Specification |
|---|---|
| **Button** | Variants: *Primary* (filled Sky `#5DAEF4` with Carbon text in both modes; one per region), *Secondary* (default: white/Graphite surface + border), *Subtle* (text only, hover fill Neutral 2), *Danger* (red, for destructive confirmation only), *Link*. Sizes 32/36/40. Icon 16–18 at inline-start. Loading: spinner replaces icon, label stays. Disabled: 40% opacity + `not-allowed`, still focusable when it needs an explanation tooltip. |
| **Input / Select / Textarea** | Label above (never placeholder-as-label), required mark `*`, help text 12 px Steel 6, error text red with icon replaces help. Border Neutral 4 → Sky 7 (light) / Sky (dark) on focus. Numbers right-aligned with unit suffix; amounts show currency code. |
| **Date input** | Calendar follows the user setting (Solar Hijri or Gregorian), stored as ISO date; typed input accepts both formats (legacy `dpfix` behaviours, LOGIC_OWNERSHIP §5). |
| **Data table** | TanStack Table. Header 12 px 500 Steel 6, sticky. Rows 36, zebra off, hover Neutral 2, selected Sky 0 + inline-start 2-px Smerald bar. Numeric columns end-aligned, tabular. Column resize, pin, hide, density switch, saved views. Row actions in a trailing menu (never 4+ icon buttons). Empty / loading (skeleton rows) / error states built in. Pagination by cursor; "n of total" when known. |
| **Card / Panel** | White (light) / Graphite (dark), 1-px border, radius 8, padding 24 (16 dense). Title H4 + optional description + trailing actions. No shadow, no coloured headers. |
| **KPI tile** | Label (13, dimmed) · value (28–32, tabular) · comparison (target, deviation with sign and unit) · optional sparkline. A single number is a tile, not a chart. Status shown with icon + label. |
| **Badge / Status** | Height 20, radius 4 (or pill for status), light variant, icon or dot + label. Fixed mapping per §3.1. |
| **Tabs** | Underline style, 2-px Sky indicator (Sky 7 in light mode), 500 weight for active, Steel 6 inactive. Overflow → "More" menu. |
| **Segmented control** | For 2–4 mutually exclusive view modes (Light/Dark, Day/Week/Month). |
| **Navigation item** | 32 high, icon 18 + label, radius 6; active = Neutral 2 fill + Graphite text + Sky 7 icon (light); Dark 5 fill (dark). |
| **Menu / Command palette** | Menus: radius 6, shadow md, items 32 high, shortcuts end-aligned. **Command palette (⌘K / Ctrl K)**: global search across modules, projects, documents and actions, keyboard-first. |
| **Dialog / Drawer** | Dialog max 560 (forms 720), title + body + footer actions (primary at inline-end). Drawer from inline-end for record detail, 480–640 wide. Esc closes; focus trapped and restored. |
| **Toast** | Bottom inline-end, 4 s (errors persist), max 3 stacked, with undo where possible. |
| **Tooltip** | 12 px, Graphite background, radius 4, 400 ms delay; never the only place for essential information. |
| **Empty state** | Icon 24 in a 48 tile, title, one sentence, one primary action. No illustrations in the product. |
| **Loading** | Skeletons matching the final layout; spinners only inside buttons and for < 1 s waits. |
| **Error state** | What happened, whether data is safe, what to do; retry action; request id for support. |
| **Approval timeline** | Vertical steps: actor, role, decision, time (relative + absolute on hover), comment; current step highlighted with a Sky dot. Read-only from the workflow engine; no visual change to the workflow logic. |
| **Charts** | §6. |

---

## 5. Navigation patterns

| Surface | Pattern |
|---|---|
| **Public Website** (`pax…` root, Astro) | Sticky top bar 64: logo · Product (mega-menu by module group: Project Controls, Site, Contracts, Finance, HR, …) · Solutions · Pricing · Resources · Company; inline-end: language (FA / EN / FR), Log in, **Book a demo** (primary). Footer with full sitemap. Module pages: hero (claim + real product preview) → problems solved → capabilities → workflow → integrations with other modules → industries → CTA. |
| **Platform Owner Console** (`admin.`) | Separate app, Carbon-first. Fixed sidebar 240 (Tenants, Subscriptions, Plans & modules, Billing, Usage, Support access, Audit, System health, Settings); environment badge (STAGING / PRODUCTION) always visible in the top bar. |
| **Company Workspace** (home) | Launchpad: top bar (logo · company switcher · global search/⌘K · notifications · inbox count · profile) + **module tabs** (only entitled and permitted modules, overflow "More") → *Apps* (favourites / recent / frequent shortcuts) → *Insights* (KPI tiles and small charts). |
| **Module Workspace** | Top bar persists; **sidebar 240** (collapsible to 56) with the module's sections, grouped; page header: breadcrumb · H1 · primary action · secondary actions menu; content: filters bar (one row) → table or board. |
| **Project Workspace** | Project switcher in the top bar; **project header** (name, code, status badge, key dates, progress) + **horizontal tabs** for the project-scoped modules (Overview, Schedule, Daily reports, Contracts, Cost, Documents, Team); sidebar shows the active module's sections. |
| **Global elements** | Company switcher (issues a new session on switch, per SECURITY_ARCHITECTURE), module launcher, project switcher, ⌘K, notifications, My tasks / My approvals, profile (language, theme, density). |

Navigation never shows a module the tenant is not entitled to or the user may not open (ARCHITECTURE_BLUEPRINT §6, PERMISSION_MODEL).

---

## 6. Data visualization

- Form follows the question: trend → line/area; comparison → bars; part-to-whole (≤ 3 parts) → stacked bar or donut; a single headline → KPI tile.
- Categorical series in **fixed order, never cycled**, max 3 per chart (more → "Other" or small multiples). Light: `#2A78D6`, `#EB6834`, `#1BAF7A`; dark: `#3987E5`, `#D95926`, `#199E70` (reference palette, blue first) — validated (lightness band, chroma, colour-blind and normal-vision separation for all pairs, contrast) on white, Graphite and Carbon.
- One y-axis only. Gridlines horizontal, dashed, Neutral 3 / Dark 4. Bars: max width 22, 4-px rounded data end, 2-px gaps. Lines 2 px, dots ≥ 8 px when shown.
- Legend whenever ≥ 2 series; direct labels for ≤ 4. Text in text colours, never in series colours.
- Hover tooltip on every mark; each chart offers a **table view** (accessibility).
- Time runs left-to-right in all languages; labels and digits are localised.
- Status colours are not series colours.

---

## 7. Product previews (website)

Previews are screenshots or live embeds of the real product running on the demo tenant with synthetic data, in both themes, framed in a 1-px bordered window with radius 12 and no device mockups or perspective tilt. Features not yet built are labelled "Coming soon" and never shown as working (Master Prompt §6).

---

## 8. Responsive behaviour

Breakpoints: **xs 480 · sm 768 · md 1024 · lg 1280 · xl 1536**.

| Width | App shell | Tables | Website |
|---|---|---|---|
| ≥ 1280 | Sidebar expanded, module tabs visible | All columns | 12-column grid, 1200 container |
| 1024–1279 | Sidebar collapsible to icons | Lower-priority columns hidden (user can show) | 12 columns, reduced gutters |
| 768–1023 | Sidebar becomes a drawer (button in top bar); module tabs scroll | Column priority + horizontal scroll with pinned first column | 8 columns, stacked feature rows |
| < 768 | Bottom-safe single column; top bar: logo, search icon, inbox, menu | Rows become cards (primary field, status, 2–3 key fields, actions menu) | Single column, display 36 |

Touch targets ≥ 24 × 24 px (WCAG 2.2 2.5.8), 40 px for primary actions on touch. Mobile is first-class for site daily reports, approvals and inbox; heavy planning (Gantt, BOQ editing) is desktop-first with read-only mobile views.

---

## 9. Internationalisation: RTL / LTR

- Languages: **Persian (fa, RTL)**, **English (en, LTR)**, **French (fr, LTR)**. `dir` and `lang` set on `<html>`; components use CSS logical properties only (`margin-inline-start`, `inset-inline-end`, `text-align: start`).
- Mixed content: Latin codes, e-mails, URLs, numbers with units inside Persian text are wrapped in `dir="ltr"` / `<bdi>`.
- Numbers, dates, currencies via CLDR (`Intl`): Persian digits and Solar Hijri calendar for fa (user-switchable to Gregorian); separators per locale; currency code always shown for amounts (D-13, D-14).
- Charts and Gantt timelines run left-to-right in all locales; their labels are localised.
- All strings come from message catalogues (ICU MessageFormat), never from components; French catalogue is part of Phase 3 i18n.

---

## 10. Light and dark mode

Both are designed, not inverted: each has its own steps from the same scales, validated separately. Default follows the OS (`prefers-color-scheme`); user choice persists per user. Dark: Carbon page, Graphite surfaces, Steel secondary text, Sky `#5DAEF4` accent (links, focus, buttons with Carbon text). Charts use the dark chart palette. The logo switches to its dark version automatically.

---

## 11. Accessibility (WCAG 2.2 AA)

| Requirement | How |
|---|---|
| Text contrast ≥ 4.5 (≥ 3 large) | Tokens tested in CI (`packages/ui/test`) |
| Non-text contrast ≥ 3 | Input borders Neutral 4 / Dark 3, focus ring Sky 7 (light) / Sky (dark) |
| Focus visible, not obscured (2.4.11) | 2-px ring, sticky headers never cover focused rows |
| Target size ≥ 24 px (2.5.8) | Control heights ≥ 32 |
| Keyboard | Every action reachable; ⌘K; skip link; dialogs trap and restore focus |
| Not colour alone | Status = icon + label; charts = legend/labels + table view |
| Reduced motion | Respected globally |
| Forms | Labels, errors linked with `aria-describedby`, error summary on submit; no time limits without extension |
| Language | `lang` on root and on mixed-language spans |
| Testing | axe in Playwright on every page, keyboard walk-through per release, contrast unit tests |

---

## 12. Content style

Sentence case for UI text ("Create daily report", not "Create Daily Report"). Verbs on buttons ("Approve", "Submit for approval"). Numbers with units and periods ("42.5% · as of 15 Mar 2026"). Errors say what happened and what to do; never blame the user. Persian uses formal-neutral tone, half-spaces (ZWNJ) correctly, Persian punctuation (، ؛ ؟).

---

## 13. Do / Don't

| Do | Don't |
|---|---|
| Neutral surfaces, 1-px borders, one accent | Generic Bootstrap-style dashboards, coloured card headers |
| Small radii (6 / 8) | Oversized rounded cards, pill-shaped panels |
| Flat colour | Gradients, glows, glassmorphism |
| Shadows only on floating layers | Drop shadows on cards and buttons |
| Functional 120–240 ms motion | Decorative, looping or entrance animations |
| Real product previews | Fake screenshots, stock photos of people at laptops |
| Tabular numbers, explicit units | Unlabelled numbers, rainbow charts, dual axes |

---

## 14. Implementation and phasing

| Phase (ROADMAP) | Visual work |
|---|---|
| **2 — Website & Design System** (now) | Tokens, theme, logo, gallery (`apps/ui-gallery`) ✔; component wrappers and icon registry in `packages/ui`; Astro website skeleton with real previews; Playwright + axe checks |
| 3 — Platform Foundation | App shell (top bar, module tabs, sidebar, ⌘K, theme and density settings), i18n catalogues incl. French |
| 4 — Platform Owner Console | Console layout per §5 |
| 5 — Company & Project Workspaces | Launchpad home, project header and tabs |
| 6 — Modules | Each module's screens composed only from `packages/ui` components |

Changing a token is a one-file change that every surface inherits; a new component or a deviation from this document requires an ADR.

## 15. Open questions for the owner

1. ~~**Logo beam colour vs. accent**~~ **Decided (owner, 1405/09/05):** the beam stays Sky `#5DAEF4` exactly as in the owner's file. **Then (ADR-016) the owner made Sky the UI accent too**, replacing the brief's Emerald: one blue for logo and interface.
2. **French:** full product UI in French at launch, or website only first?
3. **Domain naming** for the website and app (`pax-parmis.fr` today) — affects the header lockup and e-mail templates; DNS changes are asked separately.
