# Function Map — نسخه‌ی فعلی (تولید خودکار)

منبع: فایل‌های استخراج‌شده در `baseline/src` از فایل مبنا (SHA-256 `8416b6344538d4af…`). شماره‌ی خط‌ها مربوط به فایل HTML اصلی است.

روش: جست‌وجوی الگو (Regex)، پس **تقریبی** است. الگوهای شناسایی‌شده: تعریف تابع، `x = function`، الگوی بسته‌بندی `const x0 = x; x = function` (wrap: نسخه‌ی قبلی را صدا می‌زند)، جایگزینی کامل (replace: نسخه‌ی قبلی را دور می‌ریزد)، `window.x = …`، `VIEWS.x = …`، `ACT['x'] = …`. توابعی که داخل closure تعریف شده‌اند هم شمرده می‌شوند، پس ممکن است چند «تعریف» هم‌نام در واقع دو تابع محلی جدا باشند.

داده‌ی کامل (همه‌ی توابع) در `function_map.json`.

## آمار

- نام‌های تابع شناسایی‌شده: **4203**
- توابعی که بعد از تعریف، بسته‌بندی یا جایگزین شده‌اند: **356**
- تعداد کل بسته‌بندی‌ها (wrap): **302**
- تعداد کل جایگزینی‌ها (replace / window): **592**
- نام‌هایی که بیش از یک بار با `function`/`const` تعریف شده‌اند: **247**
- صفحه‌ها (`VIEWS`): **62**، که **6** تای آن‌ها بیش از یک بار تعریف شده‌اند
- عملیات (`ACT`): **1465**، که **133** تای آن‌ها بیش از یک بار تعریف شده‌اند

**قاعده برای انتقال:** رفتار نهایی هر تابع = آخرین تعریف یا جایگزینی + همه‌ی بسته‌بندی‌های بعد از آن، به ترتیب بارگذاری. برای هر تابع زیر، آخرین ردیف «نسخه‌ی فعال» است و تست مشخصه باید روی رفتار نهایی گرفته شود، نه روی تعریف اول.

## توابعی که بعد از تعریف تغییر کرده‌اند (به ترتیب تعداد تغییر)

