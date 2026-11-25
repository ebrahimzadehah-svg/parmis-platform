# Accounting (event-driven ledger) and currency / FX — legacy logic (draft)

Status: draft from static code reading only (no browser, no server). Nothing here was executed; section 10 is a proposal with hand-derived expectations.
References: `07:N` = `baseline/src/07-app.js` line N, `08:N` = `baseline/src/08-fix.js`, `10:N` = `baseline/src/10-parmis-pay.js`.
"Active" = whole wrap chain per `docs/phase0/function_map.json`. All accounting layers live in `07-app.js`; `08-fix.js` only loosens the form's account filters (08:828-850) and `10-parmis-pay.js` only reads bank balances from the ledger (10:415-432).

Layers (all live, inner to outer):

| Layer | Lines | Adds |
|---|---|---|
| acc.js | 07:18243-19497 | chart, event types, ledger builder `akLedger`, period/opening/closing, TB, journal, BS/P&L, settings |
| finmenu / akMirror | 07:19555-19586 | HQ expense lines with a project detail are copied into that project's costs |
| ie | 07:20157-20162 | accounts 511111/511112 for internal equipment allocation |
| one | 07:22190-22200 | blocks event types that have a dedicated source screen |
| mdm, dim4 | 07:24505-25130, 07:25134-25360 | detail master data (6-digit codes), four detail levels, per-account rules, save gate |
| akunit | 07:25945-26004 | amount-unit default and warning |
| akap | 07:27005-27095 | expense events credit a payable, optional linked bank payment |
| ce | 07:27198-27211 | cost-element tag `ce` on expense debit lines |
| fin5 | 07:27335-27922 | memo group 92, manual journal voucher, grid expense form, AP dashboard, management P&L |
| scx4/scx5/scxadv | 07:29193-29239, 07:29365-29381, 07:29939-29981 | subcontractor accrual, invoice VAT, payment, deposit release, settlement, advance mirror |
| ctm | 07:29464-29597 | memo group 93 generated from contracts |
| tbx | 07:29599-29790 | redesigned account review (active TB screen, 07:29776) |
| dimopt, dim91 | 07:29928-29934, 07:30019-30035 | default detail rules removed; group 91 carries no details |

---

## 1. Data model

### 1.1 Where it is stored

Everything is on the head-office project (`info.kind === 'office'`, `mgOffP` 07:9591; `akP` 07:18608) under **`P.acc`** (`akOf` 07:18610-18621 plus six wraps):

| Property | Content | Ref |
|---|---|---|
| `acc.cfg` | `cur` (book currency, default IRR), `unit` (entry unit), `cash`/`cashD` (default bank account + detail), `lock` (lock date), `from` (auto-vouchers start date), `auto`, `map{…}` (account mapping), later `scAcc`, `dl`, `dreq`, `ceMap`, `md6` | 07:18603-18607, 07:28572, 07:25157, 07:25163, 07:27151, 07:24623 |
| `acc.coa[]` | `{c: code, n: title, off?}`; seeded from `AK_COA_TXT` when empty | 07:18253-18543, 07:18615 |
| `acc.dets[]` | detail records `{id, t, n, c, k, auto, off, sl, al[], g, f{}, h[]}` | 07:18616, 07:24677, 07:24534 |
| `acc.evt[]` | event-type definitions (editable), version `evtV` | 07:18563-18600, 07:18617-18618 |
| `acc.ev[]` | **the only stored official postings**: user events with their lines `L` | 07:18619, 07:19278-19281 |
| `acc.mev[]`, `acc.jvd[]` | memo (group 92) vouchers; journal-voucher drafts | 07:27357 |
| `acc.mir[]`, `acc.advMir[]`, `acc.apV`, `acc._cv` | mirror bookkeeping, one-time migration flag, cache-version counter | 07:19584, 07:29972, 07:27014 |

**System vouchers are never stored.** `akLedger()` rebuilds the full journal on demand from the live data of every project and caches it in memory (07:18752-18756, 07:18881).

### 1.2 Chart of accounts

- Code length defines the level: 2 digits = group, 4 = general ledger ("kol"), 6 = sub-ledger ("moein"); parent = code prefix (`akLvl` 07:18548, 07:18630). Posting is only to 6-digit accounts (`akMoeins` 07:18636).
- Nature comes from the **first digit** only: 1 asset (Dr), 2 liability (Cr), 3 equity (Cr), 4 income (Cr), 5 cost of sales (Dr), 6/7 expense (Dr), 8 other, 9 memorandum (`AK_NAT` 07:18546). Temporary (P&L) accounts = first digit 4-8 (`akTemp` 07:18547).
- Default tree (07:18253-18542): 11 current assets, 12 non-current assets, 21 current liabilities, 22 non-current liabilities, 31 equity, 41 sales/income, 51 cost of goods/services/contracts (5111 = contract costs), 61 operating expenses, 62 non-operating, 91 memorandum (guarantees). Added by later layers: 511111/511112 (07:20159), group 92 management memo (07:27345-27346), 211109/211110 (07:28570), group 93 contract memo (07:29474-29475).
- Admin can rename, disable, add, delete unused, import/export and restore defaults (07:19445-19468).

### 1.3 Details (dimensions)

- Line carries four independent details `d1..d4` (`akLnNorm` 07:18884-18888): d1 party/bank, d2 project/contract, d3 CBS/cost centre, d4 floating (equipment, plate, invoice…) (07:25135-25136, `AK_LV0` 07:25146-25150). Level titles and allowed groups are configurable (`akLvCfg` 07:25156-25161).
- Detail ids: `p:<projectId>` (auto, every non-office project, 07:18712), **`n:<normalised name>`** for parties taken from vendor/employer names (07:18713, `akNameId` 07:18692), `q:<equipmentId>` (07:25272), `d<uid>` for manual ones (07:19303). Renamed employers/subcontractors are linked by alias lists (07:18658-18673).
- Codes: originally type base + counter (`AK_DTP` 07:18551, 07:18716-18717); after `md6` migration six digits = 2-digit group (10 employers, 20 subcontractors, 30 suppliers, 40 banks, 50 staff/petty-cash holders, 60 projects, 70 floating, 80 CBS) + 4-digit sequence (07:24506-24529, 07:24665-24668). Auto-created parties get their group by name guessing (`mdGuess` 07:24594-24604).
- Per-account rule string `R|O|N` × 4 levels, looked up on sub-ledger, then GL, then group (`akDReq` 07:25165). Defaults were `5111: RRRO`, `1110: ROOO` (07:25152) but **all defaults are deleted at load** (07:29928); group 91 is forced to `NNNN` (07:30027).

