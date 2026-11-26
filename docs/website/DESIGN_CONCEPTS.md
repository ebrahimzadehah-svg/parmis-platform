# طرح‌های مفهومی وب‌سایت PAX (Step 4 اصلاحیه‌ی «Premium Website Redesign»)

- **تاریخ:** ۱۴۰۵/۰۹/۰۵ (2026-11-26) · **وضعیت:** پیشنهاد برای انتخاب مالک؛ هیچ صفحه‌ی زنده‌ای تغییر نکرده است
- **مبنا:** [BENCHMARK.md](BENCHMARK.md)، [WEBSITE_AUDIT.md](WEBSITE_AUDIT.md)، [DESIGN.md](../../DESIGN.md)، [ARCHITECTURE_BLUEPRINT](../phase1/ARCHITECTURE_BLUEPRINT.md) §3 و §5، [SITEMAP](../phase2/SITEMAP.md)
- **کد:** `apps/site/src/concepts/` (محتوا، کامپوننت‌ها، CSS، اسکریپت) و `apps/site/src/pages/preview/` (مسیرها)؛ تست: `apps/site/test/concepts.test.ts`

## ۱. نشانی‌های پیش‌نمایش

> **به‌روزرسانی (ADR-018):** مالک «A با اکوسیستم تیره‌ی B» را انتخاب کرد و طراحی نهایی روی همه‌ی صفحه‌ها پیاده شد ([DESIGN_DECISIONS](DESIGN_DECISIONS.md)). کد دو طرح در `apps/site/src/concepts/` بایگانی است و مسیرهای `/preview/` فقط با `PAX_PREVIEW_CONCEPTS=1` ساخته می‌شوند (پیش‌فرض خاموش).

همه `noindex, nofollow`، بیرون از ناوبری سایت زنده، با نوار بالای صفحه «Design concept · Not the live site · synthetic content». روی Staging (`staging.pax-parmis.fr`) یا محلی (`npm run dev --workspace @pax/site` ← `http://127.0.0.1:5190`):

| صفحه | گزینه‌ی A — Premium Light Enterprise | گزینه‌ی B — Dark & Light Hybrid |
|---|---|---|
| فهرست و مقایسه | `/preview/` | `/preview/` |
| خانه (انگلیسی) | `/preview/design-a/` | `/preview/design-b/` |
| خانه (فارسی، RTL) | `/preview/design-a/fa/` | `/preview/design-b/fa/` |
| صفحه‌ی نمونه‌ی ماژول: PAX Finance (انگلیسی) | `/preview/design-a/finance/` | `/preview/design-b/finance/` |

فرانسوی خارج از دامنه‌ی طرح‌هاست؛ انتخاب‌گر زبان FR را نشان می‌دهد و به سایت فعلی (`/fr/`) می‌برد، با برچسب «current site».

## ۲. پایه‌ی مشترک هر دو طرح

هر دو طرح **محتوا، داده و رفتار یکسان** دارند تا مقایسه فقط درباره‌ی طراحی باشد (`content.ts`):

- **جایگاه‌یابی:** PAX یک برند مستقل است (هیچ اشاره‌ای به Parmis)؛ «Unified Enterprise Management Platform»؛ چندصنعتی (مهندسی، EPC، ساخت، تولید، انرژی، نفت و گاز، مشاوره، خدمات، زیرساخت؛ SME تا سازمان بزرگ). Finance، HR و Equipment بدون وابستگی به «پروژه» یا «کارگاه» معرفی شده‌اند (یافته‌ی P1 ممیزی).
- **وضعیت‌ها (یافته‌ی P2/H8 ممیزی، طبق دستور هماهنگ‌کننده):** PAX Projects (Project Controls) = **In development** (موتور CPM پیاده و تست شده)؛ PAX Core و توانایی‌های پلتفرم = **In development**؛ ۱۱ ماژول دیگر = **Planned**؛ هیچ چیز **Available** نیست. راهنمای پنج وضعیت (Available / Early access / In development / Coming soon / Planned) در بخش «Honest status» و در Mega menu دیده می‌شود. تست خودکار: هیچ ماژولی Available نیست.
- **زبان ادعاها:** همه‌ی ویژگی‌های امنیتی، جداسازی Tenant، تأیید و یکپارچگی با «Designed to / designed so that» آمده‌اند؛ هیچ MFA، رمزنگاری فیلد، Argon2id، SSO، پایگاه داده‌ی اختصاصی، Free trial، «GDPR compliant» یا گواهی؛ فقط «Designed for GDPR; no certification is claimed». بدون اصطلاحات داخلی (Phase، parity). تست خودکار این واژه‌ها را رد می‌کند.
- **CTAها:** اصلی «Explore the Platform» (به اکوسیستم)، ثانویه «Request a Demo» و «Join Early Access». «Log in» حذف و با «Early access» جایگزین شد (یافته‌ی U2: لینک `#`). هر دو فرم با `fieldset disabled` و یادداشت صادقانه («Forms are disabled in this design concept. Nothing is sent or stored.»).
- **پیش‌نمایش محصول:** ساخته‌شده از کامپوننت‌های واقعی `@pax/ui` (NavItem، KpiTile، Panel، Badge، Code، Progress، HBars، ApprovalTimeline، Avatar، Kbd، PaxMonogram) با داده‌ی ساختگی (EUR، «Demo Holding»، نام‌های ساختگی؛ ارقام فارسی و تاریخ شمسی در فارسی)، `inert` و با برچسب «Concept preview» و Caption. چهار صحنه: نمای کلی شرکت، اسناد مالی، خرید، رکورد تأیید. بدون تصویر Stock.
- **SEO در Head:** Title و Description برای هر زبان، Canonical به خود صفحه، `hreflang` بین EN و FA، Open Graph و Twitter Card (بدون `og:image`، چون تصویر OG برندشده هنوز وجود ندارد)، `noindex`.

