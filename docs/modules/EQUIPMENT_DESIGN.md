# ماشین‌آلات (`equipment`) — طراحی

مرجع پژوهش: `docs/research/rnd/EQUIPMENT.md`. تصمیم: ADR-095.

## ۱. آنچه در گام نخست (E-P0a) ساخته شد

| بخش | جزئیات |
|---|---|
| فهرست دستگاه‌ها | کد یکتا در شخص حقوقی، نام، کلاس، سازنده، مدل، سریال، پلاک، سال، مالکیت (خودی، اجاره‌ای، لیزینگی)، واحد ساعت‌شمار، نرم سوخت. وضعیت: آماده، تخصیص‌یافته، خراب. |
| تخصیص | به یک پروژه‌ی همان شخص حقوقی، از تاریخ تا تاریخ. هم‌زمان فقط یکی. |
| کارکرد | کار، درجا و خرابی، برای پروژه‌ای که همان روز تخصیص داشته. یک دستگاه در یک روز در یک جا، مگر تقسیم با دلیل؛ هرگز بیش از ۲۴ ساعت. کارکرد ثبت‌شده پذیرفته است؛ کارکرد آمده از گزارش روزانه «پیشنهادی» است تا پذیرش. |
| ساعت‌شمار | فقط رو به جلو، مگر «تعویض» با دلیل. هر خواندن ثبت می‌ماند. |
| گواهی‌ها | نوع، شماره، معتبر تا. هشدار ۳۰ و ۷ روز؛ پس از آن منقضی. |
| اجازه‌ی ایمنی | مسئول ایمنی برای دستگاه با گواهی منقضی، با دلیل و تا یک روز. تخصیص فقط اگر اجازه شروع تخصیص را بپوشاند؛ اجازه روی تخصیص ثبت می‌ماند. |
| نگهداری پیشگیرانه | هر N ساعت یا N روز، هر کدام زودتر؛ «نزدیک سررسید» (۱۰ ساعت یا ۷ روز) و «سررسید». |
| دستور کار | پیشگیرانه (از برنامه)، اصلاحی (دستگاه خراب می‌شود)، بازرسی. بستن با هزینه، نفرساعت، زمان توقف و علت (برای اصلاحی الزامی). بستن پیشگیرانه برنامه را از ساعت‌شمار و روز بستن آغاز می‌کند. |
| نرخ اجاره‌ی داخلی | برای دستگاه یا کلاس در پروژه؛ واحد ساعت، روز یا ماه؛ نوارهای نرخ با سهم درجا؛ حداقل واحد. پیش‌نویس ← تأیید (کسی جز نویسنده) ← قفل؛ اصلاحیه نواری تازه از یک روز به بعد می‌افزاید. |

## ۲. قاعده‌ها (`packages/domain/src/equipment.ts`)

`hireCharge`، `meterIssue`، `pmState`، `certState`، `assignBlocked`، `doubleBooking`، `indicators`، `fuelAnomaly`. همه با سناریوهای A تا H پژوهش آزموده شده‌اند.

## ۳. دسترسی

| مجوز | نقش پیش‌فرض |
|---|---|
| `equipment.machine.view`، `.manage`، `equipment.maintenance.manage`، `equipment.rate.manage` | مدیر ماشین‌آلات |
| `equipment.usage.record` | ثبت‌کننده‌ی کارکرد ماشین، مدیر ماشین‌آلات |
| `equipment.safety.permit` (حساس) | مسئول ایمنی |

## ۴. گام‌های بعد

1. **سند ماهانه‌ی اجاره‌ی داخلی:** با `requestPosting`؛ نقش‌ها و حساب‌ها با مالی؛ سند اختلاف پس از اصلاح کارکرد.
2. **پیشنهاد کارکرد از گزارش روزانه:** ردیف ماشین‌آلات، با پذیرش در ماشین‌آلات.
3. **سوخت و ناهنجاری، سود و زیان دستگاه، شاخص‌ها.**
4. **بازدید روزانه‌ی اپراتور** (گوشی، QR)، همراه کار آفلاین کارگاه.

## P1, first screens (1405/09/22)

