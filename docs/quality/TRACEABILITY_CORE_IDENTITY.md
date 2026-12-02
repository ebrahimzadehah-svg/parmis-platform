# ماتریس ردیابی — هویت، هسته‌ی شرکت و جداسازی شرکت‌ها

**شرح ستون‌ها:**

- **واحد:** `apps/api/test` و `packages/*/test`
- **سرور:** بررسی خودکار سرور (`apps/api/src/selftest.ts`) روی Staging، در هر انتشار
- **مرورگر:** `tests/e2e` روی Staging واقعی، و خزنده‌ی ممیزی محلی
- «—» یعنی هنوز آزمونی نیست.

نام هر آزمون همان عنوان واقعی آن در کد است (به انگلیسی).

## هویت و ورود (`identity`)

| نیاز | معیار پذیرش | واحد | سرور | مرورگر |
|---|---|---|---|---|
| I-01 رمز امن | Argon2id با پارامترهای OWASP، در کمتر از ۱۵۰ میلی‌ثانیه روی همین میزبان | `identity-primitives.test.ts` | «identity: Argon2id (m=19 MiB, t=2, p=1) within 150 ms on this host» | — |
| I-02 ورود بدون نشت | رمز نادرست و حساب ناموجود یک پاسخ دارند؛ کوکی `__Host-` با HttpOnly، Secure و SameSite | — | «identity: wrong password and unknown account give the same answer»، «identity: sign-in sets a __Host- session cookie…» | `access.spec.ts` (ورود واقعی سه نفر) |
| I-03 CSRF | هر تغییر بدون توکن CSRF رد می‌شود | — | «identity: current session returns the user and a CSRF token»، «identity: a state change without the CSRF token is refused» | `incident-lifecycle.spec.ts` (هر تغییر با توکن نشست) |
| I-04 ورود دومرحله‌ای | ثبت TOTP ده کد بازیابی می‌دهد و نشست را عوض می‌کند؛ رمز ذخیره‌شده رمزنگاری شده؛ کد تکرار نمی‌شود؛ نشست نیمه‌کاره به هیچ چیز دیگر نمی‌رسد | `identity-primitives.test.ts` | هشت بررسی «identity: … TOTP / recovery code / half-signed-in» | — |
| I-05 بازیابی رمز | پاسخ یکسان برای حساب ناموجود؛ از عامل دوم نمی‌گذرد؛ پیوند یک‌بار مصرف؛ همه‌ی نشست‌ها خارج می‌شوند؛ رمز قدیمی دیگر کار نمی‌کند | — | شش بررسی «identity: … reset …» | — |
| I-06 محدودیت تلاش | پنج خطا در ۱۵ دقیقه حساب را کند می‌کند (429)؛ سقف گام‌های ورود برای هر نشانی، میان همه‌ی پردازش‌ها؛ نشانی ساختگی کمکی نمی‌کند | `rate-limit.test.ts` (۱۱) | «identity: five failures in 15 minutes throttle the account…»، چهار بررسی «rate limit: …» | آزمون از بیرون (DEF-020) |
| I-07 نشست مشتری و کنسول جدا | نشست مشتری در کنسول پذیرفته نمی‌شود و برعکس | — | سه بررسی «sessions: …» | — |

## هسته‌ی شرکت (`company-core`)

