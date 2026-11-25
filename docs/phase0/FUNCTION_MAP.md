# Function Map — نسخه‌ی فعلی (تولید خودکار)

منبع: فایل‌های استخراج‌شده در `baseline/src` از فایل مبنا (SHA-256 `8416b6344538d4af…`). شماره‌ی خط‌ها مربوط به فایل HTML اصلی است.

روش: جست‌وجوی الگو (Regex)، پس **تقریبی** است. الگوهای شناسایی‌شده: تعریف تابع، `x = function`، بسته‌بندی (wrap: نسخه‌ی قبلی در متغیری نگه داشته و صدا زده می‌شود؛ یعنی **همه‌ی لایه‌ها فعال‌اند** و باید به ترتیب منتقل شوند؛ تشخیص: نگه‌داشتن نسخه‌ی قبلی در ۴۰ خط پیش از بازتعریف)، جایگزینی کامل (replace: نسخه‌ی قبلی نگه داشته نشده)، `window.x = …`، `VIEWS.x = …`، `ACT['x'] = …`. توابعی که داخل closure تعریف شده‌اند هم شمرده می‌شوند، پس ممکن است چند «تعریف» هم‌نام در واقع دو تابع محلی جدا باشند.

داده‌ی کامل (همه‌ی توابع) در `function_map.json`.

## آمار

- نام‌های تابع شناسایی‌شده: **4203**
- توابعی که بعد از تعریف، بسته‌بندی یا جایگزین شده‌اند: **356**
- تعداد کل بسته‌بندی‌ها (wrap): **788**
- تعداد کل جایگزینی‌ها (replace / window): **106**
- نام‌هایی که بیش از یک بار با `function`/`const` تعریف شده‌اند: **247**
- صفحه‌ها (`VIEWS`): **62**، که **6** تای آن‌ها بیش از یک بار تعریف شده‌اند
- عملیات (`ACT`): **1465**، که **133** تای آن‌ها بیش از یک بار تعریف شده‌اند

**قاعده برای انتقال:** رفتار نهایی هر تابع = آخرین تعریف یا جایگزینی + همه‌ی بسته‌بندی‌های بعد از آن، به ترتیب بارگذاری. برای هر تابع زیر، آخرین ردیف «نسخه‌ی فعال» است و تست مشخصه باید روی رفتار نهایی گرفته شود، نه روی تعریف اول.

## توابعی که بعد از تعریف تغییر کرده‌اند (به ترتیب تعداد تغییر)

