# PAX Design System v2 (upgrade of DESIGN.md)

- **Status:** **alternative B chosen (ADR-033, 2026-11-27)**; being implemented in `packages/ui`, the customer app and the console. The implemented base remains [DESIGN.md](../../DESIGN.md) and `packages/ui` (ADR-017: Option A, Emerald). This document records what changes after the owner chooses alternative A or B; until then nothing in the product changes.
- **Executable preview:** `apps/design-review` ([DESIGN_REVIEW](DESIGN_REVIEW.md)).
- **Evidence:** [UX_BENCHMARK_REPORT](UX_BENCHMARK_REPORT.md).

## 1. What stays

Brand (PAX wordmark and monogram, navy `#0F2533` and sky `#5DAEF4` for the logo only), Emerald accent `#168575`, the neutral palette, Tailwind v4 + Radix (shadcn pattern) + Lucide on React/Vite, CSS-variable tokens switched by `data-theme` and `data-density`, logical properties for RTL/LTR, Inter (Latin) and Vazirmatn (Persian) under the SIL Open Font License, WCAG 2.2 AA targets. The public website keeps its approved design.

## 2. The two alternatives

| | **A — Premium Light** (Attio, Ramp, Stripe) | **B — Premium Hybrid** (Linear, Rippling, Stripe, industrial) |
|---|---|---|
| Sidebar | Light `#FBFBFC`, hairline border, active item on emerald tint | Graphite `#15171C`, white text, active item lighter graphite with an emerald marker |
| Workspace | White surfaces on `#FAFAFA` | Same light workspace, so data stays readable |
| Density default | Comfortable (row 36 px, body 14 px) | Compact (row 30 px, body 13 px) |
| Radius | Cards 12 px | Cards 8 px |
| Page | Generous padding (28 px), 22 px titles | Tighter padding (20 px), 19 px titles, more on screen |
| Character | Calm, editorial, readable for occasional users | Strong hierarchy, focused, efficient for power users |

Both share every component, screen and dataset. Dark mode is designed for both (graphite sidebars become near-black, accent brightens to `#22A690`).

## 3. Tokens added in v2

| Token | Purpose |
|---|---|
| `--sb-bg`, `--sb-fg`, `--sb-fg-2`, `--sb-hover`, `--sb-active`, `--sb-active-fg`, `--sb-line`, `--sb-tile` | Navigation surfaces independent of content surfaces (needed for B and for tenant accent) |
| `--top-bg` | Top bar surface |
| `--radius-card`, `--page-pad`, `--h1` | Shape and rhythm per alternative |
| `--row-h`, `--ctl-h`, `--cell-px`, `--fs-body`, `--fs-table` | Density (existing; B defaults to compact) |

## 4. Typography

Inter Variable for English and French, Vazirmatn Variable for Persian (both OFL). Scale: 11 (meta), 12–13 (tables), 13–14 (body), 16 (section), 19–22 (page title), 24–28 (KPI). Tabular numerals (`.num`) for every figure. Mixed direction: codes, tags, amounts and references are isolated (`.ltr`, `unicode-bidi: isolate`); Persian uses Persian digits and the Persian calendar through `Intl` (`fa-IR-u-ca-persian`).

## 5. Colour semantics

Status is never colour alone: success, warning, danger, info and neutral always come with an icon, dot or label. Charts use the fixed series `--chart-1..3`; critical paths and negative values use `--danger`; baselines use `--fg-3`; the data date uses `--info`. Health: on track (green dot), at risk (amber), late (red), always with text.

## 6. Layout

12-column fluid grid inside a centred container (max 1480 px) for dashboards and records; **full-width templates** (no container) for data-intensive workspaces: schedule, data grid, HAZOP worksheet, approvals. Breakpoints: mobile < 768 (drawer navigation and bottom bar), tablet 768–1279 (icon rail optional), desktop ≥ 1280.

## 7. Motion

150–200 ms ease-out for panels and menus; no motion for data changes larger than a highlight; `prefers-reduced-motion` turns all transitions to 1 ms.

## 8. Data visualisation

KPI with trend sparkline and a good/bad delta (meaning, not sign); S-curves (planned dashed, actual solid, earned accent); Gantt (accent bars, red critical, grey baseline, dashed info data date); 5×5 risk matrix with an explicit legend; bar charts for breakdowns; every chart has a table alternative (`ChartTable`) and an aria label.

## 9. Information density

Three levels by template: **Executive** (dashboards: comfortable, large figures), **Operational** (lists and records: comfortable or compact by user choice), **Specialist** (schedule, HAZOP, grids: compact by default, keyboard-first). The user's density choice overrides the company default.

## 10. Component inventory (v2 targets)

