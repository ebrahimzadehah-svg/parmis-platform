# نظام طراحی وب‌سایت PAX

- **مبنا:** ADR-018 (طرح A با اکوسیستم تیره‌ی طرح B)؛ [DESIGN.md](../../DESIGN.md) (نظام طراحی برنامه، ADR-017)؛ [DESIGN_CONCEPTS.md](DESIGN_CONCEPTS.md)
- **پیاده‌سازی:** `apps/site/src/styles/global.css` (توکن‌ها و کلاس‌های `c-*`)، `apps/site/src/components/`؛ فهرست کامپوننت‌ها در [COMPONENT_LIBRARY.md](COMPONENT_LIBRARY.md)

## ۱. رابطه با نظام طراحی برنامه

وب‌سایت همان `@pax/ui/styles.css` را Import می‌کند (توکن‌ها، Tailwind v4، `dark:` variant، کامپوننت‌های Radix/shadcn برای پیش‌نمایش محصول). فقط چند مقدار در `:root:root` (اولویت بالاتر از `:root` بسته) برای وب‌سایت بازنویسی می‌شود؛ برنامه تغییری نمی‌کند. هر تغییر توکن مشترک (`packages/ui/src/styles.css`) هر دو را عوض می‌کند و نیاز به ADR دارد.

| لایه | منبع | مثال |
|---|---|---|
| توکن‌های پایه (وضعیت، شعاع، Typography برنامه، `num`, `flip-rtl`) | `@pax/ui` | `--success`, `.num`, `rounded-lg` |
| بازنویسی وب‌سایت (روشن) | `global.css` → `:root:root` | `--bg: #F8FAFC`, `--accent: #0F766E` |
| بازنویسی وب‌سایت (تیره: نوار اکوسیستم و CTA) | `global.css` → `[data-theme="dark"]` | `--bg: #090D13`, `--accent: #14B8A6` |
| کلاس‌های وب‌سایت | `global.css` → `@layer components` | `.c-btn`, `.c-display`, `.eco-node`, `.flow-link` |

## ۲. رنگ و Contrast (WCAG 2.2 AA)

| نقش | مقدار | Contrast |
|---|---|---|
| زمینه / سطح (روشن) | Cloud `#F8FAFC` / سفید | — |
| متن اصلی / ثانویه (روشن) | `#0B1320` / `#475569` | ۱۸٫۶ / ۷٫۵۸ روی سفید |
| Accent روشن (دکمه، لینک) | Teal-700 `#0F766E`؛ Hover `#115E59` | متن ۵٫۴۷ روی سفید؛ سفید روی آن ۵٫۴۷ / ۷٫۵۸ |
| خطوط | `#E2E8F0` (تزئینی)، `#CBD5E1`، مرز ورودی `#8792A2` | ورودی ۳٫۱۵ (Non-text ≥ ۳) |
| تیره: زمینه / سطح | Midnight `#090D13` / Graphite `#131B26` | — |
| تیره: متن / ثانویه | Cloud / Steel `#94A3B8` | ۱۸٫۶ / ۷٫۵۹ روی Midnight، ۶٫۷۶ روی Graphite |
| تیره: Accent | Teal `#14B8A6` (Fill، Midnight روی آن ۷٫۸۲)، لینک `#2DD4BF` (۱۰٫۴۶) | — |
| نوار CTA | Navy لوگو `#0F2533`، سطح `#14304A` | Cloud ۱۵٫۰۶، Steel ۶٫۱۵ / ۵٫۲۸ |

قاعده: **Teal `#14B8A6` روی سفید ۲٫۴۹ است ← هرگز متن روی زمینه‌ی روشن.** Sky لوگو (`#5DAEF4`) فقط در لوگو. Emerald برنامه (`#168575`) و Teal-700 سایت هم‌خانواده‌اند (ADR-018 بند ۴، موقت).

## ۳. Typography

| نقش | اندازه | وزن / Tracking | کلاس |
|---|---|---|---|
| Display (H1 صفحه‌ی اصلی) | clamp(40→74px) | 600، −0.034em (فارسی ۷۰۰، بدون Tracking، Line-height ۱٫۳۵) | `.c-display` |
| H1 صفحه‌های داخلی | clamp(36→60px) | همان | `.c-display` + اندازه در `PageHero` |
| H2 | clamp(30→48px) | 600، −0.026em | `.c-h2` |
| H3 | 18px | 600 | `.c-h3` |
| Lead | 17→20px | 400، رنگ ثانویه | `.c-lead` |
| بدنه | **16px** (متن کارت ۱۵px)، Line-height ۱٫۵۵ (فارسی ۱٫۷۵) | 400 | — |
| Kicker | 13px با نقطه‌ی Teal | 500 | `.c-kicker` |
| Mono (نام رویدادها) | 11–12px `ui-monospace` | — | `.c-mono`, `.flow-event` |