| تابع | تعداد تغییر | تعریف اول | نسخه‌ی فعال (آخرین تغییر) | زنجیره |
|---|---:|---|---|---|
| `roBlock` | 65 | `07-app.js`:2257 | wrap در `24-parmis-sti.js`:49920 | define → wrap → wrap → wrap → wrap → wrap → wrap → wrap → wrap → wrap → wrap → wrap → wrap → wrap → wrap → wrap → wra… |
| `myPerm` | 22 | `07-app.js`:2241 | wrap در `08-fix.js`:40504 | define → replace → wrap → wrap → wrap → wrap → wrap → wrap → wrap → wrap → wrap → wrap → wrap → wrap → wrap → wrap → … |
| `tlKartabl` | 21 | `07-app.js`:9721 | wrap در `08-fix.js`:41675 | define → wrap → wrap → wrap → wrap → wrap → wrap → wrap → wrap → wrap → wrap → wrap → wrap → wrap → wrap → wrap → wra… |
| `renderNow` | 18 | `07-app.js`:9445 | wrap در `08-fix.js`:37772 | wrap → wrap → define → wrap → wrap → wrap → wrap → wrap → wrap → wrap → wrap → wrap → wrap → wrap → wrap → wrap → wra… |
| `ltEditor` | 15 | `07-app.js`:13966 | wrap در `09-parmis-letter-wrap.js`:44216 | define → wrap → wrap → wrap → wrap → wrap → wrap → wrap → wrap → wrap → wrap → wrap → wrap → wrap → wrap → wrap |
| `commit` | 14 | `07-app.js`:1492 | wrap در `21-script-48392.js`:48942 | define → wrap → wrap → wrap → replace → wrap → wrap → wrap → wrap → wrap → wrap → wrap → wrap → wrap → wrap |
| `openProject` | 12 | `07-app.js`:1523 | wrap در `07-app.js`:32598 | define → wrap → wrap → wrap → wrap → wrap → wrap → wrap → wrap → wrap → wrap → wrap → wrap |
| `hrCalc` | 12 | `07-app.js`:7297 | wrap در `08-fix.js`:39441 | define → wrap → wrap → wrap → wrap → wrap → wrap → wrap → wrap → wrap → wrap → wrap → wrap |
| `fmEditor` | 12 | `07-app.js`:7899 | wrap در `24-parmis-sti.js`:49970 | define → wrap → wrap → wrap → wrap → wrap → wrap → wrap → wrap → window → window → wrap → wrap |
| `ltBlocks` | 11 | `07-app.js`:13834 | wrap در `09-parmis-letter-wrap.js`:44093 | define → wrap → wrap → wrap → wrap → wrap → wrap → wrap → wrap → wrap → wrap → wrap |
| `go` | 10 | `07-app.js`:2306 | wrap در `24-parmis-sti.js`:49901 | define → wrap → replace → wrap → wrap → wrap → define → define → define → wrap → wrap |
| `drEditor` | 10 | `07-app.js`:6215 | window در `22-script-48964.js`:49126 | define → wrap → wrap → wrap → wrap → wrap → wrap → window → window → window → window |
| `ltCfgView` | 10 | `07-app.js`:14076 | wrap در `09-parmis-letter-wrap.js`:44228 | define → wrap → wrap → wrap → wrap → wrap → wrap → wrap → wrap → wrap → wrap |
| `prcDetail` | 10 | `07-app.js`:31413 | wrap در `08-fix.js`:43933 | define → replace → wrap → wrap → wrap → wrap → wrap → wrap → wrap → wrap → wrap |
| `tlItemOk` | 9 | `07-app.js`:9584 | wrap در `08-fix.js`:40506 | define → wrap → wrap → wrap → wrap → wrap → replace → wrap → wrap → wrap |
| `slHtml` | 9 | `07-app.js`:16224 | wrap در `08-fix.js`:40197 | define → wrap → wrap → wrap → wrap → wrap → wrap → wrap → wrap → wrap |
| `pick` | 8 | `07-app.js`:1885 | replace در `13-script-45647.js`:45790 | define → define → define → define → define → define → define → define → replace |
| `ltViewer` | 8 | `07-app.js`:14026 | wrap در `08-fix.js`:42303 | define → wrap → wrap → wrap → wrap → wrap → wrap → wrap → wrap |
| `crForm` | 8 | `07-app.js`:17942 | wrap در `07-app.js`:28937 | define → wrap → wrap → wrap → wrap → wrap → wrap → wrap → wrap |
| `hrPay` | 7 | `07-app.js`:7462 | wrap در `08-fix.js`:39590 | define → wrap → wrap → wrap → wrap → wrap → wrap → wrap |
| `fmSubj` | 7 | `07-app.js`:7717 | wrap در `21-script-48392.js`:48629 | define → wrap → wrap → wrap → wrap → wrap → window → wrap |
| `fmSave` | 7 | `07-app.js`:7930 | wrap در `21-script-48392.js`:48635 | define → wrap → wrap → wrap → wrap → wrap → window → wrap |
| `ltPages` | 7 | `07-app.js`:13858 | wrap در `08-fix.js`:42699 | define → replace → wrap → wrap → wrap → wrap → wrap → wrap |
| `stfEditor` | 7 | `07-app.js`:14383 | wrap در `24-parmis-sti.js`:49940 | define → wrap → wrap → wrap → wrap → wrap → wrap → wrap |
| `crSyncSub` | 7 | `07-app.js`:17781 | wrap در `08-fix.js`:35409 | define → wrap → wrap → wrap → wrap → wrap → wrap → wrap |
| `hrwLoad` | 6 | `07-app.js`:6774 | wrap در `07-app.js`:34087 | define → wrap → wrap → wrap → wrap → wrap → wrap |
| `hrSheet` | 6 | `07-app.js`:7267 | wrap در `08-fix.js`:39954 | define → wrap → wrap → wrap → wrap → wrap → wrap |
| `hrCfg` | 6 | `07-app.js`:7541 | wrap در `07-app.js`:32176 | define → wrap → wrap → wrap → wrap → wrap → wrap |
| `akOf` | 6 | `07-app.js`:19353 | wrap در `07-app.js`:30220 | define → wrap → wrap → wrap → wrap → wrap → wrap |
| `finStmts` | 5 | `07-app.js`:3422 | wrap در `07-app.js`:21933 | define → wrap → wrap → wrap → wrap → wrap |
| `finStmtDetail` | 5 | `07-app.js`:3449 | wrap در `08-fix.js`:38243 | define → wrap → wrap → wrap → wrap → wrap |
| `drRepHtml` | 5 | `07-app.js`:6647 | window در `23-script-49184.js`:49215 | define → wrap → window → window → window → window |
| `tmPeople` | 5 | `07-app.js`:6802 | wrap در `24-parmis-sti.js`:49957 | define → wrap → wrap → wrap → wrap → wrap |
| `hrAtt` | 5 | `07-app.js`:7434 | wrap در `08-fix.js`:39898 | define → replace → replace → wrap → wrap → wrap |
| `fmInput` | 5 | `07-app.js`:7841 | wrap در `07-app.js`:26823 | define → wrap → wrap → wrap → wrap → wrap |
| `fmValidate` | 5 | `07-app.js`:7922 | wrap در `21-script-48392.js`:48616 | define → wrap → wrap → wrap → window → wrap |
| `rsSstCalc` | 5 | `07-app.js`:11434 | wrap در `07-app.js`:34793 | define → replace → wrap → wrap → wrap → wrap |
| `akLedger` | 5 | `07-app.js`:19496 | wrap در `07-app.js`:30774 | define → wrap → wrap → wrap → wrap → wrap |
| `prqQEdit` | 5 | `07-app.js`:34503 | wrap در `08-fix.js`:43737 | define → wrap → wrap → wrap → wrap → wrap |
| `X` | 4 | `07-app.js`:1907 | replace در `17-script-46729.js`:47115 | define → define → define → define → replace |
| `buildProjectFromWizard` | 4 | `07-app.js`:2200 | wrap در `08-fix.js`:38136 | define → wrap → wrap → wrap → wrap |
| `wizBody` | 4 | `07-app.js`:5057 | wrap در `08-fix.js`:38114 | define → wrap → wrap → wrap → wrap |
| `hrDay` | 4 | `07-app.js`:7242 | wrap در `08-fix.js`:39880 | define → wrap → wrap → wrap → wrap |
| `hrPfBody` | 4 | `07-app.js`:7369 | wrap در `07-app.js`:15285 | define → wrap → wrap → wrap → wrap |
| `fmNew` | 4 | `07-app.js`:7711 | wrap در `07-app.js`:13468 | define → replace → wrap → wrap → wrap |
| `fmDecide` | 4 | `07-app.js`:7939 | wrap در `08-fix.js`:41909 | define → wrap → wrap → wrap → wrap |
| `fmPrintHtml` | 4 | `07-app.js`:7964 | wrap در `21-script-48392.js`:48798 | define → wrap → wrap → window → wrap |
| `tlOpen` | 4 | `07-app.js`:9611 | wrap در `07-app.js`:22844 | define → wrap → wrap → replace → wrap |
| `ltPageShell` | 4 | `07-app.js`:13850 | wrap در `09-parmis-letter-wrap.js`:44112 | define → wrap → wrap → wrap → wrap |
| `stfPut` | 4 | `07-app.js`:14270 | wrap در `24-parmis-sti.js`:49535 | define → wrap → replace → wrap → wrap |
| `stfSync` | 4 | `07-app.js`:14276 | wrap در `24-parmis-sti.js`:49582 | define → wrap → wrap → wrap → wrap |
| `crRead` | 4 | `07-app.js`:18016 | wrap در `07-app.js`:28949 | define → wrap → wrap → wrap → wrap |
| `ltLayCfg` | 4 | `07-app.js`:30792 | wrap در `09-parmis-letter-wrap.js`:44069 | define → wrap → wrap → wrap → wrap |
| `ltdAttach` | 4 | `07-app.js`:30860 | wrap در `09-parmis-letter-wrap.js`:44171 | define → wrap → wrap → wrap → wrap |
| `initDb` | 3 | `07-app.js`:1646 | wrap در `07-app.js`:32608 | define → wrap → wrap → wrap |
| `confirmDlg` | 3 | `07-app.js`:1821 | wrap در `08-fix.js`:39937 | define → wrap → wrap → wrap |
| `saveXlsx` | 3 | `07-app.js`:2058 | wrap در `08-fix.js`:42643 | define → wrap → wrap → wrap |
| `newStmt` | 3 | `07-app.js`:3161 | wrap در `07-app.js`:18339 | define → wrap → wrap → wrap |
| `finCosts` | 3 | `07-app.js`:3227 | wrap در `07-app.js`:22920 | define → wrap → wrap → wrap |
| `drSave` | 3 | `07-app.js`:5967 | wrap در `07-app.js`:27703 | define → wrap → wrap → wrap |
| `drTabs` | 3 | `07-app.js`:6266 | wrap در `07-app.js`:12886 | define → replace → wrap → wrap |
| `drPit` | 3 | `07-app.js`:6503 | wrap در `07-app.js`:31574 | define → wrap → wrap → wrap |
| `tmSubs` | 3 | `07-app.js`:6860 | wrap در `07-app.js`:18405 | define → replace → wrap → wrap |
| `hrP` | 3 | `07-app.js`:7211 | wrap در `08-fix.js`:36683 | define → wrap → wrap → wrap |
| `hrOvw` | 3 | `07-app.js`:7347 | wrap در `07-app.js`:26296 | define → wrap → wrap → wrap |
| `hrTs` | 3 | `07-app.js`:7421 | wrap در `08-fix.js`:39928 | define → wrap → wrap → wrap |
| `fmStatus` | 3 | `07-app.js`:7646 | wrap در `07-app.js`:33663 | define → wrap → wrap → wrap |
| `fmReg` | 3 | `07-app.js`:7743 | wrap در `08-fix.js`:35694 | define → wrap → wrap → wrap |
| `accView` | 3 | `07-app.js`:8338 | wrap در `07-app.js`:32866 | define → wrap → wrap → wrap |
| `pmCard` | 3 | `07-app.js`:8460 | wrap در `07-app.js`:15716 | define → wrap → wrap → wrap |
| `pmView` | 3 | `07-app.js`:8471 | wrap در `07-app.js`:22094 | define → wrap → wrap → wrap |
| `cbsCalc` | 3 | `07-app.js`:8641 | wrap در `07-app.js`:18852 | define → wrap → wrap → wrap |
| `tlMatch` | 3 | `07-app.js`:9595 | wrap در `07-app.js`:22845 | define → wrap → wrap → wrap |
| `mgApprView` | 3 | `07-app.js`:10525 | wrap در `07-app.js`:12943 | define → wrap → wrap → wrap |
| `ltSees` | 3 | `07-app.js`:13766 | wrap در `08-fix.js`:41755 | define → wrap → wrap → wrap |
| `scAdvView` | 3 | `07-app.js`:16002 | wrap در `07-app.js`:30728 | define → wrap → wrap → wrap |
| `crValidate` | 3 | `07-app.js`:18029 | wrap در `07-app.js`:28966 | define → wrap → wrap → wrap |
| `scwSec` | 3 | `07-app.js`:18549 | wrap در `07-app.js`:31812 | define → wrap → wrap → wrap |
| `akBuildL` | 3 | `07-app.js`:19849 | wrap در `07-app.js`:30772 | define → wrap → wrap → wrap |
| `ecmBox` | 3 | `07-app.js`:22173 | wrap در `08-fix.js`:35871 | define → wrap → wrap → wrap |
| `prqState` | 3 | `07-app.js`:24804 | wrap در `07-app.js`:29760 | define → wrap → wrap → wrap |
| `prcRfqBody` | 3 | `07-app.js`:31290 | wrap در `08-fix.js`:43487 | define → wrap → wrap → wrap |
| `prcStages` | 3 | `07-app.js`:31327 | wrap در `08-fix.js`:43914 | define → wrap → wrap → wrap |
| `prqQ` | 3 | `07-app.js`:34369 | wrap در `08-fix.js`:43715 | define → wrap → wrap → wrap |
| `prqQuotesUI` | 3 | `07-app.js`:34487 | wrap در `08-fix.js`:43773 | define → wrap → wrap → wrap |
| `prqCmpUI` | 3 | `07-app.js`:34550 | wrap در `08-fix.js`:43787 | define → wrap → wrap → wrap |
| `saveFile` | 2 | `07-app.js`:1958 | wrap در `08-fix.js`:43993 | define → replace → wrap |
| `xSheet` | 2 | `07-app.js`:1999 | wrap در `08-fix.js`:42624 | define → wrap → wrap |
| `renderChrome` | 2 | `07-app.js`:2290 | wrap در `08-fix.js`:43100 | define → wrap → wrap |
| `clmEvTab` | 2 | `07-app.js`:4180 | window در `14-script-46038.js`:46274 | define → wrap → window |
| `rptStatement` | 2 | `07-app.js`:4731 | wrap در `07-app.js`:15494 | define → wrap → wrap |
| `setData` | 2 | `07-app.js`:4951 | wrap در `08-fix.js`:43115 | define → wrap → wrap |
| `drIx` | 2 | `07-app.js`:5487 | wrap در `07-app.js`:12885 | define → wrap → wrap |
| `drPending` | 2 | `07-app.js`:5556 | wrap در `08-fix.js`:40495 | define → wrap → wrap |
| `drApply` | 2 | `07-app.js`:5574 | window در `13-script-45647.js`:45799 | define → wrap → window |
| `drRegisterMe` | 2 | `07-app.js`:5787 | wrap در `07-app.js`:21470 | define → wrap → wrap |
| `drNewDoc` | 2 | `07-app.js`:5908 | window در `22-script-48964.js`:49136 | define → window → window |
| `drOpen` | 2 | `07-app.js`:5921 | window در `22-script-48964.js`:49150 | define → wrap → window |
| `drIndSec` | 2 | `07-app.js`:6142 | wrap در `07-app.js`:18567 | define → wrap → wrap |
| `drPitSec` | 2 | `07-app.js`:6165 | wrap در `07-app.js`:31867 | define → wrap → wrap |
| `drDvSec` | 2 | `07-app.js`:6189 | wrap در `07-app.js`:31813 | define → wrap → wrap |
| `drMy` | 2 | `07-app.js`:6299 | wrap در `07-app.js`:31853 | define → wrap → wrap |
| `drTable` | 2 | `07-app.js`:6315 | wrap در `07-app.js`:27734 | define → replace → wrap |
| `drPmt` | 2 | `07-app.js`:6482 | wrap در `07-app.js`:22218 | define → wrap → wrap |
| `drPrintHtml` | 2 | `07-app.js`:6741 | wrap در `08-fix.js`:42617 | define → wrap → wrap |
| `hrwSave` | 2 | `07-app.js`:6783 | wrap در `08-fix.js`:37819 | define → wrap → wrap |
| `drBalView` | 2 | `07-app.js`:7052 | wrap در `07-app.js`:22089 | define → wrap → wrap |
| `hrPresence` | 2 | `07-app.js`:7222 | wrap در `08-fix.js`:39781 | define → wrap → wrap |
| `hrSchSec` | 2 | `07-app.js`:7516 | wrap در `08-fix.js`:35791 | define → replace → wrap |
| `fmSaveDoc` | 2 | `07-app.js`:7666 | wrap در `08-fix.js`:41896 | define → wrap → wrap |
| `fmVal` | 2 | `07-app.js`:7952 | wrap در `07-app.js`:26824 | define → wrap → wrap |
| `evmCalc` | 2 | `07-app.js`:8530 | wrap در `07-app.js`:9215 | define → wrap → wrap |
| `cmtView` | 2 | `07-app.js`:8713 | wrap در `07-app.js`:18807 | define → wrap → wrap |
| `chgFlowSec` | 2 | `07-app.js`:8870 | wrap در `21-script-48392.js`:48920 | define → wrap → wrap |
| `tlAfter` | 2 | `07-app.js`:9791 | window در `18-script-47464.js`:47814 | define → replace → window |
| `pcHqTodo` | 2 | `07-app.js`:10025 | wrap در `07-app.js`:26868 | define → replace → wrap |
| `pcSumView` | 2 | `07-app.js`:10057 | wrap در `07-app.js`:30612 | define → wrap → wrap |
| `pcReqView` | 2 | `07-app.js`:10071 | wrap در `07-app.js`:26903 | define → replace → wrap |
| `pcExpView` | 2 | `07-app.js`:10080 | wrap در `07-app.js`:26904 | define → replace → wrap |
| `pcRevView` | 2 | `07-app.js`:10095 | wrap در `07-app.js`:26869 | define → replace → wrap |
| `mgCfgView` | 2 | `07-app.js`:10535 | wrap در `07-app.js`:33490 | define → wrap → wrap |
| `mgaDecide` | 2 | `07-app.js`:10643 | wrap در `07-app.js`:24943 | define → wrap → wrap |
| `rsSstSt` | 2 | `07-app.js`:11441 | wrap در `07-app.js`:15872 | define → replace → wrap |
| `hrpDecide` | 2 | `07-app.js`:13439 | wrap در `07-app.js`:33703 | define → wrap → wrap |
| `ltPut` | 2 | `07-app.js`:13800 | wrap در `08-fix.js`:41888 | define → wrap → wrap |
| `ltPrint` | 2 | `07-app.js`:13901 | wrap در `08-fix.js`:43118 | define → wrap → wrap |
| `ltRegView` | 2 | `07-app.js`:13944 | wrap در `08-fix.js`:42029 | define → wrap → wrap |
| `stfLoad` | 2 | `07-app.js`:14260 | wrap در `07-app.js`:31105 | define → wrap → wrap |
| `stfHrwSync` | 2 | `07-app.js`:14304 | wrap در `07-app.js`:16363 | define → wrap → wrap |
| `scCmtSync` | 2 | `07-app.js`:15747 | wrap در `07-app.js`:29367 | define → wrap → wrap |
| `scCalcBase` | 2 | `07-app.js`:15845 | wrap در `07-app.js`:29069 | define → replace → wrap |
| `scFill` | 2 | `07-app.js`:15887 | wrap در `07-app.js`:34887 | define → wrap → wrap |
| `scSstSec` | 2 | `07-app.js`:15896 | wrap در `07-app.js`:34872 | define → wrap → wrap |
| `apItems` | 2 | `07-app.js`:16690 | window در `10-parmis-pay.js`:45114 | define → wrap → window |
| `xlSave` | 2 | `07-app.js`:16947 | wrap در `08-fix.js`:43121 | define → wrap → wrap |
| `cmtHqView` | 2 | `07-app.js`:18915 | wrap در `07-app.js`:30192 | define → wrap → wrap |
| `akTBView` | 2 | `07-app.js`:19687 | wrap در `07-app.js`:30519 | define → wrap → wrap |
| `akTBRowsFlat` | 2 | `07-app.js`:19776 | wrap در `07-app.js`:30525 | define → wrap → wrap |
| `akDocModal` | 2 | `07-app.js`:19791 | wrap در `07-app.js`:30293 | define → wrap → wrap |
| `akCfgView` | 2 | `07-app.js`:20124 | wrap در `07-app.js`:26099 | define → wrap → wrap |
| `estFoot` | 2 | `07-app.js`:21251 | wrap در `08-fix.js`:39761 | define → wrap → wrap |
| `ltxStart` | 2 | `07-app.js`:22272 | wrap در `08-fix.js`:42559 | define → wrap → wrap |
| `ltxGo` | 2 | `07-app.js`:22367 | wrap در `08-fix.js`:41974 | define → wrap → wrap |
| `wfResolveDef` | 2 | `07-app.js`:24189 | wrap در `08-fix.js`:36788 | define → replace → wrap |
| `wfPanelHtml` | 2 | `07-app.js`:24351 | window در `10-parmis-pay.js`:44521 | define → wrap → window |
| `akDetBox` | 2 | `07-app.js`:25970 | wrap در `07-app.js`:30676 | define → wrap → wrap |
| `hcCalEditor` | 2 | `07-app.js`:26260 | wrap در `08-fix.js`:36685 | define → wrap → wrap |
| `hcSDraw` | 2 | `07-app.js`:26374 | wrap در `08-fix.js`:36694 | define → wrap → wrap |
| `sst2CoverHtml` | 2 | `07-app.js`:28779 | wrap در `07-app.js`:29690 | define → replace → wrap |
| `scxEngine` | 2 | `07-app.js`:29184 | wrap در `07-app.js`:34874 | define → wrap → wrap |
| `scxMkLtr` | 2 | `07-app.js`:29258 | wrap در `07-app.js`:29658 | define → wrap → wrap |
| `prcSpecRows` | 2 | `07-app.js`:31286 | wrap در `08-fix.js`:36315 | define → replace → wrap |
| `prcCmpRows` | 2 | `07-app.js`:31300 | wrap در `08-fix.js`:43652 | define → replace → wrap |
| `prcSubBody` | 2 | `07-app.js`:31305 | wrap در `08-fix.js`:41593 | define → wrap → wrap |
| `prcStat` | 2 | `07-app.js`:31344 | wrap در `08-fix.js`:43920 | define → wrap → wrap |
| `prcEval` | 2 | `07-app.js`:34392 | wrap در `08-fix.js`:43268 | define → wrap → wrap |
| `fetch` | 1 | `04-parmis-offline-storage.js`:627 | window در `08-fix.js`:35121 | window → window |
| `parseDate` | 1 | `07-app.js`:866 | wrap در `07-app.js`:31160 | define → wrap |
| `cpmMigrate` | 1 | `07-app.js`:1252 | replace در `21-script-48392.js`:48577 | define → replace |
| `normProject` | 1 | `07-app.js`:1357 | wrap در `08-fix.js`:36276 | define → wrap |
| `recompute` | 1 | `07-app.js`:1491 | wrap در `07-app.js`:27362 | define → wrap |
| `saveIdx` | 1 | `07-app.js`:1514 | replace در `07-app.js`:32599 | define → replace |
| `loadLocal` | 1 | `07-app.js`:1517 | wrap در `07-app.js`:9651 | define → wrap |
| `addProject` | 1 | `07-app.js`:1530 | wrap در `07-app.js`:10297 | define → wrap |
| `dbWriteIx` | 1 | `07-app.js`:1580 | replace در `07-app.js`:32600 | define → replace |
| `dbSaveProject` | 1 | `07-app.js`:1581 | replace در `07-app.js`:23108 | define → replace |
| `dbLoadProject` | 1 | `07-app.js`:1593 | wrap در `07-app.js`:23080 | define → wrap |
| `loadAcl` | 1 | `07-app.js`:1633 | wrap در `07-app.js`:8191 | define → wrap |
| `saveAcl` | 1 | `07-app.js`:1635 | wrap در `07-app.js`:32605 | define → wrap |
| `toast` | 1 | `07-app.js`:1829 | window در `07-app.js`:18675 | define → window |
| `openDP` | 1 | `07-app.js`:1862 | replace در `07-app.js`:31171 | define → replace |
| `getAssets` | 1 | `07-app.js`:2944 | replace در `07-app.js`:16858 | define → replace |
| `uploadDoc` | 1 | `07-app.js`:2960 | wrap در `07-app.js`:16861 | define → wrap |
| `finItems` | 1 | `07-app.js`:3181 | wrap در `07-app.js`:11927 | define → wrap |
| `fxPanel` | 1 | `07-app.js`:3342 | wrap در `07-app.js`:34750 | define → wrap |
| `clmQnTab` | 1 | `07-app.js`:4219 | window در `14-script-46038.js`:46276 | define → window |
| `clmBriefTab` | 1 | `07-app.js`:4290 | window در `14-script-46038.js`:46234 | define → window |
| `reportHtml` | 1 | `07-app.js`:4744 | window در `14-script-46038.js`:46450 | define → window |
| `setInfo` | 1 | `07-app.js`:4813 | wrap در `07-app.js`:11639 | define → wrap |
| `setFin` | 1 | `07-app.js`:4832 | wrap در `07-app.js`:15675 | define → wrap |
| `setGoal` | 1 | `07-app.js`:4847 | wrap در `21-script-48392.js`:48881 | define → wrap |
| `storagePanel` | 1 | `07-app.js`:4937 | wrap در `08-fix.js`:42471 | define → wrap |
| `withDisp` | 1 | `07-app.js`:5176 | wrap در `07-app.js`:34763 | define → wrap |
| `drEconView` | 1 | `07-app.js`:6968 | define در `07-app.js`:6968 | wrap → define |
| `drPitMap` | 1 | `07-app.js`:5465 | wrap در `07-app.js`:31610 | define → wrap |
| `drPitGroups` | 1 | `07-app.js`:5502 | wrap در `07-app.js`:31605 | define → wrap |
| `accEntry` | 1 | `07-app.js`:5510 | wrap در `07-app.js`:32569 | define → wrap |
| `drFieldOnly` | 1 | `07-app.js`:5513 | wrap در `07-app.js`:32636 | define → wrap |
| `drName` | 1 | `07-app.js`:5528 | wrap در `08-fix.js`:35709 | define → wrap |
| `drStatus` | 1 | `07-app.js`:5540 | wrap در `08-fix.js`:40250 | define → wrap |
| `drSoftRender` | 1 | `07-app.js`:5700 | wrap در `08-fix.js`:37818 | define → wrap |
| `drErr` | 1 | `07-app.js`:5789 | replace در `08-fix.js`:38953 | define → replace |
| `drWrite` | 1 | `07-app.js`:5798 | wrap در `07-app.js`:23334 | define → wrap |
| `drPrune` | 1 | `07-app.js`:5803 | wrap در `07-app.js`:21079 | define → wrap |
| `drSaveDoc` | 1 | `07-app.js`:5817 | wrap در `07-app.js`:27696 | define → wrap |
| `drImgGet` | 1 | `07-app.js`:5846 | wrap در `08-fix.js`:35451 | define → wrap |
| `drImgsFor` | 1 | `07-app.js`:5852 | window در `11-script-45232.js`:45427 | define → window |
| `drRoFor` | 1 | `07-app.js`:5907 | wrap در `07-app.js`:27692 | define → wrap |
| `drEd` | 1 | `07-app.js`:5941 | wrap در `07-app.js`:27694 | define → wrap |
| `drDecide` | 1 | `07-app.js`:6082 | wrap در `07-app.js`:9225 | define → wrap |
| `drWkCard` | 1 | `07-app.js`:6094 | wrap در `08-fix.js`:39845 | define → wrap |
| `drCwView` | 1 | `07-app.js`:6415 | replace در `07-app.js`:22021 | define → replace |
| `drCfg` | 1 | `07-app.js`:6555 | window در `22-script-48964.js`:49172 | define → window |
| `drEcon` | 1 | `07-app.js`:6919 | wrap در `07-app.js`:15948 | define → wrap |
| `drStpSec` | 1 | `07-app.js`:7089 | wrap در `07-app.js`:12298 | define → wrap |
| `drStpRows` | 1 | `07-app.js`:7102 | wrap در `07-app.js`:12287 | define → wrap |
| `drStdH` | 1 | `07-app.js`:7136 | wrap در `07-app.js`:26172 | define → wrap |
| `drHse` | 1 | `07-app.js`:7150 | wrap در `07-app.js`:11328 | define → wrap |
| `hrWorkday` | 1 | `07-app.js`:7240 | wrap در `07-app.js`:26173 | define → wrap |
| `hrAttCtx` | 1 | `07-app.js`:7251 | wrap در `07-app.js`:17473 | define → wrap |
| `hrSaveMonth` | 1 | `07-app.js`:7265 | wrap در `08-fix.js`:37820 | define → wrap |
| `hrSchemeOf` | 1 | `07-app.js`:7295 | wrap در `07-app.js`:26210 | define → wrap |
| `hrSlipHtml` | 1 | `07-app.js`:7479 | replace در `07-app.js`:16287 | define → replace |
| `hrLoans` | 1 | `07-app.js`:7502 | wrap در `08-fix.js`:37019 | define → wrap |
| `fmLoadUser` | 1 | `07-app.js`:7632 | wrap در `07-app.js`:24143 | define → wrap |
| `fmValidAp` | 1 | `07-app.js`:7645 | wrap در `07-app.js`:33701 | define → wrap |
| `fmNo` | 1 | `07-app.js`:7665 | replace در `08-fix.js`:42561 | define → replace |
| `fmLateRows` | 1 | `07-app.js`:7688 | wrap در `07-app.js`:22717 | define → wrap |
| `fmPending` | 1 | `07-app.js`:7709 | wrap در `07-app.js`:33758 | define → wrap |
| `fmDelete` | 1 | `07-app.js`:7779 | wrap در `07-app.js`:23991 | define → wrap |
| `fmUploadFiles` | 1 | `07-app.js`:7868 | replace در `08-fix.js`:35438 | define → replace |
| `fmCfgView` | 1 | `07-app.js`:8001 | wrap در `07-app.js`:33482 | define → wrap |
| `dashSite` | 1 | `07-app.js`:8078 | wrap در `07-app.js`:9379 | define → wrap |
| `drFocused` | 1 | `07-app.js`:8229 | replace در `07-app.js`:8326 | define → replace |
| `rspFsBody` | 1 | `07-app.js`:8288 | replace در `07-app.js`:31805 | define → replace |
| `pmModel` | 1 | `07-app.js`:8406 | wrap در `07-app.js`:15700 | define → wrap |
| `evmBAC` | 1 | `07-app.js`:8523 | wrap در `07-app.js`:9043 | define → wrap |
| `chgPending` | 1 | `07-app.js`:8880 | replace در `21-script-48392.js`:48912 | define → replace |
| `chgApplySec` | 1 | `07-app.js`:8882 | wrap در `21-script-48392.js`:48914 | define → wrap |
| `chgSchedule` | 1 | `07-app.js`:8894 | replace در `21-script-48392.js`:48899 | define → replace |
| `tlScOk` | 1 | `07-app.js`:9583 | wrap در `08-fix.js`:44021 | define → wrap |
| `tlRail` | 1 | `07-app.js`:9691 | wrap در `08-fix.js`:37104 | define → wrap |
| `tlHome` | 1 | `07-app.js`:9732 | wrap در `07-app.js`:11702 | define → wrap |
| `cfMine` | 1 | `07-app.js`:9842 | wrap در `07-app.js`:13660 | define → wrap |
| `cfFormOk` | 1 | `07-app.js`:9904 | wrap در `07-app.js`:33765 | define → wrap |
| `pcHqWrite` | 1 | `07-app.js`:9985 | wrap در `07-app.js`:26859 | define → wrap |
| `pcWithP` | 1 | `07-app.js`:10008 | wrap در `07-app.js`:34768 | define → wrap |
| `pcBalances` | 1 | `07-app.js`:10019 | replace در `07-app.js`:10396 | define → replace |
| `pcPostCosts` | 1 | `07-app.js`:10147 | wrap در `07-app.js`:10839 | define → wrap |
| `mgCfg` | 1 | `07-app.js`:10333 | wrap در `07-app.js`:11378 | define → wrap |
| `mgApplies` | 1 | `07-app.js`:10337 | wrap در `07-app.js`:13466 | define → wrap |
| `mgSubLbl` | 1 | `07-app.js`:10350 | wrap در `07-app.js`:33767 | define → wrap |
| `mgMark` | 1 | `07-app.js`:10352 | wrap در `07-app.js`:33769 | define → wrap |
| `mgHqLbl` | 1 | `07-app.js`:10509 | wrap در `07-app.js`:11383 | define → wrap |
| `mgaState` | 1 | `07-app.js`:10615 | wrap در `07-app.js`:24931 | define → wrap |
| `mgaMine` | 1 | `07-app.js`:10624 | wrap در `07-app.js`:24941 | define → wrap |
| `mgaBox` | 1 | `07-app.js`:10626 | wrap در `07-app.js`:24958 | define → wrap |
| `ctrAll` | 1 | `07-app.js`:10703 | wrap در `07-app.js`:12015 | define → wrap |
| `xRlDaily` | 1 | `07-app.js`:11120 | wrap در `07-app.js`:12580 | define → wrap |
| `rsTsBar` | 1 | `07-app.js`:11395 | wrap در `07-app.js`:12922 | define → wrap |
| `stFreeze` | 1 | `07-app.js`:11780 | replace در `07-app.js`:15423 | define → replace |
| `dlLateSheet` | 1 | `07-app.js`:12372 | window در `19-script-47844.js`:47953 | define → window |
| `tswWrite` | 1 | `07-app.js`:12914 | wrap در `07-app.js`:16026 | define → wrap |
| `hrFin` | 1 | `07-app.js`:13396 | wrap در `07-app.js`:20496 | define → wrap |
| `hrpSubRate` | 1 | `07-app.js`:13580 | wrap در `07-app.js`:29365 | define → wrap |
| `ltDefCfg` | 1 | `07-app.js`:13762 | wrap در `08-fix.js`:41728 | define → wrap |
| `ltIssue` | 1 | `07-app.js`:13782 | replace در `07-app.js`:22291 | define → replace |
| `ltNumber` | 1 | `07-app.js`:13825 | wrap در `08-fix.js`:42555 | define → wrap |
| `ltPdfBlob` | 1 | `07-app.js`:13887 | wrap در `08-fix.js`:38814 | define → wrap |
| `ltRowsTbl` | 1 | `07-app.js`:13919 | replace در `08-fix.js`:42031 | define → replace |
| `ltPreview` | 1 | `07-app.js`:13991 | wrap در `07-app.js`:30906 | define → wrap |
| `hrActIn` | 1 | `07-app.js`:14357 | wrap در `08-fix.js`:39952 | define → wrap |
| `hrcSave` | 1 | `07-app.js`:14642 | wrap در `08-fix.js`:37821 | define → wrap |
| `orgRolesView` | 1 | `07-app.js`:15099 | wrap در `07-app.js`:15311 | define → wrap |
| `orgPjView` | 1 | `07-app.js`:15139 | wrap در `07-app.js`:16052 | define → wrap |
| `pyCalcAll` | 1 | `07-app.js`:15370 | wrap در `08-fix.js`:37936 | define → wrap |
| `pyStmtSec` | 1 | `07-app.js`:15521 | wrap در `08-fix.js`:38240 | define → wrap |
| `pyView` | 1 | `07-app.js`:15564 | wrap در `08-fix.js`:37984 | define → wrap |
| `pyItemSum` | 1 | `07-app.js`:15591 | wrap در `08-fix.js`:37993 | define → wrap |
| `pyClSheet` | 1 | `07-app.js`:15598 | wrap در `08-fix.js`:38023 | define → wrap |
| `scBody` | 1 | `07-app.js`:15772 | wrap در `07-app.js`:18531 | define → wrap |
| `scRep` | 1 | `07-app.js`:15848 | wrap در `07-app.js`:18575 | define → wrap |
| `scSstRows` | 1 | `07-app.js`:15850 | wrap در `07-app.js`:18577 | define → wrap |
| `stfEst` | 1 | `07-app.js`:16465 | replace در `07-app.js`:34320 | define → replace |
| `apView` | 1 | `07-app.js`:16723 | replace در `07-app.js`:33794 | define → replace |
| `apCfgView` | 1 | `07-app.js`:16741 | replace در `07-app.js`:33815 | define → replace |
| `wbsXlsx` | 1 | `07-app.js`:16956 | wrap در `08-fix.js`:42659 | define → wrap |
| `tsKtrSec` | 1 | `07-app.js`:17445 | wrap در `07-app.js`:31811 | define → wrap |
| `tsRows` | 1 | `07-app.js`:17509 | wrap در `08-fix.js`:39824 | define → wrap |
| `crSetSt` | 1 | `07-app.js`:18056 | wrap در `07-app.js`:20703 | define → wrap |
| `crAmdBlock` | 1 | `07-app.js`:18081 | wrap در `07-app.js`:20951 | define → wrap |
| `bkBox` | 1 | `07-app.js`:18394 | wrap در `07-app.js`:24991 | define → wrap |
| `crRowsSec` | 1 | `07-app.js`:18473 | wrap در `08-fix.js`:35311 | define → wrap |
| `akDetList` | 1 | `07-app.js`:19443 | wrap در `07-app.js`:25404 | define → wrap |
| `akSyncDets` | 1 | `07-app.js`:19467 | replace در `07-app.js`:25415 | define → replace |
| `akPeriod` | 1 | `07-app.js`:19643 | wrap در `07-app.js`:28128 | define → wrap |
| `akTxTable` | 1 | `07-app.js`:19730 | wrap در `07-app.js`:26076 | define → wrap |
| `akDetSel` | 1 | `07-app.js`:19872 | replace در `07-app.js`:25430 | define → replace |
| `akHome` | 1 | `07-app.js`:19893 | wrap در `07-app.js`:30636 | define → wrap |
| `akModBar` | 1 | `07-app.js`:19901 | wrap در `07-app.js`:30637 | define → wrap |
| `akEvView` | 1 | `07-app.js`:19908 | wrap در `07-app.js`:28360 | define → wrap |
| `akModPanel` | 1 | `07-app.js`:19960 | wrap در `07-app.js`:27964 | define → wrap |
| `hrAllRows` | 1 | `07-app.js`:20425 | wrap در `08-fix.js`:35076 | define → wrap |
| `ieSec` | 1 | `07-app.js`:20656 | wrap در `07-app.js`:20949 | define → wrap |
| `ieFillRates` | 1 | `07-app.js`:20741 | replace در `07-app.js`:20998 | define → replace |
| `ieFinalize` | 1 | `07-app.js`:20743 | wrap در `07-app.js`:20939 | define → wrap |
| `ieView` | 1 | `07-app.js`:20791 | replace در `07-app.js`:21099 | define → replace |
| `estListView` | 1 | `07-app.js`:21187 | wrap در `07-app.js`:27305 | define → wrap |
| `estLibView` | 1 | `07-app.js`:21199 | wrap در `08-fix.js`:39203 | define → wrap |
| `estBody` | 1 | `07-app.js`:21214 | wrap در `08-fix.js`:39209 | define → wrap |
| `estPrintHtml` | 1 | `07-app.js`:21390 | wrap در `07-app.js`:29560 | define → wrap |
| `pbSec` | 1 | `07-app.js`:21632 | wrap در `08-fix.js`:38239 | define → wrap |
| `pbSubView` | 1 | `07-app.js`:21656 | wrap در `08-fix.js`:38238 | define → wrap |
| `pbAprView` | 1 | `07-app.js`:21663 | wrap در `07-app.js`:21930 | define → wrap |
| `pbCmpView` | 1 | `07-app.js`:21693 | wrap در `07-app.js`:21931 | define → wrap |
| `pbDisView` | 1 | `07-app.js`:21703 | wrap در `07-app.js`:21932 | define → wrap |
| `pbInvView` | 1 | `07-app.js`:21716 | wrap در `07-app.js`:21857 | define → wrap |
| `akSinvView` | 1 | `07-app.js`:21835 | wrap در `07-app.js`:21942 | define → wrap |
| `ltxFill` | 1 | `07-app.js`:22241 | wrap در `08-fix.js`:42553 | define → wrap |
| `ltxLkLabel` | 1 | `07-app.js`:22336 | wrap در `07-app.js`:29605 | define → wrap |
| `ltxFor` | 1 | `07-app.js`:22381 | wrap در `07-app.js`:22690 | define → wrap |
| `ltxTblL` | 1 | `07-app.js`:22483 | wrap در `08-fix.js`:42049 | define → wrap |
| `ltxCfgSec` | 1 | `07-app.js`:22775 | wrap در `08-fix.js`:42574 | define → wrap |
| `bkCollect` | 1 | `07-app.js`:23361 | wrap در `08-fix.js`:35740 | define → wrap |
| `bkPrune` | 1 | `07-app.js`:23384 | wrap در `08-fix.js`:42526 | define → wrap |
| `wfRoleUsers` | 1 | `07-app.js`:24165 | wrap در `10-parmis-pay.js`:44443 | define → wrap |
| `wfCondOk` | 1 | `07-app.js`:24177 | wrap در `07-app.js`:29319 | define → wrap |
| `wfMayAct` | 1 | `07-app.js`:24214 | wrap در `08-fix.js`:36800 | define → wrap |
| `wfSubmit` | 1 | `07-app.js`:24275 | wrap در `08-fix.js`:36818 | define → wrap |
| `wfBar` | 1 | `07-app.js`:24316 | replace در `07-app.js`:32979 | define → replace |
| `vndLoad` | 1 | `07-app.js`:24540 | wrap در `08-fix.js`:42784 | define → wrap |
| `vndForm` | 1 | `07-app.js`:24548 | replace در `08-fix.js`:42845 | define → replace |
| `vndAsk` | 1 | `07-app.js`:24549 | replace در `08-fix.js`:42868 | define → replace |
| `mdValidate` | 1 | `07-app.js`:25491 | wrap در `08-fix.js`:35059 | define → wrap |
| `akDReq` | 1 | `07-app.js`:25908 | wrap در `07-app.js`:30770 | define → wrap |
| `akDimErr` | 1 | `07-app.js`:25937 | wrap در `07-app.js`:27838 | define → wrap |
| `akPvBox` | 1 | `07-app.js`:25994 | wrap در `07-app.js`:27787 | define → wrap |
| `hcShifts` | 1 | `07-app.js`:26141 | wrap در `08-fix.js`:35939 | define → wrap |
| `hcView` | 1 | `07-app.js`:26285 | wrap در `08-fix.js`:36692 | define → wrap |
| `hcRefresh` | 1 | `07-app.js`:26311 | wrap در `08-fix.js`:36690 | define → wrap |
| `hcSchSum` | 1 | `07-app.js`:26355 | wrap در `08-fix.js`:36068 | define → wrap |
| `hcPreview` | 1 | `07-app.js`:26400 | wrap در `08-fix.js`:36133 | define → wrap |
| `cwSync` | 1 | `07-app.js`:27206 | wrap در `07-app.js`:27359 | define → wrap |
| `dpkBtn` | 1 | `07-app.js`:27231 | wrap در `07-app.js`:27333 | define → wrap |
| `drDateMove` | 1 | `07-app.js`:27519 | replace در `07-app.js`:27561 | define → replace |
| `akApH` | 1 | `07-app.js`:27774 | wrap در `08-fix.js`:35761 | define → wrap |
| `ceOfCost` | 1 | `07-app.js`:27896 | wrap در `07-app.js`:28069 | define → wrap |
| `f5MemoE` | 1 | `07-app.js`:28108 | wrap در `07-app.js`:30288 | define → wrap |
| `jvNextNo` | 1 | `07-app.js`:28159 | wrap در `07-app.js`:30290 | define → wrap |
| `jvErrs` | 1 | `07-app.js`:28164 | wrap در `07-app.js`:30292 | define → wrap |
| `jvView` | 1 | `07-app.js`:28173 | wrap در `07-app.js`:30641 | define → wrap |
| `f5GlInit` | 1 | `07-app.js`:28341 | wrap در `08-fix.js`:35818 | define → wrap |
| `sst2Calc` | 1 | `07-app.js`:28685 | replace در `07-app.js`:29207 | define → replace |
| `sst2Phase` | 1 | `07-app.js`:28698 | wrap در `07-app.js`:29709 | define → wrap |
| `scxLtrBody` | 1 | `07-app.js`:29253 | wrap در `07-app.js`:29691 | define → wrap |
| `scxLtrPhase` | 1 | `07-app.js`:29265 | wrap در `07-app.js`:29668 | define → wrap |
| `scxCtrView` | 1 | `07-app.js`:30038 | wrap در `07-app.js`:34880 | define → wrap |
| `prcLinked` | 1 | `07-app.js`:31265 | wrap در `08-fix.js`:43908 | define → wrap |
| `prcRank` | 1 | `07-app.js`:31316 | replace در `07-app.js`:34420 | define → replace |
| `prcStepper` | 1 | `07-app.js`:31379 | replace در `08-fix.js`:43832 | define → replace |
| `prcRfqLetter` | 1 | `07-app.js`:31502 | wrap در `08-fix.js`:36326 | define → wrap |
| `prqPayTxt` | 1 | `07-app.js`:34362 | wrap در `08-fix.js`:43730 | define → wrap |
| `prqProp` | 1 | `07-app.js`:34628 | wrap در `08-fix.js`:43635 | define → wrap |
| `prqVndOpts` | 1 | `07-app.js`:34651 | replace در `08-fix.js`:42994 | define → replace |
| `prqVMBody` | 1 | `08-fix.js`:36333 | wrap در `08-fix.js`:43500 | define → wrap |
| `lttPanel` | 1 | `08-fix.js`:36384 | wrap در `08-fix.js`:41693 | define → wrap |