### 1.4 Voucher and line shape

Computed voucher `e`: `{id, k, date, ref, arch, ds, pt, pid, src, at, L[], no, fy}` plus `ev/evN/m/att/by` for events and `memo/ctm/mno` for memo entries (07:18790, 07:18873, 07:27367, 07:29536). Line `{a, d1, d2, d3, d4, dr, cr, ds}` (+ `ce`, 07:27201). Amounts are JS numbers in book currency rounded to 2 decimals (`r2` 07:18759, `push` 07:18761).

`id` prefixes: `e:` event, `c:<pid>:<costId>` project cost, `o:` office cost, `r:` receipt, `s:` employer statement, `g:`/`gb:` guarantee issue/return, `q:<pid>:<prq>:<k>` subcontractor payment (base), `sv:`/`sp:`/`sr:` subcontractor invoice/payment/release (scx4), `m:` manual memo, `q:<key>` contract memo (ctm).
Kinds `k`: `ev, man, cost, oh, scp, pay, stmt, grt, ie, memo` and the virtual `op, bs, cl` (`AK_K`/`AK_KORD` 07:18748-18749, 07:20161, 07:27386).

Stored event record (07:19278): `{id, t, tn, m, date, amt, inAmt, unit, a, d1..d4, cp, cd, cd3, cd4, ref, arch, desc, att, L, lines?, pr?, gl?, by, at, ed?{by,at}, apPay?/apOf?, apNow?, jt?, mno?}`.

### 1.5 Event types (`AK_EVT_DEF` 07:18563-18599)

Each type: `side` (is the user-chosen account debited or credited), `g` (allowed prefixes for it), `cp` (counter-side rule) with `cpG`/`cpD`/`cpA`. Counter rules: `cash` = bank/cash account chosen in the form, `fix` = fixed account `cpA`, `pick` = user picks from `cpG` (default `cpD`), `same` = same account with another d4 (warehouse transfer), `payroll`, `man` (07:18554-18555), and `ap` (payable, added by akap 07:27014). Modules: sale, inv(entory), tr(easury), fa (fixed assets), exp, pay(roll) (07:18556-18562).

## 2. Posting rules

### 2.1 User events — `akBuildL(F)` (07:19106-19124, wraps 07:27201, 07:27611, 07:30029)

Generic rule: `amt = akToBook(F.amt, F.unit)`; main line = account `F.a` with d1-d4; counter line = `cpA`; `side:'dr'` → Dr main / Cr counter, `side:'cr'` → Dr counter / Cr main (07:19118-19123). A cash counter line carries only `F.cd` (bank detail) and no project (07:19122). Lines on group 91 are stripped of all details (07:30028-30029).

| Event id | Dr | Cr | Note |
|---|---|---|---|
| `sale`, `s_rev`, `s_oth` | counter (1112/1113/1110, default 111201 or 111205; `s_oth`: bank) | income 4110 / 411010 / 4112, 6211 | 07:18564-18568 |
| `s_ret`, `s_dis` | sales returns / discounts 41100x | receivable (default 111201) | 07:18566-18567 |
| `w_in` / `w_out` / `w_trf` | 1114 / expense or asset (default 511102) / 1114 with d4 = `F.d4` | payable (default 211001) / 1114 / same account with d4 = `F.cd4` (which one is source is not verified) | 07:18569-18571, 07:19122 |
| `rcv` / `pay` | bank / chosen account (payable, prepayment…) | chosen account / bank | 07:18572-18573 |
| `t_petty` | expense 51/61/62 | 111005 petty cash | 07:18574; saving is blocked, see 4 |
| `t_chr`, `t_chc`, `t_chi`, `t_chp` | notes receivable / bank / counter (default 211001) / notes payable | counter (default 111201) / notes receivable / notes payable / bank | 07:18575-18578 |
| `trf`, `dep`, `p_pay`, `p_ins`, `p_adv` | chosen 1110 / 1111,1213 / 211102 / 211103-4 / 111302 | bank | 07:18579, 18582, 18595-18597 |
| `loan`, `inv` | bank | 2211,2210 / 31, 211107 | 07:18580-18581 |
| `gout`, `ginb` / `goutb`, `gin` | 911201 / chosen 911x | chosen 911x / 911201 | 07:18583-18586 |
| `asset`, `f_dep`, `f_out` | 1210,1212 / 6113 / counter (default 621106) | counter / 1211 (auto-paired by `AK_DEPMAP` 07:19095, 07:19255) / asset | 07:18587-18589 |
| `exp`, `e_prj` (after akap) | expense 61/62/51 (`e_prj`: 5111) with d1-d4 | payable `F.cp` (default 211001) with d1 = `F.cd` or the expense d1, and the project d2; if `F.cp` starts 111005 the credit is petty cash with holder `F.cd` | `akApL` 07:27019-27024 |
| `cred`, `e_acc` | expense / inventory | payable (default 211001) / provision (default 211402) | 07:18591, 18593 |
| `p_run` | 611001 base, 611020 benefits, 611011 overtime, 611023 night, 611017 employer insurance — all become **511101** when "project" is chosen | 211103 (employer + worker insurance), 211104 tax, 111302 advances recovered, 211102 net | 07:19110-19116; net = base+ben+ot+night − (insW+tax+ded) `akPayCalc` 07:19105; helper fills insW 7 %, insE 23 % (07:19262) |
| `man` / journal voucher | free lines | free lines | 07:19109, `jvBook` 07:27420 |

Expense module in grid mode (`f5GridEv` 07:27596): the lines typed by the user are the voucher (07:27611-27614). "Immediate settlement" on an `ap` event creates a **second linked event** `pay` (Dr payable / Cr bank), kept in sync on edit and offered for deletion with the parent (07:27026-27030, 07:27066-27075, 07:27080-27084).