## ۳. پالت و Contrast (WCAG 2.2 AA)

پالت پیشنهادی مالک حفظ شد و برای متن هماهنگ شد. قاعده‌ی اصلی: **Teal `#14B8A6` روی سفید فقط ۲٫۴۹:۱ است**، پس فقط برای Fill، گرافیک و متن روی زمینه‌ی تیره به کار رفته؛ برای متن و دکمه روی زمینه‌ی روشن یک پله‌ی تیره‌تر از همان Teal (`#0F766E`، Tailwind teal-700) استفاده شد.

| نقش | رنگ | جفت | Contrast |
|---|---|---|---|
| Ink (متن اصلی روشن) | `#0B1320` | روی Cloud `#F8FAFC` / سفید | ۱۷٫۷۹ / ۱۸٫۶۱ |
| Slate (متن ثانویه روشن) | `#475569` | روی سفید / Cloud / `#F1F5F9` | ۷٫۵۸ / ۷٫۲۴ / ۶٫۹۲ |
| **Teal-700** (لینک و دکمه‌ی اصلی روشن) | `#0F766E` | متن روی سفید / Cloud / `#F0FDFA`؛ سفید روی آن | ۵٫۴۷ / ۵٫۲۳ / ۵٫۲۵؛ ۵٫۴۷ |
| Teal-800 (Hover دکمه) | `#115E59` | سفید روی آن | ۷٫۵۸ |
| Cloud (متن تیره) | `#F8FAFC` | روی Midnight `#090D13` / Graphite `#131B26` | ۱۸٫۶۱ / ۱۶٫۵۵ |
| **Steel** (متن ثانویه تیره) | `#94A3B8` | روی Midnight / Graphite / `#1A2331` | ۷٫۵۹ / ۶٫۷۶ / ۶٫۱۶ (روی سفید فقط ۲٫۵۶ ← هرگز متن روشن) |
| **Teal** (Fill دکمه‌ی تیره) | `#14B8A6` | Midnight روی آن؛ خودش روی Midnight | ۷٫۸۲ / ۷٫۸۲ |
| Teal-400 (لینک روی تیره) | `#2DD4BF` | روی Midnight / Graphite / `#0D2A2B` | ۱۰٫۴۶ / ۹٫۳۰ / ۸٫۱۶ |
| Navy لوگو (نوار CTA گزینه‌ی A) | `#0F2533` | Cloud / Steel / Teal-400 روی آن؛ Steel روی سطح `#14304A` | ۱۵٫۰۶ / ۶٫۱۵ / ۸٫۴۶؛ ۵٫۲۸ |
| وضعیت‌ها | info `#1D5FBF` روی `#EEF4FD`؛ تیره `#6EA8FE` روی `#0F1D33`؛ neutral `#63636B` روی `#F4F4F5` | — | ۵٫۵۲ / ۶٫۹۹ / ۵٫۴۲ |
| مرز ورودی (Non-text ≥ ۳) | `#8792A2` روی سفید؛ `#66758A` روی Graphite | — | ۳٫۱۵ / ۳٫۶۹ |