## صفحه‌هایی که بیش از یک بار تعریف شده‌اند

| صفحه | محل‌ها |
|---|---|
| `ms` | `07-app.js`:3127، `07-app.js`:12400 |
| `rload` | `07-app.js`:11133، `07-app.js`:12656 |
| `units` | `07-app.js`:9756، `07-app.js`:14180 |
| `vnd` | `07-app.js`:24562، `08-fix.js`:42902 |
| `wfd` | `07-app.js`:24438، `07-app.js`:33434 |
| `wfk` | `07-app.js`:24391، `07-app.js`:33449، `07-app.js`:33820 |

## عملیاتی که بیش از یک بار تعریف شده‌اند

133 مورد؛ فهرست کامل در `function_map.json` (کلید `actions`). ۴۰ مورد اول:

| عملیات | تعداد تعریف | آخرین محل |
|---|---:|---|
| `rs.sgo` | 10 | `07-app.js`:34798 |
| `hr.fin` | 7 | `08-fix.js`:39631 |
| `fm.new` | 7 | `21-script-48392.js`:48604 |
| `ak.save` | 7 | `08-fix.js`:35759 |
| `rs.sadd` | 6 | `07-app.js`:29430 |
| `prq.paygo` | 6 | `10-parmis-pay.js`:44727 |
| `rs.spaid` | 5 | `07-app.js`:28758 |
| `creg.save` | 5 | `07-app.js`:28975 |
| `ak.edit` | 5 | `07-app.js`:28434 |
| `cost.add` | 4 | `07-app.js`:24886 |
| `rs.hip` | 4 | `07-app.js`:16813 |
| `prc.sbl` | 4 | `08-fix.js`:43979 |
| `cf.new` | 4 | `24-parmis-sti.js`:49946 |
| `dl.save` | 3 | `14-script-46038.js`:46376 |
| `base.save` | 3 | `21-script-48392.js`:48879 |
| `tm.pdel` | 3 | `08-fix.js`:35002 |
| `hr.at` | 3 | `07-app.js`:17566 |
| `hr.unfin` | 3 | `07-app.js`:16028 |
| `fm.print` | 3 | `18-script-47464.js`:47795 |
| `cmt.pay` | 3 | `07-app.js`:24882 |
| `pcs.paysave` | 3 | `07-app.js`:26862 |
| `mga.req` | 3 | `07-app.js`:24949 |
| `stf.save` | 3 | `08-fix.js`:35049 |
| `stf.del` | 3 | `07-app.js`:31127 |
| `ak.et` | 3 | `07-app.js`:28441 |
| `ltx.void` | 3 | `07-app.js`:22893 |
| `ltx.trl` | 3 | `21-script-48392.js`:48642 |
| `sst2.inv` | 3 | `07-app.js`:34904 |
| `sst2.invgo` | 3 | `07-app.js`:34905 |
| `stf.mdel` | 3 | `08-fix.js`:35837 |
| `prc.rfadd` | 3 | `08-fix.js`:42982 |
| `prc.rfall` | 3 | `08-fix.js`:38348 |
| `prc.po` | 3 | `08-fix.js`:43802 |
| `prc.cx` | 3 | `08-fix.js`:43660 |
| `cf.no` | 2 | `08-fix.js`:39627 |
| `cf.yes` | 2 | `08-fix.js`:39627 |
| `asof.today` | 2 | `07-app.js`:27537 |
| `proj.open` | 2 | `07-app.js`:9633 |
| `prog.asplanned` | 2 | `07-app.js`:12540 |
| `it.scale` | 2 | `07-app.js`:11935 |
