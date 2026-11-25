# Phase 1 — Target SaaS Architecture: برنامه

- **شروع:** ۱۴۰۵/۰۹/۰۵، با تأیید مالک
- **مسیر:** Target SaaS Architecture (docs/TRACKS.md)

## Scope

طراحی معماری محصول جدید تا سطحی که Phase 2 به بعد بتواند بدون تصمیم معماری تازه شروع شود. **در این فاز هیچ کد محصولی نوشته نمی‌شود**، به جز یک آزمایش امکان‌سنجی کوچک روی Staging (در صورت تأیید).

## Objectives

1. انتخاب سبک معماری، Technology Stack و مدل Multi-Tenant (با تأیید مالک).
2. تعیین مرز و مالکیت داده‌ی هر ماژول و سرویس مشترک.
3. طراحی پایگاه داده، مدل دسترسی، گردش کار، اشتراک، API و امنیت.
4. نقشه‌ی راه پیاده‌سازی و انتقال منطق از نسخه‌ی قدیمی.

## Deliverables

| # | خروجی | سند | وضعیت |
|---|---|---|---|
| 1 | Technology Stack Recommendation | [TECH_STACK.md](TECH_STACK.md) | ✅ تأییدشده (ADR-010) و آزموده |
| 2 | Tenant Isolation Design | [TENANCY_MODEL.md](TENANCY_MODEL.md) | ✅ تأییدشده (ADR-011)؛ قید کلید خارجی ترکیبی روی MariaDB آزموده شد |
| 3 | Target Architecture Blueprint + System و Module Architecture Diagram | [ARCHITECTURE_BLUEPRINT.md](ARCHITECTURE_BLUEPRINT.md) | سبک معماری ✅ (ADR-009)؛ جزئیات پیش‌نویس؛ قراردادهای مشترک در [CONVENTIONS.md](CONVENTIONS.md) |
| 4 | Data Ownership Matrix | ARCHITECTURE_BLUEPRINT بخش ۴ | پیش‌نویس |
| 5 | Database ERD و Schema اولیه | [DATA_MODEL.md](DATA_MODEL.md) | پیش‌نویس (۳۳۹ جدول، ۱۱ نمودار ERD) |
| 6 | Permission Matrix هدف | [PERMISSION_MODEL.md](PERMISSION_MODEL.md) | پیش‌نویس |
| 7 | Workflow & Approval Engine Design | [WORKFLOW_ENGINE.md](WORKFLOW_ENGINE.md) | پیش‌نویس |
| 8 | Subscription & Entitlement Model | [SUBSCRIPTION_MODEL.md](SUBSCRIPTION_MODEL.md) | پیش‌نویس |
| 9 | API Strategy | [API_STRATEGY.md](API_STRATEGY.md) | پیش‌نویس |
| 10 | Security Architecture | [SECURITY_ARCHITECTURE.md](SECURITY_ARCHITECTURE.md) | پیش‌نویس |
| 11 | Hosting Assessment | [../../HOSTING_ASSESSMENT.md](../../HOSTING_ASSESSMENT.md) | ✅ |
| 12 | Migration Roadmap و Rollback Strategy | [ROADMAP.md](ROADMAP.md) | پیش‌نویس |
| 13 | Architecture Decision Records | [../../DECISION_LOG.md](../../DECISION_LOG.md) | ADR-009 تا ADR-011 ✅ |
| 14 | آزمایش امکان‌سنجی Stack روی Staging | [FEASIBILITY_SPIKE.md](FEASIBILITY_SPIKE.md) | ✅ موفق |
| 15 | مالک هدف هر محاسبه و هر اصلاح (معیار پذیرش) | [LOGIC_OWNERSHIP.md](LOGIC_OWNERSHIP.md) | پیش‌نویس: ۱۰۸ محاسبه، ۷۱ اصلاح، ۱۴ مورد با مالک نامشخص و راه‌حل پیشنهادی |

## Acceptance Criteria

- Stack، مدل Tenant و سبک معماری با تأیید مالک در Decision Log ثبت شده‌اند.
- هر ماژول تجاری و هر سرویس مشترک مرز، مالکیت داده، Scope و وابستگی‌های اجباری و اختیاری دارد.
- هر یک از ۱۰۸ محاسبه‌ی Calculation Register و هر ردیف Deviation Register یک مالک هدف دارد.
- طرح جداسازی Tenant در سه لایه (API، Data Access، پایگاه داده) مشخص است و تست‌های خودکارش تعریف شده‌اند.
- آزمایش امکان‌سنجی روی Staging موفق است یا جایگزین مستند شده است.

## Dependencies

- خروجی‌های Phase 0 (کامل).
- تأیید مالک برای Stack، مدل Tenant و آزمایش امکان‌سنجی.

## Risks

| ریسک | کاهش |
|---|---|
| محدودیت هاست اشتراکی برای برنامه‌ی Node (Passenger، راه‌اندازی سرد، کار پس‌زمینه) | آزمایش امکان‌سنجی پیش از تأیید نهایی؛ معماری مستقل از هاست (ADR-007) |
| طراحی بیش از اندازه پیش از اولین کد | خروجی‌ها در حد لازم برای شروع؛ جزئیات هر ماژول در Phase 6 |
| تصمیم Stack بدون تجربه‌ی عملی | آزمایش امکان‌سنجی + انتقال آزمایشی یکی از محاسبات با تست مرجع |

## Test Requirements

- آزمایش امکان‌سنجی: اجرای برنامه روی Staging، اتصال به MariaDB، اجرای کار زمان‌بندی‌شده، اندازه‌گیری زمان راه‌اندازی سرد.
- انتقال آزمایشی موتور CPM به زبان انتخاب‌شده و گذراندن تست‌های مرجع `02` و `03`.

## Completion Status

**همه‌ی خروجی‌ها نوشته شده‌اند؛ منتظر بازبینی مالک.** معیارهای پذیرش: Stack و Tenant و سبک معماری ✅؛ مرز و مالکیت داده‌ی ماژول‌ها ✅ (BLUEPRINT، DATA_MODEL)؛ مالک هدف ۱۰۸ محاسبه و ۷۱ اصلاح ✅ (LOGIC_OWNERSHIP)؛ جداسازی سه‌لایه و تست‌هایش ✅ (TENANCY_MODEL، API_STRATEGY، SECURITY_ARCHITECTURE)؛ آزمایش امکان‌سنجی ✅. تصمیم‌های لازم از مالک: [NEXT_STEPS.md](../../NEXT_STEPS.md).
