# ماتریس ردیابی الزام‌ها (Requirement Traceability Matrix)

> این سند خودکار از کد ساخته می‌شود (`tools/docs/traceability.ts` از `packages/shared/src/standards.ts` و `profiles.ts`). دستی ویرایش نکنید. نسخه‌ی زنده: کنسول مالک ← «استانداردها و انطباق».

الزام‌ها به زبان خودمان نوشته شده‌اند، نه نقل متن استاندارد. «پیاده‌شده» یعنی کنترل در سرور اجرا می‌شود و آزمون نام‌برده آن را بررسی می‌کند؛ ادعای انطباق یک سازمان نیست.

| الزام | ماژول | منبع | کنترل‌ها | کارکردها | آزمون‌ها | شواهد | وضعیت |
|---|---|---|---|---|---|---|---|
| **RQ-OHS-01** آسیب بر حسب پیامد طبقه‌بندی شود؛ موارد قابل ثبت و منجر به غیبت هر حادثه یک بار شمرده شود، نه هر گزارش | hse-quality | OSHA-1904 §1904.7 | `hse.investigation-before-close` | @pax/domain hse.isRecordable, isLti, hseStats؛ HseService.dashboard | domain: classification (OSHA 1904.7)؛ domain: one injury with days on several reports is one LTI case؛ selftest: hse: one lost-time case, recordable, counted once | hse_incidents.injury_class, days_away; audit hse.incident.* | پیاده‌شده |
| **RQ-OHS-02** حوادث با مشارکت کارکنان بررسی، علت‌ها پیدا و اقدام‌ها تعیین شود | hse-quality | ISO-45001 §10.2 | `hse.investigation-before-close`، `hse.formal-investigation-team` | HseService.investigate؛ HseService.closeIncident | selftest: hse: the reporter does not investigate; nothing is closed before its investigation | hse_incidents.investigation (method, whys, root causes, team); audit hse.incident.investigated | ناقص |
| **RQ-OHS-03** اثربخشی هر اقدام اصلاحی پیش از بستن بازبینی شود | hse-quality | ISO-45001 §10.2 | `hse.actions-verified-before-close`، `hse.independent-verification` | HseService.actionStep؛ HseService.closeIncident | selftest: hse: an incident with an action not verified stays open؛ selftest: hse: the owner marks his action done, never verifies it؛ selftest: profiles: Essentials lets a safety officer verify his own action | hse_actions.history; audit hse.action.* | پیاده‌شده |
| **RQ-OHS-04** افراد مسئول فوراً باخبر شوند؛ هیچ تأییدی اعلان را عقب نیندازد | hse-quality | ISO-45001 §8.2 | `hse.immediate-notification` | HseService.createIncident؛ HseService.createObservation | selftest: hse: any project member reports an incident; it is numbered and the safety officer hears of it at once | ntf_notifications kind hse.incident | پیاده‌شده |
| **RQ-OHS-05** خطرهای دیده‌شده و شواهد رفعشان ثبت شود | hse-quality | ISO-45001 §6.1.2 | `hse.photo-for-high-risk-close` | HseService.createObservation؛ HseService.closeObservation | selftest: hse: a high risk is closed with a photo of the fix | hse_observations; documents links (photo, attachment) | پیاده‌شده |
| **RQ-PSM-01** نشت از محفظه‌ی اولیه بر اساس چارچوب انتخابی شرکت رده‌بندی شود | hse-quality | API-RP-754، IOGP-456 | `hse.process-safety-classification` | — | — | — | برنامه‌ریزی‌شده |
| **RQ-PRIV-01** اطلاعات آسیب و سلامت فقط در دسترس کسانی باشد که لازم دارند | hse-quality | GDPR §Art. 9 | `hse.private-medical-data` | HseService.incidentView | selftest: hse: a private case hides the person؛ selftest: hse: a member sees only the incidents he reported | hse_incidents.privacy; read-only role excludes hse-quality | ناقص |
| **RQ-GOV-01** تفکیک وظایف: هیچ‌کس رکورد خودش را تأیید نمی‌کند | site | ISO-45001 §5.3 | `site.no-self-approval`، `forms.no-self-approval` | WorkflowService (allowSelfWhenNoOther: false) | selftest: site: the writer cannot take back the approval of his own report | wf_actions | پیاده‌شده |
| **RQ-GOV-02** دوره‌ی بسته ثابت می‌ماند | site | AACE | `site.closed-period` | SiteService (lock)؛ ScheduleService.closePeriod | selftest: period: no progress at a data date inside the closed period (409)؛ selftest: period: a project member cannot close the period (403) | pc_period_closes | پیاده‌شده |
| **RQ-GOV-03** مبنا و بستن دوره آگاهانه، مجاز و ردیابی‌شده است | project-controls | PMI-PMBOK، AACE | `project-controls.baseline-step-up` | sensitivePermissions in the project-controls manifest | selftest: baseline: a project member cannot set a baseline (403)؛ selftest: period: the planner closes the period through the data date; the schedule reports it | audit events | پیاده‌شده |

