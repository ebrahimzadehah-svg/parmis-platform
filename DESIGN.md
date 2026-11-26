# PAX Design System — DESIGN.md

**PAX** · Unified Enterprise Management Platform · *From Strategy to Execution.*

> **خلاصه‌ی فارسی:** این سند نظام طراحی نهایی PAX است: **گزینه‌ی A (الهام از Attio) با رنگ تأکید زمردی** (ADR-017). رابط روشن و جدول‌محور است؛ منوی کناری به نوار آیکون جمع می‌شود و در فارسی سمت راست است؛ پالت مالک (زمینه `#FAFAFA`، سطح سفید، منو `#F4F4F5`، خط `#E4E4E7`، متن `#18181B`) با زمردی `#168575`؛ لوگو بدون تغییر (خط سرمه‌ای و تیر آبی `#5DAEF4`، که رنگ رابط نیست). قلم‌ها Inter و Vazirmatn، شبکه‌ی ۴ پیکسلی، گوشه‌ی ۴ تا ۸ پیکسل، خط ۱ پیکسلی، سایه فقط برای لایه‌های شناور، حالت روشن و تیره، دو تراکم، Lucide برای آیکون و WCAG 2.2 AA با تست خودکار. پیاده‌سازی در `packages/ui` (Tailwind CSS v4 + Radix UI با الگوی shadcn/ui) است و نمونه‌ی زنده‌ی هفت صفحه در `apps/ui-preview`. هیچ منطق کسب‌وکار، محاسبه، گردش کار، مجوز یا امنیتی با این سند تغییر نمی‌کند.

