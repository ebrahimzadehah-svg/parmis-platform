# کتابخانه‌ی کامپوننت‌های وب‌سایت

همه در `apps/site/src/components/` (Astro، رندر ایستا) مگر خلاف آن گفته شود. هر کامپوننت `lang: 'fa' | 'en' | 'fr'` می‌گیرد و متن را از `i18n/ui.ts` یا `content/` می‌خواند؛ هیچ رشته‌ی ثابت انگلیسی در کامپوننت نیست. کلاس‌ها و توکن‌ها: [DESIGN_SYSTEM.md](DESIGN_SYSTEM.md).

| کامپوننت | Props | کار | دسترس‌پذیری |
|---|---|---|---|
| `layouts/Layout.astro` | `lang, rest, title, description, rawTitle?, software?, current?, standalone?` | Head (title، description، canonical، hreflang + x-default، OG/Twitter با تصویر هر زبان، JSON-LD Organization / SoftwareApplication، noindex خارج از Production، preload فونت)، Skip link، Header، `main#main`، Footer، اسکریپت | Skip link، `lang`/`dir` |
| `Header.astro` | `lang, rest, current?` | لوگو، Mega menu محصول (۴ گروه + ستون Platform + نوار پایین وضعیت)، Platform، Solutions، Industries، Pricing، منوی Resources، زبان (FA/EN/FR)، Early access، Request a Demo، منوی موبایل | دکمه‌ی Disclosure با `aria-expanded/controls`؛ ArrowDown به داخل، Esc بستن و بازگشت Focus، خروج با Tab؛ موبایل `role=dialog aria-modal` با Focus trap و قفل Scroll؛ `aria-current` |
| `Footer.astro` | `lang` | برند (دسته، نام کامل، شعار)، ۴ گروه ماژول، شرکت، منابع، حقوقی، زبان‌ها، یادداشت صداقت، یادداشت Staging | `nav` با `aria-label` |
| `PageHero.astro` | `lang, title, lead, eyebrow?, crumbs?, wide?` + Slotهای `eyebrow`, `actions`, `aside` | Breadcrumb، H1، Lead، ستون کناری اختیاری | `nav aria-label` + `aria-current="page"` |
| `SectionHead.astro` | `kicker?, title?, lead?, center?` | عنوان بخش | H2 |
| `Blocks.astro` | `lang, blocks, plain?` | رندر بلوک‌های صفحه‌های عمومی | جدول با `th scope`، FAQ با `details/summary` |
| `PreviewFrame.astro` | `lang, id, screens?, tabs?, dark?, caption?` | قاب «Concept preview» + Caption؛ با `tabs` الگوی ARIA Tabs | محتوای پیش‌نمایش `inert` + `aria-hidden`، توضیح متنی `sr-only` |
| `preview/ProductPreview.tsx` (React، ایستا) | `lang, screen` | پوسته‌ی برنامه (Sidebar، Top bar از `@pax/ui`) دور یکی از ۱۴ صفحه | — |
| `preview/screens/*.tsx` | `{ lang }` + `crumb` | صفحه‌ی ویژه‌ی هر ماژول (مالی: اسناد و سن بدهی؛ HSEQ: شاخص‌ها، بازدید، NCR؛ پروژه: EVM، S-curve، Gantt؛ …) | — |
| `preview/fmt.ts` | — | `money`, `moneyM`, `num`, `pct`, `day` با ارقام فارسی و تقویم شمسی | — |
| `EcoBand.astro` | `lang, title?, lead?, id?` | نوار تیره‌ی اکوسیستم (ADR-018) | — |
| `Ecosystem.astro` | `lang, id?` | PAX Core + ۱۲ ماژول، ارتباط‌ها، حالت Explore و Build your setup، Presetها | گره‌ها `button` (`aria-pressed` در Build)، حالت `radiogroup`، پنل `aria-live`، SVG `aria-hidden`؛ زیر ۹۰۰px Grid |
| `Flows.astro` | `lang, id, events?` | سه جریان §5 با تب، پالس متحرک فقط در دید | ARIA Tabs، `ol`، reduced-motion |
| `StatusBoard.astro` | `lang` | راهنمای پنج وضعیت، پلتفرم، ۱۲ ماژول با وضعیت | متن + نقطه (نه فقط رنگ) |
| `ModulesGrid.astro` | `lang, compact?` | ماژول‌ها بر اساس گروه با وضعیت و Scope | — |
| `IndustriesList.astro` | `lang` | صنایع با «شروع معمول» و نشان پروژه‌محور / بدون پروژه | — |
| `Plans.astro` | `lang` | طرح‌ها بدون قیمت | — |
| `Forms.astro` | `lang, form: 'demo' \| 'early-access' \| 'contact'` | فرم غیرفعال با یادداشت صادقانه | `label for`، `fieldset/legend`، `autocomplete`، `aria-describedby` به یادداشت |
| `CtaBand.astro` | `lang, title?, lead?` | نوار Navy با Request a Demo و Join Early Access | — |
| `StatusChip.astro` | `lang, status, label?` | برچسب وضعیت | — |
| `NotFound.astro` | `lang` | بدنه‌ی ۴۰۴ با لینک‌های مفید | — |
| `Glyph.tsx` | `slug, className?` | آیکون Lucide هر ماژول/سرویس (HSEQ = ShieldCheck، Equipment = Cog) | `aria-hidden` |
| `Logo.tsx` | `height?` | لوگوی مالک، نسخه‌ی روشن و تیره با CSS | `role="img"` + `aria-label` |

**اسکریپت `scripts/client.ts`** (≈ ۶٫۶ KB، ≈ ۲٫۱ KB gzip): `initLang` (ذخیره‌ی زبان انتخابی)، `initMenus`، `initMobile`، `initTabs` (Arrow/Home/End، جهت در RTL برعکس)، `initEcosystem`، `initFlows` (IntersectionObserver). بدون JS همه‌ی محتوا دیده می‌شود.