Side effects of saving HQ events (on every `commit` while the office project is open):
- `akMirror` (07:19562-19586): every 51/61/62 line with `d2 = p:<pid>` is written into that project's `costs` as a read-only row (`src:'hq', ak:1, acc`), converted with the dated rate `fxConvAt` when the project currency differs (07:19575). The ledger skips these rows so they are not posted twice (07:18774).
- `scxAdvMirror` (07:29948-29974): debit lines on the subcontractor-advance account (default 111502) and on-account 111304 are written into the project as `scadv` cost rows / `hqOnAcc`; the ledger drops vouchers of the mirrored rows (07:29978-29979).

### 2.2 System vouchers (rebuilt on every ledger build; `cfg.auto !== false`, date ≥ `cfg.from`, 07:18762-18765)

Amount for every source row: `orig` in its own currency if the row has `cur`+`orig`, else `amount` in project currency, converted to book currency with **today's** table rate of that project (`toB` 07:18771, 07:18782). Negative amounts swap Dr/Cr (`sw` 07:18763).

| Source | Dr | Cr | Account selection | Ref |
|---|---|---|---|---|
| Project cost row `P.costs[]` (includes payroll `src:'hr'`, petty cash `src:'pc'`, payment requests `src:'prq'`) | expense account, d1 = vendor name, d2 = project, d3 = CBS detail mapped from category | default bank `cfg.cash` | cost class `i` → `map.ccI` 511109, `h` → `map.ccH` 611505, else `akCatAcc(cat,'p')` = explicit `map.cat['p|cat']` or **regex on the Persian category** (`akGuess` 07:18741-18743), fallback `map.projDef` 511110 | 07:18773-18792 |
| …same row when `acr===1` or `src==='sst'`, has a vendor, and the guessed account equals the account guessed for the literal text «پیمانکاران جزء» | expense (511103) | `map.scAP` 211001, d1 = vendor | text equality | 07:18786-18789 |
| Internal equipment `src:'ie'` | 511111 (project) | 511112 (HQ recovery) — no cash line | fixed | 07:18775-18780 |
| Subcontractor payment `P.prq[]` with `q.sst`, statement accrued | `map.scAP` | bank; one voucher per part payment (`q.pays[]` or `q.paid`) | — | 07:18795-18812 |
| Employer receipt `P.pays[]` | bank | `kind:'adv'` → `map.adv` 211202; `'stmt'` → `map.ar` 111205; else `map.payO` 111301 | by `kind` | 07:18813-18819 |
| Employer statement `P.stmts[]` with status approved/paid (old path: date = `s.date||s.to`) | AR `map.ar` = Σcredits − Σdeductions (plug); each deduction line: `kind:'adv'` → `map.adv`; title matches /بیمه/ → `map.ins` 111207; /حسن\|سپرده/ → `map.ret` 111206; /مالیات/ → `map.tax` 111503; else `map.dedO` 111301 | revenue `map.rev` 411010 = statement `base` (work + adjustments); each addition line: title matches /مالیات\|ارزش افزوده/ → `map.vat` 211105, else revenue | **regex on line titles** | 07:18820-18836; engine `pyCalcAll` 07:14627 |
| Sales invoice (new path `s.apr2.saved`): voucher exists only once `s.inv` exists, dated `inv.date` | as above, but addition lines are skipped | revenue = `base` + `inv.other`; VAT = `inv.vat` | — | 07:18823-18829; see `boq_and_employer_review.md` |
| Office general cost `O.costs[]` (class `g`) | `akCatAcc(cat,'o')` (regex table 07:18736-18738, fallback 611505) | bank | regex | 07:18845-18851 |
| Guarantee `O.grt[]` issued, cash deposit | `map.grtCash` 111303 | bank | by `dir`/`kind` | 07:18858 |
| Guarantee issued, non-cash | 911201 | `map.gout[purpose]` (911107/911102/911106/911101) | by purpose | 07:18859 |
| Guarantee received | `map.gin.bg` 911002 or `map.gin.def` 911005 | 911201 | by kind | 07:18860 |
| Guarantee returned / forfeited (`st` back/forf with date `back`) | reverse of the above; forfeited cash deposit → Dr 611229 / Cr 111303 | | | 07:18862-18866 |
| Subcontractor advance paid (`src:'scadv'`) | debit re-pointed to `scAcc.adv` 111502 | bank | — | 07:29206-29207 |
| Subcontractor final approval (replaces the `sst_<id>` cost voucher) | 511103 = gross + additions (excl. VAT) − penalties − contractual deductions | payable 211001 = `pay − vat`; 211106 retention; 211109 insurance deposit; 111502 advance recovery; 111304 on-account; 211108 statutory; 211110 other deposits; imbalance > 0.01 is pushed into the payable line | from frozen cover sheet `o.cov.lines[].g/id` | 07:29212-29220 |
| Subcontractor invoice (not on hold, VAT > 0) | 111305 input VAT | 211001 | | 07:29223 |
| Subcontractor payment (`q.sst`, `q.paid`) | 211001 | bank | | 07:29225 |
| Deposit release (`q.rel`, paid) | 211106 / 211109 / 211110 | bank | by `q.rel` | 07:29228 |
| Final settlement (replaces `setl_<sub>` cost voucher) | deposits offset | 111502 advance balance, 511103 claims | only if it balances within 0.02 | 07:29372-29376 |
| Contract memo (group 93, off balance sheet) | purchase: registration Dr 931002 / Cr 931001, approved work reversed; sale: registration Dr 932001 / Cr 932002, approved statement reversed | | from contract register, commitments, change orders, statements | 07:29482-29541 |

Payroll: there is no dedicated payroll voucher. `hr.sync` writes up to six month-end cost rows (site wages, office wages, overtime, bonus, employer insurance, year-end accruals) with category «حقوق و دستمزد» (07:6748-6755); the ledger posts each as Dr 511101 / **Cr bank** on the last day of the month. Petty cash: accepted statement lines become cost rows `src:'pc'` (07:9404-9408) and are posted Dr expense / **Cr default bank** (not 111005).

