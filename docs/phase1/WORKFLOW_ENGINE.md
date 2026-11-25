# Workflow & Approval Engine — طراحی سرویس‌های مشترک `workflow` و `forms`

- **وضعیت:** **تأییدشده** با تصمیم‌های ADR-012 (۱۴۰۵/۰۹/۰۵)؛ جزئیات هر ماژول در طراحی تفصیلی همان ماژول کامل می‌شود
- **مبنا:** Master Prompt بندهای ۱۳-۶، ۱۴، ۱۵، ۱۶، ۱۷ و ۲۸ (سناریوهای ۹، ۱۰، ۱۲، ۱۳)؛ [CONVENTIONS](CONVENTIONS.md)؛ [ARCHITECTURE_BLUEPRINT](ARCHITECTURE_BLUEPRINT.md) بخش‌های ۳-۲، ۴ و ۵؛ [TENANCY_MODEL](TENANCY_MODEL.md)؛ [TECH_STACK](TECH_STACK.md) بخش ۷؛ [FEASIBILITY_SPIKE](FEASIBILITY_SPIKE.md) بخش ۵؛ ADR-005، ADR-007 تا ADR-011؛ [WORKFLOW_REGISTER](../../WORKFLOW_REGISTER.md)؛ [workflow_and_forms](../phase0/analysis/workflow_and_forms.md)؛ [DEVIATION_REGISTER](../target/DEVIATION_REGISTER.md) (D-04، D-28، D-29، D-58، D-65، D-66، D-69 تا D-74، D-76 تا D-80)؛ [procurement_p2p](../phase0/analysis/procurement_p2p.md) (F-01 تا F-03، F-14)
- **نشانه‌ها:** `wff §N` = بخش N از `docs/phase0/analysis/workflow_and_forms.md`؛ `07:N` و `08:N` و `10:N` = ارجاع خط همان سند به کد قدیمی؛ «gap N» = ردیف N جدول بخش ۹ همان سند.

## ۱. دامنه و تصمیم اصلی

**`workflow`** مالک الگو (Definition) و نسخه‌های آن، حل مسیر، درخواست و مراحل، اقدام‌ها، جانشینی، مهلت و Escalation و **Approval Authority** است (Blueprint ۳-۲). **`forms`** مالک تعریف فرم‌ها و داده‌ی فرم‌های عمومی است. بیرون از دامنه: وضعیت خود سند (همیشه در ماژول مالک)، تحویل اعلان (`notification`)، شماره (`numbering`)، فایل (`documents`)، تقویم کاری (`calendar`)، نرخ ارز (`fx`)، اجرای زمان‌بندی‌شده (`jobs`).

### ۱-۱. موتور داخلی یا موتور بیرونی

| معیار | Camunda 7/8، Flowable (BPMN) | Temporal | کتابخانه‌ی BPMN در Node (مثل bpmn-engine) | **موتور داخلی داده‌محور** |
|---|---|---|---|---|
| اجرا روی هاست اشتراکی (بدون Worker دائمی، بدون Docker و JVM؛ TECH_STACK ۱ و ۷) | ✗ نیاز به JVM یا کلاستر | ✗ نیاز به سرور Temporal و Worker دائمی | ✓ ولی وضعیت در حافظه و نیازمند Persistence سفارشی | ✓ |
| هم‌تراکنشی با سند ماژول مالک در همان MariaDB | ✗ پایگاه داده‌ی جدا | ✗ | تا حدی | ✓ یک تراکنش + Outbox |
| جداسازی Tenant سه‌لایه (ADR-011) | باید روی آن ساخته شود | باید روی آن ساخته شود | باید روی آن ساخته شود | ✓ همان Data Access و کلید ترکیبی |
| انتقال منطق قدیمی با تست مرجع (ADR-002، `11_workflow`) | ✗ مدل اجرایی متفاوت | ✗ | ✗ | ✓ همان تابع خالص حل مسیر و استخراج وضعیت در `packages/domain` |
| نیاز واقعی | ارکستراسیون عمومی | فرایندهای طولانی بین سیستم‌ها | — | مسیر تأیید با مرحله، گروه، شرط، مهلت |

**تصمیم:** موتور داخلی. تعریف = داده‌ی JSON نسخه‌دار؛ هسته‌ی منطق (ارزیابی شرط، حل مسیر، استخراج وضعیت، محاسبه‌ی تکمیل مرحله) **تابع خالص** در `packages/domain`؛ ماژول NestJS `workflow` فقط ذخیره، صلاحیت، تراکنش و رویداد. زمان‌سنج‌ها با `jobs` (صف در پایگاه داده + Cron هر دقیقه؛ تأخیر تا ۶۰ ثانیه، FEASIBILITY_SPIKE ۵) که برای مهلت روزکاری کافی است. **شرط بازنگری:** اگر روزی ارکستراسیون بلندمدت بین سیستم‌های بیرونی لازم شد، Temporal روی زیرساخت تازه (بازبینی ADR-007) پشت همین رابط سنجیده می‌شود. تعریف‌ها BPMN اجرا نمی‌کنند؛ خروجی نمایشی BPMN بعداً ممکن است.

## ۲. مفاهیم

| مفهوم | تعریف | معادل قدیمی (wff §1) |
|---|---|---|
| Request Type | نوع فرایند، ثبت‌شده در Manifest ماژول: کلید، ماژول مالک، پولی بودن، طرح Zod زمینه، Participant Providerها، الگوی آماده | `type` و `WF_SUBJ` |
| Definition | الگوی یک Request Type در یک Tenant | `wfd/<type>` |
| Definition Version | نسخه‌ی منتشرشده، **تغییرناپذیر**؛ پیش‌نویس جدا | `vers[]`، `draft` |
| Stage | مرحله؛ مراحل ترتیبی | `steps[]` |
| Participant Group | گروهی از افراد درون مرحله؛ چند گروه = تأیید موازی | `ap[]` / `g` |
| Completion Rule | `one` (هر یک نفر)، `all` (هر گروه یک تأیید)، `min:n` (Quorum: دست‌کم n نفر متمایز) | `mode`، `min` |
| Stage Kind | `approve`، `review`، `notify` (فقط اطلاع)، `unit_chain` (بسط به زنجیره‌ی واحد) | `k`: absent، `rv`، `nt`، `fch` |
| Request | نمونه‌ی در حال اجرا برای یک سند (Subject) و یک دور (Round) | submission `wfs` |
| Task | کار یک نفر در یک مرحله؛ مبنای کارتابل | — (هر بار از نو محاسبه می‌شد) |
| Action | اقدام ثبت‌شده، **فقط افزودنی** | `wfa` |
| Delegation | جانشینی زمان‌دار | `wfg` |
| Authority Rule | سقف اختیار تأیید، جدا از مجوز | — (فقط آستانه‌ی A/B در الگو) |

### ۲-۱. تعریف و نسخه‌بندی

- انتشار = نسخه‌ی `max+1` در یک تراکنش با قید یکتایی `(tenant_id, definition_id, version_no)` (رفع gap 14). نسخه‌ی منتشرشده ویرایش نمی‌شود؛ بازنشسته (`retired`) می‌شود.
- **درخواست در حال اجرا به نسخه‌ی خودش سنجاق است** (حفظ رفتار قدیمی: `ver` در submission، wff §2). سیاست تغییر (Master Prompt ۱۴، «تغییر Workflow نباید بدون سیاست مشخص…»): پیش‌فرض `pinned`؛ گزینه‌ی صریح هنگام انتشار: `restart_unstarted` = درخواست‌هایی که هنوز هیچ اقدامی ندارند با دور تازه روی نسخه‌ی جدید از نو حل می‌شوند (با Audit و اعلان به درخواست‌کننده). جابه‌جایی درخواستی که اقدام دارد ممنوع است.
- طراح بصری (Visual Workflow Builder) درخت شرطی را ویرایش می‌کند و هنگام انتشار به مراحل خطی با شرط ترکیبی Compile می‌شود؛ همان رفتار `wfxCompile` (07:32264-32276). هر دو (درخت طراح و خروجی Compile) در نسخه ذخیره می‌شوند. انشعاب موازی چندمرحله‌ای (Fork/Join) در نسخه‌ی اول نیست؛ گره `parallel` در طرح رزرو می‌شود.
- اعتبارسنجی انتشار: آستانه‌های مرتب (`th.B ≥ th.A` قدیمی، 07:23738، به N آستانه‌ی مرتب تعمیم می‌یابد)؛ هشدار برای مرحله‌ای که با `same:false` ممکن است بی‌تأییدکننده بماند؛ هشدار برای شرطی که به آستانه‌ی تعریف‌نشده ارجاع می‌دهد (رفتار قدیمی «آستانه‌ی خالی = مرحله اجرا شود»، 07:32165، حفظ می‌شود چون جهت امن است).

