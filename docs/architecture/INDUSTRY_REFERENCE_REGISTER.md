# دفتر مراجع صنعتی و استانداردها (Industry Reference Register)

> بخش «مراجع» خودکار از `packages/shared/src/standards.ts` ساخته می‌شود (`tools/docs/traceability.ts`). ویرایش «بررسی‌شده» فقط وقتی است که در تاریخ نوشته‌شده با صفحه‌ی ناشر یا مرجع ملی مقایسه شده باشد. متن هیچ استانداردی نقل نمی‌شود؛ استاندارد پولی پیش از کار تخصصی نسخه‌ی مجاز لازم دارد.

| مرجع | عنوان | ناشر | نوع | ویرایش | حوزه | ماژول‌ها | بررسی ویرایش |
|---|---|---|---|---|---|---|---|
| [ISO-45001](https://www.iso.org/standard/88428.html) | Occupational health and safety management systems — Requirements with guidance for use | ISO | international-standard | ISO 45001:2018 + Amd 1:2024 (climate action changes) (2018-03) | international | hse-quality | بررسی‌شده 2026-11-27 — iso.org (amendment page); BSI lists it as current · A next edition (ISO/DIS 45001) is under development: watch it. |
| [ISO-14001](https://www.iso.org/news/2026/04/iso-14001-2026-published) | Environmental management systems — Requirements with guidance for use | ISO | international-standard | ISO 14001:2026 (2026-04) | international | hse-quality | بررسی‌شده 2026-11-27 — iso.org news, April 2026 · Replaces the 2015 edition; three-year transition for certificates. |
| [ISO-9001](https://www.iso.org/standard/62085.html) | Quality management systems — Requirements | ISO | international-standard | 2015 edition; a 2026 edition reported | international | hse-quality | نیازمند بررسی · Sources disagree on whether ISO 9001:2026 is published; confirm on iso.org before H-2 (quality). |
| [OSHA-1904](https://www.osha.gov/laws-regs/regulations/standardnumber/1904/1904.7) | Recording and reporting occupational injuries and illnesses (29 CFR 1904) | US OSHA | national-regulation | current eCFR | US | hse-quality | بررسی‌شده 2026-11-27 — osha.gov, 1904.7 general recording criteria |
| [API-RP-754](https://api.org/oil-and-natural-gas/health-and-safety/refinery-and-plant-safety/process-safety/process-safety-standards/rp-754) | Process Safety Performance Indicators for the Refining and Petrochemical Industries | API | industry-practice | 3rd edition (2021-08) | international | hse-quality | بررسی‌شده 2026-11-27 — api.org RP 754 page · Sold by API. Read on 2026-11-27 (provided by the owner): API fact sheet (Sept 2021) and API webinar slides (2024, via ARPEL) giving the Tier 1/2 consequence structure and the PSE rate per 200,000 hours. Threshold quantities (Table 1) are not in them: the release threshold is decided by the company against its licensed copy. |
| [IOGP-456](https://www.iogp.org/bookstore/product/process-safety-recommended-practice-on-key-performance-indicators/) | Process safety — Recommended practice on key performance indicators | IOGP | industry-practice | Report 456, 3rd edition (v3.00) (2023-05) | international | hse-quality | بررسی‌شده 2026-11-27 — IOGP document library (latest version 3.00) · Aligned with API RP 754. |
| [ISO-31000](https://www.iso.org/standard/65694.html) | Risk management — Guidelines | ISO | international-standard | 2018 | international | risk | نیازمند بررسی |
| [ISO-19011](https://www.iso.org/standard/70017.html) | Guidelines for auditing management systems | ISO | international-standard | 2018 | international | hse-quality | نیازمند بررسی |
| [GDPR](https://eur-lex.europa.eu/eli/reg/2016/679/oj) | General Data Protection Regulation (EU) 2016/679 | European Union | european-regulation | Regulation (EU) 2016/679 | EU | hse-quality، hr، identity | نیازمند بررسی · Health data is a special category (Art. 9): applies to injury records. |
| [FR-CODE-TRAVAIL](https://www.legifrance.gouv.fr/codes/texte_lc/LEGITEXT000006072050/) | Code du travail — santé et sécurité au travail (partie 4) | République française | national-regulation | current | FR | hse-quality، hr | نیازمند بررسی · Country pack FR: declarations of work accidents, document unique. |
| [PMI-PMBOK](https://www.pmi.org/standards/pmbok) | A Guide to the Project Management Body of Knowledge | PMI | industry-practice | 7th edition | international | project-controls | نیازمند بررسی |
| [AACE](https://web.aacei.org/resources/publications/recommended-practices) | AACE International Recommended Practices (planning, scheduling, earned value) | AACE International | industry-practice | per practice | international | project-controls | نیازمند بررسی |

## مراجع نرم‌افزاری برای مقایسه (فقط اسناد عمومی، بدون کپی)

برای هر ماژول، پیش از ساخت، اسناد عمومی این نرم‌افزارها خوانده و در سند طراحی ماژول با پیوند ثبت می‌شود (MODULE_BENCHMARKING_STANDARD). نام آن‌ها فقط برای سنجش است.

| حوزه | مراجع |
|---|---|
| ایمنی و محیط زیست (EHS) | Enablon، Sphera، Intelex، Cority، VelocityEHS، Benchmark Gensuite، EcoOnline، SAP EHS، Procore Quality & Safety |
| ایمنی فرایند و مطالعات مهندسی | DNV Safeti / PHAST، BowTieXP، نرم‌افزارهای HAZOP و LOPA |
| کنترل پروژه | Oracle Primavera P6، Microsoft Project |
| مهندسی و کنترل مدارک | Oracle Aconex، AVEVA، Hexagon |
| خرید و زنجیره‌ی تأمین | SAP Ariba، Coupa |
| مالی | SAP، Oracle، Microsoft Dynamics، Sage |
| نگهداری و دارایی | IBM Maximo، SAP PM |