**هماهنگی با لوگو و برنامه:** لوگو بدون تغییر (خط Navy `#0F2533` و تیر Sky `#5DAEF4`؛ در زمینه‌ی تیره خط سفید). Sky طبق DESIGN.md فقط در لوگو می‌ماند. Navy لوگو در گزینه‌ی A رنگ نوار CTA پایانی است (پل میان برند و سایت، یافته‌ی B2 ممیزی). Teal-700 سایت و Emerald برنامه (`#168575`، ۴٫۵۲ روی سفید) هر دو سبز-آبی‌اند و کنار هم ناهمخوان نیستند.

**جایگزین‌ها (برای تصمیم مالک):**
1. **Teal-700 در سایت، Emerald در برنامه** (پیاده‌شده): سایت کمی سردتر و «برند»تر؛ Contrast بهتر (۵٫۴۷ در برابر ۴٫۵۲).
2. **Emerald `#168575` در هر دو:** یکپارچگی کامل با برنامه؛ دکمه‌ی روشن مرزی (۴٫۵۲؛ یافته‌ی A9 ممیزی) ← برای دکمه‌های بزرگ سایت `#127A6C` (۵٫۲۲).
3. **Teal در برنامه هم** (جایگزینی Emerald با `#0F766E`): نیازمند ADR و اجرای دوباره‌ی تست‌های Contrast در `packages/ui`.
4. Sky لوگو به‌عنوان رنگ دوم داده روی زمینه‌ی تیره (۸٫۱۸ روی Midnight): جذاب برای B ولی خلاف قاعده‌ی DESIGN.md §2.1؛ پیشنهاد نمی‌شود مگر با ADR.

## ۴. Typography

| | تصمیم | دلیل |
|---|---|---|
| Display و بدنه‌ی لاتین | **Inter Variable با محور Optical size** (`@fontsource-variable/inter/opsz.css`) | در اندازه‌های بزرگ خودکار به برش «Display» می‌رود (حروف فشرده‌تر و دقیق‌تر)، بدون فونت دوم و بدون وابستگی تازه؛ همان خانواده‌ی برنامه |
| فارسی | **Vazirmatn Variable** | همان فونت برنامه؛ Line-height ۱٫۷۵ برای بدنه و ۱٫۳۵ برای تیتر؛ بدون Letter-spacing منفی (اتصال حروف فارسی را می‌شکند)؛ وزن ۷۰۰ برای Display فارسی |
| Mono | `ui-monospace` سیستم | فقط برای نام رویدادها و شماره‌گذاری در B؛ بدون فونت دانلودی |
| مقیاس | Display ۴۰→۷۴px (clamp)، H2 ۳۰→۴۸px، Lead ۱۷→۲۰px، **بدنه ۱۶px** (۱۵px در توضیح کارت‌ها) | یافته‌ی V2/A3 ممیزی (بدنه‌ی ۱۳px) برطرف |

**Geist و Manrope (هر دو OFL) ارزیابی و رد شدند:** هر دو نیاز به نصب بسته‌ی تازه (دانلود از npm) دارند؛ هیچ‌کدام فارسی ندارند، پس در صفحه‌ی فارسی کنار Vazirmatn دو شخصیت متفاوت می‌سازند؛ Geist شبیه هویت Vercel است (خطر «کپی»)؛ Manrope برای جدول و اعداد کم‌دقت‌تر از Inter است. Inter با Optical size همان کیفیت Display را بدون هزینه‌ی تازه می‌دهد. اگر مالک فونت Display متمایزتری بخواهد، Manrope فقط برای تیترهای EN گزینه‌ی دوم است.

**بارگذاری:** فونت‌ها Self-hosted (fontsource)؛ `preload` برای Inter latin (و Vazirmatn arabic فقط در صفحه‌های فارسی؛ یافته‌ی F1). در صفحه‌های انگلیسی برچسب «فارسی» در انتخاب‌گر زبان با فونت سیستم نوشته شده تا Vazirmatn فقط برای یک واژه دانلود نشود (یافته‌ی F2). استثنا: خانه‌ی B انگلیسی یک کارت نمونه‌ی فارسی دارد (نمایش «Multilingual by Design») و عمداً Vazirmatn را بارگذاری می‌کند.

## ۵. تیتر Hero

**انتخاب: «Your Business, Working as One.»** (فارسی: «کسب‌وکاری که یکپارچه کار می‌کند.»)، با «From Strategy to Execution.» به‌عنوان Eyebrow و Supporting text مالک.

