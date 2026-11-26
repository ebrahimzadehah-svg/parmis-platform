# راهنمای برند PAX (وب‌سایت)

- **مبنا:** ADR-014، ADR-015، ADR-018؛ [DESIGN.md](../../DESIGN.md) §2؛ لوگو: `packages/ui/src/Logo.tsx` (بدون تغییر)

## ۱. نام و جایگاه

| مورد | مقدار |
|---|---|
| نام | **PAX** (حروف بزرگ؛ در متن روان «Pax» هم پذیرفتنی است) |
| نام کامل | Platform for Administration & eXecution (همیشه انگلیسی، ترجمه نمی‌شود) |
| دسته | Unified Enterprise Management Platform · پلتفرم یکپارچه‌ی مدیریت سازمانی · Plateforme unifiée de gestion d’entreprise |
| شعار | From Strategy to Execution. · از راهبرد تا اجرا. · De la stratégie à l’exécution. |
| شعار جایگزین | One Platform. Connected Operations. |
| تیتر اصلی وب‌سایت | Your Business, Working as One. · کسب‌وکاری که یکپارچه کار می‌کند. · Votre entreprise, unie et connectée. |
| استقلال | PAX برند مستقل محصول است. هرگز به‌عنوان نرم‌افزار داخلی شرکت دیگری معرفی نمی‌شود؛ نام دامنه دلیل این معرفی نیست. |
| مخاطب | مهندسی، EPC، ساخت، تولید، صنعت، انرژی و تجدیدپذیر، نفت و گاز، مشاوره، خدمات، زیرساخت؛ SME تا سازمان بزرگ؛ شرکت‌های پروژه‌محور و بدون پروژه |

## ۲. لوگو

- **هندسه و رنگ‌ها تغییر نمی‌کنند:** خط Navy `#0F2533` + تیر Sky `#5DAEF4`؛ روی زمینه‌ی تیره خط سفید و تیر Sky. تک‌رنگ: `#18181B` یا سفید.
- **حداقل اندازه:** ارتفاع حروف ۱۶px؛ کوچک‌تر ← Monogram (`PaxMonogram`، P سفید روی کاشی Navy). در Header وب‌سایت ۲۱px، Footer ۲۲px، OG ۶۴px.
- **فضای خالی:** دست‌کم به اندازه‌ی نصف ارتفاع حروف (حدود عرض ساقه‌ی P) در هر طرف؛ هیچ متن یا لبه‌ای داخل این حریم نیست.
- **جهت:** همیشه LTR، در صفحه‌ی فارسی هم آینه یا ترجمه نمی‌شود (در RTL فقط جای آن در Header عوض می‌شود).
- **ممنوع:** تغییر رنگ تیر، Gradient، سایه، کشیدگی، چرخش، قرار دادن روی تصویر شلوغ بدون زمینه‌ی ساده، استفاده از Sky به‌عنوان رنگ رابط.
- نسخه‌ی روشن و تیره هر دو در HTML رندر می‌شوند و CSS یکی را بر اساس `data-theme` بخش نشان می‌دهد (`components/Logo.tsx`).

## ۳. رنگ برند در وب‌سایت

Teal (پیشنهاد مالک) برای تأکید؛ Teal-700 برای متن و دکمه روی روشن؛ Midnight / Graphite / Steel برای بخش‌های تیره؛ Navy لوگو برای نوار CTA پایانی. جزئیات و Contrast: [DESIGN_SYSTEM.md](DESIGN_SYSTEM.md) §۲. **موقت** تا تأیید مالک (ADR-018 بند ۴).

## ۴. لحن (Voice & tone)

| اصل | یعنی |
|---|---|
| روشن و دوستانه در صفحه‌ی اصلی | «Your Data. Always Yours.»، «Approvals Without Bottlenecks.»، «Enter Once. Use Everywhere.»، «Start Small. Scale as You Grow.»، «Multilingual by Design» (هرگز Bilingual) |
| فنی و دقیق در Platform و Security | Tenant isolation، Approval authority، Separation of duties، Domain events — با زمان طراحی |
| صادق | وضعیت هر ماژول؛ «designed to / planned»؛ بدون مشتری، Testimonial، لوگو، عدد صرفه‌جویی یا عملکرد، گواهی، «GDPR compliant» (فقط «designed for GDPR»)، Free trial |
| بدون اصطلاح داخلی | هرگز Phase، parity، golden test، legacy |
| چندصنعتی | «site / project» فقط برای ماژول‌های پروژه‌ای؛ مالی، منابع انسانی، تجهیزات و … بدون وابستگی به پروژه |
| CTA | اصلی «Explore the Platform»؛ ثانویه «Request a Demo» و «Join Early Access»؛ بدون Free Trial و خرید |

## ۵. نام ماژول‌ها (موقت، ADR-018 بند ۴)

PAX Core (هسته، همراه هر اشتراک) · PAX Finance · PAX HR · PAX Management · PAX Projects · PAX Site · PAX Engineering · PAX Procurement · PAX Contracts · PAX Subcontracts · PAX Equipment · PAX HSEQ · PAX Correspondence. نام محصول ترجمه نمی‌شود؛ Descriptor به زبان صفحه کنارش می‌آید. Workflow، Permissions، Audit و Reporting توانایی پلتفرم‌اند، نه ماژول؛ ریسک بخشی از PAX Projects است. جایگزین‌ها: [DESIGN_CONCEPTS.md](DESIGN_CONCEPTS.md) §۷.

## ۶. تصویر محصول

فقط پیش‌نمایش ساخته‌شده از کامپوننت‌های واقعی `@pax/ui` با داده‌ی ساختگی (Demo Holding، EUR، نام‌های ساختگی)، همیشه با برچسب «Concept preview» و Caption. بدون عکس Stock و تصویرسازی عمومی.