Enterprise Data Grid (virtualised, frozen columns, resize, reorder, visibility, sort, filter builder, group with subtotals, inline edit, keyboard, copy/paste, bulk bar, saved views, export), Tree View, Master-Detail, Record Panel (side peek, stepping, full page), Form sections with required/read-only markers and an error summary, Tabs, Split panels with resizers, Search and filter chips, Saved views, Status pills, Approval stepper and actions, Workflow visualisation, Activity timeline / chatter with field history, File attachments with drop zone, Charts, Date and period pickers (Persian and Gregorian), Import wizard with mapping and preview, Export and print, Empty / error / loading states, Toasts, Context menus, Keyboard shortcut sheet, Command palette, Ask PAX panel. Their reference implementations live in the preview; after the choice they move into `packages/ui`.

## لایه‌ی بیانی (ADR-051، تصمیم ۵)

مالک طراحی را «دمده» دانست و طراحی مدرن‌تر و جسورتر با «روح» خواست، به‌عنوان تمایز PAX.

**حوزه:** پرونده‌هایی که چرخه‌ی کار دارند. اول حادثه؛ بعد NCR، ممیزی، سند حسابداری و درس‌آموخته. این پرونده‌ها با سه بلوک از `@pax/ui` (`blocks/case.tsx`) باز می‌شوند.

**سه بلوک:**

- **`CaseHero`:**
  - شماره‌ی پرونده در برچسب تیره و عنوان درشت (۲۸ پیکسل، پررنگ).
  - نوار رنگی بالای کادر، از رنگ اصلی به رنگ وضعیت.
  - هاله‌ی ملایم رنگ وضعیت در گوشه.
  - نوار واقعیت‌های کلیدی (`HeroFact`). واقعیتی که هنوز ارزیابی نشده، «در انتظار ارزیابی» نشان داده می‌شود، نه یک عدد.
- **`StageRail`:**
  - دایره‌های شماره‌دار ۴۰ پیکسلی، با خط پیشرفت.
  - مرحله‌ی انجام‌شده: پر و تیک‌دار. مرحله‌ی فعلی: «نفس می‌کشد» (`pax-halo`، هر ۲ ثانیه؛ با کاهش حرکت خاموش است). مرحله‌ی کنارگذاشته: خط‌چین.
- **`NextActionCard`:**
  - کادر دولبه به رنگ وضعیت: آماده با رنگ اصلی، مسدود با رنگ هشدار. سایه‌ی رنگی دارد.
  - فهرست شرط‌ها، که هر کدام به جای انجامشان می‌برند.
  - دکمه‌ی بزرگ `size="xl"` (۴۸ پیکسل).
  - ستون کناری `AsideStat`: مسئول، مهلت و زمان گذشته.

**قاعده‌ها:**

- رنگ هرگز تنها حرف نمی‌زند: هر وضعیت نماد و واژه دارد.
- جهت‌ها منطقی‌اند: راست‌به‌چپ بی‌تغییر کار می‌کند.
- شکل‌ها از متغیرهای رنگ ساخته شده‌اند، پس حالت تیره هم درست است.
- صفحه‌های فهرستی و جدول‌ها همان سبک آرام و فشرده را نگه می‌دارند. لایه‌ی بیانی برای «یک پرونده و کار بعدی آن» است.

**به‌کار رفته (۱۴۰۵/۰۹/۰۸):** حادثه (کامل، با برگه‌ی کار هر مرحله‌ی رویه)، عدم انطباق (کامل)، ممیزی کیفیت و درس‌آموخته (سرصفحه و مسیر). **مانده:** سند حسابداری، چک‌لیست، برگه‌ی اقدام و صفحه‌های مالی.

**یک‌دست در همه‌ی برنامه (۱۴۰۵/۰۹/۰۸؛ DEF-014):** لایه‌ی بیانی از سرصفحه‌ی پرونده‌ها به خود اجزای مشترک برده شد تا هر صفحه همان زبان را داشته باشد:

- **پنل:** گوشه‌ی ۱۶ پیکسل، سایه‌ی نرم، سرپنل ۴۸ پیکسل با نماد در مربع رنگی و عنوان پررنگ.
- **زبانه‌ها:** قرصی ۳۲ پیکسل، زبانه‌ی فعال با سایه و حاشیه.
- **دکمه، ورودی و فهرست کشویی:** گوشه‌ی ۱۰ پیکسل؛ دکمه‌ی اصلی با سایه‌ی رنگی؛ ورودی با حلقه‌ی رنگ اصلی هنگام تمرکز.
- **برچسب وضعیت:** قرصی با نقطه.
- **پنجره:** گوشه‌ی ۲۰ پیکسل، عنوان ۲۰ پیکسل.
- **کاشی شاخص:** عدد ۲۴ پیکسل، نوار رنگی بالا.
- **سرصفحه‌ی صفحه‌های فهرستی:** `PageHero`، با همان نوار و هاله‌ی سرصفحه‌ی پرونده.
- **صفحه‌ی خالی:** `EmptyState`، با نماد، متن و کار پیشنهادی.

**بازبینی:** `tests/e2e-local/visual-tour.spec.ts` از هر صفحه‌ی اصلی و هر زبانه‌ی حادثه به فارسی تصویر می‌گیرد (`test-results/visual`).