| گزینه | ارزیابی |
|---|---|
| **Your Business, Working as One.** ✔ | گرم و انسانی، برای SME و سازمان بزرگ، برای شرکت پروژه‌محور و غیرپروژه‌ای؛ وعده‌ی «هماهنگی» می‌دهد نه «کمال»؛ کوتاه (۵ واژه) و در فارسی طبیعی ترجمه می‌شود؛ با Supporting text («Connect people, projects, finance and operations…») کامل می‌شود |
| Your entire business. Perfectly connected. | «Perfectly» برای محصولی که هنوز ساخته نشده ادعای مطلق است |
| One Platform. Your Entire Enterprise. | «Enterprise» SMEها را کنار می‌گذارد و القا می‌کند باید همه چیز را خرید |
| From Strategy to Execution. | شعار برند است؛ به‌عنوان Eyebrow و در داستان چهارمرحله‌ای (Strategy → Plan → Execute → Report) استفاده شد (یافته‌ی B5) |
| Independent Modules. Connected Operations. | دقیق ولی فنی؛ به‌عنوان تیتر بخش اکوسیستم در B استفاده شد |

## ۶. Mega menu

چهار گروه ماژول + ستون Platform + نوار پایین:

| گروه | ماژول‌ها | دلیل |
|---|---|---|
| **Enterprise Management** (اول) | PAX Finance، PAX HR، PAX Management | ماژول‌های سطح شرکت، بدون نیاز به پروژه؛ اول آمده تا شرکت‌های غیرپروژه‌ای پیش از ابزار پروژه آن‌ها را ببینند (یافته‌ی I1) |
| **Project & Engineering** | PAX Projects، PAX Site، PAX Engineering | ماژول‌های تحویل پروژه؛ تنها دو ماژول Project-scope (Projects، Engineering) اینجا هستند |
| **Operations & Commercial** | PAX Procurement، PAX Contracts، PAX Subcontracts، PAX Equipment | خرید، قرارداد، صورت‌وضعیت و دارایی؛ همه Hybrid (با پروژه یا بدون آن) |
| **Governance, Safety & Risk** | PAX HSEQ، PAX Correspondence + اشاره‌گر «Project risk, delays & claims — Part of PAX Projects» | ایمنی، کیفیت و سوابق رسمی؛ **ریسک ماژول جدا نیست** (Blueprint §3-3) پس فقط به‌عنوان اشاره به PAX Projects آمده |
| **Platform** (ستون جدا با زمینه‌ی متمایز) | PAX Core (included)، Workflow & Approvals، Security & Access، Multilingual | توانایی‌های پلتفرم، نه ماژول فروشی؛ Workflow، Permissions، Audit و Reporting ماژول نیستند |

نوار پایین: «Start with one module. Add more at any time.» + برچسب‌های In development / Planned + «View all modules». هر آیتم: آیکون + نام PAX + Descriptor به زبان صفحه.

**دسترس‌پذیری:** دکمه‌ی Disclosure با `aria-expanded`/`aria-controls` (نه `role=menu`، چون محتوا لینک‌های ناوبری است)؛ کلیک، Enter/Space یا ArrowDown باز می‌کند (ArrowDown Focus را به اولین لینک می‌برد)؛ Esc می‌بندد و Focus را به دکمه برمی‌گرداند؛ Tab به بیرون یا کلیک بیرون می‌بندد؛ Hover-intent فقط روی اشاره‌گر دقیق (۱۲۰ms باز، ۲۲۰ms بسته؛ کلیک بلافاصله پس از Hover منو را نمی‌بندد). **موبایل:** دکمه‌ی منو با `aria-expanded`، پنل `role=dialog aria-modal`، Focus به داخل، Focus trap، Esc، قفل Scroll بدنه (یافته‌های N2/N3)، گروه‌ها به شکل `<details>` بومی، و CTA «Request a Demo» در Header موبایل باقی می‌ماند (یافته‌ی U6). در فارسی نام‌های لاتین در `<bdi lang="en">` هستند تا چینش راست‌به‌چپ حفظ شود (یافته‌ی L4).

## ۷. نام‌گذاری ماژول‌ها (پیشنهاد)

نام محصول «PAX + یک واژه»، هرگز ترجمه نمی‌شود؛ Descriptor به زبان صفحه کنارش می‌آید.