### ۲-۲. قواعد مسیر (Routing)

شرط یک AST از نوع JSON است که تابع خالص روی **Request Context** ارزیابی می‌کند. Context را ماژول مالک هنگام شروع می‌دهد و در درخواست Snapshot می‌شود:

| عملوند | منبع | معادل قدیمی (07:32159-32174) |
|---|---|---|
| `amount` (Money با ارز)، `amount_routing` | ماژول مالک؛ برای پرداخت = کل تعهد تا خرد کردن مبلغ مرحله‌ی مدیرعامل را دور نزند (`payObligTotal` 10:146-171، حفظ) | `amt`، `am0` |
| `amount_base` | تبدیل با نرخ `fx` **در لحظه‌ی ارسال**، نرخ و تاریخ و منبع در درخواست ذخیره | `fx` (نرخ امروز، 07:23833) |
| `project_id`، `org_unit_id`، `legal_entity_id`، `scope_kind` (`company` / `project`) | ماژول مالک | `pid`، `kind` (office/prj) |
| `requester.has_role(r, scope)` | company-core | `reqr` |
| `field.<key>` | فیلد فرم یا فیلد اعلام‌شده در طرح Context | `ff` |
| پرچم‌های ماژول (مثلاً `source_kind` پرداخت، `ceo_required` قرارداد) | ماژول مالک، اعلام‌شده در Request Type | `sc`/`nsc`/`scA`، `ctrCeo` |

عملگرها: `eq ne in nin gt ge lt le between`، ترکیب `all any not`. مقدار `null` (مثلاً پروژه وقتی ماژول یا رجیستر پروژه استفاده نمی‌شود) در هر مقایسه `false` است، جز `is_null`.

### ۲-۳. شرکت‌کنندگان (Participants)

| Resolver | معنا | معادل قدیمی |
|---|---|---|
| `role` در Scope | دارندگان نقش در Scope درخواست (پروژه ← واحد ← شرکت، طبق CONVENTIONS ۴) از company-core | `{r}`، `wfRoleUsers` 07:23422-23432 |
| `user` | شخص مشخص | `{u}` |
| `position` | سمت سازمانی (company-core؛ در صورت فعال بودن `hr`، گسترش‌یافته) | `job` |
| `manager_of` | مدیر مستقیم درخواست‌کننده یا شخص موضوع سند | `{m:'mgr'}` |
| `org_role_in_unit` | نقش سازمانی محدود به کسانی که Scope واحدشان پروژه‌ی درخواست را می‌پوشاند | `{m:'umr'}` 07:32197-32204 |
| `dynamic:<key>` | Provider ماژول مالک، مثلاً مالک تعهد در پرداخت (بر اساس منبع: سفارش ← بازرگانی، پیمانکار ← مدیر پروژه، …) | `@own` 10:90-134، 10:181-197 |
| `unit_chain` | زنجیره‌ی تأیید پیکربندی‌شده‌ی واحد برای این نوع، هر نفر یک مرحله | `fch` 07:32869-32873 |

قواعد حل (هنگام ارسال، همه‌ی مراحل، Snapshot در `wf_stage_groups`/`wf_stage_group_members`):

1. درخواست‌کننده از همه‌ی گروه‌ها حذف می‌شود (07:32221). `skip_if_requester_in_role` (`sr`) حفظ می‌شود؛ اگر هیچ مرحله‌ی فعالی نماند، اولین مرحله‌ی `sr` به Fallback می‌رود (07:32230).
2. گروه خالی ← Fallback تعریف‌شده (پیش‌فرض: نقش «مدیر گردش کار شرکت»، بدون درخواست‌کننده؛ قدیمی: ادمین‌ها با پرچم `fb`). باز هم خالی ← **ارسال رد می‌شود** با خطای روشن، برای پولی و غیرپولی (قدیمی: غیرپولی به خود درخواست‌کننده می‌رسید، D-70). تأیید خود فقط با سیاست صریح `allow_self_when_no_other` در نسخه‌ی الگو، پیش‌فرض خاموش، با دلیل اجباری و Audit.
3. پس از ارسال، Snapshot فقط با اقدام صریح `reassign` (مجوز `workflow.request.reassign`، دلیل، Audit) یا وقتی عضویت یک شرکت‌کننده پایان می‌یابد تغییر می‌کند. تغییر نقش‌ها روی درخواست‌های جاری اثر ندارد (پیش‌بینی‌پذیری؛ همان سنجاق قدیمی).
4. گزینه‌های `merge` (تأیید قبلی همان شخص در مرحله‌ی بعد شمرده شود؛ پیش‌فرض روشن، 07:23504) و `same` (کسی که مرحله‌ی قبل را تأیید کرده در مرحله‌ی بعد نباشد، 07:23505) حفظ می‌شوند. **D-71:** تأیید یک نفر برای همه‌ی گروه‌هایی از همان مرحله که عضو آن است شمرده می‌شود.

### ۲-۴. اقدام‌ها

| اقدام | چه کسی | قاعده |
|---|---|---|
| `submit` | ماژول مالک از طرف درخواست‌کننده | یک درخواست باز برای هر Subject؛ دور تازه فقط وقتی دور قبل `returned` یا `withdrawn` است |
| `approve` | شرکت‌کننده‌ی معتبر مرحله‌ی جاری یا جانشین او | ترتیب کنترل بخش ۳-۲ |
| `review` | در مرحله‌ی `review` | «بررسی شد» بدون اختیار تأیید |
| `return` | همان | **دلیل اجباری** (07:23552)؛ دور تمام، سند باز می‌شود |
| `reject` | همان | دلیل و تأیید دوباره؛ پیشنهاد: **پایانی** (پرسش باز ۴) |
| `withdraw` | فقط درخواست‌کننده | فقط پیش از اولین تأیید، **در سرور** (قدیمی فقط رابط، E6 در wff §10) |
| `comment` | هر شرکت‌کننده و درخواست‌کننده | تغییر وضعیت نمی‌دهد |
| `override` (پرش مرحله) | دارنده‌ی `workflow.request.override` | دلیل اجباری؛ **هرگز روی درخواست خود** (قدیمی: فقط درخواست پولی خود، 07:23549) |
| `reassign` | دارنده‌ی `workflow.request.reassign` | دلیل اجباری؛ فقط مرحله‌ی جاری یا آینده |
| `cancel` | ماژول مالک (ابطال سند) یا سیستم | پایان بدون تصمیم |

### ۲-۵. مهلت، یادآوری، Escalation

هر مرحله: `sla` به روز یا ساعت کاری، تقویم (پیش‌فرض تقویم شرکت از `calendar`؛ گزینه: تقویم پروژه)، یادآوری‌ها (مثلاً ۱ روز پیش از سررسید و در سررسید)، و Escalation. `due_at` هنگام فعال شدن مرحله محاسبه و **ذخیره** می‌شود؛ تغییر بعدی تقویم فقط بر مراحل تازه اثر دارد. اقدام‌های Escalation: اعلان به نقش Escalation، افزودن او به‌عنوان شرکت‌کننده، یا `reassign` خودکار. **تصمیم خودکار (تأیید یا رد با گذشت زمان) وجود ندارد** (تفکیک وظایف). زبانه‌ی «پیگیری» قدیمی (`esc`، 07:23639) به‌صورت کارتابل پیگیری حفظ می‌شود. تقویم قدیمی (فقط جمعه تعطیل، 07:23480) به‌عنوان تقویم آماده عرضه می‌شود (D-04، D-73).

### ۲-۶. جانشینی (Delegation / Temporary Substitution)