## کنترل‌های پروفایل

| کنترل | ماژول | از پروفایل | همیشه روشن | همیشه روشن در محل پرخطر | اجرا |
|---|---|---|---|---|---|
| `hse.investigation-before-close` آسیب فراتر از کمک‌های اولیه، نقص دائم یا رویداد با پتانسیل زیاد فقط با بررسی و علت ریشه‌ای بسته می‌شود | hse-quality | — | safety | — | بله |
| `hse.actions-verified-before-close` حادثه فقط وقتی بسته می‌شود که همه‌ی اقدام‌ها اثربخش تأیید یا با دلیل لغو شده باشند | hse-quality | — | safety | — | بله |
| `hse.private-medical-data` نام آسیب‌دیده در پرونده‌ی محرمانه فقط به مسئولان ایمنی و گزارش‌دهنده نشان داده می‌شود | hse-quality | — | security | — | بله |
| `hse.immediate-notification` حادثه‌ی تازه، مشاهده‌ی پرریسک یا توقف کار فوراً، پیش از هر تأییدی، به مسئولان ایمنی و مدیر پروژه اعلان می‌شود | hse-quality | — | safety | — | بله |
| `hse.independent-verification` اثربخشی اقدام را مسئول ایمنی‌ای تأیید می‌کند که خودش مسئول آن اقدام نیست | hse-quality | PAX حرفه‌ای (Professional) | — | refinery، process-plant، power-plant | بله |
| `hse.photo-for-high-risk-close` مشاهده‌ی پرریسک فقط با عکس رفع بسته می‌شود | hse-quality | PAX حرفه‌ای (Professional) | — | — | بله |
| `hse.formal-investigation-team` بررسی رسمی (رئیس تیم، شرح وظایف، دفتر شواهد، تأیید) برای رده‌های ۱ و ۲ و رویدادهای با پتانسیل زیاد | hse-quality | PAX سازمانی و صنایع پرخطر (Enterprise) | — | refinery، process-plant | گام بعد |
| `hse.process-safety-classification` نشت از محفظه‌ی اولیه بر اساس رده (API RP 754 / IOGP 456) طبقه‌بندی می‌شود | hse-quality | PAX سازمانی و صنایع پرخطر (Enterprise) | — | refinery، process-plant | گام بعد |
| `site.no-self-approval` هیچ‌کس گزارش روزانه‌ی خودش را تأیید نمی‌کند، با هر نقشی | site | — | governance | — | بله |
| `site.closed-period` در دوره‌ی بسته چیزی نوشته، ارسال یا تأیید نمی‌شود | site | — | governance | — | بله |
| `project-controls.baseline-step-up` تعیین مبنا و بستن دوره اقدام حساس است (احراز دوباره و ردپا) | project-controls | — | governance | — | بله |
| `forms.no-self-approval` هیچ‌کس فرمی را که خودش فرستاده تأیید نمی‌کند | forms | — | governance | — | بله |