| ماژول واقعی (slug) | نام پیشنهادی | Descriptor | جایگزین‌ها |
|---|---|---|---|
| `finance` | **PAX Finance** | Finance & Accounting | — |
| `hr` | **PAX HR** | HR & Payroll | PAX People (گرم‌تر ولی مبهم برای Payroll) |
| `company-management` | **PAX Management** | Company Management | PAX Strategy (هم‌قافیه با شعار، ولی القای ابزار برنامه‌ریزی راهبردی/OKR که وجود ندارد)، PAX Governance |
| `project-controls` | **PAX Projects** | Project Controls (شامل ریسک، تأخیر و لایحه) | PAX Controls |
| `site` | **PAX Site** | Site & Daily Reports | PAX Field (برای صنایع غیرساختمانی خنثی‌تر) |
| `engineering` | **PAX Engineering** | Engineering & Document Control | PAX Documents (ولی سرویس مشترک `documents` پلتفرم است، نه این ماژول) |
| `procurement` | **PAX Procurement** | Procurement | — |
| `contracts` | **PAX Contracts** | Contracts & Billing | PAX Billing |
| `subcontracts` | **PAX Subcontracts** | Subcontracts | PAX Partners |
| `equipment` | **PAX Equipment** | Equipment & Assets | PAX Assets |
| `hse-quality` | **PAX HSEQ** | HSE & Quality | PAX Safety (کیفیت را جا می‌اندازد) |
| `correspondence` | **PAX Correspondence** | Correspondence & Records | PAX Records |
| `company-core` (پلتفرم، رایگان) | **PAX Core** | Company Core — included | — |

آیکون‌ها همان نقشه‌ی DESIGN.md §3.3 هستند، به‌جز دو مورد خنثی‌تر برای همه‌ی صنایع (یافته‌ی V7): HSEQ = `ShieldCheck` (به‌جای `HardHat`)، Equipment = `Cog` (به‌جای `Forklift`). سایت زنده تغییر نکرده است.

## ۸. اکوسیستم و جریان‌ها

**اکوسیستم تعاملی** (`Ecosystem.astro` + `client.ts`): PAX Core در مرکز، ۱۲ ماژول روی حلقه به ترتیب گروه‌های Mega menu.
- **ارتباط‌ها** (`EDGES`، ۲۳ مورد): خط پیوسته‌ی متحرک = رویداد دامنه از **Blueprint §5**؛ خط‌چین = وابستگی اختیاری از **Blueprint §3-3** (خواندن از رابط عمومی)؛ خطوط نازک Spoke = «روی PAX Core».
- **Explore:** Hover / Focus / کلیک روی ماژول ← ارتباط‌هایش روشن و بقیه کم‌رنگ می‌شوند؛ پنل کناری (`aria-live`) نام، Descriptor، ادعا، **وضعیت**، **Scope** («Company or project · no project needed» یا «needs at least one project») و ماژول‌های مرتبط را نشان می‌دهد.
- **Build your setup:** ماژول‌ها را روشن/خاموش کنید (`aria-pressed`)؛ ارتباط فقط وقتی دو طرف فعال‌اند روشن می‌شود و فهرست ارتباط‌های فعال با توضیح می‌آید؛ Presetها: «Start with Finance» ← «+ Procurement» ← «+ HR»، «Project delivery»، «All modules». پیام «با یکی شروع کنید، اضافه کنید، ارتقا دهید، داده یکپارچه می‌شود، پروژه لازم نیست» به‌علاوه‌ی چهار اصل زیر نمودار.
- زیر ۹۰۰px حلقه به Grid تبدیل می‌شود (SVG فقط تزئینی، `aria-hidden`). در RTL موقعیت گره‌ها با `inset-inline-start` و SVG با `scaleX(-1)` آینه می‌شوند.
- در B: مدار، کمان رنگی هر گروه با برچسب، هسته‌ی Graphite.

**جریان‌های میان‌ماژولی** (`Flows.astro`، فقط Blueprint §5، برچسب «Designed — in development»):

| جریان | گام‌ها و رویدادها |
|---|---|
| Daily report to revenue | Site: تأیید گزارش (`site.report.approved`) ← Contracts: مقادیر به فهرست بها ← Projects: پیشرفت ← Contracts: تأیید صورت‌وضعیت (`contracts.statement.approved`) ← Finance: فاکتور فروش و سند |
| Procure to pay | درخواست خرید ← تأیید (`workflow.request.decided`) ← سفارش ← تعهد (`procurement.po.approved`) ← رسید (`procurement.goods.received`) ← فاکتور خرید ← پرداخت (`finance.payment.posted`) ← گزارش مالی |
| Payroll and subcontracts to the ledger | `hr.payroll.finalized` ← سند تعهدی حقوق؛ `subcontracts.statement.approved` ← سند تعهدی ← درخواست پرداخت |

جریان «Risk → Corrective action» عمداً نشان داده نشده است. A نام رویدادها را نشان نمی‌دهد (زبان کسب‌وکار)؛ B آن‌ها را با Monospace نشان می‌دهد (هویت فنی). نوار Ticker هفت رویداد §5 (منتشرکننده ← مصرف‌کننده‌ها) را در Hero B نشان می‌دهد. تست خودکار: هر رویداد استفاده‌شده در فهرست §5 است.