| ویژگی | قدیمی (wff §4) | هدف |
|---|---|---|
| تعریف | جانشین، بازه‌ی تاریخ، نوع‌ها یا `*` | همان؛ بازه به لحظه‌ی UTC (ورودی تاریخ با منطقه‌ی زمانی شرکت)؛ `*` صریحاً «همه، شامل نوع‌های آینده» (حفظ، 07:23681) |
| محدودیت | بدون محدودیت مبلغ و پروژه | اختیاری: پروژه، واحد، سقف مبلغ؛ جانشین با **اختیار اصیل** عمل می‌کند، محدود به سقف جانشینی |
| ایجادکننده | فقط خود اصیل | اصیل، یا مدیر با `workflow.delegation.manage` (جانشینی موقت برای غایب) |
| جانشینی دوباره | ندارد | ندارد (حفظ) |
| چند جانشین هم‌پوشان | مجاز | مجاز (حفظ)؛ همه Task می‌گیرند |
| درخواست خود جانشین | ممنوع (07:23473) | ممنوع (حفظ) |
| لغو | `off` تأییدهای **گذشته** را هم باطل می‌کند (07:23467) | فقط آینده؛ اعتبار در لحظه‌ی اقدام سنجیده و ثبت می‌شود (**D-72**) |
| زمان اقدام | ساعت مرورگر (gap 5) | ساعت سرور (D-69) |
| دامنه | فقط موتور | همه‌ی تأییدها، چون همه روی موتورند |

هر اقدام جانشین `on_behalf_of` و `delegation_id` دارد و در تاریخچه «به جای …» نمایش داده می‌شود (07:23585). اتصال اختیاری: `hr` هنگام تأیید مرخصی **پیشنهاد** جانشینی می‌دهد؛ خودکار نیست.

### ۲-۷. اعلان‌ها

`workflow` فقط رویداد منتشر می‌کند (بخش ۱۱)؛ `notification` درون‌برنامه‌ای (همان رفتار قدیمی، 07:33042-33050) و کانال‌های دیگر طبق ترجیح کاربر را تحویل می‌دهد. مرحله‌ی `notify` («برای اطلاع»، 07:32247-32251) Task خواندنی می‌سازد و منتظر کسی نمی‌ماند.

## ۳. Approval Authority

### ۳-۱. مدل

سه مفهوم جدا (Master Prompt ۱۴): **Permission** (`procurement.purchase-request.approve`: آیا اصلاً این عمل را روی این نوع منبع در این Scope دارد؛ PERMISSION_MODEL)، **Workflow** (کدام مراحل و چه کسانی)، **Authority** (تا چه سقفی). قاعده‌ی Authority در `wf_authority_rules`:

| فیلد | معنا |
|---|---|
| موضوع | نقش در Scope، سمت، یا کاربر |
| دسته | Request Type یا دسته‌ی کسب‌وکاری (خرید، پرداخت، قرارداد، استخدام، …) |
| Scope | شرکت، Legal Entity، واحد، پروژه |
| سقف | `max_amount` + `currency`؛ `bulk_max_amount` برای تأیید گروهی (D-78) |
| اعتبار | `effective_from` / `effective_to`؛ هر تغییر = نسخه‌ی تازه |

اختیار مؤثر شخص = بیشینه‌ی قواعد معتبرش در آن دسته و Scope. مقایسه با `amount_routing` تبدیل‌شده به ارز قاعده با نرخ ذخیره‌شده در درخواست؛ اگر ارز یکی است، بدون تبدیل.

### ۳-۲. نحوه‌ی مشورت موتور

1. **ترتیب کنترل هنگام اقدام** (Master Prompt ۱۳-۶): Tenant و اشتراک و Entitlement ماژول ← عضویت ← Permission روی منبع موضوع ← Scope ← وضعیت (درخواست باز، مرحله‌ی جاری، شخص در گروه سنجاق‌شده یا جانشین معتبر) ← **Authority** (فقط اگر مرحله `requires_authority` دارد) ← سیاست‌ها (چهار چشم). شکست هر کدام = خطای RFC 9457 با نوع مشخص (`insufficient-authority`، `not-a-participant`، …).
2. **مسیر بر پایه‌ی اختیار:** مرحله‌ای از نوع `authority_ladder` با فهرست مرتب سطوح (مثلاً مدیر پروژه ← مدیر مالی ← مدیرعامل)؛ موتور پایین‌ترین سطحی را که اختیارش مبلغ را می‌پوشاند انتخاب و سطوح پایین‌تر را به‌صورت `review` نگه می‌دارد. جایگزین آستانه‌های ثابت A/B که همچنان پشتیبانی می‌شوند.
3. تأییدکننده‌ای که اختیار کافی ندارد می‌تواند «توصیه و ارجاع» کند: اقدام `review` ثبت و سطح بالاتر به مرحله افزوده می‌شود.
4. شناسه و نسخه‌ی قاعده‌ی به‌کاررفته روی Action ثبت می‌شود؛ تغییر قاعده فقط بر اقدام‌های بعدی اثر دارد (سناریوی ۱۰).

## ۴. ماشین وضعیت و مالکیت سند

### ۴-۱. درخواست (Request)

| از | رویداد | به |
|---|---|---|
| — | `submit` | `in_progress` (مرحله‌ی اول فعال) |
| `in_progress` | تکمیل آخرین مرحله | `approved` |
| `in_progress` | `return` | `returned` |
| `in_progress` | `reject` | `rejected` |
| `in_progress` | `withdraw` (پیش از اولین تأیید) | `withdrawn` |
| `in_progress` | `cancel` (ماژول مالک) | `cancelled` |
| `in_progress` | غیرفعال شدن ماژول یا پایان اشتراک | `suspended` ← با فعال شدن دوباره `in_progress` |

`approved`، `rejected`، `withdrawn`، `returned`، `cancelled` پایانی‌اند. ارسال دوباره پس از `returned` یا `withdrawn` = **درخواست تازه** با `round + 1` و `previous_request_id` برای همان Subject. «آخرین دور» از زنجیره‌ی همان Subject خوانده می‌شود، نه بیشینه‌ی دور بین همه‌ی کاربران (رفع gap 2). وضعیت `chg` و `gone` قدیمی (07:23492) حذف می‌شوند: سند قفل است و تغییر یا حذفش فقط از راه `cancel` ماژول مالک.

### ۴-۲. مرحله و Task

مرحله: `pending ← active ← completed | skipped(condition | requester_role | notify) | overridden | closed` (`closed` وقتی دور با برگشت یا رد پایان می‌یابد). Task: `open ← done(approved | reviewed | returned | rejected) | void` (مرحله توسط دیگران تکمیل شد یا دور بسته شد) `| reassigned`.

وضعیت **ذخیره** می‌شود (برای کارتابل و گزارش)، ولی همیشه با تابع خالص `deriveState(route, actions)` (منتقل‌شده از `wfState` 07:23487-23519) برابر است: هر اقدام در تراکنش، وضعیت را از مسیر سنجاق‌شده و فهرست اقدام‌ها از نو محاسبه و ذخیره می‌کند؛ یک کار روزانه‌ی `jobs` برابری را برای درخواست‌های باز بررسی و ناهمخوانی را گزارش می‌کند. به این ترتیب تست‌های مرجع قدیمی روی همان تابع اجرا می‌شوند.

### ۴-۳. مالکیت سند، قفل و ویرایش پس از تأیید