### 2.3 Ordering and numbering

Sort by date, then kind order, then `at`, then id; number = running counter **per Jalali fiscal year** (07:18878-18879; repeated after scx4 inserts vouchers, 07:29232-29233). Numbers are not stored. Memo vouchers are numbered separately with prefixes «ک-» and «ق-» (07:27369, 07:29539). A manual "sub-number" `mno` can be stored on journal vouchers by an admin only (07:27511, `jvAdm` 07:27414).

## 3. Balances and reports

- Sign convention everywhere: `v = dr − cr`; debit balance positive (07:18894, 07:18909).
- **Period engine `akPeriod(u)`** (07:18900-18926): takes vouchers in `[from, to]`. With `u.op` it prepends a virtual opening voucher = Σ of all earlier lines per (account, d1-d4); temporary accounts dated before the fiscal-year start of `from` are merged into **311301 retained earnings** without details (07:18907-18911). With `u.bs` it appends a virtual voucher closing every temporary account to **311401** (07:18915-18919); with `u.cl` a closing voucher zeroing every account (07:18920-18924). None of these is stored (07:19059). With `u.memo` the memo vouchers (92, 93) are merged in (07:27385); the active review sets `memo` true by default (07:29615).
- **Trial balance / account review** (`tbxRows` 07:29657-29672, older `akTBView` 07:18944-18982): groups period lines by group / GL / sub-ledger / detail 1-3 / follow-up ref, shows turnover Dr, turnover Cr and net as debit or credit balance (`tbxBal` 07:29673). Filters: date range, voucher number range, sub-number, four-detail filter (`akFdOk` 07:25275), advanced conditions (07:29633-29643), selection per level. Drill-down "gardesh" lists the vouchers and the accounts involved bottom-up (07:29691-29700). An "unbalanced" warning is shown only when no filter is active (07:29685).
- **Journal** (`akDocsView` 07:19333-19348): last 400 vouchers of the range; Excel export of all lines (07:19350-19354).
- **Balance sheet / P&L** (`akFsView` 07:19357-19375): as of `to`; balance-sheet groups 11, 12, 21, 22, 31 are cumulative since the beginning; P&L groups 41, 51, 61, 62 from the fiscal-year start. Net profit = −41 − 51 − 61 − 62. Equity = −Σ31 + prior-year P&L (all 4-8 lines before the fiscal-year start, computed on the fly) + net profit of the year. A red line appears if assets − liabilities − equity differs by more than 1 (07:19372). Guarantees: 9110 / 9111 shown as KPI only.
- **Dashboard balances** `akBals()` (07:18892-18897): cumulative and fiscal-year-to-date net per account up to today.
- **Management P&L per project** `f5Mpl(from,to)` (07:27892-27901): official lines whose d2 is `p:<pid>`: first digit 4 → revenue, 5 → cost, 6/7/8 → operating expense; plus memo accounts 922001 (revenue in progress) and 921001 (accrued cost) from group 92. `mnet = (rev+mrev) − (cost+mcost) − opx`.
- **Commitments / AP dashboard** `f5Ap()` (07:27795-27834): key = project × party. Recognised = Dr turnover of accounts starting 5, 6, 1114, 12, 111305 with that d1+d2; paid = cash-account credits of the same voucher, prorated by weight over the party lines (07:27824); debt = recognised − paid; ageing by FIFO into 0-30/31-60/61-90/90+ days (07:27829); contract total and due schedule come from project commitments `P.cmt`.
- **Project cash flow** `akPcf` (07:19790-19807): per project, net movement of 1110 accounts in vouchers attributed to the project; "leak" = share of a project's surplus consumed by other projects' deficits.
- Fiscal year = Jalali year, 1 Farvardin to end of Esfand, hard-coded (`akFy`, `akFyStart` 07:18750-18751).

## 4. Validation and control

| Topic | Behaviour | Ref |
|---|---|---|
| Debit = credit | Checked on event save and journal voucher with **tolerance 0.5** (not zero). Journal voucher needs ≥ 2 complete lines. System vouchers are not checked; statement and subcontractor vouchers are balanced by a plug line | 07:19275, 07:27505-27506, 07:18834, 07:29219 |
| Locked period | `cfg.lock` date: blocks create / edit / delete of **stored events only** (official and memo). System vouchers ignore it. Changing the lock date is an ordinary settings change | 07:19270, 19280, 19295, 27504, 27513, 27541, 27069; 07:19388, 19439 |
| Who may post | `akCan`: not read-only and (all-permission or job `ceo`/`hq`) — checked in the browser only | 07:18622 |
| Detail rules | `akDimCheck`: required / forbidden level, unknown / disabled / "not usable as detail" record, group not allowed at that level; unchanged lines of an existing voucher are not re-checked. A save gate on every `commit` reverts offending events and shows a dialog | 07:25170-25189, 07:25204-25223 |
| Dedicated screens | Saving is refused for guarantee events and petty-cash settlement, and for revenue events on a project that has statements; a warning is asked for receipts tied to a project | 07:22192-22199 |
| Account filters | `ev.g` / `ev.cpG` restrict the pickers, but the 08 patch blanks them during change and save, so any account can be used | 07:19254, 08:833-840 |
| Journal voucher rules | Memo type may use only group 92 and vice versa; 921001/922001 need a project in d2; group 93 is system-only | 07:27421-27429, 07:29549 |
| Numbering | Derived from sort order at every build; no stored, gap-free, immutable number | 07:18878-18879 |
| Edit / delete after posting | Events can be edited in place or deleted at any time outside the lock; system vouchers change whenever their source data, the account mapping, the event-independent settings or the FX table changes | 07:19280, 07:19295, 07:19059 |
| Audit trail | Event keeps creator `by/at` and only the **last** editor `ed`; deletions leave nothing. Detail records keep a 60-entry history of status changes; currency settings keep a 300-entry log | 07:19280-19281, 07:24534, 07:4459-4463 |

## 5. Currency