## ۹. حرکت (Motion)

- **بدون کتابخانه.** Motion (Framer) و GSAP ارزیابی شدند: هر دو ۲۰ تا ۵۰ KB اضافه می‌کنند برای کاری که CSS + SVG انجام می‌دهد (Dash متحرک، پالس روی رابط‌ها، Ticker). دلیلی برای افزودن پیدا نشد.
- **جریان‌ها:** پالس کوچک Teal روی رابط میان گام‌ها، با تأخیر پلکانی؛ **فقط وقتی بخش در صفحه است** (یک IntersectionObserver کوچک کلاس `is-playing` را می‌گذارد) تا CPU در پس‌زمینه مصرف نشود.
- **اکوسیستم:** Dash متحرک روی ارتباط‌های رویدادی فقط هنگام Highlight؛ Transition رنگ و Opacity ۱۸۰ms.
- **Mega menu:** ورود ۱۶۰ms (Opacity + ۴px).
- **Ticker (B):** حرکت آرام ۴۸ ثانیه، توقف با Hover.
- **`prefers-reduced-motion: reduce`:** همه‌ی انیمیشن‌ها خاموش؛ رابط‌های جریان به خط ثابت تبدیل می‌شوند؛ Ticker به فهرست ثابت چندخطی؛ Scroll نرم خاموش.
- **محتوا هرگز منتظر انیمیشن نیست:** هیچ Reveal با Opacity صفر یا Parallax وجود ندارد؛ بدون JS هم همه‌ی متن‌ها دیده می‌شوند.

## ۱۰. گزینه‌ی A — Premium Light Enterprise

**ایده:** آرامش، دقت و اعتماد. سایتی که حس همان محصول روشن و جدول‌محور را می‌دهد؛ «محصول = قهرمان».
**مرجع‌ها:** Attio (ساختار، Hairline، Hero مرکزی + Mockup، تب‌ها)، Ramp (زبان مالی)، Rippling (داستان پلتفرم).

**ترتیب صفحه‌ی اصلی:** نوار طرح ← Header ← Hero مرکزی (Eyebrow + وضعیت، تیتر، Lead، سه CTA، سه واقعیت) و پیش‌نمایش بزرگ «Company overview» ← «One Foundation for Your Entire Business» با داستان Strategy → Plan → Execute → Report ← جدول «چالش ← پاسخ طراحی‌شده» (هفت ردیف با تیترهای دوستانه) ← تور محصول با تب (Finance / Procurement / Approvals) ← اکوسیستم «Connected by Design» ← جریان‌ها ← Platform (چهار توانایی با وضعیت) ← صنایع با «نقطه‌ی شروع معمول» ← «Where PAX is today» (۱۲ ماژول با وضعیت + راهنمای پنج وضعیت) ← CTA روی نوار Navy لوگو ← Footer.

**قوت‌ها:** نزدیک‌ترین به رابط برنامه (یک خانواده‌ی بصری از سایت تا محصول)؛ خوانایی بالا برای متن‌های طولانی و فارسی؛ مناسب CFO، HR و مدیران عملیات؛ ریسک کمتر در Contrast؛ تب‌های محصول نشان می‌دهند همه‌ی ماژول‌ها یک فضای کار یکسان دارند.
**محدودیت‌ها:** اگر پیش‌نمایش‌ها ضعیف شوند صفحه «ساکت» به نظر می‌رسد؛ تمایز بصری کمتر در نگاه اول نسبت به رقبای تیره؛ صفحه بلند است (۱۰ بخش).

## ۱۱. گزینه‌ی B — Premium Dark & Light Hybrid

**ایده:** هویت فنی و جسور؛ «سیستمی که داده را جابه‌جا می‌کند».
**مرجع‌ها:** Linear (Hero تیره، شماره‌گذاری، عبور پیش‌نمایش)، Vercel (Grid و Hairline روی تیره)، Stripe (ریتم تیره/روشن، Mega menu).