| | |
|---|---|
| **Status** | Final design system. **ADR-015**: brand base (name, logo, owner palette, fonts). **ADR-016**: *superseded for the UI accent* (the logo beam keeps Sky `#5DAEF4`). **ADR-017**: application UI = **Option A (Attio-inspired) with the Emerald accent**; technology Tailwind CSS v4 + Radix UI (shadcn/ui pattern) + Lucide + TanStack Table; Mantine retired. Living document: change by ADR. |
| **Applies to** | Public Website · Platform Owner Console · Company Workspace · Module Workspaces · Project Workspace |
| **Implementation** | `packages/ui` (`@pax/ui`): `styles.css` (tokens + Tailwind theme), `tokens.ts`, `brand.ts`, `Logo.tsx`, `contrast.ts`, `components/`, `charts/`, `shell/`, `blocks/`. Live reference: `apps/ui-preview` (`npm run dev --workspace @pax/ui-preview` → http://127.0.0.1:5185, Option A). Tests: `packages/ui/test`. |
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
| Colours (`LOGO_COLORS`) | Light: outline **Navy `#0F2533`**, beam **Sky `#5DAEF4`**. Dark: outline white, beam Sky. Single colour: `#18181B` or white. **Logo colours are not the UI accent** (Emerald) and Sky is never used elsewhere in the interface (tested: no `#5DAEF4` in `styles.css`). |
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

Dark mode follows the user's choice (profile menu); the default is light. The logo switches to its dark version (white outline, Sky beam).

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
| Sidebar | 240 expanded · **52 icon rail** |
| Top bar | 44 |
| Page gutter | 24 (`px-6`) |
| Panel header / body padding | 40 high / 12 |
| Gap between panels | 16 (`gap-4`); dashboard grid 12 columns, gap 12 |
| Side panel (sheet) | 560–640 wide, from the inline-end |
| Dialog | max 560 (forms 720), top 12vh |

### 3.5 Radius

`xs 3` (checkbox, Kbd) · `sm 4` (badges, small buttons, chips) · **`md 6` (buttons, inputs, menus items, nav items)** · `lg 8` (cards, panels, menus, popovers, dialogs). Nothing larger; avatars and pills are round.

### 3.6 Borders and elevation

Surfaces are separated by **1-px `--line` borders** and background steps (`bg` → `surface`), never by shadows. `--shadow-float` exists only on floating layers: dropdown menus, popovers, tooltips, dialogs, sheets, the bulk-action bar and edit-mode widget toolbars. Focus: `:focus-visible` 2-px outline in `--focus`, 1-px offset.

### 3.7 Motion

Functional only. Floating layers enter with `pax-in` (140 ms, opacity + 2-px rise); sheets slide 16 px from the inline-end (180 ms, `cubic-bezier(.2,.8,.2,1)`); sidebar width 150 ms; hover colour transitions. `prefers-reduced-motion: reduce` → effectively instant. No looping, parallax or decorative entrances.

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
| **Button** | Variants: `primary` (Emerald fill, white text, hover `#127A6C`; one per region), `secondary` (surface + 1-px line, hover surface-2; default), `ghost` (text `fg-2`, hover surface-2), `subtle` (surface-2 fill), `danger` (outlined, red text; destructive confirmation), `link` (`accent-text`). Sizes `xs` 24, `sm` 28, `md` = control height (32/28), `icon` / `icon-sm` / `icon-xs`. Icons 14–16 at inline-start. `asChild` via Radix Slot. |
| **Input** | Height = control height, radius 6, **border `line-input`**, focus border + 2-px ring; optional leading icon (search). Label above (never placeholder-as-label). |
| **Select** (Radix) | Trigger `md` or `sm` (24); popper content radius 8, items 28 with check indicator. |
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
| **Sheet** | Radix Dialog from the **inline-end**, 480–640 wide; **non-modal** for record previews over lists (list stays usable), modal when the task requires focus. Esc closes. |
| **Popover / Tooltip** | Popover radius 8; Tooltip dark (`#18181B`), 12 px, optional shortcut, never the only place for essential information. Sides are physical in Radix: use `useInward()` for sidebar tooltips. |
| **ScrollArea, Collapsible, Separator** | Radix primitives with token styling. |
| **Approval timeline** (`ApprovalTimeline`) | Vertical steps: state glyph (done ✓ success, current clock info, upcoming dot), step title, actor, decision badge, time, comment bubble. Read-only view of the workflow engine. |
| **Empty** | One sentence in `fg-2`; no illustrations. |
| **Toast** | Bottom-centre, dark, icon + message, ~2.6 s; used for confirmations of simulated actions in the preview. |

---

## 5. Application shell (Option A)

Implemented in `packages/ui/src/shell` and composed in `apps/ui-preview/src/options/a/option-a.tsx`.

### 5.1 Sidebar

- **Position:** inline-start — **right in Persian, left in English** (`dir` on `<html>`, Radix `DirectionProvider`, logical utilities `ms-/me-/ps-/pe-/start-/end-/border-s/border-e`; never left/right).
- **Width:** 240; collapses to a **52-px icon rail** (`[` shortcut, toggle button); rail icons have tooltips; actionable counts become a dot.
- **Background** `#F4F4F5`, 1-px line on the inline-end edge. Nav item 32 high, radius 6, icon 16; active = white surface with 1-px line ring and 500 weight.
- **Sections, top to bottom:**
  1. **Company switcher** (`CompanySwitcher`: monogram + company name; menu lists companies with plan, legal entities, company settings) and the collapse toggle.
  2. **Search** field (opens the command palette, shows `⌘K`) and **quick create** (`+`, `CreateMenu`).
  3. **Home**, **My tasks** (popover list with checkboxes, due dates), **Approvals** (count in Emerald; popover with approve / review), **Notifications** (unread count; popover with mark-all-read).
  4. **Modules**: pinned modules with open-item counts; the **active module expands to its sections** (contextual navigation); **All modules** opens the launcher.
  5. **Projects** (collapsible, search via project switcher): coloured project dot + name + code. Optional context only.
  6. **Favorites**: saved views and records.
  7. Footer: **Roles & permissions** (company settings) and the **profile menu** (language, theme, density, keyboard shortcuts, sign out).
- **No horizontal bar listing all modules.**

### 5.2 Top bar and page header

- Top bar (44): **breadcrumbs** (`Breadcrumbs`, `aria-current` on the last item) at the start; **project context** chip (project switcher; "No project (company-wide)" by default) and page-level badges at the end.
- Page header: title (20/600) + record count, optional subtitle, actions at the inline-end (one primary). Saved views as tabs and the toolbar (Filter · Sort · Group · Display) for list pages.

### 5.3 Switchers and launcher

- **Company switcher:** switching company issues a new session (SECURITY_ARCHITECTURE); lists legal entities read-only.
- **Project switcher** (`ProjectSwitcher`, cmdk): search by code or name in both languages, "No project (company-wide)" first; hint text explains that modules work without a project.
- **Module launcher:** full page (§6.2) plus the sidebar's "All modules".

### 5.4 Command palette

`CommandMenu` (cmdk in a Radix dialog), **⌘K / Ctrl K** or `/`. Groups: **Recent**, **Navigate** (pages with `G` + key hints), **Modules**, **Projects**, **Create**, **Actions** (theme, language, density, sidebar). Arrow keys + Enter, Esc closes; footer shows key hints. Matching uses both languages and codes.

### 5.5 Keyboard

`⌘K` palette · `/` search · `[` sidebar · `G` then `D/M/P/F/C/S/R` go to dashboard / modules / project / finance / project controls / statement / roles · `?` shortcuts dialog · in tables `J/K` (or arrows) move, `X` select, `Enter` open, `Esc` clear selection.

### 5.6 Independence from projects and head office

Every module page renders without a selected project; records without a project show **"Company-level"**. The project switcher only adds context; the shell never forces a project or a head-office unit (ADR-006, ARCHITECTURE_BLUEPRINT §6). Navigation shows only modules the tenant is entitled to and the user may open; others appear in the launcher as "Not in plan" or "Coming soon".

---

## 6. Page patterns (the seven reference pages)

| Page | Pattern |
|---|---|
| **6.1 Company dashboard** | Greeting + date; **role switch** (Executive / Project manager / Finance) changes the widget set; **module tabs** (Overview, Finance, Project Controls, HSE, Contracts) give module dashboards. Widgets: KPI row (active projects, portfolio progress vs plan, cash position, receivables overdue, pending approvals, HSE incidents MTD), insights with one action each, my pending approvals (Review / Approve), recent activity, quick actions, project performance table (progress bar with plan marker, SPI, CPI, health), cash in/out bars, receivables aging bars, alerts & exceptions, my tasks, critical activities, HSE summary. **Edit mode**: dashed outlines, floating widget toolbar (drag handle with keyboard ↑/↓, size S/M/L = 4/6/12 columns, remove), "Add widget" menu with descriptions, reset; layout persists per role and module. Key information above the fold; no big icons. |
| **6.2 Module launcher** | Title + "12 modules · 10 in your plan", plan note, **pinned** and **recent** chips, filter tabs (All / In plan / Not in plan / Coming soon) with counts, search; **table** of modules: pin toggle, icon + name + open items, description, subscription badge, scope (project / project or company / company-wide), sections, action (Open · Ask admin · Notify me). |
| **6.3 Project workspace** | Record-style header: dot, name, health badge, progress with plan; meta row (code, client, manager, start, finish, location). Sticky tabs: Overview, Schedule, Daily reports, Contracts, Cost, Documents, Team. Overview: metrics tiles, schedule snapshot (compact Gantt, months LTR, today line, critical bars in danger), recent daily reports, documents; side column 320: open approvals, milestones, team. |
| **6.4 Data table** (finance vouchers) | Header (module icon, title, count, Export, New). **Saved views** as tabs with counts + "save as view" (dialog) and an unsaved-changes badge. Toolbar: **filter builder** (field · operator · value rows; chips with remove; add/clear), sort menu, group menu (status / project / type, collapsible group rows with **group totals**), **Display** popover (group, order, density, totals row, property toggles), density toggle, **column visibility** menu, search. Table: TanStack Table, **sticky header**, **sticky first columns** (selection + number), **column resizing** (RTL-aware), sortable headers with `aria-sort`, inline status badges, avatars, **amounts end-aligned and tabular with currency (IRR/EUR)**, overdue due dates in danger with tooltip, **totals row** (IRR and EUR separately), row selection with a floating **bulk-action bar** (Approve, Export, Assign approver, clear), pagination (rows per page, page x of y), keyboard J/K/X/Enter. Row click opens the **side panel** (non-modal); "open as full page" replaces the list. Export menu: CSV (real), Excel, PDF. Dates Solar Hijri in Persian. Reference implementation: `apps/ui-preview/src/blocks/finance.tsx`. |
| **6.5 Project Controls dashboard** | Data-date badge, baseline label; EVM tiles (SPI, CPI with last-month comparison, SV, CV, EAC in billions IRR, forecast finish vs baseline); **S-curve** planned / actual / forecast (dashed) with a "today" line; milestones (baseline vs forecast variance, status); critical path table (WBS, dates, **float chip**, % done, slip, owner); **slippage heatmap** (WBS × month, single-hue sequential with printed values, months LTR); **look-ahead** (next two weeks: crew, bar, readiness Ready / Constraint / Blocked). |
| **6.6 Record detail panel** | Same component as a **side sheet over the list** and as a **full page** (segmented switch and expand/collapse button). Header: kind + code, title, status badge, "waiting for you", primary actions **Approve** / **Return** (dialog with comment) / ⋯ (export PDF, print, copy link, history, reject), SoD note. Body: key-fields grid, amounts ledger (work to date, previous, this period, deductions, net; % of contract), line-items summary with totals, **approval timeline**, attachments, comments with composer, audit trail, related records. Sheet uses tabs (Overview, Approval, Comments, Audit, Related); full page uses two columns (content · 340-px aside). |
| **6.7 Roles & permissions** | Two panes: roles list (search; custom roles, then **system templates** with lock icon and member counts) and role detail (badge Template/Custom, id, description, effective-access link, duplicate / save / discard). Tabs: **Permissions** — matrix modules × View · Create · Edit · Approve · Delete · Export, plus Submit · Post · Settings markers, **scope per grant** (Company / Legal entity / Project / Own), sensitive-data asterisk, inactive modules dimmed ("grant kept, no effect"), legend; **Sensitive data** — class toggles (salary, bank accounts, national ID …) with masked preview; **Members** — scope, validity, delegation badge; **Separation of duties** — SOD-01…06 with warnings for the combinations this role holds; **Approval authority** — read-only reference table (limit, scope, effective date; "not defined = no financial approval authority") with a link to Workflow. Templates are read-only. Concepts from PERMISSION_MODEL; no new rules. |

---

## 7. Data visualisation

- Form follows the question: trend → line; comparison → bars; distribution by bucket → horizontal bars; single headline → KPI tile; matrix of slippage → heatmap with printed values.
- **Series colours, fixed order, max 3 per chart**: light `#14907F`, `#3B6FD4`, `#C9671C`; dark `#22A690`, `#5B8DEF`, `#D4742A` (validated for colour-blind and normal-vision separation; ≥ 3.86:1 on surface). Never cycled; status colours are not series colours.
- **One y-axis**; thin horizontal gridlines (`--line`); bars ≤ 18 wide with 3-px rounded data end and 2-px gaps; lines 2 px; hover markers 8 px with a surface ring.
- **Legend for ≥ 2 series**; dashed swatch for forecasts. Text in text colours, never series colours.
- **Tooltip on hover** for every mark (crosshair on line charts).
- **Time runs left-to-right in every language** (plots are `dir="ltr"`, labels localised: Persian months and digits).
- Components: `BarChart`, `LineChart`, `HBars`, `Sparkline`, `Legend`, `SERIES` in `packages/ui/src/charts` (hand-written SVG, no chart library).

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
| Target size | Controls ≥ 24 px (2.5.8) |

---

## 10. Responsive behaviour

Designed and verified for **desktop widths ≥ 1280 px** (and usable from 1024 with the rail collapsed). **Mobile and tablet layouts are not yet designed.** Intended rules for when they are:

| Width | Shell | Tables |
|---|---|---|
| ≥ 1280 | Sidebar expanded | All columns; horizontal scroll with sticky first columns if needed |
| 1024–1279 | Sidebar as icon rail by default | Lower-priority columns hidden (user can show) |
| 768–1023 | Sidebar becomes an overlay drawer from the inline-start | Column priority + pinned first column |
| < 768 | Single column; top bar with menu, search, approvals | Rows become cards (primary field, status, 2–3 key fields, actions menu); approvals and daily reports first-class on mobile |

---

## 11. Do / Don't

| Do | Don't |
|---|---|
| Neutral surfaces, 1-px borders, one Emerald accent | Sky/logo blue as UI colour, rainbow UI, coloured card headers |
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
| `src/brand.ts` · `src/Logo.tsx` · `src/contrast.ts` · `src/cn.ts` | Brand config · logo (geometry and colours unchanged) · WCAG contrast · class joiner |
| `src/components/` | `button`, `primitives` (Input, Kbd, Separator, Card, Code, Avatar, Badge, Dot, Progress, Empty), `overlays` (DropdownMenu, Dialog, SheetContent, Popover, Tooltip), `controls` (Tabs, Checkbox, Switch, Select, ScrollArea, Collapsible, Segmented) |
| `src/charts/` | BarChart, LineChart, HBars, Sparkline, Legend, SERIES |
| `src/shell/` | Sidebar, SidebarSectionLabel, NavItem, useInward, TopBar, Breadcrumbs, CompanySwitcher, ProjectSwitcher, ProjectDot, CommandMenu, CreateMenu, NotificationsPopover |
| `src/blocks/` | Panel, PageTitle, KpiTile, ApprovalTimeline |
| `test/tokens.test.ts` | Palette, CSS = TS, AA contrast (light + dark), logo colours, scales, brand |

**Consuming:** `import '@fontsource-variable/inter'; import '@fontsource-variable/vazirmatn';` and in the app stylesheet:

```css
@import "tailwindcss";
@import "@pax/ui/styles.css";
@source "../../../packages/ui/src";   /* path from the app's CSS file */
```

Wrap the app in Radix `DirectionProvider` and `TooltipProvider`; set `lang`, `dir`, `data-theme`, `data-density` on `<html>`. Exports: `@pax/ui` (everything), `@pax/ui/styles.css`, `@pax/ui/tokens`, `/brand`, `/contrast`, `/logo`, `/components`, `/charts`, `/shell`, `/blocks`.

---

## 14. Phasing

| Phase (ROADMAP) | Design-system work |
|---|---|
| **2 — Website & Design System** (now) | ✔ Tokens, theme, components, charts, shell pieces in `packages/ui`; ✔ seven reference pages (`apps/ui-preview`, Option A); Mantine gallery removed. Next: extract the data table and filter builder (`apps/ui-preview/src/blocks/finance.tsx`) into `packages/ui` as `DataTable`; empty / loading / error states; date input (Solar Hijri / Gregorian); website skeleton on the tokens. |
| 3 — Platform Foundation | App shell in the real app (routing, session, company switch), message catalogues incl. French, density/theme in the user profile, Playwright + axe on every page. |
| 4 — Platform Owner Console | Console navigation per §12. |
| 5 — Company & Project Workspaces | Dashboard (role/module, configurable), launcher, project workspace. |
| 6 — Modules | Each module's screens composed only from `packages/ui`. Mobile layouts designed per §10. |

A token change is a one-file change inherited by every surface; a new component or a deviation from this document requires an ADR.