فونت‌ها Self-hosted (fontsource، OFL): **Inter Variable با محور Optical size** (`opsz.css`؛ در اندازه‌ی بزرگ برش Display) و **Vazirmatn Variable**. Preload: Inter latin در همه‌ی صفحه‌ها، Vazirmatn arabic فقط در `/fa/`. نام «فارسی» در صفحه‌های غیرفارسی با فونت سیستم (`.c-lang`) تا Vazirmatn فقط برای یک واژه بارگذاری نشود.

## ۴. فاصله، Grid و Breakpoint

- ظرف محتوا `.c-wrap`: حداکثر ۱۲۴۰px، Padding ۲۰px (≥۶۴۰: ۳۲px)؛ `.c-wrap--wide` برای پیش‌نمایش‌ها تا ۱۳۶۰px از ۱۶۰۰px به بالا.
- ریتم عمودی بخش‌ها: `py-16 sm:py-20` (داخلی) و `py-20 sm:py-28` (صفحه‌ی اصلی). تناوب پس‌زمینه‌ی Cloud / سفید با Hairline بالا و پایین.
- Breakpointها (Tailwind): `sm 640`، `md 768`، `lg 1024` (منوی کامل از اینجا)، `xl 1280`؛ حلقه‌ی اکوسیستم از ۹۰۰px. بررسی‌شده از ۳۶۰ تا ۱۹۲۰px.

## ۵. شعاع، خط و سایه

- شعاع: دکمه ۸ (`c-btn--sm` ۷)، کارت و پنل ۱۲–۱۶ (`rounded-xl` / `rounded-2xl`)، Chip و وضعیت گرد یا ۴. هیچ شعاع بزرگ‌تر.
- جداسازی با **Hairline ۱px** و گروه کارت‌ها با `gap-px bg-line` (یک قاب، خطوط داخلی)؛ نه کارت‌های سایه‌دار تکراری.
- سایه فقط روی قاب پیش‌نمایش (`.c-frame`)، Mega menu و منوهای کشویی.

## ۶. اجزای اصلی

| جزء | قاعده |
|---|---|
| دکمه `.c-btn` | ارتفاع ۴۴ (کوچک ۳۶)؛ `--primary` (Teal-700، یکی در هر ناحیه)، `--secondary` (سفید با حلقه‌ی خط)، `--ghost` |
| لینک `.c-link` | Teal-700، زیرخط در Hover |
| وضعیت `.c-status[data-s]` | نقطه + برچسب؛ پنج وضعیت با رنگ‌های وضعیت `@pax/ui` (never colour alone) |
| Chip `.c-chip` | ۲۸px، حلقه‌ی خط |
| فرم | `.c-field` + `.c-input` (۴۰px، مرز `line-input`)؛ `fieldset disabled` با یادداشت صادقانه |
| Header `.c-header` | چسبان، ۶۴px، شیشه‌ای (`backdrop-filter`)، Mega menu `.c-mega` تمام‌عرض |
| پیش‌نمایش `.c-frame` | قاب ۱۲px با سایه‌ی نرم، برچسب «Concept preview» روی لبه‌ی بالا، Caption زیر آن؛ محتوا `inert` |
| اکوسیستم `.eco*` | گره ۱۱۲px روی حلقه با شعاع ۳۸٪، هسته ۲۹٪، خطوط SVG با `non-scaling-stroke`؛ زیر ۹۰۰px Grid |
| جریان `.flow*` | گام‌ها با رابط ۲px و پالس Teal؛ عمودی در موبایل، افقی از ۹۰۰px |

## ۷. حرکت

CSS + SVG، بدون کتابخانه؛ یک IntersectionObserver کوچک (`scripts/client.ts`) جریان‌ها را فقط در دید پخش می‌کند. Mega menu ۱۶۰ms، Transition رنگ ۱۵۰–۱۸۰ms، Dash متحرک روی ارتباط‌های رویدادی هنگام Highlight. `prefers-reduced-motion: reduce` ← همه‌ی انیمیشن‌ها خاموش، رابط‌ها ثابت، Scroll نرم خاموش. هیچ محتوایی پشت انیمیشن پنهان نیست.

## ۸. RTL و دسترس‌پذیری

- `lang` و `dir` روی `<html>`؛ فقط ویژگی‌های منطقی (`ms-/me-/ps-/pe-/start-/end-/inset-inline-*`)؛ آیکون‌های جهت‌دار با `.flip-rtl`؛ نام‌های لاتین در `<bdi lang="en">`؛ کدها و نام رویدادها LTR جدا؛ نمودارهای زمانی چپ‌به‌راست (DESIGN.md §7)؛ اکوسیستم و جریان‌ها آینه می‌شوند.
- Skip link، `main` قابل Focus، حلقه‌ی Focus سراسری ۲px؛ منوها Disclosure با `aria-expanded`؛ منوی موبایل `role=dialog` با Focus trap؛ تب‌ها الگوی ARIA Tabs؛ اکوسیستم `radiogroup` + `aria-pressed` + `aria-live`؛ هدف لمس ≥ ۳۶px.