| تابع | تعداد تغییر | تعریف اول | نسخه‌ی فعال (آخرین تغییر) | زنجیره |
|---|---:|---|---|---|
| `roBlock` | 65 | `07-app.js`:2257 | wrap در `24-parmis-sti.js`:49920 | define → wrap → wrap → wrap → wrap → wrap → wrap → wrap → wrap → wrap → wrap → wrap → wrap → wrap → wrap → wrap → wra… |
| `myPerm` | 22 | `07-app.js`:2241 | wrap در `08-fix.js`:40504 | define → replace → replace → wrap → wrap → wrap → wrap → wrap → wrap → wrap → wrap → wrap → wrap → wrap → wrap → wrap… |
| `tlKartabl` | 21 | `07-app.js`:9721 | wrap در `08-fix.js`:41675 | define → replace → replace → replace → replace → replace → replace → replace → replace → replace → replace → replace … |
| `renderNow` | 18 | `07-app.js`:9445 | replace در `08-fix.js`:37772 | replace → replace → define → wrap → wrap → wrap → wrap → wrap → wrap → wrap → wrap → replace → wrap → wrap → wrap → w… |
| `ltEditor` | 15 | `07-app.js`:13966 | replace در `09-parmis-letter-wrap.js`:44216 | define → replace → wrap → replace → wrap → replace → wrap → replace → replace → replace → replace → wrap → replace → … |
| `commit` | 14 | `07-app.js`:1492 | wrap در `21-script-48392.js`:48942 | define → wrap → wrap → wrap → replace → wrap → wrap → wrap → wrap → wrap → wrap → wrap → wrap → wrap → wrap |
| `openProject` | 12 | `07-app.js`:1523 | replace در `07-app.js`:32598 | define → wrap → wrap → wrap → wrap → wrap → wrap → replace → replace → wrap → wrap → wrap → replace |
| `hrCalc` | 12 | `07-app.js`:7297 | replace در `08-fix.js`:39441 | define → replace → replace → replace → replace → replace → replace → replace → replace → replace → replace → replace … |
| `fmEditor` | 12 | `07-app.js`:7899 | replace در `24-parmis-sti.js`:49970 | define → replace → replace → replace → replace → replace → replace → replace → replace → window → window → replace → … |
| `ltBlocks` | 11 | `07-app.js`:13834 | replace در `09-parmis-letter-wrap.js`:44093 | define → wrap → replace → replace → replace → replace → replace → replace → wrap → replace → replace → replace |
| `go` | 10 | `07-app.js`:2306 | wrap در `24-parmis-sti.js`:49901 | define → wrap → replace → wrap → wrap → replace → define → define → define → wrap → wrap |
| `drEditor` | 10 | `07-app.js`:6215 | window در `22-script-48964.js`:49126 | define → replace → replace → replace → replace → replace → replace → window → window → window → window |
| `ltCfgView` | 10 | `07-app.js`:14076 | replace در `09-parmis-letter-wrap.js`:44228 | define → wrap → wrap → wrap → replace → replace → replace → replace → wrap → replace → replace |
| `prcDetail` | 10 | `07-app.js`:31413 | replace در `08-fix.js`:43933 | define → replace → replace → replace → replace → replace → replace → replace → replace → replace → replace |
| `tlItemOk` | 9 | `07-app.js`:9584 | wrap در `08-fix.js`:40506 | define → replace → wrap → replace → replace → wrap → replace → replace → replace → wrap |
| `slHtml` | 9 | `07-app.js`:16224 | replace در `08-fix.js`:40197 | define → wrap → replace → replace → replace → replace → replace → replace → replace → replace |
| `pick` | 8 | `07-app.js`:1885 | replace در `13-script-45647.js`:45790 | define → define → define → define → define → define → define → define → replace |
| `ltViewer` | 8 | `07-app.js`:14026 | replace در `08-fix.js`:42303 | define → replace → wrap → wrap → replace → replace → replace → replace → replace |
| `crForm` | 8 | `07-app.js`:17942 | replace در `07-app.js`:28937 | define → wrap → replace → replace → replace → replace → replace → replace → replace |
| `hrPay` | 7 | `07-app.js`:7462 | replace در `08-fix.js`:39590 | define → wrap → replace → replace → replace → replace → replace → replace |
| `fmSubj` | 7 | `07-app.js`:7717 | replace در `21-script-48392.js`:48629 | define → wrap → wrap → replace → wrap → replace → window → replace |
| `fmSave` | 7 | `07-app.js`:7930 | replace در `21-script-48392.js`:48635 | define → replace → replace → replace → replace → replace → window → replace |
| `ltPages` | 7 | `07-app.js`:13858 | replace در `08-fix.js`:42699 | define → replace → replace → wrap → wrap → wrap → wrap → replace |
| `stfEditor` | 7 | `07-app.js`:14383 | replace در `24-parmis-sti.js`:49940 | define → replace → replace → replace → replace → replace → replace → replace |
| `crSyncSub` | 7 | `07-app.js`:17781 | replace در `08-fix.js`:35409 | define → replace → replace → replace → replace → replace → replace → replace |
| `hrwLoad` | 6 | `07-app.js`:6774 | wrap در `07-app.js`:34087 | define → replace → wrap → wrap → wrap → wrap → wrap |
| `hrSheet` | 6 | `07-app.js`:7267 | replace در `08-fix.js`:39954 | define → replace → replace → replace → replace → replace → replace |
| `hrCfg` | 6 | `07-app.js`:7541 | replace در `07-app.js`:32176 | define → replace → replace → replace → replace → replace → replace |
| `akOf` | 6 | `07-app.js`:19353 | wrap در `07-app.js`:30220 | define → wrap → wrap → replace → replace → wrap → wrap |
| `finStmts` | 5 | `07-app.js`:3422 | wrap در `07-app.js`:21933 | define → replace → replace → wrap → replace → wrap |
| `finStmtDetail` | 5 | `07-app.js`:3449 | replace در `08-fix.js`:38243 | define → replace → replace → replace → replace → replace |
| `drRepHtml` | 5 | `07-app.js`:6647 | window در `23-script-49184.js`:49215 | define → wrap → window → window → window → window |
| `tmPeople` | 5 | `07-app.js`:6802 | replace در `24-parmis-sti.js`:49957 | define → replace → replace → replace → replace → replace |
| `hrAtt` | 5 | `07-app.js`:7434 | replace در `08-fix.js`:39898 | define → replace → replace → replace → replace → replace |
| `fmInput` | 5 | `07-app.js`:7841 | wrap در `07-app.js`:26823 | define → replace → replace → replace → replace → wrap |
| `fmValidate` | 5 | `07-app.js`:7922 | replace در `21-script-48392.js`:48616 | define → replace → replace → replace → window → replace |
| `rsSstCalc` | 5 | `07-app.js`:11434 | replace در `07-app.js`:34793 | define → replace → replace → replace → wrap → replace |
| `akLedger` | 5 | `07-app.js`:19496 | replace در `07-app.js`:30774 | define → replace → replace → replace → replace → replace |
| `prqQEdit` | 5 | `07-app.js`:34503 | replace در `08-fix.js`:43737 | define → replace → replace → replace → replace → replace |
| `X` | 4 | `07-app.js`:1907 | replace در `17-script-46729.js`:47115 | define → define → define → define → replace |
| `buildProjectFromWizard` | 4 | `07-app.js`:2200 | replace در `08-fix.js`:38136 | define → replace → replace → replace → replace |
| `wizBody` | 4 | `07-app.js`:5057 | replace در `08-fix.js`:38114 | define → replace → replace → replace → replace |
| `hrDay` | 4 | `07-app.js`:7242 | replace در `08-fix.js`:39880 | define → replace → replace → replace → replace |
| `hrPfBody` | 4 | `07-app.js`:7369 | replace در `07-app.js`:15285 | define → replace → replace → replace → replace |
| `fmNew` | 4 | `07-app.js`:7711 | wrap در `07-app.js`:13468 | define → replace → replace → replace → wrap |
| `fmDecide` | 4 | `07-app.js`:7939 | replace در `08-fix.js`:41909 | define → replace → replace → replace → replace |
| `fmPrintHtml` | 4 | `07-app.js`:7964 | replace در `21-script-48392.js`:48798 | define → replace → replace → window → replace |
| `tlOpen` | 4 | `07-app.js`:9611 | wrap در `07-app.js`:22844 | define → wrap → wrap → replace → wrap |
| `ltPageShell` | 4 | `07-app.js`:13850 | replace در `09-parmis-letter-wrap.js`:44112 | define → wrap → replace → replace → replace |
| `stfPut` | 4 | `07-app.js`:14270 | replace در `24-parmis-sti.js`:49535 | define → replace → replace → wrap → replace |
| `stfSync` | 4 | `07-app.js`:14276 | replace در `24-parmis-sti.js`:49582 | define → replace → replace → replace → replace |
| `crRead` | 4 | `07-app.js`:18016 | replace در `07-app.js`:28949 | define → replace → replace → replace → replace |
| `ltLayCfg` | 4 | `07-app.js`:30792 | replace در `09-parmis-letter-wrap.js`:44069 | define → replace → replace → replace → replace |
| `ltdAttach` | 4 | `07-app.js`:30860 | wrap در `09-parmis-letter-wrap.js`:44171 | define → wrap → replace → wrap → wrap |
| `initDb` | 3 | `07-app.js`:1646 | replace در `07-app.js`:32608 | define → replace → replace → replace |
| `confirmDlg` | 3 | `07-app.js`:1821 | replace در `08-fix.js`:39937 | define → wrap → replace → replace |
| `saveXlsx` | 3 | `07-app.js`:2058 | replace در `08-fix.js`:42643 | define → replace → wrap → replace |
| `newStmt` | 3 | `07-app.js`:3161 | wrap در `07-app.js`:18339 | define → replace → replace → wrap |
| `finCosts` | 3 | `07-app.js`:3227 | replace در `07-app.js`:22920 | define → replace → wrap → replace |
| `drSave` | 3 | `07-app.js`:5967 | wrap در `07-app.js`:27703 | define → wrap → replace → wrap |
| `drTabs` | 3 | `07-app.js`:6266 | wrap در `07-app.js`:12886 | define → replace → wrap → wrap |
| `drPit` | 3 | `07-app.js`:6503 | wrap در `07-app.js`:31574 | define → replace → wrap → wrap |
| `tmSubs` | 3 | `07-app.js`:6860 | replace در `07-app.js`:18405 | define → replace → replace → replace |
| `hrP` | 3 | `07-app.js`:7211 | replace در `08-fix.js`:36683 | define → replace → replace → replace |
| `hrOvw` | 3 | `07-app.js`:7347 | wrap در `07-app.js`:26296 | define → replace → wrap → wrap |
| `hrTs` | 3 | `07-app.js`:7421 | replace در `08-fix.js`:39928 | define → wrap → replace → replace |
| `fmStatus` | 3 | `07-app.js`:7646 | replace در `07-app.js`:33663 | define → replace → replace → replace |
| `fmReg` | 3 | `07-app.js`:7743 | replace در `08-fix.js`:35694 | define → replace → wrap → replace |
| `accView` | 3 | `07-app.js`:8338 | wrap در `07-app.js`:32866 | define → replace → replace → wrap |
| `pmCard` | 3 | `07-app.js`:8460 | replace در `07-app.js`:15716 | define → replace → wrap → replace |
| `pmView` | 3 | `07-app.js`:8471 | replace در `07-app.js`:22094 | define → wrap → replace → replace |
| `cbsCalc` | 3 | `07-app.js`:8641 | wrap در `07-app.js`:18852 | define → replace → wrap → wrap |
| `tlMatch` | 3 | `07-app.js`:9595 | wrap در `07-app.js`:22845 | define → wrap → replace → wrap |
| `mgApprView` | 3 | `07-app.js`:10525 | replace در `07-app.js`:12943 | define → replace → replace → replace |
| `ltSees` | 3 | `07-app.js`:13766 | wrap در `08-fix.js`:41755 | define → wrap → wrap → wrap |
| `scAdvView` | 3 | `07-app.js`:16002 | replace در `07-app.js`:30728 | define → wrap → replace → replace |
| `crValidate` | 3 | `07-app.js`:18029 | replace در `07-app.js`:28966 | define → replace → replace → replace |
| `scwSec` | 3 | `07-app.js`:18549 | wrap در `07-app.js`:31812 | define → replace → replace → wrap |
| `akBuildL` | 3 | `07-app.js`:19849 | wrap در `07-app.js`:30772 | define → replace → replace → wrap |
| `ecmBox` | 3 | `07-app.js`:22173 | replace در `08-fix.js`:35871 | define → replace → replace → replace |
| `prqState` | 3 | `07-app.js`:24804 | wrap در `07-app.js`:29760 | define → wrap → replace → wrap |
| `prcRfqBody` | 3 | `07-app.js`:31290 | replace در `08-fix.js`:43487 | define → replace → replace → replace |
| `prcStages` | 3 | `07-app.js`:31327 | replace در `08-fix.js`:43914 | define → replace → replace → replace |
| `prqQ` | 3 | `07-app.js`:34369 | replace در `08-fix.js`:43715 | define → replace → replace → replace |
| `prqQuotesUI` | 3 | `07-app.js`:34487 | replace در `08-fix.js`:43773 | define → replace → replace → replace |
| `prqCmpUI` | 3 | `07-app.js`:34550 | replace در `08-fix.js`:43787 | define → replace → replace → replace |
| `saveFile` | 2 | `07-app.js`:1958 | replace در `08-fix.js`:43993 | define → replace → replace |
| `xSheet` | 2 | `07-app.js`:1999 | replace در `08-fix.js`:42624 | define → replace → replace |
| `renderChrome` | 2 | `07-app.js`:2290 | wrap در `08-fix.js`:43100 | define → replace → wrap |
| `clmEvTab` | 2 | `07-app.js`:4180 | window در `14-script-46038.js`:46274 | define → wrap → window |
| `rptStatement` | 2 | `07-app.js`:4731 | replace در `07-app.js`:15494 | define → replace → replace |
| `setData` | 2 | `07-app.js`:4951 | wrap در `08-fix.js`:43115 | define → replace → wrap |
| `drIx` | 2 | `07-app.js`:5487 | wrap در `07-app.js`:12885 | define → replace → wrap |
| `drPending` | 2 | `07-app.js`:5556 | wrap در `08-fix.js`:40495 | define → wrap → wrap |
| `drApply` | 2 | `07-app.js`:5574 | window در `13-script-45647.js`:45799 | define → replace → window |
| `drRegisterMe` | 2 | `07-app.js`:5787 | replace در `07-app.js`:21470 | define → replace → replace |
| `drNewDoc` | 2 | `07-app.js`:5908 | window در `22-script-48964.js`:49136 | define → window → window |
| `drOpen` | 2 | `07-app.js`:5921 | window در `22-script-48964.js`:49150 | define → wrap → window |
| `drIndSec` | 2 | `07-app.js`:6142 | wrap در `07-app.js`:18567 | define → wrap → wrap |
| `drPitSec` | 2 | `07-app.js`:6165 | replace در `07-app.js`:31867 | define → replace → replace |
| `drDvSec` | 2 | `07-app.js`:6189 | wrap در `07-app.js`:31813 | define → wrap → wrap |
| `drMy` | 2 | `07-app.js`:6299 | replace در `07-app.js`:31853 | define → replace → replace |
| `drTable` | 2 | `07-app.js`:6315 | wrap در `07-app.js`:27734 | define → replace → wrap |
| `drPmt` | 2 | `07-app.js`:6482 | wrap در `07-app.js`:22218 | define → wrap → wrap |
| `drPrintHtml` | 2 | `07-app.js`:6741 | wrap در `08-fix.js`:42617 | define → wrap → wrap |
| `hrwSave` | 2 | `07-app.js`:6783 | wrap در `08-fix.js`:37819 | define → wrap → wrap |
| `drBalView` | 2 | `07-app.js`:7052 | wrap در `07-app.js`:22089 | define → replace → wrap |
| `hrPresence` | 2 | `07-app.js`:7222 | replace در `08-fix.js`:39781 | define → replace → replace |
| `hrSchSec` | 2 | `07-app.js`:7516 | replace در `08-fix.js`:35791 | define → replace → replace |
| `fmSaveDoc` | 2 | `07-app.js`:7666 | replace در `08-fix.js`:41896 | define → replace → replace |
| `fmVal` | 2 | `07-app.js`:7952 | wrap در `07-app.js`:26824 | define → replace → wrap |
| `evmCalc` | 2 | `07-app.js`:8530 | wrap در `07-app.js`:9215 | define → wrap → wrap |
| `cmtView` | 2 | `07-app.js`:8713 | replace در `07-app.js`:18807 | define → replace → replace |
| `chgFlowSec` | 2 | `07-app.js`:8870 | replace در `21-script-48392.js`:48920 | define → replace → replace |
| `tlAfter` | 2 | `07-app.js`:9791 | window در `18-script-47464.js`:47814 | define → replace → window |
| `pcHqTodo` | 2 | `07-app.js`:10025 | replace در `07-app.js`:26868 | define → replace → replace |
| `pcSumView` | 2 | `07-app.js`:10057 | wrap در `07-app.js`:30612 | define → replace → wrap |
| `pcReqView` | 2 | `07-app.js`:10071 | wrap در `07-app.js`:26903 | define → replace → wrap |
| `pcExpView` | 2 | `07-app.js`:10080 | wrap در `07-app.js`:26904 | define → replace → wrap |
| `pcRevView` | 2 | `07-app.js`:10095 | wrap در `07-app.js`:26869 | define → replace → wrap |
| `mgCfgView` | 2 | `07-app.js`:10535 | replace در `07-app.js`:33490 | define → replace → replace |
| `mgaDecide` | 2 | `07-app.js`:10643 | replace در `07-app.js`:24943 | define → replace → replace |
| `rsSstSt` | 2 | `07-app.js`:11441 | replace در `07-app.js`:15872 | define → replace → replace |
| `hrpDecide` | 2 | `07-app.js`:13439 | replace در `07-app.js`:33703 | define → replace → replace |
| `ltPut` | 2 | `07-app.js`:13800 | wrap در `08-fix.js`:41888 | define → replace → wrap |
| `ltPrint` | 2 | `07-app.js`:13901 | wrap در `08-fix.js`:43118 | define → wrap → wrap |
| `ltRegView` | 2 | `07-app.js`:13944 | replace در `08-fix.js`:42029 | define → wrap → replace |
| `stfLoad` | 2 | `07-app.js`:14260 | replace در `07-app.js`:31105 | define → replace → replace |
| `stfHrwSync` | 2 | `07-app.js`:14304 | replace در `07-app.js`:16363 | define → replace → replace |
| `scCmtSync` | 2 | `07-app.js`:15747 | wrap در `07-app.js`:29367 | define → wrap → wrap |
| `scCalcBase` | 2 | `07-app.js`:15845 | replace در `07-app.js`:29069 | define → replace → replace |
| `scFill` | 2 | `07-app.js`:15887 | wrap در `07-app.js`:34887 | define → replace → wrap |
| `scSstSec` | 2 | `07-app.js`:15896 | wrap در `07-app.js`:34872 | define → replace → wrap |
| `apItems` | 2 | `07-app.js`:16690 | window در `10-parmis-pay.js`:45114 | define → replace → window |
| `xlSave` | 2 | `07-app.js`:16947 | wrap در `08-fix.js`:43121 | define → replace → wrap |
| `cmtHqView` | 2 | `07-app.js`:18915 | replace در `07-app.js`:30192 | define → replace → replace |
| `akTBView` | 2 | `07-app.js`:19687 | replace در `07-app.js`:30519 | define → replace → replace |
| `akTBRowsFlat` | 2 | `07-app.js`:19776 | replace در `07-app.js`:30525 | define → replace → replace |
| `akDocModal` | 2 | `07-app.js`:19791 | wrap در `07-app.js`:30293 | define → replace → wrap |
| `akCfgView` | 2 | `07-app.js`:20124 | wrap در `07-app.js`:26099 | define → replace → wrap |
| `estFoot` | 2 | `07-app.js`:21251 | replace در `08-fix.js`:39761 | define → replace → replace |
| `ltxStart` | 2 | `07-app.js`:22272 | wrap در `08-fix.js`:42559 | define → replace → wrap |
| `ltxGo` | 2 | `07-app.js`:22367 | replace در `08-fix.js`:41974 | define → wrap → replace |
| `wfResolveDef` | 2 | `07-app.js`:24189 | replace در `08-fix.js`:36788 | define → replace → replace |
| `wfPanelHtml` | 2 | `07-app.js`:24351 | window در `10-parmis-pay.js`:44521 | define → replace → window |
| `akDetBox` | 2 | `07-app.js`:25970 | wrap در `07-app.js`:30676 | define → replace → wrap |
| `hcCalEditor` | 2 | `07-app.js`:26260 | replace در `08-fix.js`:36685 | define → replace → replace |
| `hcSDraw` | 2 | `07-app.js`:26374 | replace در `08-fix.js`:36694 | define → replace → replace |
| `sst2CoverHtml` | 2 | `07-app.js`:28779 | wrap در `07-app.js`:29690 | define → replace → wrap |
| `scxEngine` | 2 | `07-app.js`:29184 | wrap در `07-app.js`:34874 | define → replace → wrap |
| `scxMkLtr` | 2 | `07-app.js`:29258 | replace در `07-app.js`:29658 | define → wrap → replace |
| `prcSpecRows` | 2 | `07-app.js`:31286 | replace در `08-fix.js`:36315 | define → replace → replace |
| `prcCmpRows` | 2 | `07-app.js`:31300 | replace در `08-fix.js`:43652 | define → replace → replace |
| `prcSubBody` | 2 | `07-app.js`:31305 | replace در `08-fix.js`:41593 | define → replace → replace |
| `prcStat` | 2 | `07-app.js`:31344 | replace در `08-fix.js`:43920 | define → replace → replace |
| `prcEval` | 2 | `07-app.js`:34392 | replace در `08-fix.js`:43268 | define → replace → replace |
| `fetch` | 1 | `04-parmis-offline-storage.js`:627 | window در `08-fix.js`:35121 | window → window |
| `parseDate` | 1 | `07-app.js`:866 | replace در `07-app.js`:31160 | define → replace |
| `cpmMigrate` | 1 | `07-app.js`:1252 | replace در `21-script-48392.js`:48577 | define → replace |
| `normProject` | 1 | `07-app.js`:1357 | replace در `08-fix.js`:36276 | define → replace |
| `recompute` | 1 | `07-app.js`:1491 | replace در `07-app.js`:27362 | define → replace |
| `saveIdx` | 1 | `07-app.js`:1514 | replace در `07-app.js`:32599 | define → replace |
| `loadLocal` | 1 | `07-app.js`:1517 | wrap در `07-app.js`:9651 | define → wrap |
| `addProject` | 1 | `07-app.js`:1530 | wrap در `07-app.js`:10297 | define → wrap |
| `dbWriteIx` | 1 | `07-app.js`:1580 | replace در `07-app.js`:32600 | define → replace |
| `dbSaveProject` | 1 | `07-app.js`:1581 | replace در `07-app.js`:23108 | define → replace |
| `dbLoadProject` | 1 | `07-app.js`:1593 | replace در `07-app.js`:23080 | define → replace |
| `loadAcl` | 1 | `07-app.js`:1633 | wrap در `07-app.js`:8191 | define → wrap |
| `saveAcl` | 1 | `07-app.js`:1635 | replace در `07-app.js`:32605 | define → replace |
| `toast` | 1 | `07-app.js`:1829 | window در `07-app.js`:18675 | define → window |
| `openDP` | 1 | `07-app.js`:1862 | replace در `07-app.js`:31171 | define → replace |
| `getAssets` | 1 | `07-app.js`:2944 | replace در `07-app.js`:16858 | define → replace |
| `uploadDoc` | 1 | `07-app.js`:2960 | replace در `07-app.js`:16861 | define → replace |
| `finItems` | 1 | `07-app.js`:3181 | replace در `07-app.js`:11927 | define → replace |
| `fxPanel` | 1 | `07-app.js`:3342 | wrap در `07-app.js`:34750 | define → wrap |
| `clmQnTab` | 1 | `07-app.js`:4219 | window در `14-script-46038.js`:46276 | define → window |
| `clmBriefTab` | 1 | `07-app.js`:4290 | window در `14-script-46038.js`:46234 | define → window |
| `reportHtml` | 1 | `07-app.js`:4744 | window در `14-script-46038.js`:46450 | define → window |
| `setInfo` | 1 | `07-app.js`:4813 | wrap در `07-app.js`:11639 | define → wrap |
| `setFin` | 1 | `07-app.js`:4832 | replace در `07-app.js`:15675 | define → replace |
| `setGoal` | 1 | `07-app.js`:4847 | replace در `21-script-48392.js`:48881 | define → replace |
| `storagePanel` | 1 | `07-app.js`:4937 | wrap در `08-fix.js`:42471 | define → wrap |
| `withDisp` | 1 | `07-app.js`:5176 | replace در `07-app.js`:34763 | define → replace |
| `drEconView` | 1 | `07-app.js`:6968 | define در `07-app.js`:6968 | wrap → define |
| `drPitMap` | 1 | `07-app.js`:5465 | replace در `07-app.js`:31610 | define → replace |
| `drPitGroups` | 1 | `07-app.js`:5502 | replace در `07-app.js`:31605 | define → replace |
| `accEntry` | 1 | `07-app.js`:5510 | replace در `07-app.js`:32569 | define → replace |
| `drFieldOnly` | 1 | `07-app.js`:5513 | wrap در `07-app.js`:32636 | define → wrap |
| `drName` | 1 | `07-app.js`:5528 | replace در `08-fix.js`:35709 | define → replace |
| `drStatus` | 1 | `07-app.js`:5540 | replace در `08-fix.js`:40250 | define → replace |
| `drSoftRender` | 1 | `07-app.js`:5700 | wrap در `08-fix.js`:37818 | define → wrap |
| `drErr` | 1 | `07-app.js`:5789 | replace در `08-fix.js`:38953 | define → replace |
| `drWrite` | 1 | `07-app.js`:5798 | replace در `07-app.js`:23334 | define → replace |
| `drPrune` | 1 | `07-app.js`:5803 | replace در `07-app.js`:21079 | define → replace |
| `drSaveDoc` | 1 | `07-app.js`:5817 | replace در `07-app.js`:27696 | define → replace |
| `drImgGet` | 1 | `07-app.js`:5846 | replace در `08-fix.js`:35451 | define → replace |
| `drImgsFor` | 1 | `07-app.js`:5852 | window در `11-script-45232.js`:45427 | define → window |
| `drRoFor` | 1 | `07-app.js`:5907 | wrap در `07-app.js`:27692 | define → wrap |
| `drEd` | 1 | `07-app.js`:5941 | wrap در `07-app.js`:27694 | define → wrap |
| `drDecide` | 1 | `07-app.js`:6082 | wrap در `07-app.js`:9225 | define → wrap |
| `drWkCard` | 1 | `07-app.js`:6094 | replace در `08-fix.js`:39845 | define → replace |
| `drCwView` | 1 | `07-app.js`:6415 | replace در `07-app.js`:22021 | define → replace |
| `drCfg` | 1 | `07-app.js`:6555 | window در `22-script-48964.js`:49172 | define → window |
| `drEcon` | 1 | `07-app.js`:6919 | replace در `07-app.js`:15948 | define → replace |
| `drStpSec` | 1 | `07-app.js`:7089 | replace در `07-app.js`:12298 | define → replace |
| `drStpRows` | 1 | `07-app.js`:7102 | replace در `07-app.js`:12287 | define → replace |
| `drStdH` | 1 | `07-app.js`:7136 | wrap در `07-app.js`:26172 | define → wrap |
| `drHse` | 1 | `07-app.js`:7150 | replace در `07-app.js`:11328 | define → replace |
| `hrWorkday` | 1 | `07-app.js`:7240 | wrap در `07-app.js`:26173 | define → wrap |
| `hrAttCtx` | 1 | `07-app.js`:7251 | replace در `07-app.js`:17473 | define → replace |
| `hrSaveMonth` | 1 | `07-app.js`:7265 | wrap در `08-fix.js`:37820 | define → wrap |
| `hrSchemeOf` | 1 | `07-app.js`:7295 | wrap در `07-app.js`:26210 | define → wrap |
| `hrSlipHtml` | 1 | `07-app.js`:7479 | replace در `07-app.js`:16287 | define → replace |
| `hrLoans` | 1 | `07-app.js`:7502 | replace در `08-fix.js`:37019 | define → replace |
| `fmLoadUser` | 1 | `07-app.js`:7632 | replace در `07-app.js`:24143 | define → replace |
| `fmValidAp` | 1 | `07-app.js`:7645 | replace در `07-app.js`:33701 | define → replace |
| `fmNo` | 1 | `07-app.js`:7665 | replace در `08-fix.js`:42561 | define → replace |
| `fmLateRows` | 1 | `07-app.js`:7688 | replace در `07-app.js`:22717 | define → replace |
| `fmPending` | 1 | `07-app.js`:7709 | replace در `07-app.js`:33758 | define → replace |
| `fmDelete` | 1 | `07-app.js`:7779 | replace در `07-app.js`:23991 | define → replace |
| `fmUploadFiles` | 1 | `07-app.js`:7868 | replace در `08-fix.js`:35438 | define → replace |
| `fmCfgView` | 1 | `07-app.js`:8001 | replace در `07-app.js`:33482 | define → replace |
| `dashSite` | 1 | `07-app.js`:8078 | wrap در `07-app.js`:9379 | define → wrap |
| `drFocused` | 1 | `07-app.js`:8229 | replace در `07-app.js`:8326 | define → replace |
| `rspFsBody` | 1 | `07-app.js`:8288 | replace در `07-app.js`:31805 | define → replace |
| `pmModel` | 1 | `07-app.js`:8406 | wrap در `07-app.js`:15700 | define → wrap |
| `evmBAC` | 1 | `07-app.js`:8523 | replace در `07-app.js`:9043 | define → replace |
| `chgPending` | 1 | `07-app.js`:8880 | replace در `21-script-48392.js`:48912 | define → replace |
| `chgApplySec` | 1 | `07-app.js`:8882 | replace در `21-script-48392.js`:48914 | define → replace |
| `chgSchedule` | 1 | `07-app.js`:8894 | replace در `21-script-48392.js`:48899 | define → replace |
| `tlScOk` | 1 | `07-app.js`:9583 | replace در `08-fix.js`:44021 | define → replace |
| `tlRail` | 1 | `07-app.js`:9691 | replace در `08-fix.js`:37104 | define → replace |
| `tlHome` | 1 | `07-app.js`:9732 | wrap در `07-app.js`:11702 | define → wrap |
| `cfMine` | 1 | `07-app.js`:9842 | wrap در `07-app.js`:13660 | define → wrap |
| `cfFormOk` | 1 | `07-app.js`:9904 | replace در `07-app.js`:33765 | define → replace |
| `pcHqWrite` | 1 | `07-app.js`:9985 | wrap در `07-app.js`:26859 | define → wrap |
| `pcWithP` | 1 | `07-app.js`:10008 | wrap در `07-app.js`:34768 | define → wrap |
| `pcBalances` | 1 | `07-app.js`:10019 | replace در `07-app.js`:10396 | define → replace |
| `pcPostCosts` | 1 | `07-app.js`:10147 | replace در `07-app.js`:10839 | define → replace |
| `mgCfg` | 1 | `07-app.js`:10333 | wrap در `07-app.js`:11378 | define → wrap |
| `mgApplies` | 1 | `07-app.js`:10337 | wrap در `07-app.js`:13466 | define → wrap |
| `mgSubLbl` | 1 | `07-app.js`:10350 | replace در `07-app.js`:33767 | define → replace |
| `mgMark` | 1 | `07-app.js`:10352 | replace در `07-app.js`:33769 | define → replace |
| `mgHqLbl` | 1 | `07-app.js`:10509 | replace در `07-app.js`:11383 | define → replace |
| `mgaState` | 1 | `07-app.js`:10615 | replace در `07-app.js`:24931 | define → replace |
| `mgaMine` | 1 | `07-app.js`:10624 | replace در `07-app.js`:24941 | define → replace |
| `mgaBox` | 1 | `07-app.js`:10626 | replace در `07-app.js`:24958 | define → replace |
| `ctrAll` | 1 | `07-app.js`:10703 | replace در `07-app.js`:12015 | define → replace |
| `xRlDaily` | 1 | `07-app.js`:11120 | replace در `07-app.js`:12580 | define → replace |
| `rsTsBar` | 1 | `07-app.js`:11395 | wrap در `07-app.js`:12922 | define → wrap |
| `stFreeze` | 1 | `07-app.js`:11780 | replace در `07-app.js`:15423 | define → replace |
| `dlLateSheet` | 1 | `07-app.js`:12372 | window در `19-script-47844.js`:47953 | define → window |
| `tswWrite` | 1 | `07-app.js`:12914 | replace در `07-app.js`:16026 | define → replace |
| `hrFin` | 1 | `07-app.js`:13396 | wrap در `07-app.js`:20496 | define → wrap |
| `hrpSubRate` | 1 | `07-app.js`:13580 | wrap در `07-app.js`:29365 | define → wrap |
| `ltDefCfg` | 1 | `07-app.js`:13762 | wrap در `08-fix.js`:41728 | define → wrap |
| `ltIssue` | 1 | `07-app.js`:13782 | replace در `07-app.js`:22291 | define → replace |
| `ltNumber` | 1 | `07-app.js`:13825 | wrap در `08-fix.js`:42555 | define → wrap |
| `ltPdfBlob` | 1 | `07-app.js`:13887 | wrap در `08-fix.js`:38814 | define → wrap |
| `ltRowsTbl` | 1 | `07-app.js`:13919 | replace در `08-fix.js`:42031 | define → replace |
| `ltPreview` | 1 | `07-app.js`:13991 | wrap در `07-app.js`:30906 | define → wrap |
| `hrActIn` | 1 | `07-app.js`:14357 | replace در `08-fix.js`:39952 | define → replace |
| `hrcSave` | 1 | `07-app.js`:14642 | wrap در `08-fix.js`:37821 | define → wrap |
| `orgRolesView` | 1 | `07-app.js`:15099 | replace در `07-app.js`:15311 | define → replace |
| `orgPjView` | 1 | `07-app.js`:15139 | replace در `07-app.js`:16052 | define → replace |
| `pyCalcAll` | 1 | `07-app.js`:15370 | wrap در `08-fix.js`:37936 | define → wrap |
| `pyStmtSec` | 1 | `07-app.js`:15521 | wrap در `08-fix.js`:38240 | define → wrap |
| `pyView` | 1 | `07-app.js`:15564 | replace در `08-fix.js`:37984 | define → replace |
| `pyItemSum` | 1 | `07-app.js`:15591 | replace در `08-fix.js`:37993 | define → replace |
| `pyClSheet` | 1 | `07-app.js`:15598 | wrap در `08-fix.js`:38023 | define → wrap |
| `scBody` | 1 | `07-app.js`:15772 | replace در `07-app.js`:18531 | define → replace |
| `scRep` | 1 | `07-app.js`:15848 | replace در `07-app.js`:18575 | define → replace |
| `scSstRows` | 1 | `07-app.js`:15850 | replace در `07-app.js`:18577 | define → replace |
| `stfEst` | 1 | `07-app.js`:16465 | replace در `07-app.js`:34320 | define → replace |
| `apView` | 1 | `07-app.js`:16723 | replace در `07-app.js`:33794 | define → replace |
| `apCfgView` | 1 | `07-app.js`:16741 | replace در `07-app.js`:33815 | define → replace |
| `wbsXlsx` | 1 | `07-app.js`:16956 | replace در `08-fix.js`:42659 | define → replace |
| `tsKtrSec` | 1 | `07-app.js`:17445 | wrap در `07-app.js`:31811 | define → wrap |
| `tsRows` | 1 | `07-app.js`:17509 | replace در `08-fix.js`:39824 | define → replace |
| `crSetSt` | 1 | `07-app.js`:18056 | replace در `07-app.js`:20703 | define → replace |
| `crAmdBlock` | 1 | `07-app.js`:18081 | replace در `07-app.js`:20951 | define → replace |
| `bkBox` | 1 | `07-app.js`:18394 | replace در `07-app.js`:24991 | define → replace |
| `crRowsSec` | 1 | `07-app.js`:18473 | replace در `08-fix.js`:35311 | define → replace |
| `akDetList` | 1 | `07-app.js`:19443 | replace در `07-app.js`:25404 | define → replace |
| `akSyncDets` | 1 | `07-app.js`:19467 | replace در `07-app.js`:25415 | define → replace |
| `akPeriod` | 1 | `07-app.js`:19643 | replace در `07-app.js`:28128 | define → replace |
| `akTxTable` | 1 | `07-app.js`:19730 | wrap در `07-app.js`:26076 | define → wrap |
| `akDetSel` | 1 | `07-app.js`:19872 | replace در `07-app.js`:25430 | define → replace |
| `akHome` | 1 | `07-app.js`:19893 | wrap در `07-app.js`:30636 | define → wrap |
| `akModBar` | 1 | `07-app.js`:19901 | wrap در `07-app.js`:30637 | define → wrap |
| `akEvView` | 1 | `07-app.js`:19908 | replace در `07-app.js`:28360 | define → replace |
| `akModPanel` | 1 | `07-app.js`:19960 | replace در `07-app.js`:27964 | define → replace |
| `hrAllRows` | 1 | `07-app.js`:20425 | replace در `08-fix.js`:35076 | define → replace |
| `ieSec` | 1 | `07-app.js`:20656 | replace در `07-app.js`:20949 | define → replace |
| `ieFillRates` | 1 | `07-app.js`:20741 | replace در `07-app.js`:20998 | define → replace |
| `ieFinalize` | 1 | `07-app.js`:20743 | replace در `07-app.js`:20939 | define → replace |
| `ieView` | 1 | `07-app.js`:20791 | replace در `07-app.js`:21099 | define → replace |
| `estListView` | 1 | `07-app.js`:21187 | wrap در `07-app.js`:27305 | define → wrap |
| `estLibView` | 1 | `07-app.js`:21199 | replace در `08-fix.js`:39203 | define → replace |
| `estBody` | 1 | `07-app.js`:21214 | replace در `08-fix.js`:39209 | define → replace |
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
| `ltxTblL` | 1 | `07-app.js`:22483 | replace در `08-fix.js`:42049 | define → replace |
| `ltxCfgSec` | 1 | `07-app.js`:22775 | wrap در `08-fix.js`:42574 | define → wrap |
| `bkCollect` | 1 | `07-app.js`:23361 | replace در `08-fix.js`:35740 | define → replace |
| `bkPrune` | 1 | `07-app.js`:23384 | wrap در `08-fix.js`:42526 | define → wrap |
| `wfRoleUsers` | 1 | `07-app.js`:24165 | replace در `10-parmis-pay.js`:44443 | define → replace |
| `wfCondOk` | 1 | `07-app.js`:24177 | wrap در `07-app.js`:29319 | define → wrap |
| `wfMayAct` | 1 | `07-app.js`:24214 | replace در `08-fix.js`:36800 | define → replace |
| `wfSubmit` | 1 | `07-app.js`:24275 | replace در `08-fix.js`:36818 | define → replace |
| `wfBar` | 1 | `07-app.js`:24316 | replace در `07-app.js`:32979 | define → replace |
| `vndLoad` | 1 | `07-app.js`:24540 | replace در `08-fix.js`:42784 | define → replace |
| `vndForm` | 1 | `07-app.js`:24548 | replace در `08-fix.js`:42845 | define → replace |
| `vndAsk` | 1 | `07-app.js`:24549 | replace در `08-fix.js`:42868 | define → replace |
| `mdValidate` | 1 | `07-app.js`:25491 | replace در `08-fix.js`:35059 | define → replace |
| `akDReq` | 1 | `07-app.js`:25908 | wrap در `07-app.js`:30770 | define → wrap |
| `akDimErr` | 1 | `07-app.js`:25937 | wrap در `07-app.js`:27838 | define → wrap |
| `akPvBox` | 1 | `07-app.js`:25994 | replace در `07-app.js`:27787 | define → replace |
| `hcShifts` | 1 | `07-app.js`:26141 | replace در `08-fix.js`:35939 | define → replace |
| `hcView` | 1 | `07-app.js`:26285 | replace در `08-fix.js`:36692 | define → replace |
| `hcRefresh` | 1 | `07-app.js`:26311 | replace در `08-fix.js`:36690 | define → replace |
| `hcSchSum` | 1 | `07-app.js`:26355 | replace در `08-fix.js`:36068 | define → replace |
| `hcPreview` | 1 | `07-app.js`:26400 | replace در `08-fix.js`:36133 | define → replace |
| `cwSync` | 1 | `07-app.js`:27206 | wrap در `07-app.js`:27359 | define → wrap |
| `dpkBtn` | 1 | `07-app.js`:27231 | replace در `07-app.js`:27333 | define → replace |
| `drDateMove` | 1 | `07-app.js`:27519 | replace در `07-app.js`:27561 | define → replace |
| `akApH` | 1 | `07-app.js`:27774 | replace در `08-fix.js`:35761 | define → replace |
| `ceOfCost` | 1 | `07-app.js`:27896 | replace در `07-app.js`:28069 | define → replace |
| `f5MemoE` | 1 | `07-app.js`:28108 | replace در `07-app.js`:30288 | define → replace |
| `jvNextNo` | 1 | `07-app.js`:28159 | wrap در `07-app.js`:30290 | define → wrap |
| `jvErrs` | 1 | `07-app.js`:28164 | wrap در `07-app.js`:30292 | define → wrap |
| `jvView` | 1 | `07-app.js`:28173 | replace در `07-app.js`:30641 | define → replace |
| `f5GlInit` | 1 | `07-app.js`:28341 | replace در `08-fix.js`:35818 | define → replace |
| `sst2Calc` | 1 | `07-app.js`:28685 | replace در `07-app.js`:29207 | define → replace |
| `sst2Phase` | 1 | `07-app.js`:28698 | wrap در `07-app.js`:29709 | define → wrap |
| `scxLtrBody` | 1 | `07-app.js`:29253 | wrap در `07-app.js`:29691 | define → wrap |
| `scxLtrPhase` | 1 | `07-app.js`:29265 | wrap در `07-app.js`:29668 | define → wrap |
| `scxCtrView` | 1 | `07-app.js`:30038 | wrap در `07-app.js`:34880 | define → wrap |
| `prcLinked` | 1 | `07-app.js`:31265 | replace در `08-fix.js`:43908 | define → replace |
| `prcRank` | 1 | `07-app.js`:31316 | replace در `07-app.js`:34420 | define → replace |
| `prcStepper` | 1 | `07-app.js`:31379 | replace در `08-fix.js`:43832 | define → replace |
| `prcRfqLetter` | 1 | `07-app.js`:31502 | replace در `08-fix.js`:36326 | define → replace |
| `prqPayTxt` | 1 | `07-app.js`:34362 | replace در `08-fix.js`:43730 | define → replace |
| `prqProp` | 1 | `07-app.js`:34628 | replace در `08-fix.js`:43635 | define → replace |
| `prqVndOpts` | 1 | `07-app.js`:34651 | replace در `08-fix.js`:42994 | define → replace |
| `prqVMBody` | 1 | `08-fix.js`:36333 | replace در `08-fix.js`:43500 | define → replace |
| `lttPanel` | 1 | `08-fix.js`:36384 | replace در `08-fix.js`:41693 | define → replace |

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
