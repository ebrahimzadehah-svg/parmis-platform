# PAX Design System — DESIGN.md

**PAX** · Unified Enterprise Management Platform · *From Strategy to Execution.*

> **خلاصه‌ی فارسی:** این سند نظام طراحی نهایی PAX است: **گزینه‌ی A (الهام از Attio) با رنگ تأکید زمردی** (ADR-017). رابط روشن و جدول‌محور است؛ منوی کناری به نوار آیکون جمع می‌شود و در فارسی سمت راست است؛ پالت مالک (زمینه `#FAFAFA`، سطح سفید، منو `#F4F4F5`، خط `#E4E4E7`، متن `#18181B`) با زمردی `#168575`؛ لوگو (خط سرمه‌ای و تیر سبزآبی وب‌سایت `#0D9488`، روی تیره `#2DD4BF`؛ ADR-026؛ رنگ رابط نیست). قلم‌ها Inter و Vazirmatn، شبکه‌ی ۴ پیکسلی، گوشه‌ی ۴ تا ۸ پیکسل، خط ۱ پیکسلی، سایه فقط برای لایه‌های شناور، حالت روشن و تیره، دو تراکم، Lucide برای آیکون و WCAG 2.2 AA با تست خودکار. پیاده‌سازی در `packages/ui` (Tailwind CSS v4 + Radix UI با الگوی shadcn/ui) است و نمونه‌ی زنده‌ی هفت صفحه در `apps/ui-preview`. هیچ منطق کسب‌وکار، محاسبه، گردش کار، مجوز یا امنیتی با این سند تغییر نمی‌کند.