1. **ارسال:** ماژول مالک در تراکنش خودش سند را اعتبارسنجی، Snapshot و Freeze می‌کند (D-29)، وضعیت را `in_approval` می‌گذارد، `subject_hash` می‌سازد و `workflow.startRequest(tx, …)` را در **همان تراکنش** (Unit of Work مشترک Kysely) صدا می‌زند. هر ماژول فقط جدول خودش را می‌نویسد (Blueprint ۱).
2. **قفل:** تا وقتی درخواست باز است، ماژول مالک هر ویرایش و حذف را در سرور رد می‌کند (Guard وضعیت؛ معادل D-66 برای کارکرد). قفل در خود ماژول است چون وضعیت سند مال اوست.
3. **تصمیم:** با تکمیل یا رد، `workflow` در همان تراکنش اقدام رویداد `workflow.request.decided` (`outcome: approved | rejected`) را در `sys_outbox` می‌نویسد. `returned`، `withdrawn` و `cancelled` رویداد خودشان را دارند. ماژول مالک مصرف‌کننده‌ی Idempotent است (کلید: شناسه‌ی رویداد) و وضعیت سند و اثرها را اعمال می‌کند (مثلاً سفارش ← `procurement.po.approved` ← تعهد در `finance`). Dispatcher بلافاصله پس از Commit در همان درخواست HTTP اجرا می‌شود و Cron باقی‌مانده‌ها را برمی‌دارد (FEASIBILITY_SPIKE ۵). رفع gap 8 و `wfApply` روی مرورگر تأییدکننده (07:23558-23567).
4. **ویرایش پس از تأیید = نسخه‌ی تازه:** نسخه‌ی تأییدشده تغییرناپذیر است؛ ماژول مالک Revision N+1 می‌سازد که درخواست تازه می‌گیرد (D-28، D-79). «لغو تأیید و برگشت» گزارش روزانه (07:5477) و «بازگشت به پیش‌نویس با تغییر امضا» در صورت‌وضعیت پیمانکار (wff §8) هر دو به «بازگشایی ثبت‌شده با Revision تازه» تبدیل می‌شوند و ماژول مالک اثرهای پایین‌دستی را با رویداد جبران می‌کند.

## ۵. سرویس فرم (`forms`)

### ۵-۱. مدل و مالکیت

دو دسته: (الف) **فرم عمومی** که شرکت می‌سازد؛ مالک داده `forms` است (`frm_submissions`). (ب) **فرم ماژول**: ماژول مالک رکورد کسب‌وکاری را نگه می‌دارد (مثلاً مرخصی در `hr`) و از `forms` فقط تعریف چیدمان و فیلدهای سفارشی را می‌گیرد. هر دو روی `workflow` تأیید می‌شوند. ۲۹ نوع قدیمی (wff §6) به‌عنوان **الگوی آماده‌ی ماژول مالک** عرضه می‌شوند (پیشنهاد؛ تأیید در پرسش باز ۱۱):

| ماژول مالک | کدهای قدیمی | تأیید |
|---|---|---|
| `hr` | lv مرخصی، ms مأموریت، mr گزارش و هزینه‌ی مأموریت (پولی)، ot اضافه‌کار، ad مساعده (پولی)، pn جریمه، sw جابه‌جایی شیفت، st تسویه، hi درخواست استخدام، ec قرارداد کار، trd تردد دستی، ks کسر کار | همه روی موتور؛ `ks` از زنجیره‌ی قدیمی منتقل می‌شود (پرسش ۳) |
| `finance` | pc صورت هزینه‌ی تنخواه (پولی)، pq درخواست تنخواه (پولی)، pd برگشت تنخواه (پولی)، pk ارسال مدارک تنخواه | pk بدون تأیید (`ap:false`) |
| `procurement` | pr درخواست خرید (پولی) | نوع `procurement.purchase-request` |
| `engineering` | tr ترانسمیتال (۷ روز)، rf RFI (۷)، ma تأیید مصالح (۷)، mt روش اجرا (۷) | تأیید داخلی روی موتور؛ چرخه‌ی پاسخ کارفرما در `engineering` |
| `hse-quality` | ir درخواست بازرسی (۲)، nc NCR (۷)، pl پانچ‌لیست (۷) | همان |
| `contracts` | pa درخواست تحویل موقت (۱۰) | همان |
| `project-controls` | cpr گزارش پیشرفت به کارفرما، sp ارسال برنامه (۲۱) | منتقل از زنجیره‌ی قدیمی (پرسش ۳) |
| `correspondence` | mn صورتجلسه (حاضران اجباری)، si دستور کار واردشده (`inc`) | بدون تأیید (`fmNeedAp` 07:6887)؛ ثبت دبیرخانه |

اعداد داخل پرانتز مهلت پاسخ کارفرما در تعریف قدیمی است و پیش‌فرض الگو می‌ماند. پرچم پولی (wff §5: `ad pc mr pq pd` + `pr`) به `money: true` در Request Type نگاشت می‌شود.

### ۵-۲. طرح تعریف فرم

تعریف JSON سازگار با Zod؛ در `packages/shared` به طرح Zod Compile و در سرور و مرورگر یکسان اجرا می‌شود؛ هیچ کد دلخواهی در تعریف نیست:

```ts
type FormDefinition = {
  schemaVersion: 1; typeKey: string; ownerModule: ModuleId;
  title: { fa: string; en?: string };
  fields: Array<{ key: string; type: 'text'|'textarea'|'number'|'money'|'quantity'|'date'|'datetime'|'select'|'multiselect'
      |'boolean'|'person'|'project'|'org-unit'|'partner'|'file'|'table';
    label: Localized; required?: boolean; min?: number; max?: number; options?: Option[];
    columns?: FieldDef[]; minRows?: number; visibleIf?: ConditionAst; sensitive?: boolean }>;
  rules?: Array<{ expr: ConditionAst; message: Localized }>;      // مثل «جمع ردیف‌ها > ۰» (07:7182)
  approval?: { requestType: string; money: boolean; amountField?: string } | false;
  numbering?: { sequenceKey: string; trigger: 'submit' };
  attachments?: { requiredWhen?: ConditionAst; maxFiles?: number };  // «ردیف هزینه: اسکن یا شماره‌ی رسید» (07:7183)
  external?: { responseDueDays: number };                           // چرخه‌ی کارفرما در ماژول مالک
};
```

- **نسخه‌بندی:** مثل الگوی گردش کار؛ هر ثبت به `form_version_id` سنجاق است؛ افزودن فیلد = نسخه‌ی تازه؛ ثبت‌های قدیمی Migration نمی‌خواهند.
- **پیوست:** فقط شناسه‌ی فایل از `documents` (مسیر Tenant، بررسی مجوز، نشانی امضاشده؛ TENANCY_MODEL ۴).
- **شماره:** `numbering` با ثبت اتمیک در اولین ارسال (زمان قدیمی حفظ، 07:7190؛ **D-74**). الگوی پیش‌فرض همان قالب قدیمی `<سال>-<کد پروژه>-<کد شرکت>-<دیسیپلین، پیش‌فرض GN>-<کد نوع>-<۴ رقم>` (08:7642-7646)، ولی دنباله به تفکیک سال، پروژه و نوع. ویرایش فرم ارسال‌شده شماره را نگه می‌دارد (07:7033).
- **ثبت دبیرخانه:** `correspondence` رویدادهای `forms.submission.submitted` / `approved` یا رویداد ماژول مالک را مصرف و طبق محرک تنظیم‌شده (ارسال، تأیید نهایی، ارسال به کارفرما؛ 08:6791-6996) ثبت می‌کند.

## ۶. نگاشت رفتارهای قدیمی

ستون «کلاس»: **حفظ** / **اصلاح** (با شناسه‌ی Deviation؛ «جدید» = باید در Deviation Register ثبت شود) / **تأیید مالک**.