- Currencies: `CUR = {IRR dec 0, IRT dec 0, USD dec 2, EUR dec 2}` (07:582). IRR↔IRT is fixed ×10 (`FX_IRR` 07:2528, `fxFixed` 07:2645).
- Four independent currency roles per project: contract/base currency `info.currency` (`pCurOf` 07:2541), cost base currency `info.ccur` (`ccur` 07:4423, default for new resource / subcontractor / cost rows; changing it converts nothing, 07:4489-4492), payroll currency (`hcur` 07:4424), and a per-user **display currency** `PREF.dcur` (07:4425). The books have their own currency `acc.cfg.cur` (`akCur` 07:18623).
- Rate table = rials per unit: `fxT(P)` (07:2537) = manual project rate `P.fin.fxr` **only while it is newer than the last automatic rate** (`fxMan` 07:2536), else `FX_LIVE` (server endpoint `api/?a=fx`, which reads tgju.org hourly; polled every 15 min and cached in `localStorage['pax_fx']`, 07:2533, 07:2615-2637), else constants `FX_DEF` USD 2,350,000 / EUR 2,694,000 (07:2530). Cross rates go through the rial: `fxConv(x, from, to, P) = x·t[from]/t[to]` (07:2540).
- Dated table `P.fin.fxh[] = {d, USD, EUR}` (07:33984): `fxTAt(P, date)` takes the latest entry on or before the date, or the earliest entry for older dates, or the current rate when the date is on/after the current rate's date and newer than the table (07:33985-33988). The first manual change snapshots the previous rate (07:33992).
- Storage of foreign amounts: a row keeps `amount` (project base currency) plus `cur`, `orig`, `rate` (07:2659-2661, `costRec` 07:4431 uses the dated rate; the manual cost form uses the typed rate or today's). Generic "amount with currency" fields keep `o.fx[field] = {cur, v}` and the converted base value in `o[field]` (`fxPut` 07:2547). BoQ rows keep a per-row `fx` (07:11135-11136); employer statements keep optional print-only equivalents `s.fx[cur]` (07:2734-2737).
- Which rate is used when:

| Use | Rate | Ref |
|---|---|---|
| Ledger: every system voucher | **today's** table rate of the source project applied to `orig` (stored `rate`, stored `amount` and the dated table are ignored) | 07:18771, 18782, 18815, 29204 |
| Ledger: guarantees | amount assumed to be IRR, today's rate | 07:18853 |
| Event entry (`akToBook`) | today's rate of the office project, result stored in `L` | 07:19104 |
| HQ → project mirrors | dated rate of the event date | 07:19575, 07:29963 |
| Display currency | today's rate, `Math.round(x·k·1e4)/1e4` then currency decimals | 07:4428, 07:4437 |
| "Recalculate equivalents" button | dated rate, only manual cost rows | 07:34001-34005 |
| Base-currency change `convertBase` | today's rate applied to all stored amounts | 07:2563-2577 |

- Rounding: conversion results are rounded to 2 decimals at storage (07:2547, 07:4431, 07:19104) and vouchers to 2 decimals regardless of currency decimals; display uses `fmtN(x, dec)` with `toFixed` (07:151-156) — IRR shows no decimals although the ledger holds two.
- Multi-currency sums: totals are sums of the converted base `amount`; `sumByCur` / `curBreakdown` show the original amounts per currency side by side (07:2560, 07:2638-2643). With a display currency equal to a row's own currency, fx2 temporarily rewrites `amount` so that the shown figure equals `orig` exactly, and restores it before any `commit` (07:34010-34026).
- No unrealised/realised FX difference is ever posted; account 621101 (FX gain/loss) exists in the chart only (07:18513).

## 6. Amount unit (akunit)

- Entry unit per event: `F.unit` ∈ IRT, IRR, USD, EUR; `akToBook(v, unit)`: toman ×10, rial as is, foreign × table rate, then converted to the book currency and rounded to 2 decimals (07:19104). The event stores both `inAmt`+`unit` and the booked `L` (07:19278).
- The bug: the default entry unit used to be toman while books, contracts and invoices are in rials; a rial figure typed in toman mode was booked ten times too large with no warning (07:25945-25947).
- The fix: default `cfg.unit = 'IRR'` (07:18604; an already stored `cfg.unit` is kept, 07:18614); the form shows the booked amount in words when unit ≠ book currency (`akUnitWords` 07:25956-25961); on save `akUnitChk` (07:25975-25985) compares Σ debits of earlier events of the same type, party (and project) + this amount with the party's registered contracts/commitments (`akPartyCap` 07:25964-25974). If it exceeds the cap and would fit when read as book currency, a dialog offers to switch the unit; otherwise a plain "exceeds contracts" confirmation (07:25988-26003). Not applied to manual vouchers or payroll. Nothing is changed without the user's confirmation.

## 7. Iran-specific versus generic

| Iran-specific (belongs in a localisation pack) | Generic mechanics |
|---|---|
| Default chart: 2/4/6-digit coding in the style of local packages ("Sepidar pattern", 07:18243), account names, memorandum group 91 for guarantee cheques / promissory notes / bank guarantees | Tree by code prefix, nature by class, posting to leaf accounts |
| Jalali fiscal year fixed to 1 Farvardin (07:18750) | Period engine, opening / closing computation |
| Rial / toman dual unit (×10) and the akunit guard | Entry unit ≠ book currency |
| tgju.org free-market rate, rial-centred cross rates, Tehran time (07:2594) | Rate table, dated rates, manual override |
| Payroll helper 7 % / 23 % social security (07:19262); accounts for SSO, payroll tax, Eidi, Sanavat | Payroll accrual template |
| Retention «حسن انجام کار», insurance deposit «سپرده بیمه» released on SSO clearance, statutory deductions, VAT accounts 111305 / 211105 | Deposits held / released, input and output tax |
| Persian keyword tables for account and detail-group guessing; amount in Persian words (`akWords` 07:19081) | Mapping source category → account |
| Detail master fields: national id, economic code, Sheba (07:24510-24512) | Party master data with four dimensions |

## 8. Suspected flaws and risks

| # | Finding | Ref |
|---|---|---|
| F1 | **No posted ledger.** All system vouchers are regenerated from live operational data; editing or deleting a cost, receipt, statement or guarantee silently rewrites history, including closed years. Voucher numbers shift when anything is back-dated | 07:18753-18881 |
| F2 | **Period lock covers stored events only**; system vouchers, mapping changes and chart changes are not locked | 07:19270 vs 07:18773-18866 |
| F3 | **FX: foreign-currency source rows are re-converted at today's rate on every build**, so balances of past periods move with the market; the stored row rate and the dated table are not used. The ledger cache key does not include the rate, so the same session can show stale figures | 07:18771, 07:18755 |
| F4 | Stored events are frozen at the entry-day rate while system vouchers float; changing `cfg.cur` re-converts system vouchers but leaves stored `L` amounts untouched (now read as the new currency) | 07:19104, 07:19439 |
| F5 | No FX revaluation, no realised gain/loss, no multi-currency balances per account (single book currency only) | 07:18513 (account unused) |
| F6 | **Account selection by Persian text.** Statement lines by title regex; cost categories by regex tables with order bugs: «حقوقی» (legal) matches /حقوق/ first and is booked as salary (611001 / 511101); /آب/ matches any word containing it. A penalty line without a keyword is booked as a receivable 111301 | 07:18831-18832, 07:18736-18743 |
| F7 | **Suspected double posting of subcontractor payments**: for an accrued statement with a frozen cover sheet both the base voucher `q:…` and the scx4 voucher `sp:…` are produced (Dr payable / Cr bank twice). Needs runtime confirmation (scenario 10, key `apSub`) | 07:18795-18812 and 07:29225 |
| F8 | Cash-basis shortcuts: every cost row (incl. payroll with employer insurance and year-end accruals, purchase payments, petty cash) is credited to the default bank on the row date; no payroll liabilities, no petty-cash float (111005 is only moved by manual events) | 07:18789, 07:6748-6755, 07:9404-9408 |
| F9 | Balance tolerance 0.5 on user vouchers; plug lines hide differences in system vouchers; no check on system vouchers | 07:19275, 07:18834, 07:29219 |
| F10 | Year-end closing is never booked: prior-year P&L is recomputed on the fly and opening balances are virtual. P&L in the balance sheet uses groups 41/51/61/62 only, while "temporary" is 4-8 → accounts added in 42-49, 52-59, 63-69, 7x, 8x (or balance-sheet groups other than 11/12/21/22/31) unbalance the sheet | 07:19364-19367, 07:18547 |
| F11 | Edits overwrite in place, only the last editor is kept, deletes leave no trace; permission checks are client-side | 07:19280, 07:19295, 07:18622 |
| F12 | Party identity is the normalised **name** (`n:<name>`); a typo creates a new sub-ledger, a rename needs alias logic | 07:18692, 07:18658-18673 |
| F13 | Reading reports writes data: `akOf` adds accounts and migrates event types; `akLedger` → `pyCalcAll` may store statement percentages; opening the screen persists auto-created details | 07:27014, 07:27356, 07:14648, 07:18724-18730 |
| F14 | Floating-point `Number` amounts, 2-decimal rounding even for zero-decimal currencies, opening/closing thresholds 0.004/0.005 | 07:18759, 07:18910, 07:18917 |
| F15 | Voucher id prefix `q:` is used both for subcontractor payments and contract memo entries; the voucher dialog treats any `q:` id as a contract memo | 07:18806, 07:29536, 07:29550 |
| F16 | Guarantees are assumed to be in IRR; internal equipment allocation credits a cost account (511112), so company cost nets to zero only if both lines stay in group 51 | 07:18853, 07:18779 |
| F17 | Employer advance recovery is debited to 211202 from the statement engine without reference to advances actually received | 07:18832, 07:14665 |
| F18 | Event-type account restrictions were disabled by a later patch that restores them synchronously around an async save | 08:833-840 |

## 9. Deviations to register (proposal)

Posted, immutable journal with stored numbers and reversal-only corrections (F1, F11); period close that locks every source (F2); transaction-date rate stored on each posting plus period-end revaluation (F3-F5); explicit line-type and category codes mapped to accounts (F6); one payment posting service (F7); accrual payroll and petty-cash float (F8); zero tolerance in minor units with Decimal (F9, F14); booked closing entries (F10).

## 10. Proposed golden-master scenario

Not executed. Needs only the loaded app after login (globals `S`, `S.idx`, `S.ui.ak`, `PC_PC`, `NM_PC` and the module-level `let` caches named below). It swaps in a fictional office project as `S.P` (so `mgOffP()` is true and `akP()` returns it), a fictional project index, and feeds the fictional project through the `pcWithP` cache (`PC_PC`, matched by `updated`). Rates are made deterministic with a "manual" rate whose timestamp is newer than any live rate (`fxMan` 07:2536). No `commit`, `touch` or save is called.

```js
/* Accounting ledger, posting rules and FX — browser console of the synthetic
   legacy build. Fictional head office + one fictional project are swapped in
   memory and restored; nothing is saved. */
(() => {
  const keep = { P: S.P, pr: S.idx.projects, nm: AK_AUTO_NAMES };
  const fxr = usd => ({ USD: usd, EUR: 700000, at: 9e15 });
  const O = { id: 'gmOff', updated: 1, info: { kind: 'office', name: 'GM HQ', currency: 'IRR' }, fin: { fxr: fxr(600000) },
    costs: [{ id: 'oc1', date: '2025-03-01', cat: 'اجاره', amount: 7000 }],
    grt: [{ id: 'g1', dir: 'out', kind: 'bg', pur: 'perf', amount: 50000, party: 'GM Client', pid: 'gmP1', issue: '2025-04-05', no: 'BG-1', st: 'back', back: '2025-06-15' }] };
  const P1 = { id: 'gmP1', updated: 1, info: { name: 'GM Project', employer: 'GM Client', currency: 'IRR', ccur: 'IRR', start: '2025-03-25', cal: 'all', holidays: [] },
    fin: { advancePct: 10, cats: [], fxr: fxr(650000) }, items: [{ code: 'R1', title: 'Works', amount: 1000000 }], tasks: [], boq: [], cmt: [], chg: [],
    costs: [{ id: 'c1', date: '2025-04-10', cat: 'مصالح', vendor: 'GM Vendor', amount: 3000 },
      { id: 'c2', date: '2025-04-12', cat: 'حقوقی', amount: 60000, cur: 'USD', orig: 0.1, rate: 600000 },
      { id: 'sst_o1', date: '2025-06-01', cat: 'پیمانکاران جزء', vendor: 'GM Sub', amount: 10000, src: 'sst', sst: 'o1', acr: 1, cc: 'd', at: 4 }],
    pays: [{ id: 'r1', date: '2025-04-20', kind: 'adv', amount: 100000 }, { id: 'r2', date: '2025-05-25', kind: 'stmt', stmt: 's1', amount: 30000 }],
    stmts: [{ id: 's1', no: 1, from: '2025-04-21', to: '2025-05-20', date: '2025-05-20', status: 'approved', pcts: { R1: 0.4 }, adj: [], lines: [
      { id: 'l1', kind: 'adv', title: 'استهلاک پیش‌پرداخت', mode: 'pct', val: 10 }, { id: 'l2', kind: 'ded', title: 'حسن انجام کار', mode: 'pct', val: 5 },
      { id: 'l3', kind: 'ded', title: 'سپرده‌ی بیمه', mode: 'pct', val: 2 }, { id: 'l4', kind: 'ded', title: 'Penalty', mode: 'fix', val: 1000 },
      { id: 'l5', kind: 'add', title: 'مالیات بر ارزش افزوده', mode: 'pct', val: 10 }] }],
    subs: [{ id: 'sb1', n: 'GM Sub', cur: 'IRR' }],
    sst: [{ id: 'o1', no: 'SC-1', sub: 'sb1', f2: 1, acr: { at: 4, amt: 10000, cur: 'IRR' }, sinv: { no: 'INV-9', date: '2025-06-02', at: 4 },
      cov: { gross: 10000, vat: 1000, pay: 9350, lines: [{ id: 'vat', g: 'add', amt: 1000 }, { id: 'ret', g: 'dep', amt: 1000 }, { id: 'd:t1', g: 'leg', amt: 650 }] } }],
    prq: [{ id: 'q1', no: 'PR-1', sst: 'o1', amt: 9350, cur: 'IRR', paid: { date: '2025-06-10', ref: 'B-77', at: 5 } }] };
  const r2 = x => Math.round(x * 100) / 100, ln = L => L.map(l => [l.a, l.dr, l.cr, l.d1 || '', l.d2 || '']);
  const F = o => Object.assign({ unit: 'IRR', a: '', d1: '', d2: '', d3: '', d4: '', cp: '', cd: '' }, o);
  const reset = () => { AK_LED = null; AK_BAL = null; AK_MAP = null; AK_NM = null; AK_CBSMK = ''; F5_ME = null; F5_MEK = ''; CTM_K = ''; SCX_LEDK = null; SCX_LED = null; };
  try {
    S.P = O; S.idx.projects = [{ id: 'gmOff', kind: 'office', name: 'GM HQ', updated: 1 }, { id: 'gmP1', name: 'GM Project', updated: 1 }];
    PC_PC.set('gmP1', { u: 1, P: P1 }); reset();
    const A = akOf();
    const cap = akBuildL(F({ t: 'inv', unit: 'IRT', amt: 50000, a: '311001', cp: '111001' }));
    const exp = akBuildL(F({ t: 'exp', amt: 5000, a: '611228', d1: 'n:GM Landlord', cp: '211001' }));
    const prl = akBuildL(F({ t: 'p_run', pr: { loc: 'o', base: 1000, ben: 200, ot: 100, night: 0, insE: 299, insW: 91, tax: 50, ded: 60 } }));
    const build = { unit: [akToBook(1000, 'IRT'), akToBook(1000, 'IRR'), akToBook(2, 'USD')],
      rcv: ln(akBuildL(F({ t: 'rcv', unit: 'IRT', amt: 1000, a: '111201', d1: 'n:GM Client', d2: 'p:gmP1', cp: '111001' }))),
      exp: ln(exp), payroll: ln(prl),
      gout: ln(akBuildL(F({ t: 'gout', amt: 700, a: '911102', d1: 'n:GM Client', d2: 'p:gmP1', cp: '911201' }))),
      usd: ln(akBuildL(F({ t: 'pay', unit: 'USD', amt: 2, a: '211001', d1: 'n:GM Landlord', cp: '111002' }))) };
    A.ev = [{ id: 'ev1', t: 'inv', date: '2025-02-10', at: 1, desc: 'Capital', L: cap }, { id: 'ev2', t: 'exp', date: '2025-04-15', at: 2, desc: 'Rent', L: exp },
      { id: 'ev3', t: 'p_run', date: '2025-04-30', at: 3, desc: 'Payroll', L: prl }]; A._cv = (A._cv || 0) + 1;
    const led = akLedger(true), E = led.E, tot = (e, k) => r2(e.L.reduce((a, l) => a + l[k], 0));
    const R = akPeriod({ from: '2025-04-01', to: '2025-12-31', op: true, bs: true, cl: false, no: '' }), m = new Map();
    R.lines.forEach(x => m.set(x.a, (m.get(x.a) || 0) + x.dr - x.cr));
    const net = {}; [...m.keys()].sort().forEach(a => { const v = r2(m.get(a)); if (v) net[a] = v; });
    const B = akBals(), b = p => r2(B.bal(p));
    let apSub = 0; E.forEach(e => e.L.forEach(l => { if (l.a === '211001' && l.d1 === 'n:GM Sub') apSub += l.dr - l.cr; }));
    return JSON.stringify({ build,
      ledger: E.map(e => [e.id, e.k, e.date, e.fy, e.no, tot(e, 'dr'), tot(e, 'cr')]),
      stmt: ln(led.byId.get('s:gmP1:s1').L), subAccrual: ln(led.byId.get('c:gmP1:sst_o1').L), apSub: r2(apSub),
      period: { n: R.n, open: R.vE[0].L.map(l => [l.a, r2(l.dr), r2(l.cr)]), close311401: R.vE[1].L.filter(l => l.a === '311401').map(l => [r2(l.dr), r2(l.cr)]), net },
      bals: { cash: b('1110'), ar: b('1112'), ap: b('2110'), oth: b('2111'), adv: b('2112'), TA: r2(b('11') + b('12')), TL: r2(-(b('21') + b('22'))), eq: -b('31'), pl: r2(-(b('4') + b('5') + b('6'))) },
      mpl: f5Mpl('2025-04-01', '2025-12-31').map(o => [o.pid, r2(o.rev), r2(o.cost), r2(o.opx), r2(o.net), r2(o.mnet)]) });
  } finally { S.P = keep.P; S.idx.projects = keep.pr; AK_AUTO_NAMES = keep.nm; PC_PC.delete('gmP1'); NM_PC.delete('gmP1'); reset(); }
})()
```

### Hand-derived expected values

`build` (lines as `[account, dr, cr, d1, d2]`):
- `unit` = `[10000, 1000, 1200000]` (toman ×10; rial; 2 USD × 600,000 office rate).
- `rcv` = `[["111001",10000,0,"",""],["111201",0,10000,"n:GM Client","p:gmP1"]]`.
- `exp` = `[["611228",5000,0,"n:GM Landlord",""],["211001",0,5000,"n:GM Landlord",""]]` (payable, not bank — akap).
- `payroll` = Dr 611001 1000, 611020 200, 611011 100, 611017 299; Cr 211103 390, 211104 50, 111302 60, 211102 1099 (8 lines, all details empty; total 1599 each side).
- `gout` = `[["911201",700,0,"",""],["911102",0,700,"",""]]` (details stripped on group 91).
- `usd` = `[["211001",1200000,0,"n:GM Landlord",""],["111002",0,1200000,"",""]]`.

`ledger` (15 vouchers; `fy` 1403 for the first two, 1404 after; totals Dr = Cr):

| no | id | k | date | total |
|---|---|---|---|---|
| 1403/1 | `e:ev1` | ev | 2025-02-10 | 500000 |
| 1403/2 | `o:oc1` | oh | 2025-03-01 | 7000 |
| 1404/1 | `g:g1` | grt | 2025-04-05 | 50000 |
| 2 | `c:gmP1:c1` | cost | 2025-04-10 | 3000 |
| 3 | `c:gmP1:c2` | cost | 2025-04-12 | **65000** (0.1 USD × 650,000 today's project rate; stored amount is 60000) |
| 4 | `e:ev2` | ev | 2025-04-15 | 5000 |
| 5 | `r:gmP1:r1` | pay | 2025-04-20 | 100000 |
| 6 | `e:ev3` | ev | 2025-04-30 | 1599 |
| 7 | `s:gmP1:s1` | stmt | 2025-05-20 | 440000 |
| 8 | `r:gmP1:r2` | pay | 2025-05-25 | 30000 |
| 9 | `c:gmP1:sst_o1` | ev (replaced by scx4) | 2025-06-01 | 10000 |
| 10 | `sv:gmP1:o1` | ev | 2025-06-02 | 1000 |
| 11 | `sp:gmP1:q1` | ev | 2025-06-10 | 9350 |
| 12 | `q:gmP1:q1:0` | scp | 2025-06-10 | 9350 |
| 13 | `gb:g1` | grt | 2025-06-15 | 50000 |

- `stmt` = Dr 111205 371000; Cr 411010 400000; Dr 211202 40000; Dr 111206 20000 («حسن»); Dr 111207 8000 («بیمه» wins over «سپرده»); Dr 111301 1000 (penalty, no keyword); Cr 211105 40000 — all with d1 `n:GM Client`, d2 `p:gmP1`. Engine: base 400,000; advance 10 % = 40,000 (cap 100,000); net 371,000.
- `subAccrual` = Dr 511103 10000; Cr 211001 8350 (pay 9350 − VAT 1000); Cr 211106 1000; Cr 211108 650 — d1 `n:GM Sub`, d2 `p:gmP1`.
- `apSub` = **9350** (debit balance): −8350 −1000 +9350 +9350. A value of 0 would mean the payment is posted once; 9350 confirms F7.
- `period.n` = 13; `open` = `[["111001",493000,0],["311001",0,500000],["311301",7000,0]]` (prior-year rent folded into retained earnings); `close311401` = `[[0,315401]]`.
- `period.net` (Dr positive) = 111001 536300; 111205 341000; 111206 20000; 111207 8000; 111301 1000; 111302 −60; 111305 1000; 211001 4350; 211102 −1099; 211103 −390; 211104 −50; 211105 −40000; 211106 −1000; 211108 −650; 211202 −60000; 311001 −500000; 311301 7000; 311401 −315401 (sum 0; all 4-6 and 91 accounts are zero and omitted).
- `bals` = cash 536300; ar 369000; ap 4350; oth −43189; adv −60000; TA 907240; TL 98839; eq 500000; pl 308401 (TA = TL + eq + pl).
- `mpl` = `[["gmP1",400000,78000,0,322000,322000]]` (cost 3000 + 65000 + 10000; legal cost booked as labour 511101 by the keyword rule).

Checks to make when it is first run: Jalali boundaries (2025-02-10 and 2025-03-01 must fall in 1403); that `ctrBaseOf` does not throw for the minimal project (it is inside a try block, 07:29519); and the `apSub` value.

## Open questions

1. F7: is the double subcontractor payment real in production data, or is one of the two paths normally inactive (e.g. `q.paid` cleared when `q.pays` is used)? Not verified.
2. Is `cfg.auto` ever switched off, or `cfg.from` used, in the real office data (i.e. were opening balances entered manually)? Not verified.
3. Does the real office keep `cfg.unit = 'IRT'` from before akunit? The code keeps a stored value (07:18614).
4. Were closing/opening vouchers ever entered manually (journal types `open`/`close`, 07:27410)? If so they double-count with the virtual ones.
5. Which book currency is in use; has `cfg.cur` ever been changed (F4)?
6. Server side of `api/?a=fx` (source, caching, failure behaviour) is outside these files — not verified.
7. Is the old drill-down TB (`akTBView` inner layer) still reachable other than for matrix levels `x`/`r` (07:29778)? Not verified in the UI.
8. Expert confirmation needed on the intended treatment of retention, insurance deposit and statutory deductions accounts before they are fixed in the target chart.