| | |
|---|---|
| **Status** | Final design system. **ADR-015**: brand base (name, logo, owner palette, fonts). **ADR-016**: *superseded for the UI accent* (the logo beam: website teal, ADR-026). **ADR-017**: application UI = **Option A (Attio-inspired) with the Emerald accent**; technology Tailwind CSS v4 + Radix UI (shadcn/ui pattern) + Lucide + TanStack Table; Mantine retired. Living document: change by ADR. |
| **Applies to** | Public Website · Platform Owner Console · Company Workspace · Module Workspaces · Project Workspace |
| **Implementation** | `packages/ui` (`@pax/ui`): `styles.css` (tokens + Tailwind theme), `tokens.ts`, `brand.ts`, `Logo.tsx`, `contrast.ts`, `responsive.ts`, `components/`, `charts/`, `shell/`, `blocks/`, `table/` (`@pax/ui/table`, the generic DataTable). Live reference: `apps/ui-preview` (`npm run dev --workspace @pax/ui-preview` → http://127.0.0.1:5185, Option A), desktop, tablet and mobile. Tests: `packages/ui/test`. |
| **Scope limit** | Visual layer only. Business logic, calculations, workflows, permissions and security architecture are **not** changed by this document. |

---

## 1. Principles

| Principle | Means in practice |
|---|---|
| **Calm, table-centric** | Lists and records are the hero. Light surfaces, one accent, information above the fold. Reference quality: Attio (structure), Linear (precision), Plane (modular navigation); nothing is copied. |
| **Dense but readable** | Rows 30–36 px, controls 28–32 px, body 14 px, tables 13 px. Whitespace separates groups, not controls. |
| **Precise** | 4-px grid; tabular numbers, end-aligned amounts, explicit units and currency. |
| **Restrained** | ≈ 90% neutral. Emerald only for the primary action of a region, selection, focus and links. No gradients, no decorative cards, no oversized icons. |
| **Independent modules** | Every module works without a project or a head office; a project is optional context (ADR-006). |
| **Bilingual by construction** | Persian (RTL) and English/French (LTR) are equal; logical properties only. |
| **Accessible** | WCAG 2.2 AA is a release criterion; contrast is unit-tested for every text/background pair. |
| **Honest** | Synthetic data in previews; nothing is shown as working that the product cannot do (Master Prompt §6). |

---

## 2. Brand

| Element | Value |
|---|---|
| Name | **PAX** (capitals in the wordmark; "Pax" acceptable in running text; ADR-014) |
| Descriptor | Unified Enterprise Management Platform · پلتفرم یکپارچه‌ی مدیریت سازمانی · Plateforme unifiée de gestion d’entreprise |
| Slogan | From Strategy to Execution. · از راهبرد تا اجرا. · De la stratégie à l’exécution. |
| Acronym line (optional) | Platform for Administration & eXecution |
| Configuration | `brand.ts` (`DEFAULT_BRAND`): name, descriptor, slogan, monogram letter, optional white-label logo URL. Renaming is a configuration change (TD-17). |

### 2.1 Logo

The owner's original file (`docs/phase2/assets/pax-logo-reference.png`) traced to vector on its own coordinates (`PaxWordmark`, `PaxMonogram`, `Logo` in `Logo.tsx`; geometry unchanged).

| Rule | Value |
|---|---|
| Colours (`LOGO_COLORS`) | **ADR-026:** Light: outline **Navy `#0F2533`**, beam **Teal `#0D9488`**. Dark: outline white, beam **`#2DD4BF`**. Outline 26 (was 12) in the original file's scale. Single colour: `#18181B` or white. Logo colours are defined apart from the UI accent (Emerald); the beam's contrast as a graphic (3:1) is tested. |
| Monogram | `PaxMonogram`: white P on a navy tile, 16–64 px. Used in the company switcher, favicon and app icon. |
| Minimum size | Wordmark letter height 16 px; below that use the monogram. |
| Direction | Always LTR, never mirrored or translated. |
| Don't | Recolour the beam, add gradients or shadows, outline the beam, stretch, rotate, place on busy images without a solid plate. |

---

## 3. Foundations (tokens)

All values are CSS custom properties in `packages/ui/src/styles.css` (switched live by `data-theme` and `data-density` on `<html>`), mapped to Tailwind utilities through `@theme inline` (`bg-canvas`, `bg-surface`, `bg-surface-2`, `bg-sidebar`, `border-line`, `border-line-input`, `text-fg`, `text-fg-2`, `text-fg-2s`, `bg-accent`, `text-on-accent`, `text-accent-text`, `bg-accent-soft`, `outline-focus`, `text-success` …). `tokens.ts` mirrors them as TypeScript constants (`LIGHT`, `DARK`, `CSS_VAR`); a test fails if the two drift.

### 3.1 Colour — light mode

| Token (CSS / TS) | Hex | Role | Contrast |
|---|---|---|---|
| `--bg` / `bg` | `#FAFAFA` | Page background (owner) | — |
| `--surface` / `surface` | `#FFFFFF` | Cards, tables, panels, menus (owner) | — |
| `--surface-2` | `#F4F4F5` | Hover, table header, inset, totals row | — |
| `--surface-3` | `#ECECEE` | Pressed, selected neutral, progress track | — |
| `--sidebar` | `#F4F4F5` | Sidebar (owner) | — |
| `--sidebar-hover` / `--sidebar-active` | `#E9E9EC` / `#E4E4E7` | Nav hover / pressed | — |
| `--line` | `#E4E4E7` | 1-px separators (owner); decorative, 1.27:1 | — |
| `--line-strong` | `#C9C9CF` | Hover borders, scrollbars (decorative) | — |
| `--line-input` | `#8F8F98` | **Form-control boundaries** (inputs, checkboxes, selects) | 3.21 on surface · 3.07 on bg |
| `--fg` | `#18181B` | Primary text (owner) | 17.72 surface · 16.97 bg · 16.12 sidebar |
| `--fg-2` | `#6B6B73` | Secondary text (**AA step**; the brief's `#71717A` is only 4.40 on `#F4F4F5`) | 5.28 surface · 5.06 bg · 4.81 surface-2 |
| `--fg-2-sidebar` | `#63636B` | Secondary text in the sidebar | 5.42 sidebar · 4.91 hover · 4.69 active |
| `--fg-3` | `#A1A1AA` | Icons, separators, placeholders' decoration — **never text** (2.56) | — |
| `--accent` | **`#168575` Emerald** | Primary button fill, selected checkbox, counts, focus | white text 4.52 · non-text 4.52 on surface |
| `--accent-hover` | `#127A6C` | Primary button hover | white text 5.22 |
| `--on-accent` | `#FFFFFF` | Text on Emerald | — |
| `--accent-text` | `#127A6C` | Small accent text, links, selected icons | 5.22 surface · 5.00 bg · 4.59 on accent-soft |
| `--accent-soft` / `--accent-soft-strong` | `#E7F3F1` / `#CFE8E3` | Selected row, active filter chip / text selection | — |
| `--focus` | `#168575` | 2-px focus ring | 4.52 surface · 4.33 bg (≥ 3 required) |

**Status** (always icon or dot + label; never chart series):

| Status | Text | Soft background | Contrast (text on soft · on surface) | Used for |
|---|---|---|---|---|
| success | `#15803D` | `#ECFDF3` | 4.76 · 5.02 | approved, achieved, on track, ready |
| warning | `#B45309` | `#FFF7E6` | 4.71 · 5.02 | returned, at risk, constraint, overdue soon |
| danger | `#C42B2B` | `#FDF0F0` | 5.07 · 5.63 | rejected, overdue, delayed, blocked, urgent |
| info | `#1D5FBF` | `#EEF4FD` | 5.52 · 6.10 | in approval, in review, current step |
| neutral | `#63636B` | `#F4F4F5` | 5.42 · — | draft, on hold, not in plan |
| purple | `#7342C7` | `#F4EFFC` | 5.58 · 6.30 | paid, sensitive-data mark, coming soon |
| accent | `#127A6C` | `#E7F3F1` | 4.59 · 5.22 | posted, in plan |

### 3.2 Colour — dark mode (designed, not inverted)

| Token | Hex | Contrast |
|---|---|---|
| bg / surface / surface-2 / surface-3 | `#09090B` / `#111113` / `#18181B` / `#222226` | — |
| sidebar / hover / active | `#0C0C0E` / `#18181B` / `#212125` | — |
| line / line-strong / line-input | `#27272A` / `#3F3F46` / `#6B6B74` | line-input 3.57 surface · 3.77 bg |
| fg / fg-2 / fg-2-sidebar / fg-3 | `#FAFAFA` / `#A1A1AA` / `#A1A1AA` / `#63636B` | fg 18.07 surface; fg-2 7.36 surface, 6.91 surface-2 |
| accent / hover | `#22A690` / `#2BB9A1` | dark text `#09090B` on accent 6.56 |
| accent-text / accent-soft / strong | `#2BB9A1` / `#0E2622` / `#13362F` | accent-text 7.69 surface, 6.49 on soft |
| focus | `#22A690` | 6.22 surface |
| success / warning / danger / info / neutral / purple | `#4ADE80` / `#FBBF24` / `#F87171` / `#6EA8FE` / `#A1A1AA` / `#B195F5` (soft `#0F2418` / `#2A1F08` / `#2C1213` / `#0F1D33` / `#1C1C1F` / `#1F1730`) | all ≥ 6.3 on their soft background |

Dark mode follows the user's choice (profile menu); the default is light. The logo switches to its dark version (white outline, teal beam `#2DD4BF`).

### 3.3 Typography

| | |
|---|---|
| Families | **Inter Variable** (en, fr) and **Vazirmatn Variable** (fa), self-hosted via `@fontsource-variable` (OFL). Stack `"Inter Variable", "Vazirmatn Variable", system-ui` in every locale: Latin glyphs (codes, numbers in English) use Inter, Persian script falls through to Vazirmatn. |
| Features | `font-feature-settings: "cv11", "ss01"` for Latin UI; **tabular numbers** (`.num` utility: `tnum`) in tables, KPIs, amounts, dates and counts. |
| Weights | 400 / 500 / 600 only. Never all-caps Persian. |
| Line height | Latin 1.45 body; **Persian 1.6**. |

| Role (app) | Size / line height | Weight | Tailwind |
|---|---|---|---|
| Page title (H1) | 20 / 28 | 600, −0.01em | `text-xl` |
| KPI value | 20 / 28, tabular | 600 | `text-xl num` |
| Record title in a side panel | 16–18 | 600 | `text-lg` |
| Section / panel title | 14 / 20 | 600 | `text-sm font-semibold` |
| Body (default) | **14 / 20** | 400 | `--fs-body` |
| Table cells, lists | **13 / 20** | 400–500 | `--fs-table`, `text-sm` |
| Meta, labels, header cells | 12 / 16 | 400–500 | `text-xs` |
| Micro (counts, units, Kbd) | 11 / 16 | 500 | `text-2xs` |

Website (Astro, Phase 2 paused): display 56 / 44 / 36 (desktop / tablet / mobile), H2 32, body 16–18; same families and weights.

**Icons — Lucide** (`lucide-react`): outline, **stroke 1.75** (set globally in `styles.css`), **16 px** default (navigation, buttons, menus), **14 px** in dense tables and badges, 12 px only inside chips; icons take the text colour of their context (`fg-2` default, `fg` when active, `accent-text` when selected, status colour in status glyphs). One icon per concept (e.g. module icons in `ModuleIcon`: Project Controls `ChartGantt`, Site `ClipboardList`, Engineering `DraftingCompass`, HSE `HardHat`, Contracts `FilePen`, Subcontracts `Handshake`, Procurement `ShoppingCart`, Finance `Landmark`, HR `BookUser`, Equipment `Forklift`, Correspondence `Mail`, Company Management `Building`). In RTL mirror only direction-implying icons (chevrons, arrows, send, sidebar toggle) with the `flip-rtl` utility; never clocks, checks or logos.

### 3.4 Spacing and layout

4-px grid (`SPACE`: 4, 8, 12, 16, 20, 24, 32, 40, 48, 64).

| Context | Value (implemented) |
|---|---|
| Sidebar | 240 expanded · **52 icon rail** · mobile drawer `min(300, 100vw − 56)` |
| Top bar | 44 · mobile 48 with 40-px buttons |
| Page gutter | 24 (`px-6`) · mobile 16 (`px-4 md:px-6`) |
| Panel header / body padding | 40 high / 12 |
| Gap between panels | 16 (`gap-4`); dashboard grid 12 columns, gap 12 |
| Side panel (sheet) | 560–640 wide, from the inline-end · full screen on mobile |
| Bottom sheet (mobile) | full width, max 88 dvh, 12-px handle area, safe-area padding |
| Breakpoints (`BREAKPOINTS`, `--breakpoint-*`) | sm 640 · **md 768** · **lg 1024** · xl 1280 · 2xl 1536 (§10) |
| Dialog | max 560 (forms 720), top 12vh |

### 3.5 Radius

`xs 3` (checkbox, Kbd) · `sm 4` (badges, small buttons, chips) · **`md 6` (buttons, inputs, menus items, nav items)** · `lg 8` (cards, panels, menus, popovers, dialogs). Nothing larger; avatars and pills are round.

### 3.6 Borders and elevation

Surfaces are separated by **1-px `--line` borders** and background steps (`bg` → `surface`), never by shadows. `--shadow-float` exists only on floating layers: dropdown menus, popovers, tooltips, dialogs, sheets, the bulk-action bar and edit-mode widget toolbars. Focus: `:focus-visible` 2-px outline in `--focus`, 1-px offset.

### 3.7 Motion

Functional only. Floating layers enter with `pax-in` (140 ms, opacity + 2-px rise); sheets slide 16 px from the inline-end (180 ms, `cubic-bezier(.2,.8,.2,1)`), the mobile drawer 16 px from the inline-start (`pax-drawer-in`), bottom and full-screen sheets 16 px up (`pax-sheet-up`); sidebar width 150 ms; hover colour transitions. `prefers-reduced-motion: reduce` → effectively instant. No looping, parallax or decorative entrances.

### 3.8 Density

Two modes, per user (profile menu; tables also expose the toggle):

| | Comfortable (default) | Compact |
|---|---|---|
| Row (`--row-h`, `h-row`) | 36 | 30 |
| Control (`--ctl-h`, `h-ctl`) | 32 | 28 |
| Cell padding (`--cell-px`, `px-cell`) | 12 | 10 |

---

## 4. Components (`packages/ui/src/components`, shadcn/ui pattern on Radix)

Apps compose these; they do not style raw HTML controls. Class merging uses `cn()` (no `tailwind-merge`: components expose variants and sizes instead of accepting conflicting classes).

| Component | Specification (as implemented) |
|---|---|
| **Button** | Variants: `primary` (Emerald fill, white text, hover `#127A6C`; one per region), `secondary` (surface + 1-px line, hover surface-2; default), `ghost` (text `fg-2`, hover surface-2), `subtle` (surface-2 fill), `danger` (outlined, red text; destructive confirmation), `link` (`accent-text`). Sizes `xs` 24, `sm` 28, `md` = control height (32/28), **`lg` 40 and `icon-lg` 40 (touch targets on mobile)**, `icon` / `icon-sm` / `icon-xs`. Icons 14–16 at inline-start. `asChild` via Radix Slot. |
| **Input** | Height = control height, radius 6, **border `line-input`**, focus border + 2-px ring; optional leading icon (search). Label above (never placeholder-as-label). |
| **Select** (Radix) | Trigger `md`, `sm` (24) or `lg` (40, mobile sheets); popper content radius 8, items 28 with check indicator. |
| **Checkbox** (Radix) | 16, radius 3, `line-input` border; checked / indeterminate = Emerald fill with white glyph. |
| **Switch** (Radix) | 32 × 18; on = Emerald. |
| **Tabs** (Radix) | `line`: 36 high, 2-px `fg` underline for the active tab, `fg-2` inactive, optional count. `pill`: segmented look inside panels. |
| **Segmented** | 2–4 exclusive modes (role dashboards, density, side panel / full page). `radiogroup` semantics. |
| **Badge** | 20 high, radius 4, 12 px 500; variants `soft` (tinted background), `outline`, `plain`; tones success / warning / danger / info / neutral / accent / purple; **always a dot or icon + label**. |
| **Avatar** | Initials on one of six muted tints (deterministic per person), 16–28 px. |
| **Progress** | 6-px track `surface-3`, fill by tone, optional **plan marker** (1-px `fg` tick). |
| **Kbd** | 18 high, 11 px, LTR. |
| **Code** | Document numbers and codes (`V-1405-0412`, `A-120`): tabular, isolated LTR inside Persian text (outer span keeps page direction for margins). |
| **Card / Panel** | Surface, 1-px line, radius 8, 40-px header (14 px 600 title, meta count, end actions); body padding 12 or flush for tables/lists. No coloured headers, no shadow. |
| **KPI tile** | Label 12 · value 20 tabular · comparison with icon and tone (e.g. "plan 53.2%", "−4.2% vs last month"). A single number is a tile, not a chart. |
| **DropdownMenu** (Radix) | Radius 8, padding 4, items 32 with icon 16 and end-aligned shortcut; checkbox / radio items; sub-menus. |
| **Dialog** (Radix) | Max 560, title + description, close button, focus trapped and restored. |
| **Sheet** | Radix Dialog from the **inline-end**, 480–640 wide; **non-modal** for record previews over lists (list stays usable), modal when the task requires focus. Esc closes. Responsive version `RecordSheet` (`components/sheets.tsx`): side sheet on tablet and desktop, **full-screen modal sheet on mobile** with a back button (`SheetDismiss`, `useSheetPresentation()`), focus trapped and restored, body scroll locked. |
| **BottomSheet** | Mobile option sets (filters, sort, group): bottom-anchored modal, handle, title + close (40), scrollable body, footer with the primary action (40), safe-area padding. |
| **Drawer** | Mobile navigation: modal from the **inline-start** (right in Persian, left in English), sidebar background, focus trapped, Esc / overlay / close button close it. |
| **Popover / Tooltip** | Popover radius 8; Tooltip dark (`#18181B`), 12 px, optional shortcut, never the only place for essential information. Sides are physical in Radix: use `useInward()` for sidebar tooltips. |
| **ScrollArea, Collapsible, Separator** | Radix primitives with token styling. |
| **Approval timeline** (`ApprovalTimeline`) | Vertical steps: state glyph (done ✓ success, current clock info, upcoming dot), step title, actor, decision badge, time, comment bubble. Read-only view of the workflow engine. |
| **Empty** | One sentence in `fg-2`; no illustrations. |
| **Toast** | Bottom-centre, dark, icon + message, ~2.6 s; used for confirmations of simulated actions in the preview. |

---

## 5. Application shell (Option A)

Implemented in `packages/ui/src/shell` and composed in `apps/ui-preview/src/options/a/option-a.tsx`.

### 5.1 Sidebar

- **Responsive** (`AppShell`, `useShellLayout()` in `shell/app-shell.tsx`; one sidebar component in every layout):

  | Layout | Sidebar |
  |---|---|
  | Desktop ≥ 1024 | In the flow, expanded (240) or icon rail (52) per user preference (`[`). |
  | Tablet 768–1023 | **Icon rail by default**; the expand button opens the full sidebar **over** the content (no reflow); Esc, a click outside or navigating closes it. The desktop preference is not changed. |
  | Mobile < 768 | Not in the flow: **off-canvas drawer from the inline-start**, opened by the top bar's menu button; navigating, Esc, the overlay or the close button closes it; popovers inside open downwards. |
- **Position:** inline-start — **right in Persian, left in English** (`dir` on `<html>`, Radix `DirectionProvider`, logical utilities `ms-/me-/ps-/pe-/start-/end-/border-s/border-e`; never left/right).
- **Width:** 240; collapses to a **52-px icon rail** (`[` shortcut, toggle button); rail icons have tooltips; actionable counts become a dot.
- **Background** `#F4F4F5`, 1-px line on the inline-end edge. Nav item 32 high, radius 6, icon 16; active = white surface with 1-px line ring and 500 weight.
- **Sections, top to bottom:**
  1. **Company switcher** (`CompanySwitcher`: monogram + company name; menu lists companies with plan, legal entities, company settings) and the collapse toggle.
  2. **Search** field (opens **Global Search** for records and documents, shows `/`; the command palette is `⌘K`, Ask PAX `⌘J`, §15) and **quick create** (`+`, `CreateMenu`).
  3. **Home**, **My tasks** (popover list with checkboxes, due dates), **Approvals** (count in Emerald; popover with approve / review), **Notifications** (unread count; popover with mark-all-read).
  4. **Modules**: pinned modules with open-item counts; the **active module expands to its sections** (contextual navigation); **All modules** opens the launcher.
  5. **Projects** (collapsible, search via project switcher): coloured project dot + name + code. Optional context only.
  6. **Favorites**: saved views and records.
  7. Footer: **Roles & permissions** (company settings) and the **profile menu** (language, theme, density, keyboard shortcuts, sign out).
- **No horizontal bar listing all modules.**

### 5.2 Top bar and page header

- Top bar (44): **breadcrumbs** (`Breadcrumbs`, `aria-current` on the last item) at the start; **project context** chip (project switcher; "No project (company-wide)" by default) and page-level badges at the end.
- **Mobile top bar** (`MobileTopBar`, 48, safe-area aware): menu button (opens the drawer, `aria-expanded`) · company (monogram + name, company switcher) · **search icon** (opens the command palette) · **approvals inbox** with count badge · **avatar** (profile menu). Breadcrumbs and the project chip move into the drawer and the palette; page-level badges move into the page header.
- Page header: title (20/600) + record count, optional subtitle, actions at the inline-end (one primary). Saved views as tabs and the toolbar (Filter · Sort · Group · Display) for list pages. On mobile the header wraps; secondary actions become 40-px icon buttons with labels for assistive technology.

### 5.3 Switchers and launcher

- **Company switcher:** switching company issues a new session (SECURITY_ARCHITECTURE); lists legal entities read-only.
- **Project switcher** (`ProjectSwitcher`, cmdk): search by code or name in both languages, "No project (company-wide)" first; hint text explains that modules work without a project.
- **Module launcher:** full page (§6.2) plus the sidebar's "All modules".

### 5.4 Command palette

`CommandMenu` (cmdk in a Radix dialog), **⌘K / Ctrl K**. Groups: **Recent**, **Navigate** (pages with `G` + key hints), **Modules**, **Projects**, **Create**, **Actions** (theme, language, density, sidebar). Arrow keys + Enter, Esc closes; footer shows key hints. Matching uses both languages and codes. The same component, fed only with records (projects, statements, vouchers, documents), is **Global Search** (`/`); both footers show the three keys `/` · `⌘K` · `⌘J` so search, commands and AI stay distinct (§15.1).

### 5.5 Keyboard

`⌘K` palette · `/` search · `⌘J` Ask PAX · `[` sidebar · `G` then `D/M/P/F/C/S/R` go to dashboard / modules / project / finance / project controls / statement / roles · `?` shortcuts dialog · in tables `J/K` (or arrows) move, `X` select, `Enter` open, `Esc` clear selection.

### 5.6 Independence from projects and head office

Every module page renders without a selected project; records without a project show **"Company-level"**. The project switcher only adds context; the shell never forces a project or a head-office unit (ADR-006, ARCHITECTURE_BLUEPRINT §6). Navigation shows only modules the tenant is entitled to and the user may open; others appear in the launcher as "Not in plan" or "Coming soon".

---

## 6. Page patterns (the seven reference pages)

| Page | Pattern |
|---|---|
| **6.1 Company dashboard** | Greeting + date; **role switch** (Executive / Project manager / Finance) changes the widget set; **module tabs** (Overview, Finance, Project Controls, HSE, Contracts) give module dashboards. Widgets: KPI row (active projects, portfolio progress vs plan, cash position, receivables overdue, pending approvals, HSE incidents MTD), insights with one action each, my pending approvals (Review / Approve), recent activity, quick actions, project performance table (progress bar with plan marker, SPI, CPI, health), cash in/out bars, receivables aging bars, alerts & exceptions, my tasks, critical activities, HSE summary. **Edit mode**: dashed outlines, floating widget toolbar (drag handle with keyboard ↑/↓, size S/M/L = 4/6/12 columns, remove), "Add widget" menu with descriptions, reset; layout persists per role and module. Key information above the fold; no big icons. **Mobile**: KPI tiles 2-up, widgets stacked full width (tablet: small widgets 2-up), module tabs scroll sideways, edit mode adds move-up / move-down buttons (drag and drop is mouse-only). Charts keep their **table view** (§7). |
| **6.2 Module launcher** | Title + "12 modules · 10 in your plan", plan note, **pinned** and **recent** chips, filter tabs (All / In plan / Not in plan / Coming soon) with counts, search; **table** of modules: pin toggle, icon + name + open items, description, subscription badge, scope (project / project or company / company-wide), sections, action (Open · Ask admin · Notify me). Tablet: horizontal scroll with pin + name pinned; mobile: module cards. |
| **6.3 Project workspace** | Record-style header: dot, name, health badge, progress with plan; meta row (code, client, manager, start, finish, location). Sticky tabs: Overview, Schedule, Daily reports, Contracts, Cost, Documents, Team. Overview: metrics tiles, schedule snapshot (compact Gantt, months LTR, today line, critical bars in danger), recent daily reports, documents; side column 320: open approvals, milestones, team. |
| **6.4 Data table** (finance vouchers) | **`DataTable` from `@pax/ui/table`** (generic, typed, on TanStack Table v8; §6.8). Header (module icon, title, count, Export, New). **Saved views** as tabs with counts + "save as view" (dialog) and an unsaved-changes badge; views persist through a pluggable adapter (default localStorage). Toolbar: **filter builder** (field · operator · value rows, chips with remove; operators by column type), sort menu, group menu (status / project / type, collapsible group rows with **group totals per currency**), **Display** popover (group, order, density, totals row, property toggles), density toggle, **column visibility** menu (persisted), search. Table: **sticky header**, **sticky first columns** (selection + number) at the inline-start, **column resizing** (RTL-aware, persisted), sortable headers as buttons with `aria-sort`, inline status badges, avatars, **amounts end-aligned and tabular with currency (IRR/EUR)**, overdue due dates in danger with tooltip, **totals row** (IRR and EUR separately), row selection with a floating **bulk-action bar** (Approve, Export, Assign approver, clear), pagination (rows per page, page x of y; cursor-ready), keyboard J/K/X/Enter/Esc. Row click opens the **side panel** (non-modal); "open as full page" replaces the list. Export menu: CSV (real, escaped, BOM), Excel, PDF (callbacks). Loading (skeleton rows), empty and error (retry) states. Dates Solar Hijri in Persian. **Tablet**: horizontal scroll with the pinned columns (separator line after them). **Mobile**: rows become **cards** (title, code, status, amount, 2–3 key fields, ⋯ actions menu, 44-px selection target), filters / sort / group in a **bottom sheet**, search behind an icon, **bulk-action bar sticky at the bottom** (safe-area aware), totals as the last card, record as a full-screen sheet. Configuration: `apps/ui-preview/src/blocks/finance.tsx`. |
| **6.5 Project Controls dashboard** | Data-date badge, baseline label; EVM tiles (SPI, CPI with last-month comparison, SV, CV, EAC in billions IRR, forecast finish vs baseline); **S-curve** planned / actual / forecast (dashed) with a "today" line; milestones (baseline vs forecast variance, status); critical path table (WBS, dates, **float chip**, % done, slip, owner); **slippage heatmap** (WBS × month, single-hue sequential with printed values, months LTR); **look-ahead** (next two weeks: crew, bar, readiness Ready / Constraint / Blocked). |
| **6.6 Record detail panel** | Same component as a **side sheet over the list** and as a **full page** (segmented switch and expand/collapse button). Header: kind + code, title, status badge, "waiting for you", primary actions **Approve** / **Return** (dialog with comment) / ⋯ (export PDF, print, copy link, history, reject), SoD note. Body: key-fields grid, amounts ledger (work to date, previous, this period, deductions, net; % of contract), line-items summary with totals, **approval timeline**, attachments, comments with composer, audit trail, related records. Sheet uses tabs (Overview, Approval, Comments, Audit, Related); full page uses two columns (content · 340-px aside). **Responsive** (`RecordSheet`): side sheet on tablet and desktop; on **mobile a full-screen sheet with a back button** at the inline-start (Esc and back close it, focus returns to the row or card that opened it, body scroll locked), header actions wrap, the expand-to-page control is hidden, tabs scroll sideways; the full page stacks to one column with a "Back to list" bar. On phones the list opens first (no record pre-opened). |
| **6.7 Roles & permissions** | Two panes: roles list (search; custom roles, then **system templates** with lock icon and member counts) and role detail (badge Template/Custom, id, description, effective-access link, duplicate / save / discard). Tabs: **Permissions** — matrix modules × View · Create · Edit · Approve · Delete · Export, plus Submit · Post · Settings markers, **scope per grant** (Company / Legal entity / Project / Own), sensitive-data asterisk, inactive modules dimmed ("grant kept, no effect"), legend; **Sensitive data** — class toggles (salary, bank accounts, national ID …) with masked preview; **Members** — scope, validity, delegation badge; **Separation of duties** — SOD-01…06 with warnings for the combinations this role holds; **Approval authority** — read-only reference table (limit, scope, effective date; "not defined = no financial approval authority") with a link to Workflow. Templates are read-only. Concepts from PERMISSION_MODEL; no new rules. **Tablet**: two panes (list 224), matrix scrolls sideways with the module column pinned. **Mobile**: roles list first, the role on its own screen with a back button; the matrix becomes a **module accordion** (module, granted count, scope, sensitive mark) with one row per action (label + switch, whole row is the 44-px target, "own records" badge) and the **scope select** (40) per module; extras (Submit · Post · Settings) shown as tags. |
| **6.8 DataTable API** (`@pax/ui/table`) | `DataTable<T>` props: `data`, `columns` (TanStack `ColumnDef` with `meta`: `label`, `kind` text / number / date / enum / status / amount, `align`, `sticky`, `amount { value, currency }`, `exportValue`), `getRowId`, `filterFields` (`FilterField`: id, label, kind, getter, options, date presets), `defaultRule`, `searchText`, `groupOptions` (key, order, render), `views` + `viewLabel` + `adapter` / `storageKey`, `initialSorting`, `initialVisibility`, `columnOrder`, `sortableColumns`, `density` / `onDensityChange`, `enableSelection`, `bulkActions(ctx)`, `renderDetail(row, { close })`, `detailWidth`, `detailModal`, `activeRowId` / `onActiveRowChange`, `rowActions`, `card` (mobile slots), `totals`, `totalsLabelColumn`, `currencyOrder`, `exportColumns`, `exportFileName`, `onExport { xlsx, pdf }`, `pagination` (client, or `mode: 'cursor'` with `hasNextPage` / `onNextPage` … and `onQueryChange` for server filtering and sorting), `loading`, `error` + `onRetry`, `emptyMessage`, `appearance` (framed, grid lines, header tone, views as tabs or menu, toolbar full / compact / minimal / none, footer), `header` slot, `renderView` (alternative views over the filtered rows), `lang` (fa / en / fr) + `labels` (overrides; defaults in `DATA_TABLE_LABELS`) + `format`. Operators by kind (`OPERATORS`): text — contains, does not contain, is, is not, starts with, empty / not empty; number — =, ≠, >, ≥, <, ≤, between, empty; amount — >, ≥, <, ≤, =, between (Persian digits accepted); date — before, after, on, on or before, on or after, between (presets such as "today"); enum / status — is, is not, is any of. Pure logic (`applyFilters`, `matchRule`, `groupRows`, `summarize`, `sortRows`, `compareValues`, `toCsv`, `csvCell`, `createStorageAdapter`, `createMemoryAdapter`) is unit-tested. The table shapes what is shown; it never computes business values. |

---

## 7. Data visualisation

- Form follows the question: trend → line; comparison → bars; distribution by bucket → horizontal bars; single headline → KPI tile; matrix of slippage → heatmap with printed values.
- **Series colours, fixed order, max 3 per chart**: light `#14907F`, `#3B6FD4`, `#C9671C`; dark `#22A690`, `#5B8DEF`, `#D4742A` (validated for colour-blind and normal-vision separation; ≥ 3.86:1 on surface). Never cycled; status colours are not series colours.
- **One y-axis**; thin horizontal gridlines (`--line`); bars ≤ 18 wide with 3-px rounded data end and 2-px gaps; lines 2 px; hover markers 8 px with a surface ring.
- **Legend for ≥ 2 series**; dashed swatch for forecasts. Text in text colours, never series colours.
- **Tooltip on hover** for every mark (crosshair on line charts).
- **Time runs left-to-right in every language** (plots are `dir="ltr"`, labels localised: Persian months and digits).
- **Table view**: every chart can be switched to a table of the same values (`ChartViewToggle` + `ChartTable`, first column pinned), at every width; on phones the table is often the better read.
- Components: `BarChart`, `LineChart`, `HBars`, `Sparkline`, `Legend`, `SERIES`, `ChartTable`, `ChartViewToggle` in `packages/ui/src/charts` (hand-written SVG, no chart library).

---

## 8. RTL / LTR and localisation

- Languages: Persian (fa, RTL), English (en, LTR), French (fr, LTR, Phase 3). `lang` and `dir` on `<html>`; Radix `DirectionProvider` for keyboard and menu behaviour.
- Logical properties only; sheets open from the inline-end; the sidebar sits at the inline-start.
- Codes, e-mails, file names and Latin identifiers inside Persian text are isolated LTR (`Code`, `dir="ltr"`).
- Numbers and dates through `Intl`: fa-IR with **Persian digits and the Solar Hijri calendar** (`1405/09/05`); en-GB "26 Nov 2026"; compact amounts ("۳۱۲٫۴ میلیارد ریال", "312.4bn IRR"); currency always shown.
- All strings in message dictionaries (`fa`, `en`), natural professional Persian with correct ZWNJ and Persian punctuation; tests check identical keys and no stray English in Persian.

---

## 9. Accessibility (WCAG 2.2 AA)

| Requirement | Implementation |
|---|---|
| Text ≥ 4.5:1 | Every text/background pair in `TEXT_PAIRS` tested for light and dark (`packages/ui/test/tokens.test.ts`) |
| Non-text ≥ 3:1 | Focus ring, `line-input` boundaries, Emerald fill, chart marks tested (`NON_TEXT_PAIRS`) |
| Visible focus | Global `:focus-visible` 2-px ring; never removed |
| Keyboard | All actions reachable; Radix menus, dialogs, tabs; ⌘K; list keyboard navigation; widget reorder with arrow keys |
| Not colour alone | Status = glyph + label; charts = legend + tooltip + labels; heatmap prints values; progress shows numbers |
| Names and roles | `aria-label` on icon buttons and rail items, `aria-current`, `aria-sort`, `aria-selected`, `role=status` for toasts |
| Reduced motion | Respected globally |
| Target size | Controls ≥ 24 px (2.5.8); on mobile primary actions, top-bar buttons, card actions, sheet controls and form fields 40 px; switches sit in 44-px rows |
| No hover-only actions | Everything reachable by tap or keyboard: card ⋯ menus, move buttons in dashboard edit mode, tooltips only repeat visible information |
| Drawers and sheets | Focus moves in and is restored on close, Esc closes, modal layers lock body scroll |

---

## 10. Responsive behaviour

Designed and implemented for **mobile, tablet and desktop** (Phase 2). Layout classes come from the `BREAKPOINTS` tokens (`responsive.ts`: `useLayout()`, `layoutForWidth()`, `MEDIA`; Tailwind `md` = 768, `lg` = 1024 set in `styles.css` and tested equal to the tokens). Verified in the reference preview at **360, 390, 768, 1024 and 1440 px**, Persian and English, light and dark: the seven Option A pages have no horizontal page overflow (headless Chrome check); wide tables scroll inside their own region.

| Layout | Shell | Tables (DataTable) | Record | Other pages |
|---|---|---|---|---|
| **Desktop ≥ 1024** | Sidebar expanded or rail (user preference); top bar with breadcrumbs and project chip | All columns; sticky header and pinned first columns; horizontal scroll inside the table when needed | Side sheet from the inline-end (non-modal over lists) or full page | Multi-column grids (`xl` 1280 for side columns) |
| **Tablet 768–1023** | **Icon rail by default**, expandable as an overlay | Horizontal scroll with **pinned first column(s)** and a separator after them; toolbar wraps, density toggle in Display | Side sheet (max `100vw − 48`) | Two-up small widgets; two-pane roles with a 224 list |
| **Mobile < 768** | **Off-canvas drawer** from the inline-start, opened by the menu button; **compact top bar** (menu, company, search → command palette, approvals badge, avatar), safe-area aware | **Rows become cards** (primary field, status, 2–3 key fields, ⋯ actions menu); **filters, sort and group in a bottom sheet**; **bulk actions sticky at the bottom**; compact pagination | **Full-screen sheet with a back button** | KPI tiles 2-up, widgets stacked; charts keep the table view; roles matrix as a module accordion; launcher as module cards; tabs scroll sideways; gutter 16 |

Rules: logical properties only (the drawer and pinned columns follow the reading direction); touch targets ≥ 24 px, primary 40 px; no hover-only interactions; focus management, Esc and back in drawers and sheets; body scroll locked under modal layers; `viewport-fit=cover` with `env(safe-area-inset-*)` on bars at the screen edges (`pb-safe`, `pt-safe`). Approvals and daily reports stay first-class on mobile (inbox in the top bar). Browser/system back integration for sheets belongs to the router (Phase 3).

---

## 11. Do / Don't

| Do | Don't |
|---|---|
| Neutral surfaces, 1-px borders, one Emerald accent | Logo beam colour as a UI colour, rainbow UI, coloured card headers |
| Tables as the hero; side panel for records | Big rounded cards, decorative tiles without operational value |
| Radii 4–8; shadows only on floating layers | Gradients, glows, heavy shadows |
| 30–36-px rows, 13–14-px text, tabular numbers | Excessive whitespace, oversized icons, unlabelled numbers |
| Status = glyph + label | Colour-only status |
| One primary button per region | Several filled buttons competing |
| Modules usable without a project | Forcing a project or head office before work can start |
| Logical properties; LTR time axes | `left/right` in layout; right-to-left charts |

---

## 12. Surfaces

| Surface | Application |
|---|---|
| **Public Website** (Astro, `apps/site`, paused) | Imports `@pax/ui/styles.css` tokens and fonts; marketing type scale (§3.3); real product previews of the Option A screens with synthetic data, 1-px bordered frame, radius 8; header with logo, product mega-menu, language FA/EN/FR, Log in, **Book a demo** (Emerald). |
| **Platform Owner Console** | Same shell (sidebar sections: Tenants, Subscriptions, Plans & modules, Billing, Usage, Support access, Audit, System health, Settings); environment badge (STAGING / PRODUCTION) always visible in the top bar; same tables and record panels. |
| **Company Workspace** | Home = company dashboard (§6.1); My tasks, Approvals and Notifications in the sidebar; launcher; ⌘K. |
| **Module Workspaces** | Sidebar with the active module expanded to its sections; list pages per §6.4; records per §6.6; module dashboards per §6.1. |
| **Project Workspace** | Project header + tabs (§6.3); project switcher in the top bar; project-scoped module pages carry the project context. |

---

## 13. Implementation map

| Path (`packages/ui`) | Content |
|---|---|
| `src/styles.css` | CSS variables (light, dark, density), `@theme inline` mapping, base layer, utilities (`num`, `scroll-thin`, `flip-rtl`), Lucide stroke, keyframes, `@source "."` |
| `src/tokens.ts` | `OWNER_PALETTE`, `LIGHT`, `DARK`, `CSS_VAR`, `CHART`, `TEXT_PAIRS`, `NON_TEXT_PAIRS`, `TYPE`, `WEIGHTS`, `SPACE`, `RADIUS`, `DENSITY`, `SHELL`, `BREAKPOINTS`, `MOTION`, `fontStack` |
| `src/responsive.ts` | `Layout`, `MEDIA`, `layoutForWidth`, `useMediaQuery`, `useLayout` (breakpoints from `BREAKPOINTS`) |
| `src/brand.ts` · `src/Logo.tsx` · `src/contrast.ts` · `src/cn.ts` | Brand config · logo (geometry and colours unchanged) · WCAG contrast · class joiner |
| `src/components/` | `button`, `primitives` (Input, Kbd, Separator, Card, Code, Avatar, Badge, Dot, Progress, Empty), `overlays` (DropdownMenu, Dialog, SheetContent, Popover, Tooltip), `controls` (Tabs, Checkbox, Switch, Select, ScrollArea, Collapsible, Segmented), `sheets` (RecordSheet, SheetDismiss, useSheetPresentation, BottomSheet, Drawer) |
| `src/charts/` | BarChart, LineChart, HBars, Sparkline, Legend, SERIES, ChartTable, ChartViewToggle |
| `src/shell/` | Sidebar (`fluid` in the drawer), SidebarSectionLabel, NavItem, useInward, TopBar, Breadcrumbs, CompanySwitcher, ProjectSwitcher, ProjectDot, CommandMenu, CreateMenu, NotificationsPopover, **AppShell, useShellLayout, MobileTopBar** |
| `src/blocks/` | Panel, PageTitle, KpiTile, ApprovalTimeline |
| `src/table/` (**`@pax/ui/table`**) | `data-table.tsx` (DataTable, AmountCell, StatusCell, column `meta` typing), `filter-builder.tsx` (FilterRules, FilterPopover, FilterChips, rule helpers), `logic.ts` (operators, filters, search, grouping, totals, sorting, CSV), `storage.ts` (SavedView, TablePrefs, `createStorageAdapter`, `createMemoryAdapter`), `labels.ts` (`DATA_TABLE_LABELS` fa / en / fr, `defaultTableFormat`) |
| `test/tokens.test.ts` | Palette, CSS = TS, AA contrast (light + dark), logo colours, scales, brand |
| `test/table.test.ts` | Filter operators per type, grouping totals, CSV escaping, sorting, view / visibility persistence, labels fa / en / fr, breakpoints |
| `src/ai/` (**`@pax/ui/ai`**, concept) | `logic.ts` (risk classes, `requiredLevel`, `FORBIDDEN_ACTIONS` / `forbiddenKind`, `AiAccess`, `availability`, `usageState`, `gateProposal`, context chips `buildContext` / `visibleContext`, conversation state machine `aiReducer`, `streamStep`), `labels.ts` (`AI_LABELS` fa / en / fr), `components.tsx` (AiPanel, AskPaxButton, AiContextButton, SurfacesHelp / SurfacesGuide, ContextChips, SourceList, ActionPreviewCard, AiConfirmDialog, RiskBadge, AiTag, ConceptBadge, AiStateNotice, UsageHint, `useAiStreaming`, `isAskPaxShortcut`) |
| `test/ai.test.ts` | Forbidden-for-AI list, risk-class gating, availability and usage, context chips, conversation and proposal state machine, shortcut, labels |

**Consuming:** `import '@fontsource-variable/inter'; import '@fontsource-variable/vazirmatn';` and in the app stylesheet:

```css
@import "tailwindcss";
@import "@pax/ui/styles.css";
@source "../../../packages/ui/src";   /* path from the app's CSS file */
```

Wrap the app in Radix `DirectionProvider` and `TooltipProvider`; set `lang`, `dir`, `data-theme`, `data-density` on `<html>`. Exports: `@pax/ui` (everything), `@pax/ui/styles.css`, `@pax/ui/tokens`, `/brand`, `/contrast`, `/logo`, `/components`, `/charts`, `/shell`, `/blocks`, `/table`, `/responsive`, `/ai`. Add `viewport-fit=cover` to the viewport meta for safe areas.

---

## 14. Phasing

| Phase (ROADMAP) | Design-system work |
|---|---|
| **2 — Website & Design System** (now) | ✔ Tokens, theme, components, charts, shell pieces in `packages/ui`; ✔ seven reference pages (`apps/ui-preview`, Option A); Mantine gallery removed; ✔ `DataTable` with filter builder, saved views, empty / loading / error states in `@pax/ui/table`; ✔ mobile and tablet layouts (§10). Next: date input (Solar Hijri / Gregorian; the filter builder uses presets plus the native date input until then); website skeleton on the tokens. |
| 3 — Platform Foundation | App shell in the real app (routing, session, company switch), message catalogues incl. French, density/theme in the user profile, Playwright + axe on every page. |
| 4 — Platform Owner Console | Console navigation per §12. |
| 5 — Company & Project Workspaces | Dashboard (role/module, configurable), launcher, project workspace. |
| 6 — Modules | Each module's screens composed only from `packages/ui`, following the mobile and tablet rules of §10. |

A token change is a one-file change inherited by every surface; a new component or a deviation from this document requires an ADR.

---

## 15. PAX Intelligence UI (concept, pending ADR-019 approval)

**Status: concept.** Design only, in `@pax/ui/ai` and Option A of `apps/ui-preview`; no model, no API call, scripted answers on synthetic data, and every surface says *"Concept — not an operational AI"*. Behaviour follows `docs/ai` (AI_ARCHITECTURE §1, §6, §10; AI_PERMISSION_MATRIX §2–3; AI_SECURITY_MODEL §5; AI_TOOL_REGISTRY §12). Nothing here changes business logic, permissions or workflow; the server re-checks everything (AI-4).

### 15.1 Three surfaces, one rule

| | **Global Search** `/` | **Command palette** `⌘K` | **Ask PAX** `⌘J` |
|---|---|---|---|
| Purpose | Find records and documents by text | Go to pages, run app commands | Ask, analyse, draft; act only after confirmation |
| Result | List of records | Navigation or a dialog | Answer with sources, tables, drafts, action proposals |
| Engine / cost | `search`, exact, instant, free | Static list, free | `ai`, probabilistic, paid, seconds |
| Look | Search icon, record groups | Command groups, key hints | Sparkles glyph, inline-end panel, "AI-generated" tag |

**Rule: search finds, commands go, PAX thinks.** Search never calls a model; the palette offers "Ask PAX" as its last action (only with AI access). The rule is shown in the panel's help view and in the top bar's help popover (`SurfacesHelp`), and both list footers show `/` · `⌘K` · `⌘J`.

### 15.2 Entry points

- **Top bar**: `AskPaxButton` (secondary, Sparkles + "Ask PAX" + `⌘J`) and the help popover; on mobile a 40-px Sparkles button between search and the approvals inbox.
- **Keyboard**: `⌘J` / `Ctrl J` toggles the panel (`isAskPaxShortcut`); Esc closes it.
- **Contextual assistant** (`AiContextButton`, ghost, accent text, Sparkles): Finance list "Ask about these invoices"; Project Controls "Explain the critical path delay"; record panel "Summarise this statement". Each opens the panel and asks with the page's context.

### 15.3 AI side panel (`AiPanel`)

| Layout | Presentation |
|---|---|
| Wide desktop ≥ 1280 | Docked at the **inline-end**, 400 wide, in the flow (content narrows); record sheets open **beside** it (`--pax-end-offset`), never under it |
| 768–1279 | Side sheet from the inline-end (non-modal), so the page keeps its width |
| Mobile | Full-screen modal sheet with back button; focus trapped, body scroll locked |

Where the docked panel narrows a page, multi-column page grids follow the **content width** with container queries (`@container`, `@4xl:`), not the viewport (Project Controls dashboard).

Anatomy, top to bottom: header (Sparkles, "PAX Intelligence", Concept badge, History, New conversation, Help, Close) · **concept banner** (warning-soft) · **context chips** (company — locked, switching company starts a new conversation; module, project, record, selection — removable; filled automatically from where the user is) · conversation (`role="log"`) or the empty state with example questions · composer (attach, multi-line input, Enter sends, Shift+Enter new line, Send / Stop) · **usage hint** (bar + "142 of 500 AI requests this month"; warning from 80 %) · disclaimer ("AI can be wrong. Figures come from module services; check the sources.").

Answer blocks (all marked **AI-generated**): text that streams (instant with reduced motion); **tables** (numbers end-aligned, tabular); **source references** (numbered chips: record, document, page, report — open with normal access control); **suggested actions** (follow-up question or link; a suggestion never executes anything); **action preview card**; **refusal**; **draft report card** (sections, size, sources, "Open draft"); **file analysis** (summary points each with a page citation); **untrusted quote** (document text that looks like an instruction is shown quoted in a warning frame: "Instructions inside documents are never followed"); notices.

### 15.4 Risk classes, gating and confirmation

| Class | Badge | UI |
|---|---|---|
| R0 Read-only | neutral | Answer only; no confirmation |
| R1 Draft | info | Preview card → **Review and confirm** → confirmation dialog; "Creates a draft only" |
| R2 Controlled write | warning | As R1 plus the workflow route ("Then requires approval by …") |
| R3 High-risk | danger | Needs step-up and explicit company policy; in this concept (company cap R2) it shows "Not available to AI — open in module" |
| Forbidden | danger + ban glyph | Approve / reject / return, post / reverse, payments, bank details, payroll finalisation, role / permission / authority changes, deletion, restricted bulk export, external messages: **never** offered; refusal card + "Open in module" |

`gateProposal()` decides in this order: availability → forbidden list → AI level (L1 R0, L3 R1, L4 R2/R3) → company risk cap → the user's own module permission → step-up. The preview card shows the risk badge, what will be created (field by field), the user's permission, the AI permission and the route. The **confirmation dialog** repeats the values, says it is recorded in the audit trail with channel "AI", and its primary button names the real action ("Create draft purchase request", "Submit for approval"), never "Yes". The state machine allows *confirm* only after *review*, and re-checks the gate at confirmation.

### 15.5 States

"AI is off for this company", "AI is off for this module" (in the preview: Roles & permissions), "You don't have AI access", "Monthly AI limit reached" (`AiStateNotice`); search and the palette keep working. The preview toolbar switches AI on / company off / no access.

### 15.6 Demo conversations (synthetic)

NL-01 delayed projects (table + sources), NL-02 financial performance (KPI table, warning, sources), NL-04 purchase request (asks for the project instead of guessing → R1 draft preview + confirm → R2 submit with route), NL-05 unpaid invoices (exact query, "open as filter"), NL-08 board report (draft report card + R1 save), NL-10 cash-flow forecast (states it is produced by the Finance service; R1 save draft; no commitment or payment), **refusal** ("Approve statement no. 4" → explains, decision summary, opens the statement), **file analysis with prompt injection** (`Subcontract-C-amendment-2.pdf`, page-cited summary, quoted untrusted footer), and the three contextual assistants.

### 15.7 Accessibility, RTL, motion

Panel focus: composer on open, restored to the trigger on close (Radix on tablet / mobile); Esc closes; buttons ≥ 24 px (40 on mobile). Streaming text lives in a `role="log"` list with `aria-busy`; a polite live region announces each **finished** answer once, not every chunk; Stop is a real button. RTL: the panel docks at the inline-end (left in Persian), route chevrons and links mirror, Latin codes and file names are isolated LTR. Reduced motion: no streaming animation, the answer appears at once.