**ریتم:** Hero **تیره** (Grid خطی با Mask، یک Glow ملایم Teal، تیتر چپ‌چین، Ticker رویدادها، پیش‌نمایش تیره که از مرز عبور می‌کند) ← معرفی **روشن** (۰۱ Core / ۰۲ Modules / ۰۳ Flows + داستان چهارمرحله‌ای) ← اکوسیستم **تیره** («Independent Modules. Connected Operations.»، مدار و کمان گروه‌ها) ← توانایی‌ها **روشن** (چهار ردیف «چالش ← پاسخ» هر کدام با Visual واقعی: زنجیره‌ی تأیید با `ApprovalTimeline`، ماتریس نقش × مجوز با Scope، یک رکورد در EN و FA کنار هم، سه Tenant جدا با «Support access: requested · time-limited · recorded») ← یکپارچگی **تیره** (جریان‌ها با نام رویدادها) ← صنایع و وضعیت **روشن** ← CTA **تیره** ← Footer تیره. انتقال‌ها: پیش‌نمایش Hero روی مرز اول، و Hairline گرادیانی Teal در بالای هر بخش تیره (بدون Gradient‌های بزرگ).

**قوت‌ها:** اولین برداشت قوی و «Premium»؛ هویت فنی متمایز؛ نام رویدادها و Ticker به‌روشنی معماری Event-driven را نشان می‌دهند؛ برای ارزیاب‌های فنی و IT جذاب.
**محدودیت‌ها:** فاصله‌ی بصری با برنامه‌ی روشن؛ صفحه‌های تیره برای مطالعه‌ی طولانی خسته‌کننده‌ترند؛ کار Contrast بیشتر (هر جفت تیره جدا بررسی شد)؛ نام رویدادها برای مخاطب غیرفنی بی‌معناست؛ Header تیره روی بخش‌های روشن هم تیره می‌ماند.

## ۱۲. صفحه‌ی نمونه‌ی ماژول: PAX Finance

ساختار (هر دو طرح): Hero (Breadcrumb، نام و وضعیت **Planned**، تیتر «Your ledger, connected to the work behind it.»، سه CTA، و Visual مالی: **سند متوازن Debit/Credit** که از حقوق نهایی‌شده‌ی PAX HR ساخته شده؛ جمع ۲۸۴٬۳۱۰ = ۲۸۴٬۳۱۰) ← Value (سه گزاره) ← چالش‌ها ← قابلیت‌ها (۸ مورد از ردیف `finance` در Blueprint §3-3) ← رابط (تب Vouchers / Approval) ← Workflowها (تأیید سند، درخواست پرداخت) ← گزارش‌ها (Planned) ← یکپارچگی‌ها (۷ ارتباط، رویدادها اول؛ «هر منبع اختیاری است») ← کاربرد بر اساس صنعت (مشاوره، تولید، مهندسی و ساخت، گروه‌های چندشرکتی) ← امنیت و مجوزها (تفکیک وظایف، سقف اختیار، Scope، اطلاعات بانکی حساس با تأیید دوم، Audit؛ همه «designed») ← ماژول‌های مرتبط ← CTA.
تفاوت: A روشن با Visual روی کارت Canvas و CTA روی Navy؛ B با Hero تیره، زنجیره‌ی `hr.payroll.finalized → PAX Finance` بالای سند، و تناوب تیره/روشن (رابط و یکپارچگی تیره).

## ۱۳. Responsive، RTL و دسترس‌پذیری

- بررسی‌شده در مرورگر: ۳۷۵، ۸۰۰، ۱۴۴۰ و ۱۹۲۰ پیکسل؛ بدون سرریز افقی در ۳۷۵ (scrollWidth = clientWidth). عرض محتوا ۱۲۴۰px؛ پیش‌نمایش‌ها تا ۱۳۶۰px در صفحه‌های ≥۱۶۰۰px.
- پیش‌نمایش در موبایل: Sidebar پنهان، ستون‌های کم‌اهمیت جدول پنهان، KPIها ۲ ستونه (در فارسی زیر ۴۰۰px تک‌ستونه).
- RTL واقعی: `dir="rtl"` و ویژگی‌های منطقی (`ms-`, `ps-`, `inset-inline-start`)؛ آیکون‌های جهت‌دار با `flip-rtl` آینه می‌شوند؛ اکوسیستم و جریان‌ها آینه می‌شوند (جریان در فارسی از راست به چپ خوانده می‌شود)؛ نمودارهای زمانی طبق DESIGN.md §7 چپ‌به‌راست می‌مانند؛ کدها و نام رویدادها LTR جدا (`bdi`/`dir`) با چینش راست.
- Skip link، `main` قابل Focus، حلقه‌ی Focus سراسری؛ تب‌ها با الگوی ARIA Tabs (Arrow، Home، End؛ جهت کلید در RTL برعکس)؛ حالت اکوسیستم با `radiogroup`؛ فرم‌ها با `label for`، `fieldset/legend` و `autocomplete`.
- **اجرا نشده:** axe-core، Lighthouse، صفحه‌خوان واقعی، Safari و Firefox.