| نیاز | معیار پذیرش | واحد | سرور | مرورگر |
|---|---|---|---|---|
| C-01 ورود به شرکت | مدیر بدون عامل دوم وارد شرکت نمی‌شود؛ عضو بی‌نقشِ نیازمند MFA وارد می‌شود؛ فهرست شرکت‌ها فقط شرکت‌های خود کاربر | `guard.test.ts` | «company: an administrator without a second factor cannot enter the company» و دو بررسی دیگر | — |
| C-02 نقش و دامنه | واگذاری نقش با تأیید دوباره در ۱۰ دقیقه؛ نقش گسترده‌تر از سقف دامنه‌اش داده نمی‌شود؛ عضو عادی نقش نمی‌دهد؛ آخرین مدیر حذف نمی‌شود | `authz-engine.test.ts`، `guard.test.ts` | «company: assigning a role (step-up within 10 minutes) works» و پنج بررسی دیگر | — |
| C-03 دسترسی محدود به پروژه (سناریوی ۷) | عضوِ یک پروژه فقط همان را در فهرست، جابه‌جاکننده و نشانی می‌بیند؛ پروژه‌ی بیرون از دامنه 404 (نه 403) | `authz-engine.test.ts` | چهار بررسی «scenario 7: …»، «company: the project list shows only the member's scope (scenario 7)» | `access.spec.ts`: پیمانکار فقط پروژه‌ی خودش را می‌بیند؛ مهندس دقیقاً دو پروژه؛ ممیز فقط‌خواندنی همه‌ی پروژه‌ها ولی بدون مدیریت اعضا |
| C-04 نقش پروژه و نقش شرکت (سناریوی ۸) | نقش پروژه در پروژه‌ی خودش می‌ماند؛ نقش شرکت مجوزهای خودش را همه‌جا می‌دهد | `authz-engine.test.ts` | دو بررسی «scenario 8: …» | — |
| C-05 لغو و تعلیق | عضوی که نقشش لغو شد از همان درخواست بعدی دسترسی ندارد؛ عضو معلق از شرکت خارج می‌شود | — | «company: the revoked member loses access on the very next request» و دو بررسی دیگر | — |
| C-06 حریم اطلاعات اعضا | هر عضو نام همکاران را می‌بیند ولی ایمیل را نه؛ فقط مدیر ایمیل‌ها را می‌بیند | — | دو بررسی «company: … names …» | — |
| C-07 ساختار سازمانی | شرکت بدون پروژه هم کار می‌کند؛ کارخانه و خط تولید بدون پروژه؛ واحد زیر زیرواحد خودش نمی‌رود؛ نقشِ یک کارخانه فقط همان را نشان می‌دهد | — | هشت بررسی «structure: …» | خزنده‌ی ممیزی (صفحه‌ی ساختار) |
| C-08 اشتراک و دسترسی ماژول‌ها | هسته همیشه فعال؛ ماژول «به‌زودی» حتی در Full Suite فعال نیست؛ سقف‌ها رعایت می‌شوند؛ پیش‌نمایش اثر چیزی ذخیره نمی‌کند | `entitlements.test.ts` (`packages/shared`) | ده بررسی «platform: …» و چهار بررسی «company: … preview / override / trial» | — |

## جداسازی شرکت‌ها (چندمستأجری)

| نیاز | معیار پذیرش | واحد | سرور | مرورگر |
|---|---|---|---|---|
| T-01 لایه‌ی پایگاه‌داده | شرکت B از داده‌ی A چیزی نمی‌خواند، به‌روز نمی‌کند، حذف نمی‌کند، حتی با join؛ پایگاه‌داده‌ی شرکت به جدول‌های پلتفرم نمی‌رسد | `tenant-scope.test.ts` (`packages/db`)، `architecture.test.ts` (مسیرهای بین‌شرکتی بازبینی‌شده) | پنج بررسی «tenant scope: …»، «platform: the tenant database cannot reach platform tables» | — |
| T-02 لایه‌ی HTTP | هیچ مسیری با شناسه‌ی رکورد، رکورد شرکت دیگر را پاسخ نمی‌دهد | — | «company: no route with a record id answers another company's record (205 routes x 4 ids)»، «company: another company's project answers 404» | — |

**پوشش‌نشده در مرورگر:** ورود دومرحله‌ای (I-04)، بازیابی رمز (I-05)، واگذاری و لغو نقش (C-02، C-05) و ساختار (C-07، فقط خزنده). همه‌ی این‌ها روی سرور واقعی با بررسی خودکار سرور آزموده می‌شوند.