- **Rates and hire on the machine card**, only for those holding `equipment.rate.manage` on the rate's project (`GET /equipment/machines/:id/rates`; amounts are sensitive, so the recorder sees no panel). A rate is written by one person and approved by another: the author sees "another person approves it" and no Approve button. An approved rate is amended from a later day with a reason; earlier days keep the old band.
- **Hire over a period**: project and dates, giving the accepted hours at the approved rate, band by band. Hours before the first band are shown as not charged, never dropped silently.
- **Proposed hours** (from the daily report, when it lands) are accepted or refused on the card by a recorder of the project.
- Known machine classes show translated in three languages; any other class shows as typed.
- **Settings per legal entity** (migration 0161, `eqp_settings`). The equipment manager keeps the list of certificate kinds: with a list, a certificate takes only a listed kind, stored as spelled there, so a renewal always supersedes the one before. HSE alone sets the longest safety permission (1 to 90 days, default 30). The permission dialog shows the limit.
- **Hours from the daily report.** Equipment listens for `site.report.approved`: each line of `payload.equipment` (`{ machineId, work, idle }`) becomes a proposed hours line, once per report and machine (`source_ref report:<id>:<machine>`). A machine of another company, an unknown machine or a line over 24 hours is left out. Accepting applies the rules of entered hours: assigned to the project that day, a valid certificate or a covering permission, and at most 24 hours with what is already accepted. `site.report.unapproved` withdraws the proposals not yet decided; accepted hours stay. Site adds the machine to its daily-report line and the lines to its event (agreed with the site owner).
- **Monthly internal hire to finance** (migration 0165, `eqp_hire_postings`; accounts chosen by finance). For the accounting period holding a chosen day (Jalali months on Iranian books), each machine and project with accepted hours gets its hire at the approved rate. Only the difference from what was already posted for `<entity>:<period start>:<machine>:<project>` is posted, under `:r<n>` for each correction: Dr equipment-hire-cost (511111 / 613510, project detail PRJ-code) and Cr equipment-hire-recovery (511112 / 613590, machine detail EQ-code, type asset), in the book's currency and decimals, as draft vouchers. A closed period's difference is dated in the first open period and named. A machine without an approved rate is listed and skipped, never posted at zero. Each run is one transaction per entity and period with the machines locked, so running again with no change posts nothing. Only the holder of the rate right runs it; the page previews first.
- **A monthly rate** (HIRE-01) is charged for the share of each calendar month the machine is assigned to the project (each day 1/days of its month, worked or idle), up to today. Its minimum counts in months. A machine assigned in the period on a monthly rate is part of the run even without hours.
- **The minimum belongs to the project's rate** (HIRE-03, decided). A rate is agreed per machine (or class) and project, so a machine that moves between two projects in one month meets each project's own minimum. A company that wants one minimum puts it on the rate of the main project only.
- **Monthly share by the book's calendar** (HIRE-01b): a day weighs 1/(days of the accounting period holding it), from finance's periodAt, so a whole Jalali month is exactly one month on an Iranian book; without books, the calendar month. **No hire while down**: a day under an open corrective work order is not charged on a monthly rate.
- **Rates are in the company's book currency** (eqp_rates has no currency of its own; the rate dialog says so). **No intercompany hire yet**: a machine on another entity's project is listed by the run and never posted, until intercompany charging exists (finance's review).

## The operator's daily check (E-07, UE-01/02; migration 0167)

- **The checklist** of each machine class lives in the entity's equipment settings (the equipment manager edits it: one item a line, `!` first for a critical one).
- **The check** answers every item, and a failed item says what is wrong. Who may check: an operator (new role `equipment-operator`, project scope: sees machines and records checks) or a recorder of the project where the machine is today, or one holding `equipment.inspection.record` on the entity.
- **A failed critical item stops the machine**: a corrective work order opens at once (numbered like any other), so the machine is down, not assignable, and its monthly hire stops. The card shows "Do not operate" in words and with a symbol. A minor failure is recorded as a defect.
- **On a phone**: one item a page, two buttons at least 48 px high, back and next.
- **For later**: photos of a defect, offline checks synced later, the QR label opening the check, and turning a minor defect into an action item.
- **A stopped machine takes no work hours** (E07-01): a day under an open corrective work order accepts down hours only, whether entered or proposed. **The company's day** (E07-02): equipment dates its records by the legal entity's local day (localDay), never UTC. **One stop, one work order** (E07-03): a repeated critical failure joins the open work order of the earlier check.
- **The check before work** (E07-04): a company setting, off by default. When on, a machine takes work hours (entered or proposed) only on a day with a check that did not stop it; a minor defect is enough.

## External hire (E-09), decided 1405/09/23 with the main session

- **Home: procurement, not contracts.** Hiring a machine is buying a service; F-11 contracts are construction contracts (cumulative certificates, retention). The commitment is a service purchase order to the supplier (approval route and thresholds, PRC-07).
- **Equipment keeps the operational rules** as the machine's external-hire term, linked to that PO line: rate bands, minimum, fuel and operator "by us / by supplier". It also raises the idle alert (assigned with no hours for N days).
- **Verified hours make the receipt**: `externalHireDue` (read-only) gives each period's hire due from accepted hours. Procurement takes it as the service receipt, capped by the PO line. Equipment never posts.
- **The invoice** is matched in procurement (PO, receipt from hours, supplier invoice) and booked through the existing purchase-invoice flow and its posting roles. Finance needs nothing new; a new posting role, if one is ever needed, is finance's to add.
- **Fuel, after its audit** (DEF-203): the rate runs from full tank to full tank, partial fills added (migration 0171). A meter replacement starts a new segment. A fill must lie between its neighbours by day. Units follow the meter (l/h or l/km).
- **Later (fuel audit, low)**: a fill on the very day of a meter replacement is counted in the new segment. The fill dialog will ask "before or after the replacement?" only on such a day.
- **Built (E-09, migration 0172)**: eqp_external_terms (unit, minimum, idle share, fuel and operator by whom, idle days; one active per machine, on an approved service line of its entity's orders) and eqp_external_receipts. `receiveExternal` locks the order line, prices the period at its unit price (minimum and idle share applied, in the term's unit, on any project) and adds only the difference to its received quantity, never past what is left. The idle alert shows on the card and the list. Procurement gained `serviceLines`.