| # | رفتار قدیمی (منبع) | هدف | کلاس |
|---|---|---|---|
| 1 | الگو با نسخه‌ها و پیش‌نویس در یک سند قابل نوشتن از مرورگر (wff §1، gap 14) | ردیف‌های جدا، انتشار تراکنشی، نسخه‌ی تغییرناپذیر | اصلاح D-69 |
| 2 | نسخه و مسیر حل‌شده هنگام ارسال سنجاق می‌شوند (07:23541) | همان، ولی در جدول سرور، نه سند درخواست‌کننده | حفظ؛ اصلاح gap 1 (D-69) |
| 3 | مراحل ترتیبی؛ موازی = چند گروه در یک مرحله با `one/all/min` (07:23507-23509) | همان | حفظ |
| 4 | طراح Flowchart به مراحل خطی Compile می‌شود (07:32264-32276) | همان | حفظ |
| 5 | شرط‌های `amt fx pid kind reqr ff ctrCeo all not` (07:32159-32174) | همان در AST؛ `kind` office/prj ← `scope_kind` (ADR-005)؛ `ctrCeo` ← پرچم Context ماژول | حفظ |
| 6 | مقایسه‌ی مبلغ با معادل ریالی به نرخ امروز (07:23833) | نرخ لحظه‌ی ارسال، ذخیره در درخواست | اصلاح (جدید؛ هم‌راستا با D-45 و D-60) |
| 7 | شرط‌های `sc nsc scA` مسیر پرداخت هرگز ارزیابی نمی‌شوند (wff یافته‌ی ۲، F-02، تست `12` بخش W) | ارزیابی در سرور، با تست | اصلاح **D-77**؛ مسیرهای کوتاه‌تر حاصل: **تأیید مالک** (پرسش ۲) |
| 8 | حالت «فقط مالک» `WF_OWN_ONLY = true` همه‌ی مراحل را به مالک برنامه می‌دهد (08:1862-1885) | حذف | اصلاح **D-70**؛ عمدی یا موقت بودن: **تأیید مالک** (پرسش ۱) |
| 9 | تأیید خودکار درخواست خود مالک هنگام ارسال و در شروع برنامه (08:1887-1914) | حذف؛ چهار چشم | اصلاح D-70 |
| 10 | حذف درخواست‌کننده از گروه‌ها، `sr`، احیای اولین مرحله‌ی `sr` (07:32221-32230) | همان | حفظ |
| 11 | گروه خالی ← ادمین‌ها؛ باز خالی ← غیرپولی به خود درخواست‌کننده، پولی رد (07:32231) | Fallback قابل تنظیم؛ باز خالی ← رد برای هر دو؛ تأیید خود فقط با سیاست صریح | Fallback حفظ؛ تأیید خود اصلاح D-70 |
| 12 | اعضای نقش: پروژه ← شرکت ← ادمین ← تنظیم سرپرست/مدیر پروژه **فقط اگر پروژه باز باشد** ← `job` ← مدیرعامل = مالکان (07:23422-23432) | نقش در Scope از company-core، مستقل از وضعیت مرورگر | اصلاح D-69، D-30 |
| 13 | `fch`: زنجیره‌ی واحد + درج سرپرست و مدیر پروژه پیش از اولین فرد دفتر مرکزی (`job` hq/ceo)؛ تنظیم بی‌نسخه (07:32488-32504، 07:9588-9601) | `wf_approver_chains` نسخه‌دار با تاریخ مؤثر؛ درج مدیریت کارگاه = مرحله‌ی صریح الگو به‌جای تشخیص «دفتر مرکزی» | منطق حفظ؛ نسخه و تشخیص اصلاح (ADR-005) |
| 14 | `merge`، `same`؛ `min` افراد متمایز (07:23504-23509؛ G0/G1) | همان | حفظ |
| 15 | تأیید فقط برای اولین گروه منطبق شمرده می‌شود (gap 10، `H1`) | برای همه‌ی گروه‌های شخص | اصلاح **D-71** |
| 16 | وضعیت در هر خواندن از ارسال + اقدام‌ها محاسبه می‌شود (`wfState`) | تابع خالص + وضعیت ذخیره‌شده‌ی برابر (۴-۲) | حفظ |
| 17 | بازپس‌گیری فقط پیش از اولین تأیید، فقط در رابط؛ رکورد `wd` حتی پس از تأیید برنده است (E6) | اجرای قاعده در سرور | اصلاح D-69؛ **تأیید مالک** (پرسش ۴) |
| 18 | برگشت با دلیل و ارسال دوباره (07:23552، 07:23597) | همان، دور تازه | حفظ |
| 19 | رد فقط در رابط پایانی است (gap 9) | پیشنهاد: پایانی در سرور | **تأیید مالک** (پرسش ۴) |
| 20 | پرش مرحله توسط ادمین با دلیل، نه روی درخواست پولی خود (07:23549) | مجوز `override`، دلیل، هرگز روی درخواست خود؛ فقط از کسی که **در لحظه‌ی اقدام** مجاز بود (F5a/F5b) | حفظ با سخت‌گیری D-70، D-72 |
| 21 | تغییر سند پس از ارسال ← `chg`؛ بررسی فقط وقتی پروژه باز است (gap 3، gap 4) | قفل سرور + `subject_hash`؛ تغییر فقط با `cancel` | اصلاح D-69، D-29 |
| 22 | اثر تأیید نهایی روی مرورگر تأییدکننده یا اولین بازکننده‌ی پروژه (gap 8) | Outbox + مصرف‌کننده‌ی Idempotent | اصلاح D-69 (اصل D-58، D-76) |
| 23 | مهلت روزکاری با جمعه‌ی ثابت، بدون تعطیلات؛ «دیرکرد» فقط نمایشی؛ Escalation فقط فهرست (07:23480، 07:23639) | `calendar`، یادآوری، Escalation؛ تقویم قدیمی به‌عنوان Preset | اصلاح **D-73** (D-04) |
| 24 | اعلان فقط درون‌برنامه‌ای (wff §3) | درون‌برنامه‌ای + کانال‌های `notification` | حفظ و گسترش |
| 25 | جانشینی (wff §4)؛ لغو، تأییدهای گذشته را باطل می‌کند | جدول ۲-۶ | حفظ؛ لغو اصلاح **D-72** |
| 26 | زمان اقدام از ساعت کاربر (gap 5)؛ بازنویسی تصمیم و حذف تأیید (gap 6)؛ جایگزینی درخواست دیگران با دور بالاتر (gap 2) | ساعت سرور، تاریخچه‌ی فقط افزودنی، دور از زنجیره‌ی Subject | اصلاح D-69، D-72 |
| 27 | زنجیره‌ی قدیمی فرم برای `ks`، `cpr`، `sp` (wff یافته‌ی ۳)؛ وضعیت وابسته به بیننده وقتی زنجیره خالی است (gap 11) | همه روی موتور؛ وضعیت فقط از سرور | **تأیید مالک** (پرسش ۳)؛ gap 11 اصلاح D-69 |
| 28 | تفکیک وظایف قدیمی: فرم پولی خود قابل تأیید نیست، فرم غیرپولی خود با دلیل (`SOD_MONEY` 07:23280-23291) | چهار چشم برای همه | اصلاح D-70 |
| 29 | حذف ← «ابطال با دلیل» پس از هر ردپا (07:23237-23261) | همان (CONVENTIONS ۲: سند تأییدشده حذف نمی‌شود) | حفظ |
| 30 | گزارش روزانه: گزارش‌دهنده ← تأییدکننده‌ی واحد؛ آخرین اقدام برنده؛ اعتبار با فهرست دسترسی **فعلی**، وابسته به `rev` نه محتوا (gap 12)؛ گزارش خود جز ادمین تأییدشدنی نیست؛ قفل دوره (wff §7) | نوع `site.daily-report` روی موتور، Resolver `unit_approvers` از ماتریس «مسئولان گزارش» در `site`؛ اعتبار در لحظه‌ی اقدام؛ `subject_hash`؛ گزارش خود هرگز (حتی ادمین)؛ قفل دوره Guard ماژول `site` | منطق حفظ؛ اصلاح D-72، D-70 |
| 31 | ویرایش گزارش ارسال‌شده توسط مالک به‌عنوان تأییدکننده (`aed`، 07:26947-26957) | پیشنهاد: فقط «برگشت با پیشنهاد اصلاح» یا Revision تازه با اعلان به نویسنده | **تأیید مالک** (پرسش ۸) |
| 32 | کارکرد ماهانه: پیش‌نویس ← ارسال ← مدیر پروژه ← دفتر مرکزی؛ برگشت؛ بازگشایی؛ نهایی حقوق فقط پس از تأیید؛ پروژه‌ی دفتری بدون گردش (C-115، timesheet §5) | نوع `hr.timesheet` با الگوی آماده‌ی همان مراحل؛ Snapshot تغییرناپذیر در تأیید؛ قفل سرور؛ «بدون گردش» با شرط `scope_kind` | مراحل حفظ؛ اصلاح D-65، D-66، ADR-005 |
| 33 | صورت‌وضعیت پیمانکار، تأیید مدیریت پیش از ارسال به کارفرما (`mga`، PM `sr` ← CEO با `ctrCeo`)، تنخواه، تأییدهای HQ پس از فرم‌های HR، دفتر توقفات، آمار رفاهی، نامه‌ی صادره (wff §8) | همه الگوی آماده روی موتور؛ وضعیت‌های فیلدی قابل نوشتن (gap 13) حذف | منطق حفظ؛ اصلاح D-69 |
| 34 | مسیر پرداخت: `@own` بر اساس منبع، آستانه با کل تعهد (10:90-171) | Provider پویا و `amount_routing` ماژول `finance` | حفظ |
| 35 | تأیید گروهی آزادسازی از فیلد هرگز نوشته‌نشده می‌خواند، هر مرحله‌ی جاری را تأیید و شماره‌گذاری را رد می‌کند (F-03) | `bulkAct` فقط برای مرحله‌ی مشخص، زیر `bulk_max_amount` Authority، با شماره‌گذاری | اصلاح **D-78** |
| 36 | چاپ دستور پرداخت زنجیره‌ی تأیید را خالی نشان می‌دهد (F-14) | چاپ از `getHistory` | اصلاح (جدید) |
| 37 | کارتابل یکپارچه‌ی همه‌ی مسیرها (07:15947-15977) | یک کارتابل از `wf_tasks` | حفظ |
| 38 | انواع `pr po pay mex mga pbrk prq fm_*` (wff §5)؛ تداخل نام `prq` (نتیجه‌ی استعلام) با `prqL` (درخواست پرداخت)؛ `tst` بی‌ثبت | `procurement.purchase-request`، `procurement.po`، `finance.payment-request`، `finance.invoice-match-exception`، `contracts.management-approval`، `hr.salary-structure`، `procurement.rfq-award`؛ `tst` منتقل نمی‌شود | حفظ با نام‌گذاری CONVENTIONS |

