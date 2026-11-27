# برنامه‌ی Phase 6 — انتقال ماژول‌های تجاری (Business Module Migration)

وضعیت: **شروع شد (۱۴۰۵/۰۹/۰۶)**، هم‌زمان با کارهای باقی‌مانده‌ی Phase 5 که منتظر مالک است (OA-5.1، OA-5.2). مبنا: ROADMAP (Phase 6 و بخش‌های ۲ تا ۴)، ADR-025 (توسعه‌ی مستقل و مقایسه‌ی بین‌المللی)، ADR-029 (معماری محصول)، [MODULE_DEVELOPMENT_STRATEGY](../strategy/MODULE_DEVELOPMENT_STRATEGY.md)، LOGIC_OWNERSHIP، CALCULATION_REGISTER، FEATURE_PARITY_MATRIX.

## ۱. ترتیب (ROADMAP ۲-۲)

| # | ماژول | پیش‌نیاز | یادداشت |
|---|---|---|---|
| 6.1 | `project-controls` | core | منطق CPM و پیشرفت از Phase 3 با تست مرجع آماده است |
| 6.2 | `forms` + تعریف گردش کار ماژول‌ها | core، workflow | هسته‌ی workflow در Phase 3 |
| 6.3 | `site` (گزارش روزانه) | core، workflow | نقطه‌ی عطف M1 پس از 6.1 تا 6.3 |
| 6.3a | `hse-quality` | core، workflow | اولویت بالا (ADR-025) |
| 6.3b | `risk` | core، workflow | اولویت بالا؛ مطالعات جدا فروختنی (ADR-029) |
| 6.4 تا 6.10 | contracts، finance، subcontracts، procurement، hr، equipment، engineering، correspondence، company-management | طبق ROADMAP | سپس ماژول‌های ADR-029 (sales، inventory، …) |

## ۲. چرخه‌ی هر ماژول (ADR-025، بند ۲۹)

بررسی نسخه‌ی قدیمی ← مقایسه با نرم‌افزارها و استانداردهای معتبر (فقط منبع واقعاً خوانده‌شده) ← تحلیل شکاف ← سند طراحی `docs/modules/<module>.md` ← منطق در `packages/domain` ← سرویس و API ← رابط ← تست‌ها (واحد، مرجع، اصلاح‌ها، مجوز، جداسازی، حالت Standalone) ← Staging با راهنمای آزمون ← دروازه‌ی برابری (ROADMAP ۴-۲).

## ۳. نیازمند تأیید مالک

| # | موضوع | زمان |
|---|---|---|
| OA-6.1 | اصلاح‌هایی که رفتار دیده‌شده را عوض می‌کنند (LOGIC_OWNERSHIP ستون «بله»)؛ برای 6.1: D-01 (رد حلقه)، D-02 (مدت صفر فقط مایلستون)، D-03 (آستانه‌ها و «تمام‌شده» با تاریخ واقعی)، D-07 (تصویر پیشرفت در بستن دوره) | در دروازه‌ی برابری هر ماژول؛ توسعه منتظر نمی‌ماند |
| OA-6.2 | امضای دروازه‌ی برابری هر ماژول | پایان هر ماژول |
| OA-6.3 | انتشار هر ماژول برای فروش (وضعیت «بتا» یا «منتشرشده» در کنسول) | تصمیم مالک در کنسول |

## ۴. وضعیت

| # | وضعیت |
|---|---|
| 6.1 | **در جریان:** سند طراحی [project-controls](../modules/project-controls.md)؛ هسته‌ی زمان‌بندی `packages/domain/src/scheduling.ts` با اصلاح D-01 و D-02 و برابری دقیق با Golden Master `03` (۳۲ آزمون دامنه سبز). بعدی: جدول‌ها، سرویس و API، رابط برنامه و گانت |
| بقیه | شروع نشده |