## ۱۴. فنی و اندازه‌ها

- **جداسازی از سایت زنده:** Stylesheet جدا (`concepts.css`، `@import "tailwindcss" source(none)` + `@source` فقط روی پوشه‌های طرح)؛ در `global.css` سایت زنده دو خط `@source not` اضافه شد تا کلاس‌های طرح وارد CSS زنده نشوند؛ فونت‌ها در CSS طرح Import می‌شوند تا هیچ Chunk مشترکی ساخته نشود. **نتیجه: خروجی Build همه‌ی ۸۵ صفحه‌ی زنده و CSS زنده (`brand.DS_SZl14.css`) بایت‌به‌بایت با قبل یکسان است** (`diff -r` با Build پایه).
- **JS:** یک فایل `client.ts` (≈ ۶٫۴ KB، ≈ ۲٫۱ KB gzip) بدون فریم‌ورک؛ کامپوننت‌های React فقط در Build رندر می‌شوند (بدون Hydration).
- **اندازه‌ی Build** (HTML خام / gzip -9):

| صفحه | HTML | gzip |
|---|---|---|
| `/preview/` | 10.5 KB | 3.1 KB |
| A خانه EN / FA | 244 KB / 256 KB | 26.1 KB / 28.5 KB |
| A Finance | 132 KB | 15.9 KB |
| B خانه EN / FA | 202 KB / 212 KB | 23.7 KB / 25.5 KB |
| B Finance | 133 KB | 16.2 KB |
| CSS مشترک طرح‌ها | 61.4 KB | 13.6 KB |
| JS | 6.4 KB | 2.1 KB |
| فونت (یک بار، woff2) | Inter latin opsz 72.9 KB؛ Vazirmatn arabic 46.3 KB (فقط FA) | — |

بازدید اول خانه‌ی A انگلیسی ≈ ۱۱۵ KB منتقل‌شده (HTML + CSS + JS + Inter). بیشتر حجم HTML خام SVG درون‌خطی آیکون‌ها و لوگوست (gzip آن را خوب فشرده می‌کند)؛ در نسخه‌ی نهایی Sprite آیکون و یک نسخه‌ی لوگو به‌ازای Theme حجم را کم می‌کند (یافته‌ی F3).
- **تست‌ها:** `npm run typecheck`، `npm test` و `npm run build` در ریشه موفق؛ `apps/site/test/concepts.test.ts` (۶ تست): ۱۲ ماژول واقعی، هیچ Available، فقط رویدادهای §5، ارتباط فقط بین ماژول‌های موجود، بدون Phase/parity/Free trial/GDPR compliant/SSO، بدون «Bilingual».

## ۱۵. توصیه

**گزینه‌ی A به‌عنوان پایه، با دو عنصر از B:**
1. بخش اکوسیستم به سبک **تیره‌ی B** (یک «لحظه‌ی تیره» در میانه‌ی صفحه‌ی روشن، کنار نوار CTA Navy) تا صفحه یکنواخت نشود؛
2. **نام رویدادها و Ticker** فقط در صفحه‌های Platform و Integrations (جایی که مخاطب فنی است)، نه در صفحه‌ی اصلی.

دلیل: رابط برنامه روشن است (ADR-017) و سایت روشن همان تجربه را ادامه می‌دهد؛ مخاطب اصلی PAX (مدیران مالی، منابع انسانی، عملیات و SME) با زبان آرام و خوانا بهتر همراه می‌شود؛ متن فارسی طولانی روی زمینه‌ی روشن خواناتر است؛ و ادعای «Premium» در A از کیفیت پیش‌نمایش محصول می‌آید، نه از جلوه. اگر هدف اصلی جذب ارزیاب‌های فنی یا سرمایه‌گذار باشد، B قوی‌تر است.

## ۱۶. آنچه مالک باید با چشم بررسی کند

- حس کلی دو Hero در صفحه‌ی بزرگ و موبایل؛ آیا تیتر انتخابی را می‌پذیرد.
- خوانایی اکوسیستم در حالت حلقه (۹۰۰ تا ۱۲۸۰px) و شلوغی خطوط هنگام انتخاب ماژول‌های پرارتباط (Finance، Site).
- لحن و درستی متن فارسی (ویراستار بومی توصیه می‌شود).
- نام‌های پیشنهادی ماژول‌ها (بخش ۷) و وضعیت‌ها (Planned برای ۱۱ ماژول).
- پالت: Teal-700 سایت در برابر Emerald برنامه (بخش ۳).
- انیمیشن جریان‌ها و Ticker با و بدون «Reduce motion» سیستم‌عامل.