## ۷. مدل اجرا

| موضوع | طراحی |
|---|---|
| انتقال مرحله | **هم‌زمان** در تراکنش درخواست HTTP: قفل ردیف `wf_requests` (`SELECT … FOR UPDATE`) ← کنترل‌های ۳-۲ ← درج Action ← `deriveState` ← به‌روزرسانی مرحله و Taskها و `version` ← درج رویدادها در `sys_outbox` ← Commit ← Dispatch |
| هم‌زمانی | اقدام‌ها با قفل ردیف کوتاه سریال می‌شوند (دو تأیید هم‌زمان آخرین گروه‌های `all` هر دو ثبت و یک بار تکمیل). ویرایش تعریف، جانشینی و قاعده‌ی Authority با `ETag` / `If-Match` روی `version` (CONVENTIONS ۶). اقدام کاربر `expectedRound` و `stageId` می‌فرستد؛ ناهمخوانی = ۴۰۹ |
| Idempotency | `Idempotency-Key` برای `submit` و `act` (جدول `sys_`)؛ قید یکتای `(tenant_id, request_id, stage_id, actor_id, decision)` برای تصمیم‌ها؛ یک درخواست باز برای هر Subject با ستون `open_guard` (کلید Subject وقتی باز، `NULL` وقتی بسته) و ایندکس یکتا (MariaDB ایندکس جزئی ندارد) |
| زمان‌سنج‌ها | فعال شدن مرحله، کارهای `workflow.stage.reminder` و `workflow.stage.deadline` را در `jobs` با `run_at` می‌گذارد؛ Cron هر دقیقه برمی‌دارد. Handler Idempotent: اگر مرحله دیگر فعال نیست یا `activation_id` فرق دارد، کاری نمی‌کند. اجرای Escalation خودش یک تراکنش + Outbox است |
| مصرف رویداد | مصرف‌کننده‌ها با شناسه‌ی رویداد Idempotent؛ شکست ← تلاش دوباره با Backoff و هشدار؛ سند در رابط «تأییدشده، در حال اعمال» |
| ساعت | فقط ساعت سرور، `DATETIME(3)` UTC |
| بار | کارتابل با ایندکس `(tenant_id, assignee_id, status, due_at)`؛ بدون Polling سنگین (ADR-007: بدون WebSocket؛ شمارنده‌ها با Polling سبک یا SSE) |

## ۸. چند Tenant و چرخه‌ی عمر ماژول

- همه‌ی جدول‌های `wf_` و `frm_` جدول Tenant هستند: `tenant_id` اول، کلید `(tenant_id, id)`، همه‌ی کلیدهای خارجی ترکیبی (CONVENTIONS ۲). کارهای `jobs` و رویدادها `tenant_id` دارند (TENANCY_MODEL ۴).
- **کاتالوگ Request Typeها کد است، نه داده:** از Manifest ماژول‌ها در شروع برنامه ثبت می‌شود (کلید، طرح Context، Providerها، الگوی آماده با نسخه).
- **فعال شدن ماژول:** `workflow` و `forms` رویداد فعال شدن (نام نهایی در SUBSCRIPTION_MODEL) را مصرف و الگوهای آماده را به‌عنوان نسخه‌ی ۱ منتشرشده در Tenant **کپی** می‌کنند (`origin: shipped`، `template_ref: <module>@<version>`). ویرایش شرکت = نسخه‌ی تازه (Fork). الگوی آماده‌ی نسخه‌ی بعدی ماژول خودکار اعمال نمی‌شود؛ «به‌روزرسانی موجود» با مقایسه نمایش داده و با انتشار مدیر اعمال می‌شود. فعال شدن دوباره نسخه‌ها را دوباره کپی نمی‌کند (Idempotent با `template_ref`).
- **غیرفعال شدن ماژول یا پایان اشتراک:** تعریف‌ها و تاریخچه فقط‌خواندنی و قابل Export؛ `startRequest` برای نوع‌های آن ماژول رد (کنترل Entitlement)؛ درخواست‌های جاری `suspended`: اقدام پذیرفته نمی‌شود، زمان‌سنج‌ها متوقف، Taskها از کارتابل فعال بیرون ولی در تاریخچه. فعال شدن دوباره ← `in_progress` و `due_at` با کسر مدت توقف از نو. اینکه در Grace Period اجازه‌ی تکمیل داده شود: پرسش ۶.
- **نبود ماژول اختیاری:** Resolverهای وابسته به `hr` به سمت پایه‌ی company-core برمی‌گردند؛ Context بدون پروژه `null` است (۲-۲). هیچ تعریفی به خاطر نبود ماژول اختیاری خطای اجرا نمی‌دهد (Master Prompt ۱۵-۳)؛ انتشار تعریفی که Resolver ماژول غیرفعال را لازم دارد رد می‌شود.

## ۹. Audit Trail

- `wf_actions` **فقط افزودنی**: کاربر پایگاه داده‌ی برنامه روی این جدول مجوز `UPDATE` و `DELETE` ندارد (Grant در سطح جدول). اصلاح یک نظر = نظر تازه.
- هر Action: `actor_id`، `on_behalf_of`، `delegation_id`، `acted_at` (سرور، UTC)، `action`، `stage_id`، `round`، `comment` / `reason`، `ip`، `user_agent`، `session_ref` (هش)، `definition_version_id`، `authority_rule_id` + نسخه، `subject_hash`، `idempotency_key`، و `prev_hash` / `hash` (زنجیره‌ی هش برای هر درخواست، نشانه‌ی دستکاری).
- رویدادهای مدیریتی (انتشار و بازنشستگی تعریف، ایجاد و لغو جانشینی، تغییر Authority، `override`، `reassign`، `suspend`) علاوه بر جدول خودشان به `audit` (`aud_`) می‌روند.
- نگهداری: تا وقتی داده‌ی Tenant نگهداری می‌شود حذف نمی‌شود؛ جزو Export Tenant. IP داده‌ی شخصی است و تابع سیاست نگهداری SECURITY_ARCHITECTURE.

## ۱۰. جدول‌های مورد نیاز

همه با `tenant_id BINARY(16)` اول، کلید `(tenant_id, id)`، UUIDv7، ستون‌های استاندارد (`created_*`، `updated_*`، `version`). جدول‌های فقط افزودنی `updated_*` ندارند. تجمیع نهایی در DATA_MODEL.

| جدول | ستون‌های کلیدی | هدف |
|---|---|---|
| `wf_definitions` | `request_type`، `name`، `status`، `current_version_id`، `origin`، `template_ref`؛ یکتا `(tenant_id, request_type, name)` | الگو برای هر نوع |
| `wf_definition_versions` | `definition_id`، `version_no`، `status` (draft/published/retired)، `designer_graph` JSON، `compiled_stages` JSON، `thresholds` JSON، `options` JSON (merge، same، سیاست تأیید خود، سیاست تغییر)، `published_at/by`، `note`؛ یکتا `(tenant_id, definition_id, version_no)` | نسخه‌ی تغییرناپذیر |
| `wf_approver_chains` | `scope_type`، `scope_id`، `request_type`، `version_no`، `effective_from/to` | زنجیره‌ی واحد (جانشین `fch` بی‌نسخه) |
| `wf_approver_chain_members` | `chain_id`، `seq`، `member_kind`، `member_ref` | اعضای مرتب زنجیره |
| `wf_requests` | `request_type`، `subject_module`، `subject_type`، `subject_id`، `subject_revision`، `subject_hash`، `subject_title`، `requester_id`، `definition_version_id`، `round`، `previous_request_id`، `status`، `current_stage_seq`، `amount`، `currency`، `amount_routing`، `amount_base`، `base_currency`، `fx_rate`، `fx_rate_date`، `fx_source`، `project_id`، `org_unit_id`، `legal_entity_id`، `context` JSON (Snapshot)، `open_guard` (یکتا)، `submitted_at`، `decided_at`، `outcome` | نمونه‌ی درخواست (هر دور یک ردیف) |
| `wf_request_stages` | `request_id`، `seq`، `stage_key`، `kind`، `completion_rule`، `min_count`، `requires_authority`، `status`، `skip_reason`، `activation_id`، `activated_at`، `due_at`، `completed_at`، `sla` JSON، `escalation` JSON | مسیر حل‌شده و وضعیت مرحله |
| `wf_stage_groups` | `stage_id`، `group_index`، `label`، `resolver_kind`، `resolver_ref`، `fallback_used`، `self_allowed` | گروه‌های سنجاق‌شده |
| `wf_stage_group_members` | `group_id`، `user_id`؛ کلید `(tenant_id, group_id, user_id)` | Snapshot افراد |
| `wf_tasks` | `request_id`، `stage_id`، `assignee_id`، `via_delegation_id`، `kind`، `status`، `due_at`، `acted_at`؛ ایندکس `(tenant_id, assignee_id, status, due_at)` | کارتابل و پیگیری |
| `wf_actions` | `request_id`، `stage_id`، `round`، `action`، `actor_id`، `on_behalf_of`، `delegation_id`، `comment`، `reason`، `authority_rule_id`، `authority_rule_version`، `definition_version_id`، `subject_hash`، `acted_at`، `ip`، `user_agent`، `session_ref`، `idempotency_key`، `prev_hash`، `hash` | تاریخچه‌ی فقط افزودنی |
| `wf_delegations` | `principal_id`، `delegate_id`، `valid_from`، `valid_to`، `all_types`، `request_types` JSON، `project_id`، `org_unit_id`، `max_amount`، `currency`، `note`، `cancelled_at/by` | جانشینی |
| `wf_authority_rules` | `subject_kind`، `subject_ref`، `category`، `scope_type`، `scope_id`، `currency`، `max_amount`، `bulk_max_amount`، `version_no`، `effective_from/to`، `status` | Approval Authority |
| `frm_form_types` | `type_key`، `owner_module`، `origin`، `template_ref`، `status`، `current_version_id` | نوع فرم |
| `frm_form_versions` | `form_type_id`، `version_no`، `definition` JSON، `status`، `published_at/by`؛ یکتا `(tenant_id, form_type_id, version_no)` | تعریف نسخه‌دار |
| `frm_submissions` | `form_type_id`، `form_version_id`، `subject_module`، `subject_id` (برای فرم ماژول، تهی برای فرم عمومی)، `project_id`، `org_unit_id`، `number`، `status`، `revision`، `data` JSON، `author_id`، `submitted_at`، `workflow_request_id` | داده‌ی فرم عمومی و فیلدهای سفارشی فرم ماژول |

زمان‌سنج‌ها در جدول‌های `job_`، پیوست‌ها در `doc_`، شماره‌ها در `num_` و رویدادها در `sys_outbox` هستند. اینکه فیلدهای `data` برای گزارش به ستون یا ایندکس کلید-مقدار ارتقا یابند تصمیم DATA_MODEL است.

## ۱۱. رابط ماژول‌ها و رویدادها

```ts
interface WorkflowService {
  registerRequestType(spec: RequestTypeSpec): void;              // از Manifest، در شروع برنامه
  previewRoute(input: StartRequestInput): Promise<RoutePreview>;   // پیش‌نمایش مسیر پیش از ارسال
  startRequest(tx: Tx, input: StartRequestInput): Promise<RequestRef>;
  act(ctx: ActorCtx, input: { requestId: Uuid; expectedRound: number; stageId: Uuid;
        action: 'approve'|'review'|'return'|'reject'|'comment'|'override'|'reassign';
        comment?: string; reason?: string; reassignTo?: Uuid; idempotencyKey: string }): Promise<RequestState>;
  withdraw(ctx: ActorCtx, requestId: Uuid, reason?: string): Promise<RequestState>;
  cancelRequest(tx: Tx, requestId: Uuid, reason: string): Promise<void>;   // فقط ماژول مالک Subject
  bulkAct(ctx: ActorCtx, input: { stageKey: string; requestIds: Uuid[]; action: 'approve' }): Promise<BulkResult>;
  getRequestState(requestId: Uuid): Promise<RequestState>;
  getHistory(requestId: Uuid): Promise<ActionView[]>;
  getInbox(ctx: ActorCtx, q: { kind?: 'todo'|'info'|'followup'|'mine'; requestType?: string;
        projectId?: Uuid; cursor?: string }): Promise<Page<InboxItem>>;
  checkAuthority(ctx: ActorCtx, category: string, amount: Money, scope: ScopeRef): Promise<AuthorityResult>;
}
type StartRequestInput = { requestType: string; requesterId: Uuid; idempotencyKey: string;
  subject: { module: ModuleId; type: string; id: Uuid; revision: number; hash: string; title: string; number?: string };
  context: { amount?: Money; amountForRouting?: Money; projectId?: Uuid; orgUnitId?: Uuid; legalEntityId?: Uuid;
             fields?: Record<string, string|number|boolean|null> } };
type RequestTypeSpec = { key: string; module: ModuleId; money: boolean; contextSchema: ZodSchema;
  participantProviders?: Record<string, (ctx) => Promise<Uuid[]>>; approvePermission: string; defaultTemplate: TemplateRef };
```

Endpointها (API_STRATEGY): `/api/v1/workflow/requests/{id}`، `/api/v1/workflow/requests/{id}/actions`، `/api/v1/workflow/inbox`، `/api/v1/workflow/definitions`، `/api/v1/workflow/delegations`، `/api/v1/workflow/authority-rules`، `/api/v1/forms/types`، `/api/v1/forms/submissions`. مجوزهای خود سرویس (PERMISSION_MODEL): `workflow.definition.manage`، `workflow.definition.publish`، `workflow.authority.manage`، `workflow.delegation.manage`، `workflow.request.override`، `workflow.request.reassign`، `forms.type.manage`، `forms.submission.create`. مجوز تأیید هر نوع مال ماژول مالک است (`approvePermission`).

| رویداد منتشرشده | Payload اصلی | مصرف‌کننده‌ی نمونه |
|---|---|---|
| `workflow.request.submitted` | request، subject، requester | notification |
| `workflow.stage.activated` / `workflow.task.assigned` | stage، assignees، due_at | notification |
| `workflow.request.decided` | request، subject، `outcome` (approved/rejected)، round، decided_at | ماژول مالک Subject (Blueprint ۵) |
| `workflow.request.returned` / `.withdrawn` / `.cancelled` / `.suspended` | request، subject، reason | ماژول مالک (باز کردن قفل)، notification |
| `workflow.task.reminded` / `workflow.stage.escalated` | stage، targets | notification |
| `workflow.definition.published`، `workflow.delegation.created` / `.cancelled`، `workflow.authority-rule.changed` | شناسه و نسخه | audit |
| `forms.submission.submitted` / `.approved` / `.rejected`، `forms.form-type.published` | submission، type_key | correspondence، reporting |

| رویداد مصرف‌شده | اثر |
|---|---|
| فعال یا غیرفعال شدن ماژول، پایان یا تمدید اشتراک (نام در SUBSCRIPTION_MODEL) | کپی الگو؛ `suspended` / ادامه (بخش ۸) |
| پایان عضویت کاربر (company-core / identity) | Taskهای باز او به Fallback یا Escalation؛ جانشینی‌هایش لغو |
| `hr.leave.approved` (اختیاری) | پیشنهاد جانشینی |
| `workflow.request.decided` (در خود `forms`) | `forms.submission.approved` / `rejected` برای فرم عمومی |

## ۱۲. تست‌های اجباری

| گروه | مورد و شرط پذیرش |
|---|---|
| Golden (ADR-002) | سناریوی wff §10 (`tests/characterization/browser/11_workflow`) روی `resolveRoute` و `deriveState` در `packages/domain` با پیکربندی سازگار قدیمی: A (`R1`–`R3`)، B (`E0`–`E5`، `E6b`)، C (`F0`–`F5b`) و G (`G0`، `G1`) **همان خروجی**. استثناهای ثبت‌شده: `R4a` ← رد ارسال (D-70)؛ `E6` ← بازپس‌گیری پس از تأیید در نوشتن رد می‌شود (D-69)؛ بخش D (`R5`، `R6`، `H2`) حذف (D-70)؛ `H1` ← تست تازه‌ی D-71 (یک نفر در دو گروه مرحله‌ی `all` را کامل می‌کند). `F0` با Preset «فقط جمعه» همان ۳ روز |
| شرط مسیر پرداخت | تست `12` بخش W: `sc`، `nsc`، `scA` در شرایط ناهمخوان `false` (D-77)؛ ماتریس منبع پرداخت × مبلغ × مسیر مورد انتظار |
| سناریوی ۹ (تغییر Workflow) | انتشار v2 هنگامی که درخواست‌ها روی v1 در جریان‌اند: جاری‌ها روی v1 تمام می‌شوند، تازه‌ها روی v2؛ `restart_unstarted` فقط بی‌اقدام‌ها را جابه‌جا می‌کند؛ ویرایش نسخه‌ی منتشرشده رد؛ دو انتشار هم‌زمان ← یکی موفق |
| سناریوی ۱۰ (تغییر Authority) | کاهش سقف: اقدام بعدی بالای سقف تازه `insufficient-authority`؛ تأییدهای قبلی با نسخه‌ی قاعده‌ی ثبت‌شده معتبر می‌مانند؛ افزایش سقف مسیر `authority_ladder` تازه را کوتاه می‌کند؛ جانشین با اختیار اصیل محدود به سقف جانشینی |
| سناریوی ۱۲ (ثبت و تأیید گزارش روزانه) | گزارش‌دهنده ارسال، تأییدکننده‌ی واحد تأیید؛ گزارش خود (حتی ادمین) رد؛ برگشت بدون دلیل رد؛ ویرایش هنگام بررسی و پس از تأیید رد؛ قفل دوره؛ بازگشایی = Revision تازه؛ `site.report.approved` دقیقاً یک بار |
| سناریوی ۱۳ (انتقال به کنترل پروژه) | مصرف `site.report.approved` پیشرفت را یک بار به‌روز می‌کند؛ تحویل تکراری رویداد اثر دوباره ندارد؛ بازگشایی اثر را جبران می‌کند؛ نبود `project-controls` خطا نمی‌دهد |
| صلاحیت | مجوز دارد ولی شرکت‌کننده نیست ← رد؛ شرکت‌کننده است ولی مجوز را از دست داده ← رد؛ حذف تأییدکننده از دسترسی‌ها تأییدهای گذشته را باطل نمی‌کند (D-72)؛ لغو جانشینی فقط آینده (D-72)؛ ساعت سرور |
| Tenant Isolation | درخواست، کارتابل، جانشینی، قاعده‌ی Authority و فرم Tenant دیگر ← ۴۰۴؛ کار `jobs` در زمینه‌ی Tenant خودش |
| هم‌زمانی و Idempotency | دو تأیید هم‌زمان آخرین گروه‌ها ← یک تکمیل و یک `decided`؛ تکرار با همان `Idempotency-Key` ← همان پاسخ؛ دو ارسال هم‌زمان یک Subject ← یکی |
| زمان‌سنج | مهلت با تعطیلات تقویم؛ یادآوری و Escalation؛ اجرای دوباره‌ی کار ← یک اثر؛ مرحله‌ی تکمیل‌شده ← بی‌اثر |
| چرخه‌ی عمر ماژول | غیرفعال شدن ← `suspended`، اقدام رد، زمان‌سنج متوقف؛ فعال شدن دوباره ← ادامه با مهلت اصلاح‌شده؛ کپی الگو Idempotent |
| تغییرناپذیری | `UPDATE` / `DELETE` روی `wf_actions` با کاربر برنامه شکست می‌خورد؛ زنجیره‌ی هش معتبر |
| فرم‌ها | ۲۹ الگو بارگذاری و اعتبارسنجی می‌شوند؛ طرح Compile‌شده در سرور و مرورگر یک نتیجه؛ ثبت به نسخه سنجاق؛ شماره‌ی هم‌زمان یکتا و پیاپی (D-74) |

## ۱۳. پرسش‌های باز برای مالک

> **تصمیم (ADR-012، ۱۴۰۵/۰۹/۰۵):** مالک پیشنهادهای این بخش را پذیرفت. هر جا پیش‌فرض پیشنهادی آمده، همان اجرا می‌شود؛ تصمیم صریح موارد بدون پیش‌فرض و مواردی که هنوز با مالک یا کارشناس است در [DECISION_LOG](../../DECISION_LOG.md) ADR-012.

1. آیا `WF_OWN_ONLY = true` (08:1862، کامنت «فعلاً») عمدی بود؟ هدف آن را حذف می‌کند (D-70). آیا برای شرکت‌های کوچک الگوی آماده‌ی «یک تأییدکننده = مدیر شرکت» (بدون تأیید خودکار درخواست خود) لازم است؟
2. شرط‌های `sc` / `nsc` / `scA` مسیر پرداخت مطابق طراحی (مسیر جدا برای پیمانکار جزء) احیا شوند یا حذف؟ پیشنهاد: احیا (D-77). احیا یعنی بعضی پرداخت‌ها مراحل کمتری می‌روند.
3. فرم‌های `ks`، `cpr` و `sp` روی موتور بروند؟ پیشنهاد: بله.
4. رد پایانی باشد (دور تازه ممنوع) و بازپس‌گیری پس از اولین تأیید در سرور رد شود؟ پیشنهاد: بله، هر دو.
5. لغو جانشینی تأییدهای قبلی را نگه دارد؟ پیشنهاد: بله (D-72).
6. پس از غیرفعال شدن ماژول یا پایان اشتراک، درخواست‌های جاری متوقف شوند (پیشنهاد) یا در Grace Period قابل تکمیل باشند؟
7. سیاست تغییر الگو: فقط `pinned`، یا گزینه‌ی `restart_unstarted` هم لازم است؟
8. ویرایش گزارش ارسال‌شده توسط تأییدکننده (`aed`) حفظ شود یا به «برگشت با پیشنهاد اصلاح» تبدیل؟
9. آیا تأیید درخواست خود هرگز مجاز است (مثلاً شرکت یک‌نفره)؟ پیش‌فرض خاموش، فقط با سیاست ثبت‌شده.
10. طراح بصری نسخه‌ی اول با مراحل خطی شرطی (هم‌سطح نسخه‌ی قدیمی) کافی است و Fork/Join بعداً؟
11. نگاشت ۲۹ فرم به ماژول‌های مالک (۵-۱) تأیید شود، به‌ویژه ir (hse-quality)، pa (contracts) و cpr/sp (project-controls).
12. Escalation فقط اعلان، افزودن و ارجاع باشد و هیچ تصمیم خودکاری با گذشت مهلت گرفته نشود؟ پیشنهاد: بله.
